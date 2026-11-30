"""8 Ekim 2026 (pilot oncesi guvenlik incelemesi): istek govdesinde gelen *_id alanlarinin baska
bir firmaya ait kayitlari gosterememesi, rol dogrulamasi, son sahibin korunmasi ve giriste
zamanlama/uzun sifre davranisi. Baska firma (B) test icinde dogrudan veritabanina kurulur."""

import uuid

import pytest

from app import yetkiler
from app.db import AsyncSessionLocal
from app.models import Abone, Durak, Hat, Musteri, Personel, Tenant, User, YetkiGrubu
from app.security import sahte_sifre_dogrula, sifre_dogrula, sifre_hashle

SIFRE = "test1234"


def _giris(client, email, sifre=SIFRE):
    yanit = client.post("/auth/login", data={"username": email, "password": sifre})
    assert yanit.status_code == 200, yanit.text
    return {"Authorization": f"Bearer {yanit.json()['access_token']}"}


def _benzersiz(on_ek):
    return f"{on_ek}-{uuid.uuid4().hex[:8]}"


@pytest.fixture(scope="module")
def baska_firma(client):
    """B firmasi: personel, musteri, abone, hat+durak. Dondurulen dict'te sadece id'ler var."""

    async def kur():
        async with AsyncSessionLocal() as db:
            tenant = Tenant(firma_adi=_benzersiz("Guvenlik B Firmasi"), plan="trial")
            db.add(tenant)
            await db.flush()
            personel = Personel(
                tenant_id=tenant.id, ad_soyad="B Personeli", telefon="05550000000", gorev="sofor"
            )
            musteri = Musteri(tenant_id=tenant.id, ad_soyad="B Musterisi")
            abone = Abone(tenant_id=tenant.id, ad_soyad="B Abonesi")
            hat = Hat(tenant_id=tenant.id, ad="B Hatti")
            db.add_all([personel, musteri, abone, hat])
            await db.flush()
            durak = Durak(hat_id=hat.id, ad="B Duragi", sira=0)
            db.add(durak)
            await db.commit()
            return {
                "tenant_id": tenant.id,
                "personel_id": personel.id,
                "musteri_id": musteri.id,
                "abone_id": abone.id,
                "hat_id": hat.id,
                "durak_id": durak.id,
            }

    return client.portal.call(kur)


def _a_seferi(client, op):
    hat = client.get("/hatlar", headers=op).json()[0]
    arac = client.post(
        "/araclar",
        json={
            "plaka": f"GUV {uuid.uuid4().hex[:6].upper()}",
            "koltuk_duzeni": "2+1",
            "koltuk_sayisi": 4,
        },
        headers=op,
    ).json()
    sefer = client.post(
        "/seferler",
        json={"hat_id": hat["id"], "kalkis_zamani": "2027-07-01T09:00:00Z", "arac_id": arac["id"]},
        headers=op,
    ).json()
    return sefer["id"], hat, arac["id"]


def test_arac_baska_firmanin_personelini_murettebat_yapamaz(client, baska_firma):
    op = _giris(client, "operasyon@esturizm.test")
    yanit = client.post(
        "/araclar",
        json={
            "plaka": f"GUV {uuid.uuid4().hex[:6].upper()}",
            "koltuk_duzeni": "2+1",
            "koltuk_sayisi": 4,
            "kaptan_id": baska_firma["personel_id"],
        },
        headers=op,
    )
    assert yanit.status_code == 404, yanit.text

    _, _, arac_id = _a_seferi(client, op)
    for alan in ("kaptan_id", "ikinci_sofor_id", "host_muavin_id"):
        yanit = client.patch(
            f"/araclar/{arac_id}", json={alan: baska_firma["personel_id"]}, headers=op
        )
        assert yanit.status_code == 404, (alan, yanit.text)


def test_duzenli_sefer_sablonu_baska_firmanin_personelini_kullanamaz(client, baska_firma):
    op = _giris(client, "operasyon@esturizm.test")
    hat = client.get("/hatlar", headers=op).json()[0]
    yanit = client.post(
        "/seferler/duzenli",
        json={
            "hat_id": hat["id"],
            "sofor_id": baska_firma["personel_id"],
            "haftanin_gunleri": [1],
            "kalkis_saat": 9,
            "kalkis_dakika": 0,
        },
        headers=op,
    )
    assert yanit.status_code == 404, yanit.text


