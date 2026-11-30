"""16 Eylul 2026 (Oasis sentezi): Rezervasyon (sureli opsiyon/tutma) modulu.
Her test kendi izole aracini + seferini olusturur (test_bilet.py'deki
_yeni_sefer_olustur ile ayni desen) - seed'deki paylasilan sefer/koltuklarla
çakismaz.

4 Ekim 2026 (Ege, "rezervasyon asamasinda TC ve cinsiyet de istenmeli"
istegi): RezervasyonOlustur.yolcu_tc_kimlik_no/cinsiyet artik ZORUNLU -
asagidaki TUM rezervasyon-olustur govdelerine bu iki alan eklendi.
RezervasyonSatisaDonustur.yolcu_ad_soyad da artik zorunlu (rezervasyondan
sessizce kopyalanmiyor, bkz. app/routers/rezervasyon.py) - satisa-donustur
govdelerine de eklendi."""

import uuid


def _giris_yap(client, email: str, sifre: str = "test1234") -> str:
    yanit = client.post("/auth/login", data={"username": email, "password": sifre})
    assert yanit.status_code == 200, yanit.text
    return yanit.json()["access_token"]


def _headers(client, email):
    return {"Authorization": f"Bearer {_giris_yap(client, email)}"}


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
        json={"hat_id": hat["id"], "kalkis_zamani": "2027-07-01T09:00:00Z", "arac_id": arac["id"]},
        headers=op_headers,
    ).json()
    return sefer["id"], hat["id"]


def _duraklari_bul(client, headers, hat_id: int) -> list[dict]:
    hatlar = client.get("/hatlar", headers=headers).json()
    hat = next(h for h in hatlar if h["id"] == hat_id)
    return hat["duraklar"]


def _koltuk_durumu(client, headers, sefer_id, koltuk_no) -> str:
    koltuklar = client.get(f"/seferler/{sefer_id}/koltuklar", headers=headers).json()
    koltuk = next(k for k in koltuklar if k["koltuk_no"] == koltuk_no)
    return koltuk["durum"]


def test_rezervasyon_olusturulunca_koltuk_rezerve_gorunur(client):
    op_headers = _headers(client, "operasyon@esturizm.test")
    sefer_id, _ = _yeni_sefer_olustur(client, op_headers)

    yanit = client.post(
        f"/seferler/{sefer_id}/koltuklar/1/rezervasyon-olustur",
        json={
            "yolcu_ad_soyad": "Ahmet Test",
            "yolcu_telefon": "05551112233",
            "yolcu_tc_kimlik_no": "10000000146",
            "cinsiyet": "E",
        },
        headers=op_headers,
    )
    assert yanit.status_code == 201, yanit.text
    rezervasyon = yanit.json()
    assert rezervasyon["durum"] == "acik"
    assert _koltuk_durumu(client, op_headers, sefer_id, 1) == "rezerve"


def test_ayni_koltuga_ikinci_acik_rezervasyon_reddedilir(client):
    op_headers = _headers(client, "operasyon@esturizm.test")
    sefer_id, _ = _yeni_sefer_olustur(client, op_headers)

    ilk = client.post(
        f"/seferler/{sefer_id}/koltuklar/1/rezervasyon-olustur",
        json={"yolcu_ad_soyad": "Ahmet", "yolcu_tc_kimlik_no": "10000000146", "cinsiyet": "E"},
        headers=op_headers,
    )
    assert ilk.status_code == 201, ilk.text

    ikinci = client.post(
        f"/seferler/{sefer_id}/koltuklar/1/rezervasyon-olustur",
        json={"yolcu_ad_soyad": "Mehmet", "yolcu_tc_kimlik_no": "10000000147", "cinsiyet": "K"},
        headers=op_headers,
    )
    assert ikinci.status_code == 409


def test_satilmis_koltuga_rezervasyon_olusturulamaz(client):
    gise_headers = _headers(client, "gise@esturizm.test")
    op_headers = _headers(client, "operasyon@esturizm.test")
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
            "yolcu_ad_soyad": "Test Yolcu",
            "yolcu_tc_kimlik_no": "10000000146",
            "cinsiyet": "E",
        },
        headers=gise_headers,
    )

    yanit = client.post(
        f"/seferler/{sefer_id}/koltuklar/1/rezervasyon-olustur",
        json={"yolcu_ad_soyad": "Ahmet", "yolcu_tc_kimlik_no": "10000000146", "cinsiyet": "E"},
        headers=op_headers,
    )
    assert yanit.status_code == 409


