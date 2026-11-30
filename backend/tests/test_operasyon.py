"""Bu testler backend/seed.py'nin olusturdugu ornek arac/personel/sefer verisine
ihtiyac duyar - Faz 1, Hafta 7: filo, personel, sefer ve atama.
Faz 1, Hafta 8: koltuk haritasi (arac olusturulunca otomatik uretim + sefere gore
koltuk haritasi goruntuleme) testleri de burada."""

import uuid


def _giris_yap(client, email: str, sifre: str = "test1234") -> str:
    yanit = client.post("/auth/login", data={"username": email, "password": sifre})
    assert yanit.status_code == 200, yanit.text
    return yanit.json()["access_token"]


def test_operasyon_arac_ekleyebilir(client):
    token = _giris_yap(client, "operasyon@esturizm.test")
    yanit = client.post(
        "/araclar",
        json={"plaka": "06 XYZ 99", "koltuk_duzeni": "2+2", "koltuk_sayisi": 45},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert yanit.status_code == 201, yanit.text
    assert yanit.json()["plaka"] == "06 XYZ 99"


def test_gise_arac_ekleyemez(client):
    token = _giris_yap(client, "gise@esturizm.test")
    yanit = client.post(
        "/araclar",
        json={"plaka": "06 YASAK 06", "koltuk_duzeni": "2+1", "koltuk_sayisi": 36},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert yanit.status_code == 403


def test_seed_seferi_atamalariyla_listeleniyor(client):
    token = _giris_yap(client, "gise@esturizm.test")
    yanit = client.get("/seferler", headers={"Authorization": f"Bearer {token}"})
    assert yanit.status_code == 200

    seferler = yanit.json()
    assert len(seferler) >= 1
    sefer = seferler[0]
    assert sefer["arac_id"] is not None
    assert sefer["sofor_id"] is not None
    assert sefer["muavin_id"] is not None


def test_operasyon_yeni_sefer_olusturup_atama_yapabilir(client):
    token = _giris_yap(client, "operasyon@esturizm.test")
    headers = {"Authorization": f"Bearer {token}"}

    hat = client.get("/hatlar", headers=headers).json()[0]
    araclar = client.get("/araclar", headers=headers).json()

    yanit = client.post(
        "/seferler",
        json={"hat_id": hat["id"], "kalkis_zamani": "2027-01-15T08:00:00Z"},
        headers=headers,
    )
    assert yanit.status_code == 201, yanit.text
    sefer = yanit.json()
    assert sefer["arac_id"] is None

    yanit = client.patch(
        f"/seferler/{sefer['id']}/atama",
        json={"arac_id": araclar[0]["id"]},
        headers=headers,
    )
    assert yanit.status_code == 200, yanit.text
    assert yanit.json()["arac_id"] == araclar[0]["id"]


def test_arac_eklenince_koltuk_haritasi_otomatik_olusuyor(client):
    token = _giris_yap(client, "operasyon@esturizm.test")
    headers = {"Authorization": f"Bearer {token}"}

    yanit = client.post(
        "/araclar",
        json={"plaka": "06 KOLTUK 01", "koltuk_duzeni": "2+1", "koltuk_sayisi": 15},
        headers=headers,
    )
    assert yanit.status_code == 201, yanit.text
    arac = yanit.json()

    hat = client.get("/hatlar", headers=headers).json()[0]
    sefer_yanit = client.post(
        "/seferler",
        json={
            "hat_id": hat["id"],
            "kalkis_zamani": "2027-02-01T09:00:00Z",
            "arac_id": arac["id"],
        },
        headers=headers,
    )
    assert sefer_yanit.status_code == 201, sefer_yanit.text
    sefer_id = sefer_yanit.json()["id"]

    yanit = client.get(f"/seferler/{sefer_id}/koltuklar", headers=headers)
    assert yanit.status_code == 200, yanit.text
    koltuklar = yanit.json()

    assert len(koltuklar) == 15
    assert all(k["durum"] == "bos" for k in koltuklar)
    # 2+1 duzeninde ilk satir: 2 sol (blok_pozisyon 1,2) + 1 sag (blok_pozisyon 1)
    ilk_satir = [k for k in koltuklar if k["sira"] == 1]
    assert len(ilk_satir) == 3
    assert sorted((k["blok"], k["blok_pozisyon"]) for k in ilk_satir) == [
        ("sag", 1),
        ("sol", 1),
        ("sol", 2),
    ]
    # koltuk_no'lar 1'den koltuk_sayisi'na kadar, tekrarsiz ve sirali gelmeli
    assert [k["koltuk_no"] for k in koltuklar] == list(range(1, 16))


def test_araca_atanmamis_sefer_icin_koltuk_haritasi_400_doner(client):
    token = _giris_yap(client, "operasyon@esturizm.test")
    headers = {"Authorization": f"Bearer {token}"}

    hat = client.get("/hatlar", headers=headers).json()[0]
    sefer_yanit = client.post(
        "/seferler",
        json={"hat_id": hat["id"], "kalkis_zamani": "2027-02-02T09:00:00Z"},
        headers=headers,
    )
    assert sefer_yanit.status_code == 201, sefer_yanit.text
    sefer_id = sefer_yanit.json()["id"]

    yanit = client.get(f"/seferler/{sefer_id}/koltuklar", headers=headers)
    assert yanit.status_code == 400


def test_seed_seferinin_koltuk_haritasi_gorulebiliyor(client):
    token = _giris_yap(client, "gise@esturizm.test")
    headers = {"Authorization": f"Bearer {token}"}

    seferler = client.get("/seferler", headers=headers).json()
    atanmis_sefer = next(s for s in seferler if s["arac_id"] is not None)

    yanit = client.get(f"/seferler/{atanmis_sefer['id']}/koltuklar", headers=headers)
    assert yanit.status_code == 200, yanit.text
    koltuklar = yanit.json()
    assert len(koltuklar) == 36  # seed'deki 06 TEST 06 araci 2+1, 36 koltuk


def test_operasyon_personel_ekleyebilir_ve_listeleyebilir(client):
    """15 Eylul 2026 duzeltmesi: bu test eskiden sabit "Test Sofor" adiyla
    personel olusturuyordu - POST /personel'de bir tekillik kontrolu
    olmadigindan, testi her calistirmak (her pytest kosumu) veritabaninda
    kalici, hicbir zaman temizlenmeyen yeni bir "Test Sofor" kaydi
    biriktiriyordu. Haftalar icinde 11 kopya birikti ve bu, seed.py'nin KENDI
    "Test Sofor" adiyla tek bir kayit arayan idempotentlik kontrolunu
    (scalar_one_or_none) MultipleResultsFound hatasiyla patlatti - gercek,
    pre-existing bir hataydi (bkz. backend/seed.py'deki ilgili yorum).
    Duzeltme: her kosumda tekil bir isim (uuid) kullan, seed'in "Test Sofor"/
    "Test Muavin" literal isimleriyle ASLA carpismasin."""
    token = _giris_yap(client, "operasyon@esturizm.test")
    headers = {"Authorization": f"Bearer {token}"}
    ad_soyad = f"Test Sofor {uuid.uuid4().hex[:6]}"

    yanit = client.post(
        "/personel",
        json={
            "ad_soyad": ad_soyad,
            "telefon": "05551112233",
            "gorev": "sofor",
            "tc_kimlik_no": "10000000146",
            "cinsiyet": "E",
            "belge_gecerlilik_tarihi": "2030-01-01T00:00:00Z",
            "dogum_tarihi": "1985-01-01",
        },
        headers=headers,
    )
    assert yanit.status_code == 201, yanit.text
    assert yanit.json()["gorev"] == "sofor"

    personel = client.get("/personel", headers=headers).json()
    assert any(p["ad_soyad"] == ad_soyad for p in personel)


def test_gecersiz_gorev_ile_personel_eklenemez(client):
    token = _giris_yap(client, "operasyon@esturizm.test")
    headers = {"Authorization": f"Bearer {token}"}

    yanit = client.post(
        "/personel",
        json={
            "ad_soyad": "Belirsiz Kisi",
            "telefon": "05550000000",
            "gorev": "asci",
            "tc_kimlik_no": "10000000146",
            "cinsiyet": "E",
            "belge_gecerlilik_tarihi": "2030-01-01T00:00:00Z",
            "dogum_tarihi": "1985-01-01",
        },
        headers=headers,
    )
    assert yanit.status_code == 400


def test_sefere_sofor_ve_muavin_atanabilir(client):
    """Hafta 12: atama ekranının dayandığı uç - şoför/muavin ataması Hafta 7'den beri
    backend'de var (API üzerinden doğrulanmıştı), burada gerçek bir personel
    oluşturup uçtan uca (sefer + personel) doğruluyoruz."""
    token = _giris_yap(client, "operasyon@esturizm.test")
    headers = {"Authorization": f"Bearer {token}"}

    sofor = client.post(
        "/personel",
        json={
            "ad_soyad": "Atama Soforu",
            "telefon": "05551110000",
            "gorev": "sofor",
            "tc_kimlik_no": "10000000146",
            "cinsiyet": "E",
            "belge_gecerlilik_tarihi": "2030-01-01T00:00:00Z",
            "dogum_tarihi": "1985-01-01",
        },
        headers=headers,
    ).json()
    muavin = client.post(
        "/personel",
        json={
            "ad_soyad": "Atama Muavini",
            "telefon": "05552220000",
            "gorev": "muavin",
            "tc_kimlik_no": "20000000146",
            "cinsiyet": "K",
            "belge_gecerlilik_tarihi": "2030-01-01T00:00:00Z",
            "dogum_tarihi": "1985-01-01",
        },
        headers=headers,
    ).json()

    hat = client.get("/hatlar", headers=headers).json()[0]
    sefer = client.post(
        "/seferler",
        json={"hat_id": hat["id"], "kalkis_zamani": "2027-03-01T10:00:00Z"},
        headers=headers,
    ).json()

    yanit = client.patch(
        f"/seferler/{sefer['id']}/atama",
        json={"sofor_id": sofor["id"], "muavin_id": muavin["id"]},
        headers=headers,
    )
    assert yanit.status_code == 200, yanit.text
    guncel_sefer = yanit.json()
    assert guncel_sefer["sofor_id"] == sofor["id"]
    assert guncel_sefer["muavin_id"] == muavin["id"]


def test_operasyon_arac_guncelleyebilir(client):
    token = _giris_yap(client, "operasyon@esturizm.test")
    headers = {"Authorization": f"Bearer {token}"}

    arac = client.post(
        "/araclar",
        json={"plaka": "06 GUNCEL 01", "koltuk_duzeni": "2+1", "koltuk_sayisi": 10},
        headers=headers,
    ).json()

    yanit = client.patch(
        f"/araclar/{arac['id']}",
        json={"plaka": "06 GUNCEL 02", "bakim_notlari": "15 Kasim'da fren balatasi degisti"},
        headers=headers,
    )
    assert yanit.status_code == 200, yanit.text
    guncel = yanit.json()
    assert guncel["plaka"] == "06 GUNCEL 02"
    assert guncel["bakim_notlari"] == "15 Kasim'da fren balatasi degisti"
    # koltuk duzeni/sayisi degismemis olmali - bu uctan kasitli olarak degistirilemiyor
    assert guncel["koltuk_duzeni"] == "2+1"
    assert guncel["koltuk_sayisi"] == 10


def test_gise_arac_guncelleyemez(client):
    op_token = _giris_yap(client, "operasyon@esturizm.test")
    op_headers = {"Authorization": f"Bearer {op_token}"}
    arac = client.post(
        "/araclar",
        json={"plaka": "06 YASAK GUNCEL", "koltuk_duzeni": "2+1", "koltuk_sayisi": 10},
        headers=op_headers,
    ).json()

    token = _giris_yap(client, "gise@esturizm.test")
    headers = {"Authorization": f"Bearer {token}"}
    yanit = client.patch(
        f"/araclar/{arac['id']}",
        json={"bakim_notlari": "bu yaziyi yazamamali"},
        headers=headers,
    )
    assert yanit.status_code == 403


def test_olmayan_arac_guncellenemez(client):
    token = _giris_yap(client, "operasyon@esturizm.test")
    headers = {"Authorization": f"Bearer {token}"}

    yanit = client.patch(
        "/araclar/999999",
        json={"bakim_notlari": "onemli degil"},
        headers=headers,
    )
    assert yanit.status_code == 404


# 4 Ekim 2026 (Ege, "tavan fiyat / %30 taban fiyat" istegi - derin arastirma
# sonrasi karar, bkz. app/fiyat_kontrol.py modul docstring'i): Ege'nin
# orijinal isteginin "ne seferler kısmından" ayagi - PATCH /seferler/{id}/
# taban-fiyat da ayni %30 taban kuralina tabi. Kendi izole Hat'ini
# olusturuyor (bkz. test_bilet.py'deki ayni not - client fixture
# session-scope, paylasimli seed hattini etkilememek icin).


def test_sefer_taban_fiyati_tavanin_yuzde_30_altina_dusurulemez(client):
    token = _giris_yap(client, "operasyon@esturizm.test")
    headers = {"Authorization": f"Bearer {token}"}

    hat = client.post(
        "/hatlar",
        json={
            "ad": f"Tavan Fiyat Test Hattı {uuid.uuid4().hex[:6]}",
            "tavan_fiyat": 100,
            "duraklar": [
                {"ad": "Baslangic", "mesafe_km": 0, "sure_dk": 0},
                {"ad": "Bitis", "mesafe_km": 100, "sure_dk": 90},
            ],
        },
        headers=headers,
    ).json()
    sefer = client.post(
        "/seferler",
        json={"hat_id": hat["id"], "kalkis_zamani": "2027-01-20T08:00:00Z"},
        headers=headers,
    ).json()

    # tavan 100 -> taban 70.00, 69.99 bunun ALTINDA.
    yanit = client.patch(
        f"/seferler/{sefer['id']}/taban-fiyat", json={"taban_fiyat": 69.99}, headers=headers
    )
    assert yanit.status_code == 400, yanit.text
    assert "tavan fiyat" in yanit.json()["detail"].lower()

    # tam taban (70.00) kabul edilmeli.
    yanit = client.patch(
        f"/seferler/{sefer['id']}/taban-fiyat", json={"taban_fiyat": 70}, headers=headers
    )
    assert yanit.status_code == 200, yanit.text
    assert yanit.json()["taban_fiyat"] == 70

    # None (temizleme) her zaman serbest - kisitlama sadece DOLU deger
    # gonderildiginde devreye giriyor.
    yanit = client.patch(
        f"/seferler/{sefer['id']}/taban-fiyat", json={"taban_fiyat": None}, headers=headers
    )
    assert yanit.status_code == 200, yanit.text
    assert yanit.json()["taban_fiyat"] is None
