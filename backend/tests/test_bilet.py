"""Faz 1, Hafta 10: gisenin uctan uca bilet kesebilmesi. Her test kendi izole
aracini + seferini olusturur (bkz. _yeni_sefer_olustur) - boylece seed'deki
paylasilan ornek sefer uzerinde baska testlerin ya da elle yapilan gise
denemelerinin sattigi koltuklarla asla çakismaz."""

import uuid


def _giris_yap(client, email: str, sifre: str = "test1234") -> str:
    yanit = client.post("/auth/login", data={"username": email, "password": sifre})
    assert yanit.status_code == 200, yanit.text
    return yanit.json()["access_token"]


def _yeni_sefer_olustur(client, koltuk_sayisi: int = 4) -> tuple[int, int]:
    """Testin kendi izole aracini + seferini olusturur (seed'deki hatti kullanarak,
    ki durak/ucret verisi hazir olsun). (sefer_id, hat_id) doner."""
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

    return sefer["id"], hat["id"]


def _duraklari_bul(client, headers, hat_id: int) -> list[dict]:
    hatlar = client.get("/hatlar", headers=headers).json()
    hat = next(h for h in hatlar if h["id"] == hat_id)
    return hat["duraklar"]


def test_kilitli_koltuga_bilet_kesilebilir(client):
    token = _giris_yap(client, "gise@esturizm.test")
    headers = {"Authorization": f"Bearer {token}"}
    sefer_id, hat_id = _yeni_sefer_olustur(client)
    duraklar = _duraklari_bul(client, headers, hat_id)

    kilit = client.post(f"/seferler/{sefer_id}/koltuklar/1/kilitle", headers=headers).json()

    yanit = client.post(
        f"/seferler/{sefer_id}/koltuklar/1/bilet-kes",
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
    bilet = yanit.json()
    assert bilet["bilet_no"].startswith("BLT-")
    assert bilet["fiyat"] == "200.00"
    assert bilet["koltuk_no"] == 1
    assert bilet["yolcu_tc_kimlik_no"] == "10000000146"


def test_kilitsiz_koltuga_bilet_kesilemez(client):
    token = _giris_yap(client, "gise@esturizm.test")
    headers = {"Authorization": f"Bearer {token}"}
    sefer_id, hat_id = _yeni_sefer_olustur(client)
    duraklar = _duraklari_bul(client, headers, hat_id)

    yanit = client.post(
        f"/seferler/{sefer_id}/koltuklar/1/bilet-kes",
        json={
            "kilit_id": "hic-olmayan-bir-kilit",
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
    assert yanit.status_code == 409


def test_ayni_koltuk_iki_kez_satilamaz(client):
    token = _giris_yap(client, "gise@esturizm.test")
    headers = {"Authorization": f"Bearer {token}"}
    sefer_id, hat_id = _yeni_sefer_olustur(client)
    duraklar = _duraklari_bul(client, headers, hat_id)

    kilit1 = client.post(f"/seferler/{sefer_id}/koltuklar/1/kilitle", headers=headers).json()
    ilk = client.post(
        f"/seferler/{sefer_id}/koltuklar/1/bilet-kes",
        json={
            "kilit_id": kilit1["kilit_id"],
            "binis_durak_id": duraklar[0]["id"],
            "inis_durak_id": duraklar[-1]["id"],
            "kanal": "gise",
            "yolcu_telefon": "05551234567",
            "fiyat": 200,
            "odeme_yontemi": "nakit",
            "yolcu_ad_soyad": "Birinci Yolcu",
            "yolcu_tc_kimlik_no": "10000000146",
            "cinsiyet": "E",
        },
        headers=headers,
    )
    assert ilk.status_code == 201, ilk.text

    # koltuk artik satilmis oldugu icin tekrar kilitlenmeye bile calisilamaz
    # (kilitleme ucu sadece Redis'e bakar, DB'ye degil) - ama gercek koruma DB'deki
    # unique constraint'te, o yuzden dogrudan bilet-kes'i tekrar cagirip onu test
    # ediyoruz: eski kilit_id artik gecersiz (kilidi_ac zaten silmisti), o yuzden
    # once tekrar kilitleyip sonra bilet kesmeyi deniyoruz.
    kilit2 = client.post(f"/seferler/{sefer_id}/koltuklar/1/kilitle", headers=headers).json()
    ikinci = client.post(
        f"/seferler/{sefer_id}/koltuklar/1/bilet-kes",
        json={
            "kilit_id": kilit2["kilit_id"],
            "binis_durak_id": duraklar[0]["id"],
            "inis_durak_id": duraklar[-1]["id"],
            "kanal": "gise",
            "yolcu_telefon": "05551234567",
            "fiyat": 200,
            "odeme_yontemi": "nakit",
            "yolcu_ad_soyad": "Ikinci Yolcu",
            "yolcu_tc_kimlik_no": "10000000146",
            "cinsiyet": "E",
        },
        headers=headers,
    )
    assert ikinci.status_code == 409


def test_gecersiz_kanal_reddedilir(client):
    token = _giris_yap(client, "gise@esturizm.test")
    headers = {"Authorization": f"Bearer {token}"}
    sefer_id, hat_id = _yeni_sefer_olustur(client)
    duraklar = _duraklari_bul(client, headers, hat_id)

    kilit = client.post(f"/seferler/{sefer_id}/koltuklar/1/kilitle", headers=headers).json()
    yanit = client.post(
        f"/seferler/{sefer_id}/koltuklar/1/bilet-kes",
        json={
            "kilit_id": kilit["kilit_id"],
            "binis_durak_id": duraklar[0]["id"],
            "inis_durak_id": duraklar[-1]["id"],
            "kanal": "ucak",
            "yolcu_telefon": "05551234567",
            "fiyat": 200,
            "odeme_yontemi": "nakit",
            "yolcu_ad_soyad": "Test Yolcu",
            "yolcu_tc_kimlik_no": "10000000146",
            "cinsiyet": "E",
        },
        headers=headers,
    )
    assert yanit.status_code == 400


def test_satilan_koltuk_haritada_satildi_gorunuyor(client):
    token = _giris_yap(client, "gise@esturizm.test")
    headers = {"Authorization": f"Bearer {token}"}
    sefer_id, hat_id = _yeni_sefer_olustur(client)
    duraklar = _duraklari_bul(client, headers, hat_id)

    kilit = client.post(f"/seferler/{sefer_id}/koltuklar/1/kilitle", headers=headers).json()
    client.post(
        f"/seferler/{sefer_id}/koltuklar/1/bilet-kes",
        json={
            "kilit_id": kilit["kilit_id"],
            "binis_durak_id": duraklar[0]["id"],
            "inis_durak_id": duraklar[-1]["id"],
            "kanal": "gise",
            "yolcu_telefon": "05551234567",
            "fiyat": 200,
            "odeme_yontemi": "pos",
            "yolcu_ad_soyad": "Test Yolcu",
            "yolcu_tc_kimlik_no": "10000000146",
            "cinsiyet": "E",
        },
        headers=headers,
    )

    koltuklar = client.get(f"/seferler/{sefer_id}/koltuklar", headers=headers).json()
    koltuk_1 = next(k for k in koltuklar if k["koltuk_no"] == 1)
    assert koltuk_1["durum"] == "satildi"


def test_sefer_biletleri_listelenebiliyor(client):
    token = _giris_yap(client, "gise@esturizm.test")
    headers = {"Authorization": f"Bearer {token}"}
    sefer_id, hat_id = _yeni_sefer_olustur(client)
    duraklar = _duraklari_bul(client, headers, hat_id)

    kilit = client.post(f"/seferler/{sefer_id}/koltuklar/1/kilitle", headers=headers).json()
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
            "yolcu_ad_soyad": "Listelenecek Yolcu",
            "yolcu_tc_kimlik_no": "12345678901",
            "cinsiyet": "E",
        },
        headers=headers,
    )

    biletler = client.get(f"/seferler/{sefer_id}/biletler", headers=headers).json()
    bilet = next(b for b in biletler if b["koltuk_no"] == 1)
    assert bilet["yolcu_ad_soyad"] == "Listelenecek Yolcu"
    assert bilet["yolcu_tc_kimlik_no"] == "12345678901"


def test_muhasebe_bilet_kesemez(client):
    token = _giris_yap(client, "muhasebe@esturizm.test")
    headers = {"Authorization": f"Bearer {token}"}
    sefer_id, hat_id = _yeni_sefer_olustur(client)
    duraklar = _duraklari_bul(client, headers, hat_id)

    yanit = client.post(
        f"/seferler/{sefer_id}/koltuklar/1/bilet-kes",
        json={
            "kilit_id": "onemli-degil",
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
    assert yanit.status_code == 403


# 4 Ekim 2026 (Ege, "tavan fiyat / %30 taban fiyat" istegi - derin arastirma
# sonrasi karar, bkz. app/fiyat_kontrol.py modul docstring'i): Ege'nin
# orijinal isteginin "satış yapılırken gişede" ayagi - hattin tavan_fiyat'i
# tanimliysa, bunun %30 altina bilet kesilemez.
#
# BILINCLI TASARIM: asagidaki testler _yeni_sefer_olustur()'un kullandigi
# PAYLASIMLI seed hattini DEGIL, KENDI ozel/izole Hat'larini olusturuyor -
# client fixture'i session-scope (bkz. conftest.py), yani DB testler arasinda
# SIFIRLANMIYOR. Paylasilan seed hattina tavan_fiyat yazmak, dosyadaki
# BASKA testleri (ayni hatti, kisitlamasiz varsayan) bozardi.


def _tavan_fiyatli_sefer_olustur(client, tavan_fiyat, koltuk_sayisi: int = 4) -> tuple[int, int]:
    op_token = _giris_yap(client, "operasyon@esturizm.test")
    op_headers = {"Authorization": f"Bearer {op_token}"}

    hat = client.post(
        "/hatlar",
        json={
            "ad": f"Tavan Fiyat Test Hattı {uuid.uuid4().hex[:6]}",
            "tavan_fiyat": tavan_fiyat,
            "duraklar": [
                {"ad": "Baslangic", "mesafe_km": 0, "sure_dk": 0},
                {"ad": "Bitis", "mesafe_km": 100, "sure_dk": 90},
            ],
        },
        headers=op_headers,
    ).json()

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

    return sefer["id"], hat["id"]


def test_tavan_fiyatin_yuzde_30_altina_bilet_kesilemez(client):
    gise_token = _giris_yap(client, "gise@esturizm.test")
    gise_headers = {"Authorization": f"Bearer {gise_token}"}
    sefer_id, hat_id = _tavan_fiyatli_sefer_olustur(client, tavan_fiyat=100)
    duraklar = _duraklari_bul(client, gise_headers, hat_id)

    kilit = client.post(f"/seferler/{sefer_id}/koltuklar/1/kilitle", headers=gise_headers).json()
    yanit = client.post(
        f"/seferler/{sefer_id}/koltuklar/1/bilet-kes",
        json={
            "kilit_id": kilit["kilit_id"],
            "binis_durak_id": duraklar[0]["id"],
            "inis_durak_id": duraklar[-1]["id"],
            "kanal": "gise",
            "yolcu_telefon": "05551234567",
            "odeme_yontemi": "nakit",
            "yolcu_ad_soyad": "Test Yolcu",
            "yolcu_tc_kimlik_no": "10000000146",
            "cinsiyet": "E",
            # tavan 100 -> taban 70.00, 69.99 bunun ALTINDA.
            "fiyat": 69.99,
        },
        headers=gise_headers,
    )
    assert yanit.status_code == 400, yanit.text
    assert "tavan fiyat" in yanit.json()["detail"].lower()


def test_tavan_fiyatin_tam_yuzde_30_altindaki_fiyatla_bilet_kesilebilir(client):
    gise_token = _giris_yap(client, "gise@esturizm.test")
    gise_headers = {"Authorization": f"Bearer {gise_token}"}
    sefer_id, hat_id = _tavan_fiyatli_sefer_olustur(client, tavan_fiyat=100)
    duraklar = _duraklari_bul(client, gise_headers, hat_id)

    kilit = client.post(f"/seferler/{sefer_id}/koltuklar/1/kilitle", headers=gise_headers).json()
    yanit = client.post(
        f"/seferler/{sefer_id}/koltuklar/1/bilet-kes",
        json={
            "kilit_id": kilit["kilit_id"],
            "binis_durak_id": duraklar[0]["id"],
            "inis_durak_id": duraklar[-1]["id"],
            "kanal": "gise",
            "yolcu_telefon": "05551234567",
            "odeme_yontemi": "nakit",
            "yolcu_ad_soyad": "Test Yolcu",
            "yolcu_tc_kimlik_no": "10000000146",
            "cinsiyet": "E",
            # tam taban (70.00) - sinirin KENDISI kabul edilmeli.
            "fiyat": 70,
        },
        headers=gise_headers,
    )
    assert yanit.status_code == 201, yanit.text
