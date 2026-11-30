"""6 Ekim 2026: sifre politikasi + sifre degistirme + token_surumu ile eski tokenin dusmesi."""

import uuid


def _giris(client, email, sifre):
    return client.post("/auth/login", data={"username": email, "password": sifre})


def _kullanici_olustur(client, sifre="test1234"):
    sahip = _giris(client, "sahip@esturizm.test", "test1234").json()["access_token"]
    basliklar = {"Authorization": f"Bearer {sahip}"}
    sube = client.post(
        "/subeler", json={"ad": f"Test Sube {uuid.uuid4().hex[:8]}"}, headers=basliklar
    ).json()
    email = f"test-{uuid.uuid4().hex[:10]}@esturizm.test"
    yanit = client.post(
        "/kullanicilar",
        json={
            "email": email,
            "sifre": sifre,
            "ad_soyad": "Sifre Testi",
            "rol": "gise",
            "sube_id": sube["id"],
        },
        headers=basliklar,
    )
    return email, yanit


def test_zayif_sifreyle_kullanici_olusturulamaz(client):
    for zayif in ("kisa1", "sadeceharfler", "12345678"):
        _, yanit = _kullanici_olustur(client, sifre=zayif)
        assert yanit.status_code == 422, (zayif, yanit.text)


def test_sifre_degistirince_eski_token_gecersiz_yeni_token_calisir(client):
    email, yanit = _kullanici_olustur(client)
    assert yanit.status_code == 201, yanit.text
    eski = _giris(client, email, "test1234").json()["access_token"]
    eski_basliklar = {"Authorization": f"Bearer {eski}"}

    degistir = client.post(
        "/auth/sifre-degistir",
        json={"mevcut_sifre": "test1234", "yeni_sifre": "yeniSifre99"},
        headers=eski_basliklar,
    )
    assert degistir.status_code == 200, degistir.text
    yeni = degistir.json()["access_token"]

    assert client.get("/auth/me", headers=eski_basliklar).status_code == 401
    assert client.get("/auth/me", headers={"Authorization": f"Bearer {yeni}"}).status_code == 200
    assert _giris(client, email, "test1234").status_code == 401
    assert _giris(client, email, "yeniSifre99").status_code == 200


def test_yanlis_mevcut_sifre_ve_zayif_yeni_sifre_reddedilir(client):
    email, _ = _kullanici_olustur(client)
    token = _giris(client, email, "test1234").json()["access_token"]
    basliklar = {"Authorization": f"Bearer {token}"}

    yanlis = client.post(
        "/auth/sifre-degistir",
        json={"mevcut_sifre": "yanlis-sifre1", "yeni_sifre": "yeniSifre99"},
        headers=basliklar,
    )
    assert yanlis.status_code == 400
    zayif = client.post(
        "/auth/sifre-degistir",
        json={"mevcut_sifre": "test1234", "yeni_sifre": "kisa"},
        headers=basliklar,
    )
    assert zayif.status_code == 422
