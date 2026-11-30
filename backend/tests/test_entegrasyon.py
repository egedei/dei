"""8 Ekim 2026: online satis platformu entegrasyon iskeleti (sahte 'deneme' platformuyla).
Gercek platform adaptoru yok; burada kaydet/gizlilik/test/acma-kapama akisi, firma izolasyonu,
modul kapisi ve platform panelindeki durum/kapat uclari test edilir."""

import uuid

import pytest
from sqlalchemy import select

from app import yetkiler
from app.db import AsyncSessionLocal
from app.entegrasyonlar.deneme import GECERLI_ANAHTAR
from app.models import Entegrasyon, Tenant, User, YetkiGrubu
from app.moduller import VARSAYILAN_MODULLER
from app.security import sifre_hashle, token_olustur

SIFRE = "Test1234x"
GIZLI_DEGER = "cok-gizli-anahtar-123"


def _kullanici_kur(client, moduller, yetki_listesi=None, tenant_id=None):
    """(tenant_id, user_id, Authorization basligi) doner."""
    email = f"ent-{uuid.uuid4().hex[:8]}@test.local"

    async def kur():
        async with AsyncSessionLocal() as db:
            tid = tenant_id
            if tid is None:
                tenant = Tenant(
                    firma_adi=f"Entegrasyon Test {uuid.uuid4().hex[:6]}",
                    plan="trial",
                    moduller=moduller,
                )
                db.add(tenant)
                await db.flush()
                tid = tenant.id
            grup = YetkiGrubu(
                tenant_id=tid,
                ad=f"G{uuid.uuid4().hex[:4]}",
                aciklama="t",
                yetkiler=yetki_listesi or yetkiler.TUM_YETKILER,
            )
            db.add(grup)
            await db.flush()
            kullanici = User(
                tenant_id=tid,
                email=email,
                hashed_password=sifre_hashle(SIFRE),
                ad_soyad="Ent Test",
                rol="sahip",
                yetki_grubu_id=grup.id,
            )
            db.add(kullanici)
            await db.commit()
            await db.refresh(kullanici)
            token = token_olustur(kullanici.id, tid, kullanici.rol, kullanici.token_surumu)
            return tid, kullanici.id, token

    tid, uid, token = client.portal.call(kur)
    return tid, uid, {"Authorization": f"Bearer {token}"}


@pytest.fixture(scope="module")
def firma(client):
    return _kullanici_kur(client, VARSAYILAN_MODULLER + ["online_kanal"])


def _ayarlar(anahtar=GECERLI_ANAHTAR, kod="K-1"):
    return {"ayarlar": {"firma_kodu": kod, "api_anahtari": anahtar}}


def test_modul_kapaliysa_firma_entegrasyon_uclarina_giremez(client):
    _, _, baslik = _kullanici_kur(client, VARSAYILAN_MODULLER)  # online_kanal YOK
    assert client.get("/entegrasyonlar", headers=baslik).status_code == 403


