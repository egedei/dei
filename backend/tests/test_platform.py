"""8 Ekim 2026 (platform yonetimi): /platform/* uclari, davet akisi, askiya alma, modul
kapatma, kullanici siniri ve platform yoneticisi yetki sinirlari. Her test KENDI atilabilir
firmasini/hesabini olusturur (seed'deki paylasilan hesaplara dokunulmaz)."""

import uuid

import pytest
from sqlalchemy import select

from app.db import AsyncSessionLocal
from app.models import Tenant, User
from app.security import sifre_hashle, token_olustur

SIFRE = "Test1234x"


def _benzersiz(on_ek: str) -> str:
    return f"{on_ek}-{uuid.uuid4().hex[:8]}"


def _eposta() -> str:
    return f"{_benzersiz('p')}@test.local"


def _db(client, fonksiyon):
    """Paylasilan TestClient'in event loop'unda async bir veritabani islemi calistirir."""
    return client.portal.call(fonksiyon)


def _platform_baslik(client, iki_adim: bool = True) -> dict:
    async def olustur():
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
                email=_eposta(),
                hashed_password=sifre_hashle(SIFRE),
                ad_soyad="Platform Test",
                rol="sahip",
                platform_yoneticisi=True,
                iki_adim_aktif=iki_adim,
            )
            db.add(kullanici)
            await db.commit()
            await db.refresh(kullanici)
            return token_olustur(
                kullanici.id, kullanici.tenant_id, kullanici.rol, kullanici.token_surumu
            )

    return {"Authorization": f"Bearer {_db(client, olustur)}"}


@pytest.fixture(scope="module")
def platform(client):
    return _platform_baslik(client)


def _firma_olustur(client, platform, **ekstra) -> dict:
    sahip_email = _eposta()
    veri = {
        "firma_adi": _benzersiz("Test Firma"),
        "sahip_email": sahip_email,
        "sahip_ad_soyad": "Firma Sahibi",
    }
    veri.update(ekstra)
    yanit = client.post("/platform/firmalar", json=veri, headers=platform)
    assert yanit.status_code == 201, yanit.text
    govde = yanit.json()
    govde["sahip_email"] = sahip_email
    return govde


def _sahip_ac(client, platform, **ekstra) -> dict:
    """Firma + davet kabul + giris: {firma_id, email, headers, davet_token}."""
    firma = _firma_olustur(client, platform, **ekstra)
    token = firma["davet"]["token"]
    kabul = client.post(f"/auth/davet/{token}", json={"sifre": SIFRE})
    assert kabul.status_code == 200, kabul.text
    giris = client.post("/auth/login", data={"username": firma["sahip_email"], "password": SIFRE})
    assert giris.status_code == 200, giris.text
    return {
        "firma_id": firma["firma"]["id"],
        "email": firma["sahip_email"],
        "headers": {"Authorization": f"Bearer {giris.json()['access_token']}"},
        "token": token,
    }


# ------------------------------------------------------------------ yetki sinirlari


def test_firma_sahibi_platform_uclarini_goremez(client):
    giris = client.post(
        "/auth/login", data={"username": "sahip@esturizm.test", "password": "test1234"}
    )
    assert giris.status_code == 200, giris.text
    basliklar = {"Authorization": f"Bearer {giris.json()['access_token']}"}
    assert client.get("/platform/ozet", headers=basliklar).status_code == 404
    assert client.get("/platform/firmalar", headers=basliklar).status_code == 404


def test_kimliksiz_platform_istegi_reddedilir(client):
    assert client.get("/platform/ozet").status_code == 401


def test_platform_yoneticisi_2fa_olmadan_giremez(client):
    basliklar = _platform_baslik(client, iki_adim=False)
    yanit = client.get("/platform/ozet", headers=basliklar)
    assert yanit.status_code == 403
    assert "2FA" in yanit.json()["detail"]


def test_ip_izin_listesi(client, platform, monkeypatch):
    monkeypatch.setenv("PLATFORM_IZINLI_IPLER", "10.9.9.9")
    assert client.get("/platform/ozet", headers=platform).status_code == 403
    monkeypatch.delenv("PLATFORM_IZINLI_IPLER")
    assert client.get("/platform/ozet", headers=platform).status_code == 200


# ------------------------------------------------------------------ ozet / katalog / sistem


def test_ozet_katalog_ve_sistem(client, platform):
    ozet = client.get("/platform/ozet", headers=platform).json()
    for anahtar in ("firma", "kullanici", "bilet", "lisans_uyarilari", "son_24_saat"):
        assert anahtar in ozet
    katalog = client.get("/platform/modul-katalogu", headers=platform).json()
    anahtarlar = {m["anahtar"] for m in katalog["moduller"]}
    assert {"kargo", "kasa", "uetds", "online_kanal"} <= anahtarlar
    sistem = client.get("/platform/sistem", headers=platform).json()
    assert sistem["veritabani"] is True
    assert "yerel_yedek" in sistem and "dis_yedek" in sistem