def test_rezerve_koltuk_normal_yoldan_kilitlenemez(client):
    op_headers = _headers(client, "operasyon@esturizm.test")
    sefer_id, _ = _yeni_sefer_olustur(client, op_headers)

    client.post(
        f"/seferler/{sefer_id}/koltuklar/1/rezervasyon-olustur",
        json={"yolcu_ad_soyad": "Ahmet", "yolcu_tc_kimlik_no": "10000000146", "cinsiyet": "E"},
        headers=op_headers,
    )

    yanit = client.post(f"/seferler/{sefer_id}/koltuklar/1/kilitle", headers=op_headers)
    assert yanit.status_code == 409
    assert "rezervasyon" in yanit.json()["detail"].lower()


def test_muhasebe_rezervasyon_olusturamaz(client):
    """Varsayilan 'Muhasebe' grubunda rezervasyon.yonet yok."""
    op_headers = _headers(client, "operasyon@esturizm.test")
    sefer_id, _ = _yeni_sefer_olustur(client, op_headers)

    muhasebe_headers = _headers(client, "muhasebe@esturizm.test")
    yanit = client.post(
        f"/seferler/{sefer_id}/koltuklar/1/rezervasyon-olustur",
        json={"yolcu_ad_soyad": "Ahmet", "yolcu_tc_kimlik_no": "10000000146", "cinsiyet": "E"},
        headers=muhasebe_headers,
    )
    assert yanit.status_code == 403


def test_gecersiz_gecerlilik_saati_reddedilir(client):
    op_headers = _headers(client, "operasyon@esturizm.test")
    sefer_id, _ = _yeni_sefer_olustur(client, op_headers)

    yanit = client.post(
        f"/seferler/{sefer_id}/koltuklar/1/rezervasyon-olustur",
        json={
            "yolcu_ad_soyad": "Ahmet",
            "yolcu_tc_kimlik_no": "10000000146",
            "cinsiyet": "E",
            "gecerlilik_saat": 0,
        },
        headers=op_headers,
    )
    assert yanit.status_code == 400


def test_rezervasyon_iptal_edilince_koltuk_tekrar_kilitlenebilir(client):
    op_headers = _headers(client, "operasyon@esturizm.test")
    sefer_id, _ = _yeni_sefer_olustur(client, op_headers)

    rezervasyon = client.post(
        f"/seferler/{sefer_id}/koltuklar/1/rezervasyon-olustur",
        json={"yolcu_ad_soyad": "Ahmet", "yolcu_tc_kimlik_no": "10000000146", "cinsiyet": "E"},
        headers=op_headers,
    ).json()

    yanit = client.post(f"/rezervasyonlar/{rezervasyon['id']}/iptal-et", headers=op_headers)
    assert yanit.status_code == 200, yanit.text
    assert yanit.json()["durum"] == "iptal_edildi"
    assert _koltuk_durumu(client, op_headers, sefer_id, 1) == "bos"

    kilit = client.post(f"/seferler/{sefer_id}/koltuklar/1/kilitle", headers=op_headers)
    assert kilit.status_code == 200, kilit.text


def test_iptal_edilmis_rezervasyon_tekrar_iptal_edilemez(client):
    op_headers = _headers(client, "operasyon@esturizm.test")
    sefer_id, _ = _yeni_sefer_olustur(client, op_headers)

    rezervasyon = client.post(
        f"/seferler/{sefer_id}/koltuklar/1/rezervasyon-olustur",
        json={"yolcu_ad_soyad": "Ahmet", "yolcu_tc_kimlik_no": "10000000146", "cinsiyet": "E"},
        headers=op_headers,
    ).json()
    client.post(f"/rezervasyonlar/{rezervasyon['id']}/iptal-et", headers=op_headers)

    yanit = client.post(f"/rezervasyonlar/{rezervasyon['id']}/iptal-et", headers=op_headers)
    assert yanit.status_code == 409


