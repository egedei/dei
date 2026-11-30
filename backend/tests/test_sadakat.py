"""16 Eylul 2026 (Oasis sentezi): Sadakat/Puan programi. Otomatik kazanim
bilet-kes/iptalden akar (bkz. app/sadakat_entegrasyon.py); elle ekleme
yetki_gerekli(SADAKAT_YONET) (seed.py'de sadece sahip/operasyon), bakiye/
gecmis goruntuleme yetki_gerekli(SADAKAT_GORUNTULE) (sahip/operasyon/gise/
muhasebe). Testler delta-bazli (once/sonra farki) - paylasilan/persistan
test DB'sindeki diger testlerden etkilenmesin diye."""

import uuid


def _giris_yap(client, email: str, sifre: str = "test1234") -> str:
    yanit = client.post("/auth/login", data={"username": email, "password": sifre})
    assert yanit.status_code == 200, yanit.text
    return yanit.json()["access_token"]


def _headers(client, email):
    return {"Authorization": f"Bearer {_giris_yap(client, email)}"}


def _benzersiz_tc() -> str:
    return str(uuid.uuid4().int)[:11]


def _yeni_musteri_olustur(client, headers) -> dict:
    return client.post(
        "/musteriler",
        json={"ad_soyad": f"Sadakat Test {uuid.uuid4().hex[:8]}"},
        headers=headers,
    ).json()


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
        json={"hat_id": hat["id"], "kalkis_zamani": "2027-09-01T09:00:00Z", "arac_id": arac["id"]},
        headers=op_headers,
    ).json()
    return sefer["id"], hat["id"]


def _duraklari_bul(client, headers, hat_id: int) -> list[dict]:
    hatlar = client.get("/hatlar", headers=headers).json()
    hat = next(h for h in hatlar if h["id"] == hat_id)
    return hat["duraklar"]


def _bakiye(client, headers, musteri_id) -> int:
    return client.get(f"/sadakat/musteriler/{musteri_id}/bakiye", headers=headers).json()["bakiye"]


def test_bilinen_musteriye_satista_puan_otomatik_kazaniliyor(client):
    op_headers = _headers(client, "operasyon@esturizm.test")
    gise_headers = _headers(client, "gise@esturizm.test")

    musteri = _yeni_musteri_olustur(client, gise_headers)
    once = _bakiye(client, op_headers, musteri["id"])

    sefer_id, hat_id = _yeni_sefer_olustur(client, op_headers)
    duraklar = _duraklari_bul(client, gise_headers, hat_id)
    kilit = client.post(f"/seferler/{sefer_id}/koltuklar/1/kilitle", headers=gise_headers).json()

    bilet = client.post(
        f"/seferler/{sefer_id}/koltuklar/1/bilet-kes",
        json={
            "kilit_id": kilit["kilit_id"],
            "binis_durak_id": duraklar[0]["id"],
            "inis_durak_id": duraklar[-1]["id"],
            "kanal": "gise",
            "yolcu_telefon": "05551234567",
            "fiyat": 200,
            "odeme_yontemi": "nakit",
            "yolcu_ad_soyad": "Sadik Musteri",
            "yolcu_tc_kimlik_no": _benzersiz_tc(),
            "cinsiyet": "E",
            "musteri_id": musteri["id"],
        },
        headers=gise_headers,
    ).json()

    beklenen_puan = int(float(bilet["fiyat"]) // 50)
    sonra = _bakiye(client, op_headers, musteri["id"])
    assert sonra - once == beklenen_puan

    hareketler = client.get(
        f"/sadakat/musteriler/{musteri['id']}/hareketler", headers=op_headers
    ).json()
    assert any(h["bilet_id"] == bilet["id"] and h["tur"] == "kazanim" for h in hareketler)

    # Iptal edilince kazanilan puan geri alinmali (bakiye eski haline donmeli).
    client.post(
        f"/seferler/{sefer_id}/koltuklar/1/bilet-iptal",
        json={"iptal_aciklamasi": "musteri vazgecti"},
        headers=gise_headers,
    )
    iptal_sonrasi = _bakiye(client, op_headers, musteri["id"])
    assert iptal_sonrasi == once


def test_musterisiz_satis_puan_kazandirmiyor(client):
    op_headers = _headers(client, "operasyon@esturizm.test")
    gise_headers = _headers(client, "gise@esturizm.test")
    musteri = _yeni_musteri_olustur(client, gise_headers)
    once = _bakiye(client, op_headers, musteri["id"])

    sefer_id, hat_id = _yeni_sefer_olustur(client, op_headers)
    duraklar = _duraklari_bul(client, gise_headers, hat_id)
    kilit = client.post(f"/seferler/{sefer_id}/koltuklar/1/kilitle", headers=gise_headers).json()

    client.post(
        f"/seferler/{sefer_id}/koltuklar/1/bilet-kes",
        json={
            "kilit_id": kilit["kilit_id"],
            "binis_durak_id": duraklar[0]["id"],
            "inis_durak_id": duraklar[-1]["id"],
            "kanal": "gise",
            "yolcu_telefon": "05551234567",
            "fiyat": 200,
            "odeme_yontemi": "nakit",
            "yolcu_ad_soyad": "Musterisiz Yolcu",
            "yolcu_tc_kimlik_no": _benzersiz_tc(),
            "cinsiyet": "K",
        },
        headers=gise_headers,
    )

    assert _bakiye(client, op_headers, musteri["id"]) == once


def test_gise_elle_puan_ekleyemez(client):
    gise_headers = _headers(client, "gise@esturizm.test")
    musteri = _yeni_musteri_olustur(client, gise_headers)

    yanit = client.post(
        "/sadakat/puan-ekle",
        json={"musteri_id": musteri["id"], "puan": 10},
        headers=gise_headers,
    )
    assert yanit.status_code == 403, yanit.text


def test_operasyon_elle_puan_ekleyebilir(client):
    op_headers = _headers(client, "operasyon@esturizm.test")
    gise_headers = _headers(client, "gise@esturizm.test")
    # Musteri kaydi olusturmak rol_gerekli("sahip", "gise") ile sinirli
    # (app/routers/musteri.py) - operasyon sadece VAR OLAN bir musteriye puan
    # ekleyebiliyor, kaydin kendisini olusturamiyor.
    musteri = _yeni_musteri_olustur(client, gise_headers)
    once = _bakiye(client, op_headers, musteri["id"])

    yanit = client.post(
        "/sadakat/puan-ekle",
        json={"musteri_id": musteri["id"], "puan": 15, "aciklama": "jest"},
        headers=op_headers,
    )
    assert yanit.status_code == 201, yanit.text
    assert yanit.json()["tur"] == "kazanim"
    assert _bakiye(client, op_headers, musteri["id"]) == once + 15


def test_sifir_puan_reddediliyor(client):
    op_headers = _headers(client, "operasyon@esturizm.test")
    gise_headers = _headers(client, "gise@esturizm.test")
    musteri = _yeni_musteri_olustur(client, gise_headers)

    yanit = client.post(
        "/sadakat/puan-ekle",
        json={"musteri_id": musteri["id"], "puan": 0},
        headers=op_headers,
    )
    assert yanit.status_code == 400, yanit.text


def test_olmayan_musteri_404(client):
    op_headers = _headers(client, "operasyon@esturizm.test")
    yanit = client.get("/sadakat/musteriler/999999/bakiye", headers=op_headers)
    assert yanit.status_code == 404, yanit.text