def test_platform_ic_hesabi_firma_listesinde_gorunmez(client, platform):
    adlar = [f["firma_adi"] for f in client.get("/platform/firmalar", headers=platform).json()]
    assert "Platform Yonetimi" not in adlar


# ------------------------------------------------------------------ firma + davet akisi


def test_firma_olusturma_ve_davet_kabul(client, platform):
    firma = _firma_olustur(client, platform, plan="standart", maks_kullanici=5)
    token = firma["davet"]["token"]
    assert firma["firma"]["plan"] == "standart"
    assert firma["firma"]["aktif_mi"] is True

    bilgi = client.get(f"/auth/davet/{token}")
    assert bilgi.status_code == 200
    assert bilgi.json()["email"] == firma["sahip_email"]
    assert bilgi.json()["firma_adi"] == firma["firma"]["firma_adi"]

    # Zayif sifre reddedilir ve davet HARCANMAZ
    assert client.post(f"/auth/davet/{token}", json={"sifre": "kisa"}).status_code == 422

    kabul = client.post(f"/auth/davet/{token}", json={"sifre": SIFRE})
    assert kabul.status_code == 200
    assert kabul.json()["giris_yapildi"] is True

    # Ayni baglanti ikinci kez kullanilamaz; bilgi ucu da artik 404 doner
    assert client.post(f"/auth/davet/{token}", json={"sifre": SIFRE}).status_code == 404
    assert client.get(f"/auth/davet/{token}").status_code == 404

    giris = client.post("/auth/login", data={"username": firma["sahip_email"], "password": SIFRE})
    assert giris.status_code == 200
    ben = client.get(
        "/auth/me", headers={"Authorization": f"Bearer {giris.json()['access_token']}"}
    ).json()
    assert ben["rol"] == "sahip"
    assert ben["platform_yoneticisi"] is False
    assert "kargo" in ben["moduller"] and "online_kanal" not in ben["moduller"]


def test_ayni_ad_ve_eposta_ikinci_kez_acilamaz(client, platform):
    firma = _firma_olustur(client, platform)
    tekrar_ad = client.post(
        "/platform/firmalar",
        json={
            "firma_adi": firma["firma"]["firma_adi"].upper(),
            "sahip_email": _eposta(),
            "sahip_ad_soyad": "Baska Sahip",
        },
        headers=platform,
    )
    assert tekrar_ad.status_code == 409
    tekrar_mail = client.post(
        "/platform/firmalar",
        json={
            "firma_adi": _benzersiz("Baska Firma"),
            "sahip_email": firma["sahip_email"],
            "sahip_ad_soyad": "Baska Sahip",
        },
        headers=platform,
    )
    assert tekrar_mail.status_code == 409


def test_gecersiz_davet_tokeni_404(client):
    assert client.get("/auth/davet/olmayan-bir-token").status_code == 404
    assert client.post("/auth/davet/olmayan", json={"sifre": SIFRE}).status_code == 404


def test_iptal_edilen_davet_kabul_edilemez(client, platform):
    firma = _firma_olustur(client, platform)
    davet_id = firma["davet"]["id"]
    assert client.delete(f"/platform/davetler/{davet_id}", headers=platform).status_code == 204
    token = firma["davet"]["token"]
    assert client.post(f"/auth/davet/{token}", json={"sifre": SIFRE}).status_code == 404


# ------------------------------------------------------------------ askiya alma


def test_askiya_alinan_firma_calismaz_acilinca_calisir(client, platform):
    sahip = _sahip_ac(client, platform)
    assert client.get("/auth/me", headers=sahip["headers"]).status_code == 200

    askiya = client.post(
        f"/platform/firmalar/{sahip['firma_id']}/askiya-al",
        json={"neden": "Odeme yapilmadi"},
        headers=platform,
    )
    assert askiya.status_code == 200
    assert askiya.json()["aktif_mi"] is False

    # Acik oturum aninda duser, yeni giris de reddedilir
    assert client.get("/auth/me", headers=sahip["headers"]).status_code == 403
    giris = client.post("/auth/login", data={"username": sahip["email"], "password": SIFRE})
    assert giris.status_code == 403

    acik = client.post(f"/platform/firmalar/{sahip['firma_id']}/ac", headers=platform)
    assert acik.status_code == 200
    assert client.get("/auth/me", headers=sahip["headers"]).status_code == 200


