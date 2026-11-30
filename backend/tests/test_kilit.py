"""Faz 1, Hafta 9: Redis ile 3 dakikalik koltuk kilitleme (optimistic concurrency).
Cogu test seed'deki paylasilan ornek sefer + aracini kullanir (06 TEST 06, 2+1, 36
koltuk) ve her biri farkli bir koltuk_no secer - Redis kilitleri gecici oldugu icin
bu yeterli. Ama kalici bir DB kaydi (satilmis bilet) ile karsilastirma yapan test
(bkz. test_koltuk_haritasi_kilitli_durumu_gosteriyor) kendi izole seferini kurar,
ki elle yapilan gise denemeleri seed sefer uzerindeki bir koltugu satip bu testi
kalici olarak bozmasin."""

import time
import uuid

from app import kilit as kilit_modulu


def _giris_yap(client, email: str, sifre: str = "test1234") -> str:
    yanit = client.post("/auth/login", data={"username": email, "password": sifre})
    assert yanit.status_code == 200, yanit.text
    return yanit.json()["access_token"]


def _seed_seferini_bul(client, headers) -> int:
    seferler = client.get("/seferler", headers=headers).json()
    sefer = next(s for s in seferler if s["arac_id"] is not None)
    return sefer["id"]


def _yeni_sefer_olustur(client, koltuk_sayisi: int = 4) -> int:
    """Testin kendi izole aracini + seferini olusturur - seed'deki paylasilan sefer
    uzerinde baska testlerin (ya da elle yapilan gise denemelerinin) SATTIGI (Redis
    kilidi degil, kalici DB kaydi olan) koltuklarla çakismamak icin."""
    op_token = _giris_yap(client, "operasyon@esturizm.test")
    op_headers = {"Authorization": f"Bearer {op_token}"}

    hat = client.get("/hatlar", headers=op_headers).json()[0]

    arac = client.post(
        "/araclar",
        json={
            "plaka": f"TEST {uuid.uuid4().hex[:6].upper()}",
            "koltuk_duzeni": "2+1",
            "koltuk_sayisi": koltuk_sayisi,
        },
        headers=op_headers,
    ).json()

    sefer = client.post(
        "/seferler",
        json={
            "hat_id": hat["id"],
            "kalkis_zamani": "2027-06-01T09:00:00Z",
            "arac_id": arac["id"],
        },
        headers=op_headers,
    ).json()

    return sefer["id"]


def test_bos_koltuk_kilitlenebilir(client):
    token = _giris_yap(client, "gise@esturizm.test")
    headers = {"Authorization": f"Bearer {token}"}
    sefer_id = _seed_seferini_bul(client, headers)

    yanit = client.post(f"/seferler/{sefer_id}/koltuklar/10/kilitle", headers=headers)
    assert yanit.status_code == 200, yanit.text
    veri = yanit.json()
    assert veri["kilit_id"]
    assert veri["sure_saniye"] == 180


def test_kilitli_koltuk_tekrar_kilitlenemez(client):
    token = _giris_yap(client, "gise@esturizm.test")
    headers = {"Authorization": f"Bearer {token}"}
    sefer_id = _seed_seferini_bul(client, headers)

    ilk = client.post(f"/seferler/{sefer_id}/koltuklar/11/kilitle", headers=headers)
    assert ilk.status_code == 200, ilk.text

    ikinci = client.post(f"/seferler/{sefer_id}/koltuklar/11/kilitle", headers=headers)
    assert ikinci.status_code == 409


def test_kilit_acilinca_tekrar_kilitlenebilir(client):
    token = _giris_yap(client, "gise@esturizm.test")
    headers = {"Authorization": f"Bearer {token}"}
    sefer_id = _seed_seferini_bul(client, headers)

    kilit = client.post(f"/seferler/{sefer_id}/koltuklar/12/kilitle", headers=headers).json()

    acma = client.request(
        "DELETE",
        f"/seferler/{sefer_id}/koltuklar/12/kilit",
        params={"kilit_id": kilit["kilit_id"]},
        headers=headers,
    )
    assert acma.status_code == 200, acma.text
    assert acma.json()["mesaj"]

    tekrar = client.post(f"/seferler/{sefer_id}/koltuklar/12/kilitle", headers=headers)
    assert tekrar.status_code == 200, tekrar.text


def test_yanlis_kilit_id_ile_kilit_acilamaz(client):
    token = _giris_yap(client, "gise@esturizm.test")
    headers = {"Authorization": f"Bearer {token}"}
    sefer_id = _seed_seferini_bul(client, headers)

    client.post(f"/seferler/{sefer_id}/koltuklar/13/kilitle", headers=headers)

    yanit = client.request(
        "DELETE",
        f"/seferler/{sefer_id}/koltuklar/13/kilit",
        params={"kilit_id": "yanlis-bir-id"},
        headers=headers,
    )
    assert yanit.status_code == 404


def test_koltuk_haritasi_kilitli_durumu_gosteriyor(client):
    token = _giris_yap(client, "gise@esturizm.test")
    headers = {"Authorization": f"Bearer {token}"}
    sefer_id = _yeni_sefer_olustur(client)

    client.post(f"/seferler/{sefer_id}/koltuklar/1/kilitle", headers=headers)

    koltuklar = client.get(f"/seferler/{sefer_id}/koltuklar", headers=headers).json()
    koltuk_1 = next(k for k in koltuklar if k["koltuk_no"] == 1)
    koltuk_2 = next(k for k in koltuklar if k["koltuk_no"] == 2)
    assert koltuk_1["durum"] == "kilitli"
    assert koltuk_2["durum"] == "bos"


def test_muhasebe_koltuk_kilitleyemez(client):
    token = _giris_yap(client, "muhasebe@esturizm.test")
    headers = {"Authorization": f"Bearer {token}"}
    sefer_id = _seed_seferini_bul(client, headers)

    yanit = client.post(f"/seferler/{sefer_id}/koltuklar/17/kilitle", headers=headers)
    assert yanit.status_code == 403


def test_koltuk_kilidi_suresi_dolunca_otomatik_aciliyor(client, monkeypatch):
    """Hafta 9'un asil amaci: sure dolunca kilit KENDILIGINDEN acilmali. Gercek
    3 dakika beklemek yerine, sadece bu test icin sureyi 1 saniyeye indiriyoruz."""
    monkeypatch.setattr(kilit_modulu, "KILIT_SURESI_SANIYE", 1)

    token = _giris_yap(client, "gise@esturizm.test")
    headers = {"Authorization": f"Bearer {token}"}
    sefer_id = _seed_seferini_bul(client, headers)

    kilit = client.post(f"/seferler/{sefer_id}/koltuklar/16/kilitle", headers=headers)
    assert kilit.status_code == 200, kilit.text

    koltuklar = client.get(f"/seferler/{sefer_id}/koltuklar", headers=headers).json()
    assert next(k for k in koltuklar if k["koltuk_no"] == 16)["durum"] == "kilitli"

    time.sleep(1.3)

    koltuklar = client.get(f"/seferler/{sefer_id}/koltuklar", headers=headers).json()
    assert next(k for k in koltuklar if k["koltuk_no"] == 16)["durum"] == "bos"

    # sure dolduktan sonra baskasi (ya da ayni kisi) tekrar kilitleyebilmeli
    tekrar = client.post(f"/seferler/{sefer_id}/koltuklar/16/kilitle", headers=headers)
    assert tekrar.status_code == 200, tekrar.text
