"""16 Eylul 2026 (Oasis sentezi): Kullanici Yonetimi - olusturma/listeleme/
guncelleme/oturum sonlandirma. Hepsi rol_gerekli("sahip") (bkz.
app/routers/kullanici.py docstring'i - yetki.py ile ayni "kaynak ekran"
gerekcesi). Her test KENDI ATILABILIR kullanicisini olusturur - seed'deki
paylasilan 4 test kullanicisina (gise/operasyon/muhasebe/sahip@esturizm.test)
ASLA dokunulmaz, aksi halde diger butun testler bozulur."""

import uuid


def _giris_yap(client, email: str, sifre: str = "test1234") -> str:
    yanit = client.post("/auth/login", data={"username": email, "password": sifre})
    assert yanit.status_code == 200, yanit.text
    return yanit.json()["access_token"]


def _headers(client, email):
    return {"Authorization": f"Bearer {_giris_yap(client, email)}"}


def _benzersiz_email() -> str:
    return f"test-{uuid.uuid4().hex[:10]}@esturizm.test"


def _benzersiz(on_ek: str) -> str:
    return f"{on_ek} {uuid.uuid4().hex[:8]}"


def _yeni_sube_olustur(client, sahip_headers) -> int:
    """4 Ekim 2026 (Ege, "Kullanici Ekle - sube zorunlu olsun" istegi):
    KullaniciOlustur.sube_id artik ZORUNLU - bu dosyadaki butun kullanici
    olusturma testleri artik KENDI ATILABILIR subesini bu yardimciyla
    onceden olusturuyor (test_bilet.py'deki _tavan_fiyatli_sefer_olustur ile
    AYNI izolasyon felsefesi - paylasilan/seed verisine dokunmuyoruz)."""
    yanit = client.post("/subeler", json={"ad": _benzersiz("Test Sube")}, headers=sahip_headers)
    assert yanit.status_code == 201, yanit.text
    return yanit.json()["id"]


def _yeni_kullanici_olustur(client, sahip_headers, rol="gise") -> dict:
    email = _benzersiz_email()
    sube_id = _yeni_sube_olustur(client, sahip_headers)
    yanit = client.post(
        "/kullanicilar",
        json={
            "email": email,
            "sifre": "test1234",
            "ad_soyad": "Atilabilir Test",
            "rol": rol,
            "sube_id": sube_id,
        },
        headers=sahip_headers,
    )
    assert yanit.status_code == 201, yanit.text
    return yanit.json()


def test_gise_kullanici_olusturamaz(client):
    sahip_headers = _headers(client, "sahip@esturizm.test")
    sube_id = _yeni_sube_olustur(client, sahip_headers)
    yanit = client.post(
        "/kullanicilar",
        json={
            "email": _benzersiz_email(),
            "sifre": "test1234",
            "ad_soyad": "X",
            "rol": "gise",
            "sube_id": sube_id,
        },
        headers=_headers(client, "gise@esturizm.test"),
    )
    assert yanit.status_code == 403, yanit.text


def test_sahip_kullanici_olusturabiliyor_ve_giris_yapabiliyor(client):
    sahip_headers = _headers(client, "sahip@esturizm.test")
    yeni = _yeni_kullanici_olustur(client, sahip_headers)
    assert yeni["aktif_mi"] is True

    # Az once olusturulan kullanici gercekten giris yapabiliyor mu?
    _headers(client, yeni["email"])  # basarisiz olursa asserti icinde patlar


def test_ayni_email_ile_ikinci_kullanici_reddedilir(client):
    sahip_headers = _headers(client, "sahip@esturizm.test")
    sube_id = _yeni_sube_olustur(client, sahip_headers)
    email = _benzersiz_email()
    ilk = client.post(
        "/kullanicilar",
        json={
            "email": email,
            "sifre": "test1234",
            "ad_soyad": "X",
            "rol": "gise",
            "sube_id": sube_id,
        },
        headers=sahip_headers,
    )
    assert ilk.status_code == 201, ilk.text

    ikinci = client.post(
        "/kullanicilar",
        json={
            "email": email,
            "sifre": "test1234",
            "ad_soyad": "Y",
            "rol": "gise",
            "sube_id": sube_id,
        },
        headers=sahip_headers,
    )
    assert ikinci.status_code == 409, ikinci.text


def test_gecersiz_rol_reddedilir(client):
    sahip_headers = _headers(client, "sahip@esturizm.test")
    sube_id = _yeni_sube_olustur(client, sahip_headers)
    yanit = client.post(
        "/kullanicilar",
        json={
            "email": _benzersiz_email(),
            "sifre": "test1234",
            "ad_soyad": "X",
            "rol": "gecersiz",
            "sube_id": sube_id,
        },
        headers=sahip_headers,
    )
    assert yanit.status_code == 400, yanit.text


def test_sahip_kullanicilari_listeleyebiliyor(client):
    yanit = client.get("/kullanicilar", headers=_headers(client, "sahip@esturizm.test"))
    assert yanit.status_code == 200, yanit.text
    assert any(k["email"] == "gise@esturizm.test" for k in yanit.json())


def test_gise_kullanicilari_listeleyemez(client):
    yanit = client.get("/kullanicilar", headers=_headers(client, "gise@esturizm.test"))
    assert yanit.status_code == 403, yanit.text


def test_kullanici_rolu_guncellenebiliyor(client):
    sahip_headers = _headers(client, "sahip@esturizm.test")
    yeni = _yeni_kullanici_olustur(client, sahip_headers, rol="gise")

    yanit = client.patch(
        f"/kullanicilar/{yeni['id']}", json={"rol": "operasyon"}, headers=sahip_headers
    )
    assert yanit.status_code == 200, yanit.text
    assert yanit.json()["rol"] == "operasyon"


def test_oturum_sonlandirilan_kullanici_artik_giris_yapamiyor(client):
    sahip_headers = _headers(client, "sahip@esturizm.test")
    yeni = _yeni_kullanici_olustur(client, sahip_headers)

    # Once basarili bir giris yapabildigini dogrula.
    token = _giris_yap(client, yeni["email"])
    assert token

    yanit = client.post(f"/kullanicilar/{yeni['id']}/oturum-sonlandir", headers=sahip_headers)
    assert yanit.status_code == 200, yanit.text
    assert yanit.json()["aktif_mi"] is False

    tekrar_giris = client.post(
        "/auth/login", data={"username": yeni["email"], "password": "test1234"}
    )
    assert tekrar_giris.status_code == 403, tekrar_giris.text

    # aktif_mi=True ile geri acilabiliyor mu?
    geri_ac = client.patch(
        f"/kullanicilar/{yeni['id']}", json={"aktif_mi": True}, headers=sahip_headers
    )
    assert geri_ac.status_code == 200, geri_ac.text
    assert geri_ac.json()["aktif_mi"] is True


def test_sahip_kendi_oturumunu_bu_uctan_sonlandiramaz(client):
    sahip_id = client.get("/auth/me", headers=_headers(client, "sahip@esturizm.test")).json()["id"]
    yanit = client.post(
        f"/kullanicilar/{sahip_id}/oturum-sonlandir",
        headers=_headers(client, "sahip@esturizm.test"),
    )
    assert yanit.status_code == 400, yanit.text


def test_olmayan_kullanici_404(client):
    yanit = client.get("/kullanicilar/999999", headers=_headers(client, "sahip@esturizm.test"))
    assert yanit.status_code == 404, yanit.text