# ------------------------------------------------------------------ moduller


def test_kapali_modul_403_acilinca_calisir(client, platform):
    sahip = _sahip_ac(client, platform, moduller=["kasa"])
    kargo = client.get("/kargolar", headers=sahip["headers"])
    assert kargo.status_code == 403
    assert "modul" in kargo.json()["detail"].lower()
    # Acik modul (kasa) ve cekirdek (hatlar) calisir
    assert client.get("/kasa/kategoriler", headers=sahip["headers"]).status_code != 403
    assert client.get("/hatlar", headers=sahip["headers"]).status_code != 403

    guncel = client.put(
        f"/platform/firmalar/{sahip['firma_id']}/moduller",
        json={"moduller": ["kasa", "kargo"]},
        headers=platform,
    )
    assert guncel.status_code == 200
    assert guncel.json()["moduller"] == ["kargo", "kasa"]
    assert client.get("/kargolar", headers=sahip["headers"]).status_code != 403


def test_bilinmeyen_modul_reddedilir(client, platform):
    firma = _firma_olustur(client, platform)
    yanit = client.put(
        f"/platform/firmalar/{firma['firma']['id']}/moduller",
        json={"moduller": ["kargo", "yok_boyle_modul"]},
        headers=platform,
    )
    assert yanit.status_code == 400


# ------------------------------------------------------------------ kullanici siniri


def test_maks_kullanici_siniri(client, platform):
    sahip = _sahip_ac(client, platform, maks_kullanici=1)
    sube = client.post("/subeler", json={"ad": _benzersiz("Sube")}, headers=sahip["headers"])
    assert sube.status_code == 201, sube.text
    yanit = client.post(
        "/kullanicilar",
        json={
            "email": _eposta(),
            "sifre": SIFRE,
            "ad_soyad": "Ikinci Kisi",
            "rol": "gise",
            "sube_id": sube.json()["id"],
        },
        headers=sahip["headers"],
    )
    assert yanit.status_code == 400
    assert "azami" in yanit.json()["detail"]


# ------------------------------------------------------------------ sifre sifirlama daveti / kullanici islemleri


def test_sifre_sifirlama_daveti(client, platform):
    sahip = _sahip_ac(client, platform)
    detay = client.get(f"/platform/firmalar/{sahip['firma_id']}", headers=platform).json()
    kullanici_id = detay["kullanicilar"][0]["id"]

    davet = client.post(
        f"/platform/firmalar/{sahip['firma_id']}/davetler",
        json={"tip": "sifre_sifirla", "kullanici_id": kullanici_id},
        headers=platform,
    )
    assert davet.status_code == 201, davet.text
    yeni_sifre = "Yeni1234sifre"
    kabul = client.post(f"/auth/davet/{davet.json()['token']}", json={"sifre": yeni_sifre})
    assert kabul.status_code == 200

    # Eski oturum ve eski sifre gecersiz; yeni sifre calisir
    assert client.get("/auth/me", headers=sahip["headers"]).status_code == 401
    eski = client.post("/auth/login", data={"username": sahip["email"], "password": SIFRE})
    assert eski.status_code == 401
    yeni = client.post("/auth/login", data={"username": sahip["email"], "password": yeni_sifre})
    assert yeni.status_code == 200


def test_sifirlama_2fa_aciksa_oturum_acmaz(client, platform):
    sahip = _sahip_ac(client, platform)
    detay = client.get(f"/platform/firmalar/{sahip['firma_id']}", headers=platform).json()
    kullanici_id = detay["kullanicilar"][0]["id"]

    async def iki_adim_ac():
        async with AsyncSessionLocal() as db:
            k = await db.get(User, kullanici_id)
            k.iki_adim_aktif = True
            await db.commit()

    _db(client, iki_adim_ac)

    davet = client.post(
        f"/platform/firmalar/{sahip['firma_id']}/davetler",
        json={"tip": "sifre_sifirla", "kullanici_id": kullanici_id},
        headers=platform,
    ).json()
    kabul = client.post(f"/auth/davet/{davet['token']}", json={"sifre": "Yeni1234sifre"})
    assert kabul.status_code == 200
    assert kabul.json()["giris_yapildi"] is False  # 2FA hala acik: kod olmadan oturum acilmaz

    # Ikinci davet 2FA'yi da sifirlar -> oturum acilir
    davet2 = client.post(
        f"/platform/firmalar/{sahip['firma_id']}/davetler",
        json={"tip": "sifre_sifirla", "kullanici_id": kullanici_id, "iki_adim_sifirla": True},
        headers=platform,
    ).json()
    kabul2 = client.post(f"/auth/davet/{davet2['token']}", json={"sifre": "Yeni1234sifre2"})
    assert kabul2.json()["giris_yapildi"] is True
    giris = client.post(
        "/auth/login", data={"username": sahip["email"], "password": "Yeni1234sifre2"}
    )
    assert giris.status_code == 200
    assert "access_token" in giris.json()  # 2FA artik kapali: dogrudan token