def test_rezervasyon_satisa_donusturulebilir(client):
    op_headers = _headers(client, "operasyon@esturizm.test")
    sefer_id, hat_id = _yeni_sefer_olustur(client, op_headers)
    duraklar = _duraklari_bul(client, op_headers, hat_id)

    rezervasyon = client.post(
        f"/seferler/{sefer_id}/koltuklar/1/rezervasyon-olustur",
        json={
            "yolcu_ad_soyad": "Ahmet Test",
            "yolcu_telefon": "05551112233",
            "yolcu_tc_kimlik_no": "10000000146",
            "cinsiyet": "E",
        },
        headers=op_headers,
    ).json()

    yanit = client.post(
        f"/rezervasyonlar/{rezervasyon['id']}/satisa-donustur",
        json={
            # 4 Ekim 2026: ad soyad/telefon artik ZORUNLU gonderiliyor
            # (rezervasyondan sessizce kopyalanmiyor) - bkz. modul
            # docstring'i. Burada rezervasyonla AYNI degerler gonderiliyor;
            # "duzenlenebilirlik" asagidaki ayri testte (bkz.
            # test_satisa_donustururken_rezervasyon_bilgileri_duzenlenebilir)
            # FARKLI degerlerle dogrulaniyor.
            "yolcu_ad_soyad": "Ahmet Test",
            "yolcu_telefon": "05551112233",
            "binis_durak_id": duraklar[0]["id"],
            "inis_durak_id": duraklar[-1]["id"],
            "kanal": "gise",
            "fiyat": 200,
            "odeme_yontemi": "nakit",
            "yolcu_tc_kimlik_no": "10000000146",
            "cinsiyet": "E",
        },
        headers=op_headers,
    )
    assert yanit.status_code == 200, yanit.text
    bilet = yanit.json()
    assert bilet["durum"] == "aktif"
    assert bilet["yolcu_ad_soyad"] == "Ahmet Test"
    assert bilet["yolcu_telefon"] == "05551112233"

    assert _koltuk_durumu(client, op_headers, sefer_id, 1) == "satildi"

    rezervasyonlar = client.get(
        "/rezervasyonlar", params={"sefer_id": sefer_id}, headers=op_headers
    ).json()
    guncel = next(r for r in rezervasyonlar if r["id"] == rezervasyon["id"])
    assert guncel["durum"] == "satisa_donustu"
    assert guncel["bilet_id"] == bilet["id"]


def test_satisa_donusmus_rezervasyon_tekrar_donusturulemez(client):
    op_headers = _headers(client, "operasyon@esturizm.test")
    sefer_id, hat_id = _yeni_sefer_olustur(client, op_headers)
    duraklar = _duraklari_bul(client, op_headers, hat_id)

    rezervasyon = client.post(
        f"/seferler/{sefer_id}/koltuklar/1/rezervasyon-olustur",
        json={"yolcu_ad_soyad": "Ahmet", "yolcu_tc_kimlik_no": "10000000146", "cinsiyet": "E"},
        headers=op_headers,
    ).json()
    veri = {
        "yolcu_ad_soyad": "Ahmet",
        "binis_durak_id": duraklar[0]["id"],
        "inis_durak_id": duraklar[-1]["id"],
        "kanal": "gise",
        "yolcu_telefon": "05551234567",
        "fiyat": 200,
        "odeme_yontemi": "nakit",
        "yolcu_tc_kimlik_no": "10000000146",
        "cinsiyet": "E",
    }
    ilk = client.post(
        f"/rezervasyonlar/{rezervasyon['id']}/satisa-donustur", json=veri, headers=op_headers
    )
    assert ilk.status_code == 200, ilk.text

    ikinci = client.post(
        f"/rezervasyonlar/{rezervasyon['id']}/satisa-donustur", json=veri, headers=op_headers
    )
    assert ikinci.status_code == 409


def test_satisa_donustururken_rezervasyon_bilgileri_duzenlenebilir(client):
    """4 Ekim 2026 (Ege istegi): satisa donustur formu rezervasyonun
    ad soyad/telefon/TC/cinsiyet degerleriyle ONCEDEN DOLU aciliyor ama gise
    bunlari duzenleyebiliyor (bkz. SeferOperasyonMerkezi.jsx::
    satisaDonusturFormunuAc + schemas.py::RezervasyonSatisaDonustur
    docstring'i). Bu test, satisa-donustur'e rezervasyondakinden FARKLI
    degerler gonderildiginde biletin rezervasyona DEGIL, gonderilen
    (duzenlenmis) degerlere sahip oldugunu dogrular."""
    op_headers = _headers(client, "operasyon@esturizm.test")
    sefer_id, hat_id = _yeni_sefer_olustur(client, op_headers)
    duraklar = _duraklari_bul(client, op_headers, hat_id)

    rezervasyon = client.post(
        f"/seferler/{sefer_id}/koltuklar/1/rezervasyon-olustur",
        json={
            "yolcu_ad_soyad": "Eski Isim",
            "yolcu_telefon": "05550000000",
            "yolcu_tc_kimlik_no": "10000000146",
            "cinsiyet": "E",
        },
        headers=op_headers,
    ).json()

    yanit = client.post(
        f"/rezervasyonlar/{rezervasyon['id']}/satisa-donustur",
        json={
            "yolcu_ad_soyad": "Duzeltilmis Isim",
            "yolcu_telefon": "05559998877",
            "binis_durak_id": duraklar[0]["id"],
            "inis_durak_id": duraklar[-1]["id"],
            "kanal": "gise",
            "fiyat": 200,
            "odeme_yontemi": "nakit",
            "yolcu_tc_kimlik_no": "10000000147",
            "cinsiyet": "K",
        },
        headers=op_headers,
    )
    assert yanit.status_code == 200, yanit.text
    bilet = yanit.json()
    assert bilet["yolcu_ad_soyad"] == "Duzeltilmis Isim"
    assert bilet["yolcu_telefon"] == "05559998877"
    assert bilet["yolcu_tc_kimlik_no"] == "10000000147"
    assert bilet["cinsiyet"] == "K"