def test_kaydet_test_et_ac_kapat_akisi(client, firma):
    _, _, baslik = firma
    liste = client.get("/entegrasyonlar", headers=baslik).json()
    deneme = next(p for p in liste if p["platform"] == "deneme")
    assert deneme["kurulum"] is None
    assert [a["anahtar"] for a in deneme["alanlar"]] == ["firma_kodu", "api_anahtari"]

    # yanlis anahtarla kaydet: gizli alan maskeli doner, durum 'kurulmadi'
    yanit = client.put("/entegrasyonlar/deneme", json=_ayarlar("yanlis-anahtar"), headers=baslik)
    assert yanit.status_code == 200, yanit.text
    kurulum = yanit.json()["kurulum"]
    assert kurulum["durum"] == "kurulmadi" and kurulum["aktif_mi"] is False
    assert kurulum["ayarlar"] == {"firma_kodu": "K-1", "api_anahtari": "********"}

    # testten once acilamaz
    assert (
        client.patch(
            "/entegrasyonlar/deneme/aktif", json={"aktif": True}, headers=baslik
        ).status_code
        == 400
    )

    # yanlis anahtar: test basarisiz
    test = client.post("/entegrasyonlar/deneme/baglanti-testi", headers=baslik).json()
    assert test["basarili"] is False
    assert (
        client.patch(
            "/entegrasyonlar/deneme/aktif", json={"aktif": True}, headers=baslik
        ).status_code
        == 400
    )

    # dogru anahtar: kaydet -> test -> ac
    client.put("/entegrasyonlar/deneme", json=_ayarlar(GECERLI_ANAHTAR), headers=baslik)
    test = client.post("/entegrasyonlar/deneme/baglanti-testi", headers=baslik).json()
    assert test["basarili"] is True
    yanit = client.patch("/entegrasyonlar/deneme/aktif", json={"aktif": True}, headers=baslik)
    assert yanit.status_code == 200
    assert yanit.json()["kurulum"]["aktif_mi"] is True
    assert yanit.json()["kurulum"]["durum"] == "baglandi"

    # gizli alan maskeli geri gonderilir + ayni kod: hicbir sey degismez, acik kalir
    yanit = client.put(
        "/entegrasyonlar/deneme",
        json={"ayarlar": {"firma_kodu": "K-1", "api_anahtari": "********"}},
        headers=baslik,
    )
    assert yanit.json()["kurulum"]["aktif_mi"] is True
    assert yanit.json()["kurulum"]["durum"] == "baglandi"

    # ayar degisince otomatik kapanir ve yeniden test ister
    yanit = client.put(
        "/entegrasyonlar/deneme",
        json={"ayarlar": {"firma_kodu": "K-2", "api_anahtari": "********"}},
        headers=baslik,
    )
    assert yanit.json()["kurulum"]["aktif_mi"] is False
    assert yanit.json()["kurulum"]["durum"] == "kurulmadi"

    # olay gunlugu
    olaylar = client.get("/entegrasyonlar/deneme/kayitlar", headers=baslik).json()
    assert {"ayarlar_kaydedildi", "baglanti_testi", "acildi"} <= {o["olay"] for o in olaylar}


def test_gizli_deger_veritabaninda_sifreli_ve_yanitlarda_yok(client):
    tid, _, baslik = _kullanici_kur(client, VARSAYILAN_MODULLER + ["online_kanal"])
    yanit = client.put("/entegrasyonlar/deneme", json=_ayarlar(GIZLI_DEGER), headers=baslik)
    assert GIZLI_DEGER not in yanit.text
    assert GIZLI_DEGER not in client.get("/entegrasyonlar", headers=baslik).text

    async def oku():
        async with AsyncSessionLocal() as db:
            kayit = (
                await db.execute(select(Entegrasyon).where(Entegrasyon.tenant_id == tid))
            ).scalar_one()
            return kayit.ayarlar

    ham = client.portal.call(oku)
    assert ham["api_anahtari"].startswith("enc:v1:")
    assert GIZLI_DEGER not in str(ham)
    assert ham["firma_kodu"] == "K-1"


def test_dogrulama_hatalari(client):
    _, _, baslik = _kullanici_kur(client, VARSAYILAN_MODULLER + ["online_kanal"])
    bilinmeyen = client.put(
        "/entegrasyonlar/deneme",
        json={"ayarlar": {"firma_kodu": "x", "api_anahtari": "y", "baska": "z"}},
        headers=baslik,
    )
    assert bilinmeyen.status_code == 400
    eksik = client.put(
        "/entegrasyonlar/deneme", json={"ayarlar": {"firma_kodu": "x"}}, headers=baslik
    )
    assert eksik.status_code == 400
    uzun = client.put(
        "/entegrasyonlar/deneme",
        json={"ayarlar": {"firma_kodu": "x" * 501, "api_anahtari": "y"}},
        headers=baslik,
    )
    assert uzun.status_code == 400
    assert (
        client.put("/entegrasyonlar/yok", json={"ayarlar": {}}, headers=baslik).status_code == 404
    )
    assert client.post("/entegrasyonlar/deneme/baglanti-testi", headers=baslik).status_code == 400


def test_yalniz_goruntuleme_yetkisi_olan_degistiremez(client, firma):
    tid, _, _ = firma
    _, _, salt_okunur = _kullanici_kur(
        client, None, yetki_listesi=[yetkiler.AYARLAR_GORUNTULE], tenant_id=tid
    )
    assert client.get("/entegrasyonlar", headers=salt_okunur).status_code == 200
    assert (
        client.put("/entegrasyonlar/deneme", json=_ayarlar(), headers=salt_okunur).status_code
        == 403
    )


