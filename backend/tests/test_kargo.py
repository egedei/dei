"""Faz 2, Hafta 16: kargo modulu (Faz 2 milestone). Her test kendi izole
aracini + seferini olusturur (bkz. _yeni_sefer_olustur) - paylasilan seed
sefer/aracina asla guvenmiyoruz."""

import uuid


def _giris_yap(client, email: str, sifre: str = "test1234") -> str:
    yanit = client.post("/auth/login", data={"username": email, "password": sifre})
    assert yanit.status_code == 200, yanit.text
    return yanit.json()["access_token"]


def _gise_headers(client):
    token = _giris_yap(client, "gise@esturizm.test")
    return {"Authorization": f"Bearer {token}"}


def _yeni_sefer_olustur(client, koltuk_sayisi: int = 4) -> int:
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


def _kargo_verisi(sefer_id: int) -> dict:
    return {
        "sefer_id": sefer_id,
        "gonderen_ad_soyad": "Gonderen Yolcu",
        "gonderen_telefon": "05551112233",
        "alici_ad_soyad": "Alici Yolcu",
        "alici_telefon": "05559998877",
        "icerik_aciklamasi": "1 koli - kitap",
        "ucret": "75.00",
    }


def test_kargo_olusturulabiliyor(client):
    sefer_id = _yeni_sefer_olustur(client)
    yanit = client.post("/kargolar", json=_kargo_verisi(sefer_id), headers=_gise_headers(client))
    assert yanit.status_code == 201, yanit.text
    kargo = yanit.json()
    assert kargo["kargo_no"].startswith("KRG-")
    assert kargo["durum"] == "beklemede"
    assert kargo["ucret"] == "75.00"
    assert kargo["teslim_tarihi"] is None


def test_kargo_ucreti_otomatik_gelir_kaydi_olusturuyor(client):
    sefer_id = _yeni_sefer_olustur(client)
    kargo = client.post(
        "/kargolar", json=_kargo_verisi(sefer_id), headers=_gise_headers(client)
    ).json()

    token = _giris_yap(client, "muhasebe@esturizm.test")
    headers = {"Authorization": f"Bearer {token}"}
    kayitlar = client.get("/gelir-gider", params={"kaynak": "kargo"}, headers=headers).json()
    kayit = next(k for k in kayitlar if kargo["kargo_no"] in k["aciklama"])
    assert kayit["tur"] == "gelir"
    assert kayit["tutar"] == "75.00"


def test_baska_tenantin_seferine_kargo_olusturulamaz(client):
    yanit = client.post("/kargolar", json=_kargo_verisi(999999), headers=_gise_headers(client))
    assert yanit.status_code == 404


def test_muhasebe_kargo_olusturamaz(client):
    sefer_id = _yeni_sefer_olustur(client)
    token = _giris_yap(client, "muhasebe@esturizm.test")
    headers = {"Authorization": f"Bearer {token}"}
    yanit = client.post("/kargolar", json=_kargo_verisi(sefer_id), headers=headers)
    assert yanit.status_code == 403


def test_kargolar_listelenebiliyor_ve_sefere_gore_filtrelenebiliyor(client):
    sefer_id = _yeni_sefer_olustur(client)
    client.post("/kargolar", json=_kargo_verisi(sefer_id), headers=_gise_headers(client))

    yanit = client.get("/kargolar", params={"sefer_id": sefer_id}, headers=_gise_headers(client))
    assert yanit.status_code == 200
    kargolar = yanit.json()
    assert len(kargolar) == 1
    assert kargolar[0]["sefer_id"] == sefer_id


def test_kargo_no_ile_aranabiliyor(client):
    sefer_id = _yeni_sefer_olustur(client)
    kargo = client.post(
        "/kargolar", json=_kargo_verisi(sefer_id), headers=_gise_headers(client)
    ).json()

    yanit = client.get(
        "/kargolar", params={"arama": kargo["kargo_no"]}, headers=_gise_headers(client)
    )
    assert yanit.status_code == 200
    sonuclar = yanit.json()
    assert any(k["kargo_no"] == kargo["kargo_no"] for k in sonuclar)


def test_kargo_teslim_edilebiliyor(client):
    sefer_id = _yeni_sefer_olustur(client)
    kargo = client.post(
        "/kargolar", json=_kargo_verisi(sefer_id), headers=_gise_headers(client)
    ).json()

    yanit = client.patch(f"/kargolar/{kargo['id']}/teslim-et", headers=_gise_headers(client))
    assert yanit.status_code == 200, yanit.text
    teslim_edilen = yanit.json()
    assert teslim_edilen["durum"] == "teslim_edildi"
    assert teslim_edilen["teslim_tarihi"] is not None


def test_teslim_edilmis_kargo_tekrar_teslim_edilemez(client):
    sefer_id = _yeni_sefer_olustur(client)
    kargo = client.post(
        "/kargolar", json=_kargo_verisi(sefer_id), headers=_gise_headers(client)
    ).json()
    client.patch(f"/kargolar/{kargo['id']}/teslim-et", headers=_gise_headers(client))

    yanit = client.patch(f"/kargolar/{kargo['id']}/teslim-et", headers=_gise_headers(client))
    assert yanit.status_code == 400


def test_olmayan_kargo_teslim_edilemez(client):
    yanit = client.patch("/kargolar/999999/teslim-et", headers=_gise_headers(client))
    assert yanit.status_code == 404


def test_muhasebe_kargolari_listeleyebilir(client):
    """Yazamaz ama okuyabilir."""
    token = _giris_yap(client, "muhasebe@esturizm.test")
    headers = {"Authorization": f"Bearer {token}"}
    yanit = client.get("/kargolar", headers=headers)
    assert yanit.status_code == 200