# 4 Ekim 2026 (Ege, "tavan fiyat / %30 taban fiyat" istegi - derin arastirma
# sonrasi karar, bkz. app/fiyat_kontrol.py modul docstring'i): bilet_kes ile
# AYNI kontrol, rezervasyonu satisa donusturme yolu icin. BILINCLI TASARIM:
# PAYLASIMLI seed hattini DEGIL, kendi izole Hat'ini olusturuyor (client
# fixture session-scope, bkz. conftest.py / test_bilet.py'deki ayni not) -
# boylece dosyadaki diger testleri etkilemiyor.


def _tavan_fiyatli_sefer_olustur(
    client, op_headers, tavan_fiyat, koltuk_sayisi: int = 4
) -> tuple[int, int]:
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
        json={"hat_id": hat["id"], "kalkis_zamani": "2027-07-01T09:00:00Z", "arac_id": arac["id"]},
        headers=op_headers,
    ).json()
    return sefer["id"], hat["id"]


def test_satisa_donustururken_tavan_fiyatin_yuzde_30_altina_inilemez(client):
    op_headers = _headers(client, "operasyon@esturizm.test")
    sefer_id, hat_id = _tavan_fiyatli_sefer_olustur(client, op_headers, tavan_fiyat=100)
    duraklar = _duraklari_bul(client, op_headers, hat_id)

    rezervasyon = client.post(
        f"/seferler/{sefer_id}/koltuklar/1/rezervasyon-olustur",
        json={
            "yolcu_ad_soyad": "Ahmet Test",
            "yolcu_telefon": "05551112233",
            "yolcu_tc_kimlik_no": "10000000146",
            "cinsiyet": "E",
        },
        headers=op_headers,
    ).json()

    yanit = client.post(
        f"/rezervasyonlar/{rezervasyon['id']}/satisa-donustur",
        json={
            "yolcu_ad_soyad": "Ahmet Test",
            "yolcu_telefon": "05551112233",
            "binis_durak_id": duraklar[0]["id"],
            "inis_durak_id": duraklar[-1]["id"],
            "kanal": "gise",
            "odeme_yontemi": "nakit",
            "yolcu_tc_kimlik_no": "10000000146",
            "cinsiyet": "E",
            # tavan 100 -> taban 70.00, 69.99 bunun ALTINDA.
            "fiyat": 69.99,
        },
        headers=op_headers,
    )
    assert yanit.status_code == 400, yanit.text
    assert "tavan fiyat" in yanit.json()["detail"].lower()


def test_satisa_donustururken_tam_taban_fiyatla_satis_yapilabilir(client):
    op_headers = _headers(client, "operasyon@esturizm.test")
    sefer_id, hat_id = _tavan_fiyatli_sefer_olustur(client, op_headers, tavan_fiyat=100)
    duraklar = _duraklari_bul(client, op_headers, hat_id)

    rezervasyon = client.post(
        f"/seferler/{sefer_id}/koltuklar/1/rezervasyon-olustur",
        json={
            "yolcu_ad_soyad": "Ahmet Test",
            "yolcu_telefon": "05551112233",
            "yolcu_tc_kimlik_no": "10000000146",
            "cinsiyet": "E",
        },
        headers=op_headers,
    ).json()

    yanit = client.post(
        f"/rezervasyonlar/{rezervasyon['id']}/satisa-donustur",
        json={
            "yolcu_ad_soyad": "Ahmet Test",
            "yolcu_telefon": "05551112233",
            "binis_durak_id": duraklar[0]["id"],
            "inis_durak_id": duraklar[-1]["id"],
            "kanal": "gise",
            "odeme_yontemi": "nakit",
            "yolcu_tc_kimlik_no": "10000000146",
            "cinsiyet": "E",
            "fiyat": 70,
        },
        headers=op_headers,
    )
    assert yanit.status_code == 200, yanit.text
