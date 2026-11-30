"""Faz 2, Hafta 15: basit musteri defteri (CRM). Yazma sadece sahip/gise, okuma
tum authenticated rollere acik."""

import uuid


def _giris_yap(client, email: str, sifre: str = "test1234") -> str:
    yanit = client.post("/auth/login", data={"username": email, "password": sifre})
    assert yanit.status_code == 200, yanit.text
    return yanit.json()["access_token"]


def _gise_headers(client):
    token = _giris_yap(client, "gise@esturizm.test")
    return {"Authorization": f"Bearer {token}"}


def _benzersiz_ad() -> str:
    return f"Test Musteri {uuid.uuid4().hex[:8]}"


def test_musteri_eklenebiliyor(client):
    ad = _benzersiz_ad()
    yanit = client.post(
        "/musteriler",
        json={"ad_soyad": ad, "telefon": "05551234567"},
        headers=_gise_headers(client),
    )
    assert yanit.status_code == 201, yanit.text
    musteri = yanit.json()
    assert musteri["ad_soyad"] == ad
    assert musteri["telefon"] == "05551234567"
    assert musteri["email"] is None


def test_sadece_ad_soyad_ile_musteri_eklenebiliyor(client):
    ad = _benzersiz_ad()
    yanit = client.post("/musteriler", json={"ad_soyad": ad}, headers=_gise_headers(client))
    assert yanit.status_code == 201, yanit.text


def test_operasyon_musteri_ekleyemez(client):
    token = _giris_yap(client, "operasyon@esturizm.test")
    headers = {"Authorization": f"Bearer {token}"}
    yanit = client.post("/musteriler", json={"ad_soyad": _benzersiz_ad()}, headers=headers)
    assert yanit.status_code == 403


def test_operasyon_musterileri_listeleyebilir(client):
    """Yazamaz ama okuyabilir - RBAC okuma/yazma icin farkli."""
    token = _giris_yap(client, "operasyon@esturizm.test")
    headers = {"Authorization": f"Bearer {token}"}
    yanit = client.get("/musteriler", headers=headers)
    assert yanit.status_code == 200


def test_musteri_isimle_aranabiliyor(client):
    ad = _benzersiz_ad()
    client.post("/musteriler", json={"ad_soyad": ad}, headers=_gise_headers(client))

    yanit = client.get("/musteriler", params={"arama": ad}, headers=_gise_headers(client))
    assert yanit.status_code == 200
    sonuclar = yanit.json()
    assert any(m["ad_soyad"] == ad for m in sonuclar)


def test_musteri_telefonla_aranabiliyor(client):
    ad = _benzersiz_ad()
    telefon = f"0555{uuid.uuid4().int % 10_000_000:07d}"
    client.post(
        "/musteriler", json={"ad_soyad": ad, "telefon": telefon}, headers=_gise_headers(client)
    )

    yanit = client.get("/musteriler", params={"arama": telefon}, headers=_gise_headers(client))
    assert yanit.status_code == 200
    sonuclar = yanit.json()
    assert any(m["telefon"] == telefon for m in sonuclar)


def test_musteri_guncellenebiliyor(client):
    headers = _gise_headers(client)
    olusturulan = client.post(
        "/musteriler", json={"ad_soyad": _benzersiz_ad()}, headers=headers
    ).json()

    yanit = client.patch(
        f"/musteriler/{olusturulan['id']}",
        json={"notlar": "Sik giden yolcu, koridor koltugu tercih ediyor."},
        headers=headers,
    )
    assert yanit.status_code == 200, yanit.text
    guncellenen = yanit.json()
    assert guncellenen["notlar"] == "Sik giden yolcu, koridor koltugu tercih ediyor."
    assert guncellenen["ad_soyad"] == olusturulan["ad_soyad"]  # dokunulmayan alan degismedi


def test_olmayan_musteri_guncellenemez(client):
    yanit = client.patch(
        "/musteriler/999999", json={"notlar": "yok"}, headers=_gise_headers(client)
    )
    assert yanit.status_code == 404


def test_muhasebe_musteri_guncelleyemez(client):
    headers = _gise_headers(client)
    olusturulan = client.post(
        "/musteriler", json={"ad_soyad": _benzersiz_ad()}, headers=headers
    ).json()

    token = _giris_yap(client, "muhasebe@esturizm.test")
    muhasebe_headers = {"Authorization": f"Bearer {token}"}
    yanit = client.patch(
        f"/musteriler/{olusturulan['id']}", json={"notlar": "yok"}, headers=muhasebe_headers
    )
    assert yanit.status_code == 403
