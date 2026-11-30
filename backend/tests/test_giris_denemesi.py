"""16 Eylul 2026 (Oasis sentezi): Giris Denemeleri audit log. Her /auth/login
cagrisi (bu test dosyasi disindaki testler dahil - client fixture'i TUM
test dosyalari arasinda paylasiliyor) burada bir satir birakir, o yuzden
testler TOPLAM sayi yerine "belirli/benzersiz bir email icin en az bir
uygun kayit var mi" seklinde dogruluyor - paylasilan/persistan test DB'sinde
guvenilir kalsin diye."""

import uuid


def _giris_yap(client, email: str, sifre: str = "test1234") -> str:
    yanit = client.post("/auth/login", data={"username": email, "password": sifre})
    assert yanit.status_code == 200, yanit.text
    return yanit.json()["access_token"]


def _headers(client, email):
    return {"Authorization": f"Bearer {_giris_yap(client, email)}"}


def _benzersiz_email() -> str:
    return f"test-{uuid.uuid4().hex[:10]}@esturizm.test"


def _yeni_sube_olustur(client, sahip_headers) -> int:
    """4 Ekim 2026 (Ege, "Kullanici Ekle - sube zorunlu olsun" istegi):
    KullaniciOlustur.sube_id artik zorunlu - bu dosyadaki kullanici
    olusturma cagrilari icin kendi atilabilir subesini olusturuyor."""
    yanit = client.post(
        "/subeler",
        json={"ad": f"Test Sube {uuid.uuid4().hex[:8]}"},
        headers=sahip_headers,
    )
    assert yanit.status_code == 201, yanit.text
    return yanit.json()["id"]


def test_gise_giris_denemelerini_goremiyor(client):
    yanit = client.get("/auth/giris-denemeleri", headers=_headers(client, "gise@esturizm.test"))
    assert yanit.status_code == 403, yanit.text


def test_hatali_sifre_denemesi_kaydediliyor(client):
    sahip_headers = _headers(client, "sahip@esturizm.test")

    yanlis = client.post(
        "/auth/login",
        data={"username": "gise@esturizm.test", "password": "kesinlikle-yanlis-bir-sifre"},
    )
    assert yanlis.status_code == 401, yanlis.text

    denemeler = client.get("/auth/giris-denemeleri", headers=sahip_headers).json()
    assert any(
        d["denenen_email"] == "gise@esturizm.test" and d["olay_tipi"] == "hatali_sifre"
        for d in denemeler
    )


def test_basarili_giris_denemesi_kaydediliyor_ve_kullanici_idsi_dolu(client):
    sahip_headers = _headers(client, "sahip@esturizm.test")
    # Yeni bir kullanici olusturup ONUNLA giris yapiyoruz - boylece "basarili"
    # olay_tipi'ni, benzersiz bir email ile net bir sekilde dogrulayabiliyoruz.
    email = _benzersiz_email()
    sube_id = _yeni_sube_olustur(client, sahip_headers)
    yeni = client.post(
        "/kullanicilar",
        json={
            "email": email,
            "sifre": "test1234",
            "ad_soyad": "X",
            "rol": "gise",
            "sube_id": sube_id,
        },
        headers=sahip_headers,
    ).json()

    _giris_yap(client, email)

    denemeler = client.get("/auth/giris-denemeleri", headers=sahip_headers).json()
    eslesen = [d for d in denemeler if d["denenen_email"] == email and d["olay_tipi"] == "basarili"]
    assert len(eslesen) == 1
    assert eslesen[0]["user_id"] == yeni["id"]
    assert eslesen[0]["basarili_mi"] is True


def test_pasif_hesap_denemesi_kaydediliyor(client):
    sahip_headers = _headers(client, "sahip@esturizm.test")
    email = _benzersiz_email()
    sube_id = _yeni_sube_olustur(client, sahip_headers)
    yeni = client.post(
        "/kullanicilar",
        json={
            "email": email,
            "sifre": "test1234",
            "ad_soyad": "X",
            "rol": "gise",
            "sube_id": sube_id,
        },
        headers=sahip_headers,
    ).json()
    client.post(f"/kullanicilar/{yeni['id']}/oturum-sonlandir", headers=sahip_headers)

    pasif_deneme = client.post("/auth/login", data={"username": email, "password": "test1234"})
    assert pasif_deneme.status_code == 403, pasif_deneme.text

    denemeler = client.get("/auth/giris-denemeleri", headers=sahip_headers).json()
    assert any(d["denenen_email"] == email and d["olay_tipi"] == "hesap_pasif" for d in denemeler)