def test_oturumlari_kapat_ve_kilit_acma(client, platform):
    sahip = _sahip_ac(client, platform)
    detay = client.get(f"/platform/firmalar/{sahip['firma_id']}", headers=platform).json()
    kullanici_id = detay["kullanicilar"][0]["id"]

    kilit = client.post(f"/platform/kullanicilar/{kullanici_id}/kilidi-ac", headers=platform)
    assert kilit.status_code == 200
    assert "acildi" in kilit.json()

    kapat = client.post(f"/platform/kullanicilar/{kullanici_id}/oturumlari-kapat", headers=platform)
    assert kapat.status_code == 204
    assert client.get("/auth/me", headers=sahip["headers"]).status_code == 401


def test_kullaniciyi_pasife_alma(client, platform):
    sahip = _sahip_ac(client, platform)
    detay = client.get(f"/platform/firmalar/{sahip['firma_id']}", headers=platform).json()
    kullanici_id = detay["kullanicilar"][0]["id"]
    yanit = client.patch(
        f"/platform/kullanicilar/{kullanici_id}", json={"aktif_mi": False}, headers=platform
    )
    assert yanit.status_code == 200
    assert client.get("/auth/me", headers=sahip["headers"]).status_code == 401


def test_platform_hesabina_firma_uclarindan_dokunulamaz(client, platform):
    """Platform yoneticisi firma kullanicisi gibi davranip /platform/kullanicilar ile kendi
    ic hesabini degistiremez (yalniz firma kullanicilari hedeflenebilir)."""

    async def kendi_id():
        async with AsyncSessionLocal() as db:
            sonuc = await db.execute(
                select(User.id).where(User.platform_yoneticisi.is_(True)).limit(1)
            )
            return sonuc.scalar_one()

    platform_kullanici_id = _db(client, kendi_id)
    yanit = client.patch(
        f"/platform/kullanicilar/{platform_kullanici_id}",
        json={"aktif_mi": False},
        headers=platform,
    )
    assert yanit.status_code == 404


# ------------------------------------------------------------------ denetim / duyuru


def test_islemler_denetim_kaydina_duser(client, platform):
    firma = _firma_olustur(client, platform)
    firma_id = firma["firma"]["id"]
    client.patch(f"/platform/firmalar/{firma_id}", json={"notlar": "Gizli not"}, headers=platform)
    kayitlar = client.get(f"/platform/denetim?firma_id={firma_id}", headers=platform).json()
    islemler = {k["islem"] for k in kayitlar}
    assert {"firma_olustur", "firma_guncelle"} <= islemler
    # Serbest metin (not) denetim detayina KONMAZ, yalniz alan adi
    guncelleme = next(k for k in kayitlar if k["islem"] == "firma_guncelle")
    assert guncelleme["detay"] == {"alanlar": ["notlar"]}
    # Davet tokeni de hicbir denetim satirinda bulunmaz
    assert firma["davet"]["token"] not in str(kayitlar)


def test_duyuru_gonderme(client, platform):
    sahip = _sahip_ac(client, platform)
    baslik = _benzersiz("Planli bakim")
    yanit = client.post(
        "/platform/duyurular",
        json={
            "baslik": baslik,
            "icerik": "Gece 02:00'de kisa bakim var.",
            "firma_idleri": [sahip["firma_id"]],
        },
        headers=platform,
    )
    assert yanit.status_code == 201
    assert yanit.json()["gonderilen_firma"] == 1
    liste = client.get("/platform/duyurular", headers=platform).json()
    assert any(d["baslik"] == baslik for d in liste)


def test_firma_detayi_ve_listesi(client, platform):
    sahip = _sahip_ac(client, platform, lisans_bitis="2000-01-01", aylik_ucret="1500.00")
    detay = client.get(f"/platform/firmalar/{sahip['firma_id']}", headers=platform).json()
    assert detay["lisans_durumu"] == "bitti"
    assert len(detay["kullanicilar"]) == 1
    assert detay["kullanicilar"][0]["email"] == sahip["email"]
    assert "kayit_sayilari" in detay
    liste = client.get("/platform/firmalar?arama=Test+Firma", headers=platform).json()
    assert any(f["id"] == sahip["firma_id"] for f in liste)
    askida = client.get("/platform/firmalar?durum=askida", headers=platform).json()
    assert all(f["aktif_mi"] is False for f in askida)
