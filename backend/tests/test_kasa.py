"""15 Eylul 2026 (Oasis sentezi): Kasa modulu - kisi+donem bazli kasa, devir/
tahsilat talep akislari. seed.py'nin olusturdugu varsayilan yetki gruplarina
(gise/operasyon -> kasa.kendi_yonet, muhasebe -> kasa.tum_goruntule +
kasa.kategori_yonet) ve kasa kategorilerine ihtiyac duyar.

NOT: kasa donemleri kalici (kapatilmiyor) - testler paylasilan DB durumuna
karsi dayanikli olacak sekilde yazildi (donem_ac 409 donerse yoksayilir,
bakiye kontrolleri MUTLAK degil, ONCE/SONRA farkina bakar)."""

import uuid
from decimal import Decimal


def _giris_yap(client, email, sifre="test1234"):
    yanit = client.post("/auth/login", data={"username": email, "password": sifre})
    assert yanit.status_code == 200, yanit.text
    return yanit.json()["access_token"]


def _headers(client, email):
    return {"Authorization": f"Bearer {_giris_yap(client, email)}"}


def _donemi_garantile(client, headers):
    yanit = client.post("/kasa/donem-ac", headers=headers)
    assert yanit.status_code in (201, 409), yanit.text


def _bakiye(client, headers) -> Decimal:
    yanit = client.get("/kasa/kasam", headers=headers)
    assert yanit.status_code == 200, yanit.text
    return Decimal(yanit.json()["bakiye"])


def _kategori_id_bul(client, headers, tur):
    yanit = client.get("/kasa/kategoriler", params={"tur": tur}, headers=headers)
    assert yanit.status_code == 200, yanit.text
    kategoriler = yanit.json()
    assert kategoriler, f"'{tur}' turunde seed edilmis kategori bulunamadi"
    return kategoriler[0]["id"]


def _benzersiz_ad():
    return f"Test Kategori {uuid.uuid4().hex[:8]}"


def test_gise_kendi_donemini_acabilir_ve_kasasini_gorebilir(client):
    headers = _headers(client, "gise@esturizm.test")
    _donemi_garantile(client, headers)
    yanit = client.get("/kasa/kasam", headers=headers)
    assert yanit.status_code == 200, yanit.text
    assert yanit.json()["donem"]["durum"] == "acik"


def test_muhasebe_kendi_kasasini_acamaz(client):
    """Varsayilan 'Muhasebe' grubunda kasa.kendi_yonet yok - sadece
    kasa.tum_goruntule + kasa.kategori_yonet var."""
    headers = _headers(client, "muhasebe@esturizm.test")
    yanit = client.post("/kasa/donem-ac", headers=headers)
    assert yanit.status_code == 403


def test_gelir_ekle_bakiyeyi_artirir(client):
    headers = _headers(client, "gise@esturizm.test")
    _donemi_garantile(client, headers)
    kategori_id = _kategori_id_bul(client, headers, "gelir")

    once = _bakiye(client, headers)
    yanit = client.post(
        "/kasa/gelir-ekle",
        json={"tutar": "150.00", "kategori_id": kategori_id, "aciklama": "test gelir"},
        headers=headers,
    )
    assert yanit.status_code == 201, yanit.text
    assert _bakiye(client, headers) == once + Decimal("150.00")


def test_gider_ekle_bakiyeyi_azaltir(client):
    headers = _headers(client, "operasyon@esturizm.test")
    _donemi_garantile(client, headers)
    # once yeterli bakiye olsun diye bir gelir ekle
    gelir_kat = _kategori_id_bul(client, headers, "gelir")
    client.post(
        "/kasa/gelir-ekle", json={"tutar": "500.00", "kategori_id": gelir_kat}, headers=headers
    )

    gider_kat = _kategori_id_bul(client, headers, "gider")
    once = _bakiye(client, headers)
    yanit = client.post(
        "/kasa/gider-ekle",
        json={"tutar": "30.00", "kategori_id": gider_kat, "aciklama": "test gider"},
        headers=headers,
    )
    assert yanit.status_code == 201, yanit.text
    assert _bakiye(client, headers) == once - Decimal("30.00")