def test_baska_firma_kurulumu_goremez(client, firma):
    _, _, baslik_a = firma
    client.put("/entegrasyonlar/deneme", json=_ayarlar(), headers=baslik_a)
    _, _, baslik_b = _kullanici_kur(client, VARSAYILAN_MODULLER + ["online_kanal"])
    deneme = next(
        p
        for p in client.get("/entegrasyonlar", headers=baslik_b).json()
        if p["platform"] == "deneme"
    )
    assert deneme["kurulum"] is None
    assert client.get("/entegrasyonlar/deneme/kayitlar", headers=baslik_b).json() == []


def test_kaldir_anahtarlari_siler(client):
    _, _, baslik = _kullanici_kur(client, VARSAYILAN_MODULLER + ["online_kanal"])
    client.put("/entegrasyonlar/deneme", json=_ayarlar(), headers=baslik)
    assert client.delete("/entegrasyonlar/deneme", headers=baslik).status_code == 204
    deneme = next(
        p for p in client.get("/entegrasyonlar", headers=baslik).json() if p["platform"] == "deneme"
    )
    assert deneme["kurulum"] is None
    assert (
        client.delete("/entegrasyonlar/deneme", headers=baslik).status_code == 204
    )  # tekrar: sorun yok


def _platform_baslik(client):
    async def kur():
        async with AsyncSessionLocal() as db:
            tenant = (
                (await db.execute(select(Tenant).where(Tenant.tip == "platform"))).scalars().first()
            )
            if tenant is None:
                tenant = Tenant(firma_adi="Platform Yonetimi", plan="platform", tip="platform")
                db.add(tenant)
                await db.flush()
            kullanici = User(
                tenant_id=tenant.id,
                email=f"pent-{uuid.uuid4().hex[:8]}@test.local",
                hashed_password=sifre_hashle(SIFRE),
                ad_soyad="Platform Ent",
                rol="sahip",
                platform_yoneticisi=True,
                iki_adim_aktif=True,
            )
            db.add(kullanici)
            await db.commit()
            await db.refresh(kullanici)
            return token_olustur(
                kullanici.id, kullanici.tenant_id, kullanici.rol, kullanici.token_surumu
            )

    return {"Authorization": f"Bearer {client.portal.call(kur)}"}


def test_platform_paneli_durumu_gorur_anahtar_gormez_ve_kapatabilir(client):
    tid, _, firma_baslik = _kullanici_kur(client, VARSAYILAN_MODULLER + ["online_kanal"])
    # gecerli anahtarla kur ki baglanti testi gecsin ve acilabilsin; anahtar panelde gorunmemeli
    client.put("/entegrasyonlar/deneme", json=_ayarlar(GECERLI_ANAHTAR), headers=firma_baslik)
    client.post("/entegrasyonlar/deneme/baglanti-testi", headers=firma_baslik)
    client.patch("/entegrasyonlar/deneme/aktif", json={"aktif": True}, headers=firma_baslik)

    platform = _platform_baslik(client)
    yanit = client.get(f"/platform/firmalar/{tid}/entegrasyonlar", headers=platform)
    assert yanit.status_code == 200, yanit.text
    veri = yanit.json()
    assert veri["modul_acik"] is True
    assert veri["platformlar"][0]["platform"] == "deneme"
    assert veri["platformlar"][0]["aktif_mi"] is True
    assert GECERLI_ANAHTAR not in yanit.text and "ayarlar" not in veri["platformlar"][0]
    assert veri["son_olaylar"]

    assert (
        client.post(
            f"/platform/firmalar/{tid}/entegrasyonlar/deneme/kapat", headers=platform
        ).status_code
        == 204
    )
    deneme = next(
        p
        for p in client.get("/entegrasyonlar", headers=firma_baslik).json()
        if p["platform"] == "deneme"
    )
    assert deneme["kurulum"]["aktif_mi"] is False
    # firma kullanicisi platform ucuna giremez
    assert (
        client.get(f"/platform/firmalar/{tid}/entegrasyonlar", headers=firma_baslik).status_code
        == 404
    )
