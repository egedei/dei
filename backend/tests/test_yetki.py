"""15 Eylul 2026 (Oasis sentezi): atomik/ince taneli RBAC - Yetki Gruplari.

seed.py'nin olusturdugu 4 varsayilan grubu (Sahip / Yonetici, Gise Personeli,
Operasyon, Muhasebe) ve seed kullanicilarina otomatik atanmis olmalarini varsayar."""

import uuid


def _giris_yap(client, email: str, sifre: str = "test1234") -> str:
    yanit = client.post("/auth/login", data={"username": email, "password": sifre})
    assert yanit.status_code == 200, yanit.text
    return yanit.json()["access_token"]


def _sahip_headers(client):
    token = _giris_yap(client, "sahip@esturizm.test")
    return {"Authorization": f"Bearer {token}"}


def _gise_headers(client):
    token = _giris_yap(client, "gise@esturizm.test")
    return {"Authorization": f"Bearer {token}"}


def _benzersiz_ad() -> str:
    return f"Test Yetki Grubu {uuid.uuid4().hex[:8]}"


def test_seed_kullanicilarina_yetki_grubu_atanmis(client):
    """seed.py'nin otomatik atamasi: rol'u olan her kullanicinin bir yetki_grubu_id'si
    olmali (Oasis sentezi oncesi seed edilmis eski bir DB'de bu None kalabilirdi,
    ama seed.py tekrar calistirilinca backfill ediliyor)."""
    for email in [
        "sahip@esturizm.test",
        "gise@esturizm.test",
        "operasyon@esturizm.test",
        "muhasebe@esturizm.test",
    ]:
        token = _giris_yap(client, email)
        yanit = client.get("/auth/me", headers={"Authorization": f"Bearer {token}"})
        assert yanit.status_code == 200, yanit.text
        assert yanit.json()["yetki_grubu_id"] is not None, f"{email} icin yetki_grubu_id bos"


def test_sahip_yetki_grubu_olusturabilir(client):
    ad = _benzersiz_ad()
    yanit = client.post(
        "/yetki-gruplari",
        json={"ad": ad, "aciklama": "test grubu", "yetkiler": ["bilet.sat"]},
        headers=_sahip_headers(client),
    )
    assert yanit.status_code == 201, yanit.text
    grup = yanit.json()
    assert grup["ad"] == ad
    assert grup["yetkiler"] == ["bilet.sat"]
    assert grup["aktif_mi"] is True


def test_gise_yetki_grubu_olusturamaz(client):
    yanit = client.post(
        "/yetki-gruplari",
        json={"ad": _benzersiz_ad(), "yetkiler": []},
        headers=_gise_headers(client),
    )
    assert yanit.status_code == 403


def test_ayni_ad_ile_ikinci_grup_reddedilir(client):
    ad = _benzersiz_ad()
    headers = _sahip_headers(client)
    ilk = client.post("/yetki-gruplari", json={"ad": ad, "yetkiler": []}, headers=headers)
    assert ilk.status_code == 201, ilk.text

    ikinci = client.post("/yetki-gruplari", json={"ad": ad, "yetkiler": []}, headers=headers)
    assert ikinci.status_code == 409


def test_varsayilan_4_grup_listede_var(client):
    yanit = client.get("/yetki-gruplari", headers=_sahip_headers(client))
    assert yanit.status_code == 200, yanit.text
    adlar = {g["ad"] for g in yanit.json()}
    assert {"Sahip / Yonetici", "Gise Personeli", "Operasyon", "Muhasebe"}.issubset(adlar)


def test_yetki_grubu_guncellenebilir(client):
    headers = _sahip_headers(client)
    olusturulan = client.post(
        "/yetki-gruplari", json={"ad": _benzersiz_ad(), "yetkiler": ["bilet.sat"]}, headers=headers
    ).json()

    yanit = client.patch(
        f"/yetki-gruplari/{olusturulan['id']}",
        json={"yetkiler": ["bilet.sat", "bilet.iptal_et"]},
        headers=headers,
    )
    assert yanit.status_code == 200, yanit.text
    assert yanit.json()["yetkiler"] == ["bilet.sat", "bilet.iptal_et"]


def test_olmayan_yetki_grubu_guncellenemez(client):
    yanit = client.patch(
        "/yetki-gruplari/999999", json={"aktif_mi": False}, headers=_sahip_headers(client)
    )
    assert yanit.status_code == 404


def test_toplu_yetki_ata(client):
    headers = _sahip_headers(client)

    yeni_grup = client.post(
        "/yetki-gruplari",
        json={"ad": _benzersiz_ad(), "yetkiler": ["rapor.goruntule"]},
        headers=headers,
    ).json()

    gise_id = client.get("/auth/me", headers=_gise_headers(client)).json()["id"]

    yanit = client.post(
        "/yetki-gruplari/toplu-ata",
        json={"kullanici_idleri": [gise_id], "yetki_grubu_id": yeni_grup["id"]},
        headers=headers,
    )
    assert yanit.status_code == 200, yanit.text
    assert yanit.json()["guncellenen_kullanici_sayisi"] == 1

    guncel = client.get("/auth/me", headers=_gise_headers(client)).json()
    assert guncel["yetki_grubu_id"] == yeni_grup["id"]

    # Sonraki testleri bozmamak icin gise'yi kendi varsayilan grubuna geri koy.
    orijinal_gruplar = client.get("/yetki-gruplari", headers=headers).json()
    gise_grubu = next(g for g in orijinal_gruplar if g["ad"] == "Gise Personeli")
    client.post(
        "/yetki-gruplari/toplu-ata",
        json={"kullanici_idleri": [gise_id], "yetki_grubu_id": gise_grubu["id"]},
        headers=headers,
    )


def test_toplu_yetki_ata_baska_tenantin_kullanicisini_kabul_etmez(client):
    headers = _sahip_headers(client)
    yeni_grup = client.post(
        "/yetki-gruplari", json={"ad": _benzersiz_ad(), "yetkiler": []}, headers=headers
    ).json()

    yanit = client.post(
        "/yetki-gruplari/toplu-ata",
        json={"kullanici_idleri": [999999], "yetki_grubu_id": yeni_grup["id"]},
        headers=headers,
    )
    assert yanit.status_code == 404


def test_yetki_gerekli_dependency_rapor_goruntule_yetkisi_olanlara_acik(client):
    """gise varsayilan grubunda rapor.goruntule YOK (bkz. seed.py) - 403 beklenir.
    operasyon grubunda VAR - 200 beklenir."""
    gise_yanit = client.get("/ornek/yetki-gerekli-ornek", headers=_gise_headers(client))
    assert gise_yanit.status_code == 403, gise_yanit.text

    token = _giris_yap(client, "operasyon@esturizm.test")
    operasyon_yanit = client.get(
        "/ornek/yetki-gerekli-ornek", headers={"Authorization": f"Bearer {token}"}
    )
    assert operasyon_yanit.status_code == 200, operasyon_yanit.text