def test_yanlis_turde_kategori_reddedilir(client):
    headers = _headers(client, "gise@esturizm.test")
    _donemi_garantile(client, headers)
    gider_kategori_id = _kategori_id_bul(client, headers, "gider")
    yanit = client.post(
        "/kasa/gelir-ekle",
        json={"tutar": "10.00", "kategori_id": gider_kategori_id},
        headers=headers,
    )
    assert yanit.status_code == 400


def test_kategori_olusturma_sadece_yetkiliye_acik(client):
    gise_headers = _headers(client, "gise@esturizm.test")
    yanit = client.post(
        "/kasa/kategoriler", json={"ad": _benzersiz_ad(), "tur": "gelir"}, headers=gise_headers
    )
    assert yanit.status_code == 403

    muhasebe_headers = _headers(client, "muhasebe@esturizm.test")
    yanit = client.post(
        "/kasa/kategoriler", json={"ad": _benzersiz_ad(), "tur": "gelir"}, headers=muhasebe_headers
    )
    assert yanit.status_code == 201, yanit.text


def test_muhasebe_kullanici_kasalarini_gorebilir_gise_goremez(client):
    yanit = client.get(
        "/kasa/kullanici-kasalari", headers=_headers(client, "muhasebe@esturizm.test")
    )
    assert yanit.status_code == 200, yanit.text
    assert isinstance(yanit.json(), list)

    yanit = client.get("/kasa/kullanici-kasalari", headers=_headers(client, "gise@esturizm.test"))
    assert yanit.status_code == 403


def test_devir_talebi_yetersiz_bakiyede_reddedilir(client):
    gise_headers = _headers(client, "gise@esturizm.test")
    _donemi_garantile(client, gise_headers)
    operasyon_headers = _headers(client, "operasyon@esturizm.test")
    _donemi_garantile(client, operasyon_headers)
    operasyon_id = client.get("/auth/me", headers=operasyon_headers).json()["id"]

    yanit = client.post(
        "/kasa/devir-talepleri",
        json={"alici_user_id": operasyon_id, "tutar": "1000000.00"},
        headers=gise_headers,
    )
    assert yanit.status_code == 400


def test_devir_talebi_onaylaninca_bakiyeler_guncellenir(client):
    gise_headers = _headers(client, "gise@esturizm.test")
    _donemi_garantile(client, gise_headers)
    operasyon_headers = _headers(client, "operasyon@esturizm.test")
    _donemi_garantile(client, operasyon_headers)
    operasyon_id = client.get("/auth/me", headers=operasyon_headers).json()["id"]

    gelir_kat = _kategori_id_bul(client, gise_headers, "gelir")
    client.post(
        "/kasa/gelir-ekle", json={"tutar": "500.00", "kategori_id": gelir_kat}, headers=gise_headers
    )

    gise_once = _bakiye(client, gise_headers)
    operasyon_once = _bakiye(client, operasyon_headers)

    talep = client.post(
        "/kasa/devir-talepleri",
        json={"alici_user_id": operasyon_id, "tutar": "100.00", "aciklama": "test devir"},
        headers=gise_headers,
    ).json()

    # gonderen kendisi (alici olmadigi icin) karar veremez
    yanit = client.patch(
        f"/kasa/devir-talepleri/{talep['id']}", json={"durum": "onaylandi"}, headers=gise_headers
    )
    assert yanit.status_code == 403

    yanit = client.patch(
        f"/kasa/devir-talepleri/{talep['id']}",
        json={"durum": "onaylandi"},
        headers=operasyon_headers,
    )
    assert yanit.status_code == 200, yanit.text

    assert _bakiye(client, gise_headers) == gise_once - Decimal("100.00")
    assert _bakiye(client, operasyon_headers) == operasyon_once + Decimal("100.00")

    # ayni talebe tekrar karar verilemez
    yanit = client.patch(
        f"/kasa/devir-talepleri/{talep['id']}",
        json={"durum": "onaylandi"},
        headers=operasyon_headers,
    )
    assert yanit.status_code == 409