def test_bilet_baska_firmanin_musteri_abone_durak_kayitlarini_kullanamaz(client, baska_firma):
    op = _giris(client, "operasyon@esturizm.test")
    gise = _giris(client, "gise@esturizm.test")
    sefer_id, hat, _ = _a_seferi(client, op)
    duraklar = hat["duraklar"]
    govde = {
        "kilit_id": "gecersiz-kilit",
        "binis_durak_id": duraklar[0]["id"],
        "inis_durak_id": duraklar[-1]["id"],
        "kanal": "gise",
        "yolcu_telefon": "05551234567",
        "fiyat": 200,
        "odeme_yontemi": "nakit",
        "yolcu_ad_soyad": "Guvenlik Testi",
        "yolcu_tc_kimlik_no": "10000000146",
        "cinsiyet": "E",
    }
    adres = f"/seferler/{sefer_id}/koltuklar/1/bilet-kes"
    for degisiklik in (
        {"musteri_id": baska_firma["musteri_id"]},
        {"abone_id": baska_firma["abone_id"]},
        {"binis_durak_id": baska_firma["durak_id"]},
        {"inis_durak_id": baska_firma["durak_id"]},
    ):
        yanit = client.post(adres, json={**govde, **degisiklik}, headers=gise)
        assert yanit.status_code == 404, (degisiklik, yanit.text)


def test_kasa_hareketi_baska_firmanin_hat_arac_sefer_kayitlarini_kullanamaz(client, baska_firma):
    gise = _giris(client, "gise@esturizm.test")
    client.post("/kasa/donem-ac", headers=gise)  # zaten aciksa 409, onemli degil
    kategoriler = client.get("/kasa/kategoriler", params={"tur": "gelir"}, headers=gise).json()
    kategori_id = kategoriler[0]["id"]
    yanit = client.post(
        "/kasa/gelir-ekle",
        json={"tutar": 10, "kategori_id": kategori_id, "hat_id": baska_firma["hat_id"]},
        headers=gise,
    )
    assert yanit.status_code == 404, yanit.text


# ---- Kullanici rolu ve son sahip korumasi ----------------------------------------------------


@pytest.fixture(scope="module")
def tek_sahipli_firma(client):
    """Tek sahipli, atilabilir bir firma (seed firmasinin sahibine dokunulmasin diye)."""
    email = f"{_benzersiz('sahip')}@guvenlik.test"

    async def kur():
        async with AsyncSessionLocal() as db:
            tenant = Tenant(firma_adi=_benzersiz("Guvenlik Tek Sahip"), plan="trial")
            db.add(tenant)
            await db.flush()
            grup = YetkiGrubu(
                tenant_id=tenant.id, ad="Sahip", aciklama="t", yetkiler=yetkiler.TUM_YETKILER
            )
            db.add(grup)
            await db.flush()
            sahip = User(
                tenant_id=tenant.id,
                email=email,
                hashed_password=sifre_hashle(SIFRE),
                ad_soyad="Tek Sahip",
                rol="sahip",
                yetki_grubu_id=grup.id,
            )
            db.add(sahip)
            await db.commit()
            return sahip.id

    return {"email": email, "id": client.portal.call(kur)}


def test_gecersiz_rol_ile_guncelleme_reddedilir(client, tek_sahipli_firma):
    sahip = _giris(client, tek_sahipli_firma["email"])
    yanit = client.patch(
        f"/kullanicilar/{tek_sahipli_firma['id']}", json={"rol": "kral"}, headers=sahip
    )
    assert yanit.status_code == 400, yanit.text


def test_son_aktif_sahip_pasife_alinamaz_ve_rolu_dusurulemez(client, tek_sahipli_firma):
    sahip = _giris(client, tek_sahipli_firma["email"])
    adres = f"/kullanicilar/{tek_sahipli_firma['id']}"
    assert client.patch(adres, json={"aktif_mi": False}, headers=sahip).status_code == 400
    assert client.patch(adres, json={"rol": "gise"}, headers=sahip).status_code == 400
    # Rolu ayni birakmak/degistirmeden guncellemek serbest
    assert client.patch(adres, json={"rol": "sahip"}, headers=sahip).status_code == 200


# ---- Giris: uzun sifre ve zamanlama korumasi ---------------------------------------------------


def test_cok_uzun_sifre_500_degil_401_verir(client):
    yanit = client.post(
        "/auth/login", data={"username": "sahip@esturizm.test", "password": "a1" * 100}
    )
    assert yanit.status_code == 401, yanit.text


def test_sifre_dogrula_uzun_girdide_false_doner():
    hash_ = sifre_hashle("Gecerli123")
    assert sifre_dogrula("x" * 100, hash_) is False
    assert sifre_dogrula("Gecerli123", hash_) is True
    sahte_sifre_dogrula("herhangi bir sey")  # hata vermemeli


def test_olmayan_kullanici_ile_giris_401(client):
    yanit = client.post(
        "/auth/login", data={"username": f"{_benzersiz('yok')}@yok.test", "password": "abc12345"}
    )
    assert yanit.status_code == 401
