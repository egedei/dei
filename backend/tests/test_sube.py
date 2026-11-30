"""16 Eylul 2026 (Oasis sentezi): Sube modulu - hiyerarsi (ust_sube_id) +
satis modu. Yazma yetki_gerekli(SUBE_YONET) (seed.py'de sadece sahip/
operasyon), goruntuleme yetki_gerekli(SUBE_GORUNTULE) (sahip/operasyon/
gise/muhasebe)."""

import uuid


def _giris_yap(client, email: str, sifre: str = "test1234") -> str:
    yanit = client.post("/auth/login", data={"username": email, "password": sifre})
    assert yanit.status_code == 200, yanit.text
    return yanit.json()["access_token"]


def _headers(client, email):
    return {"Authorization": f"Bearer {_giris_yap(client, email)}"}


def _benzersiz_ad() -> str:
    return f"Test Sube {uuid.uuid4().hex[:8]}"


def test_gise_sube_ekleyemez(client):
    yanit = client.post(
        "/subeler", json={"ad": _benzersiz_ad()}, headers=_headers(client, "gise@esturizm.test")
    )
    assert yanit.status_code == 403, yanit.text


def test_operasyon_sube_ekleyebilir(client):
    yanit = client.post(
        "/subeler",
        json={"ad": _benzersiz_ad(), "satis_modu": "sadece_gise"},
        headers=_headers(client, "operasyon@esturizm.test"),
    )
    assert yanit.status_code == 201, yanit.text
    sube = yanit.json()
    assert sube["satis_modu"] == "sadece_gise"
    assert sube["aktif_mi"] is True


def test_gise_subeleri_goruntuleyebilir(client):
    yanit = client.get("/subeler", headers=_headers(client, "gise@esturizm.test"))
    assert yanit.status_code == 200, yanit.text


def test_gecersiz_satis_modu_reddedilir(client):
    yanit = client.post(
        "/subeler",
        json={"ad": _benzersiz_ad(), "satis_modu": "gecersiz"},
        headers=_headers(client, "operasyon@esturizm.test"),
    )
    assert yanit.status_code == 400, yanit.text


def test_alt_sube_ust_subeye_baglanabiliyor(client):
    headers = _headers(client, "operasyon@esturizm.test")
    ust = client.post("/subeler", json={"ad": _benzersiz_ad()}, headers=headers).json()
    alt = client.post(
        "/subeler",
        json={"ad": _benzersiz_ad(), "ust_sube_id": ust["id"]},
        headers=headers,
    )
    assert alt.status_code == 201, alt.text
    assert alt.json()["ust_sube_id"] == ust["id"]


def test_olmayan_ust_sube_404(client):
    yanit = client.post(
        "/subeler",
        json={"ad": _benzersiz_ad(), "ust_sube_id": 999999},
        headers=_headers(client, "operasyon@esturizm.test"),
    )
    assert yanit.status_code == 404, yanit.text


def test_sube_kendi_ust_subesi_olamaz(client):
    headers = _headers(client, "operasyon@esturizm.test")
    sube = client.post("/subeler", json={"ad": _benzersiz_ad()}, headers=headers).json()
    yanit = client.patch(
        f"/subeler/{sube['id']}", json={"ust_sube_id": sube["id"]}, headers=headers
    )
    assert yanit.status_code == 400, yanit.text


def test_sube_pasife_alinabiliyor(client):
    headers = _headers(client, "operasyon@esturizm.test")
    sube = client.post("/subeler", json={"ad": _benzersiz_ad()}, headers=headers).json()
    yanit = client.patch(f"/subeler/{sube['id']}", json={"aktif_mi": False}, headers=headers)
    assert yanit.status_code == 200, yanit.text
    assert yanit.json()["aktif_mi"] is False


def test_olmayan_sube_404(client):
    yanit = client.get("/subeler/999999", headers=_headers(client, "operasyon@esturizm.test"))
    assert yanit.status_code == 404, yanit.text
