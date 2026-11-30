"""15 Eylul 2026 (Oasis sentezi): gise bilet satisi/iptalinin, SATAN kullanicinin
KISISEL kasasina otomatik islenmesi (bkz. app/kasa_entegrasyon.py). Her test
kendi izole aracini + seferini olusturur (test_bilet.py'deki _yeni_sefer_olustur
ile ayni desen) - boylece seed'deki paylasilan sefer/koltuklarla çakismaz."""

import uuid
from decimal import Decimal


def _giris_yap(client, email: str, sifre: str = "test1234") -> str:
    yanit = client.post("/auth/login", data={"username": email, "password": sifre})
    assert yanit.status_code == 200, yanit.text
    return yanit.json()["access_token"]


def _headers(client, email):
    return {"Authorization": f"Bearer {_giris_yap(client, email)}"}


def _donemi_garantile(client, headers):
    yanit = client.post("/kasa/donem-ac", headers=headers)
    assert yanit.status_code in (201, 409), yanit.text


def _bakiye(client, headers) -> Decimal:
    yanit = client.get("/kasa/kasam", headers=headers)
    assert yanit.status_code == 200, yanit.text
    return Decimal(yanit.json()["bakiye"])


def _yeni_sefer_olustur(client, op_headers, koltuk_sayisi: int = 4) -> tuple[int, int]:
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
        json={"hat_id": hat["id"], "kalkis_zamani": "2027-06-01T09:00:00Z", "arac_id": arac["id"]},
        headers=op_headers,
    ).json()
    return sefer["id"], hat["id"]


def _duraklari_bul(client, headers, hat_id: int) -> list[dict]:
    hatlar = client.get("/hatlar", headers=headers).json()
    hat = next(h for h in hatlar if h["id"] == hat_id)
    return hat["duraklar"]


def _bilet_kes(client, headers, sefer_id, koltuk_no, duraklar):
    kilit = client.post(
        f"/seferler/{sefer_id}/koltuklar/{koltuk_no}/kilitle", headers=headers
    ).json()
    yanit = client.post(
        f"/seferler/{sefer_id}/koltuklar/{koltuk_no}/bilet-kes",
        json={
            "kilit_id": kilit["kilit_id"],
            "binis_durak_id": duraklar[0]["id"],
            "inis_durak_id": duraklar[-1]["id"],
            "kanal": "gise",
            "yolcu_telefon": "05551234567",
            "fiyat": 200,
            "odeme_yontemi": "nakit",
            "yolcu_ad_soyad": "Test Yolcu",
            "yolcu_tc_kimlik_no": "10000000146",
            "cinsiyet": "E",
        },
        headers=headers,
    )
    assert yanit.status_code == 201, yanit.text
    return yanit.json()


def test_kasasi_acik_kullanicinin_satisi_kasasina_isleniyor(client):
    gise_headers = _headers(client, "gise@esturizm.test")
    _donemi_garantile(client, gise_headers)
    op_headers = _headers(client, "operasyon@esturizm.test")

    sefer_id, hat_id = _yeni_sefer_olustur(client, op_headers)
    duraklar = _duraklari_bul(client, gise_headers, hat_id)

    once = _bakiye(client, gise_headers)
    bilet = _bilet_kes(client, gise_headers, sefer_id, 1, duraklar)

    assert _bakiye(client, gise_headers) == once + Decimal(str(bilet["fiyat"]))


def test_iptal_edilen_biletin_gideri_satanin_kasasindan_dusuyor(client):
    gise_headers = _headers(client, "gise@esturizm.test")
    _donemi_garantile(client, gise_headers)
    op_headers = _headers(client, "operasyon@esturizm.test")

    sefer_id, hat_id = _yeni_sefer_olustur(client, op_headers)
    duraklar = _duraklari_bul(client, gise_headers, hat_id)

    once = _bakiye(client, gise_headers)
    bilet = _bilet_kes(client, gise_headers, sefer_id, 1, duraklar)
    satis_sonrasi = _bakiye(client, gise_headers)
    assert satis_sonrasi == once + Decimal(str(bilet["fiyat"]))

    yanit = client.post(
        f"/seferler/{sefer_id}/koltuklar/1/bilet-iptal",
        json={"iptal_aciklamasi": "test iptali"},
        headers=gise_headers,
    )
    assert yanit.status_code == 200, yanit.text

    # iptal SATANIN (gise) kasasindan dusuyor, netice bastaki bakiyeye esit -
    # iptali BASKASI (operasyon) yapsa bile ayni sonuc cikardi (bkz. modul
    # docstring'i: nakit satanin kasasindaydi).
    assert _bakiye(client, gise_headers) == once