def test_devir_talebi_reddedilebilir(client):
    gise_headers = _headers(client, "gise@esturizm.test")
    _donemi_garantile(client, gise_headers)
    operasyon_headers = _headers(client, "operasyon@esturizm.test")
    _donemi_garantile(client, operasyon_headers)
    operasyon_id = client.get("/auth/me", headers=operasyon_headers).json()["id"]

    gise_once = _bakiye(client, gise_headers)

    talep = client.post(
        "/kasa/devir-talepleri",
        json={"alici_user_id": operasyon_id, "tutar": "10.00"},
        headers=gise_headers,
    ).json()

    yanit = client.patch(
        f"/kasa/devir-talepleri/{talep['id']}",
        json={"durum": "reddedildi"},
        headers=operasyon_headers,
    )
    assert yanit.status_code == 200, yanit.text
    assert yanit.json()["durum"] == "reddedildi"
    # reddedilen talep bakiyeyi etkilemez
    assert _bakiye(client, gise_headers) == gise_once


def test_tahsilat_talebi_onaylaninca_bakiyeler_guncellenir(client):
    gise_headers = _headers(client, "gise@esturizm.test")
    _donemi_garantile(client, gise_headers)
    operasyon_headers = _headers(client, "operasyon@esturizm.test")
    _donemi_garantile(client, operasyon_headers)
    gise_id = client.get("/auth/me", headers=gise_headers).json()["id"]

    gelir_kat = _kategori_id_bul(client, gise_headers, "gelir")
    client.post(
        "/kasa/gelir-ekle", json={"tutar": "300.00", "kategori_id": gelir_kat}, headers=gise_headers
    )

    gise_once = _bakiye(client, gise_headers)
    operasyon_once = _bakiye(client, operasyon_headers)

    talep = client.post(
        "/kasa/tahsilat-talepleri",
        json={"hedef_user_id": gise_id, "tutar": "50.00"},
        headers=operasyon_headers,
    ).json()

    # talep eden (hedef olmadigi icin) karar veremez
    yanit = client.patch(
        f"/kasa/tahsilat-talepleri/{talep['id']}",
        json={"durum": "onaylandi"},
        headers=operasyon_headers,
    )
    assert yanit.status_code == 403

    yanit = client.patch(
        f"/kasa/tahsilat-talepleri/{talep['id']}",
        json={"durum": "onaylandi"},
        headers=gise_headers,
    )
    assert yanit.status_code == 200, yanit.text

    assert _bakiye(client, gise_headers) == gise_once - Decimal("50.00")
    assert _bakiye(client, operasyon_headers) == operasyon_once + Decimal("50.00")


def test_baska_kullaniciya_devir_talebi_403_yerine_400_verir_kendine_ise(client):
    """Kendine devir talebi olusturmak mantiksiz - 400 bekleniyor."""
    gise_headers = _headers(client, "gise@esturizm.test")
    _donemi_garantile(client, gise_headers)
    gise_id = client.get("/auth/me", headers=gise_headers).json()["id"]

    yanit = client.post(
        "/kasa/devir-talepleri",
        json={"alici_user_id": gise_id, "tutar": "10.00"},
        headers=gise_headers,
    )
    assert yanit.status_code == 400


def test_hedef_kullanicilar_kasa_kendi_yonet_sahibine_acik_sahip_sadece_kullanicilara_kapali(
    client,
):
    """16 Eylul 2026 (konsolide frontend fazi): Devir/Tahsilat formunda 'kime'
    secebilmek icin GET /kasa/hedef-kullanicilar - GET /kullanicilar sahip-only
    oldugu icin (bkz. app/routers/kullanici.py), gise/operasyon gibi
    KASA_KENDI_YONET sahibi roller de bu minimal listeye erisebilmeli."""
    gise_headers = _headers(client, "gise@esturizm.test")
    yanit = client.get("/kasa/hedef-kullanicilar", headers=gise_headers)
    assert yanit.status_code == 200, yanit.text
    govde = yanit.json()
    assert len(govde) >= 4  # en az seed'in 4 test kullanicisi
    ilk = govde[0]
    assert set(ilk.keys()) == {"id", "ad_soyad", "email"}

    # muhasebe'de KASA_KENDI_YONET yok - erisemiyor.
    muhasebe_headers = _headers(client, "muhasebe@esturizm.test")
    yanit = client.get("/kasa/hedef-kullanicilar", headers=muhasebe_headers)
    assert yanit.status_code == 403
