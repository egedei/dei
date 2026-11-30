"""16 Eylul 2026 (Oasis+obus sentezi): Abonelik modulu (obus'teki "Yeni
Abonelik Tanimla" ile ayni aile). Yazma yetki_gerekli(ABONE_YONET), okuma
yetki_gerekli(ABONE_GORUNTULE) - gise/operasyon/sahip hepsi bu yetkilere
sahip (seed.py), muhasebe sadece goruntuleme."""

import uuid


def _giris_yap(client, email: str, sifre: str = "test1234") -> str:
    yanit = client.post("/auth/login", data={"username": email, "password": sifre})
    assert yanit.status_code == 200, yanit.text
    return yanit.json()["access_token"]


def _headers(client, email):
    return {"Authorization": f"Bearer {_giris_yap(client, email)}"}


def _benzersiz_ad() -> str:
    return f"Test Abone {uuid.uuid4().hex[:8]}"


def test_abone_eklenebiliyor_ve_abone_no_uretiliyor(client):
    ad = _benzersiz_ad()
    yanit = client.post(
        "/aboneler",
        json={"ad_soyad": ad, "telefon": "05551112233"},
        headers=_headers(client, "gise@esturizm.test"),
    )
    assert yanit.status_code == 201, yanit.text
    abone = yanit.json()
    assert abone["ad_soyad"] == ad
    assert abone["durum"] == "aktif"
    assert abone["kaynak"] == "elle"
    assert abone["abone_no"].startswith("ABN-")


def test_muhasebe_abone_ekleyemez(client):
    yanit = client.post(
        "/aboneler",
        json={"ad_soyad": _benzersiz_ad()},
        headers=_headers(client, "muhasebe@esturizm.test"),
    )
    assert yanit.status_code == 403, yanit.text


def test_muhasebe_aboneleri_goruntuleyebilir(client):
    yanit = client.get("/aboneler", headers=_headers(client, "muhasebe@esturizm.test"))
    assert yanit.status_code == 200, yanit.text


def test_abone_aramayla_bulunabiliyor(client):
    ad = _benzersiz_ad()
    headers = _headers(client, "gise@esturizm.test")
    olusturulan = client.post(
        "/aboneler", json={"ad_soyad": ad, "telefon": "05559998877"}, headers=headers
    ).json()

    yanit = client.get(f"/aboneler?arama={ad}", headers=headers)
    assert yanit.status_code == 200, yanit.text
    sonuclar = yanit.json()
    assert any(a["id"] == olusturulan["id"] for a in sonuclar)


def test_abone_durumu_pasife_alinabiliyor(client):
    headers = _headers(client, "gise@esturizm.test")
    abone = client.post("/aboneler", json={"ad_soyad": _benzersiz_ad()}, headers=headers).json()

    yanit = client.patch(f"/aboneler/{abone['id']}", json={"durum": "pasif"}, headers=headers)
    assert yanit.status_code == 200, yanit.text
    assert yanit.json()["durum"] == "pasif"


def test_gecersiz_durum_reddediliyor(client):
    headers = _headers(client, "gise@esturizm.test")
    abone = client.post("/aboneler", json={"ad_soyad": _benzersiz_ad()}, headers=headers).json()

    yanit = client.patch(f"/aboneler/{abone['id']}", json={"durum": "gecersiz"}, headers=headers)
    assert yanit.status_code == 400, yanit.text


def test_olmayan_abone_404(client):
    yanit = client.get("/aboneler/999999", headers=_headers(client, "gise@esturizm.test"))
    assert yanit.status_code == 404, yanit.text
