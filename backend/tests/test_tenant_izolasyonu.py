"""6 Ekim 2026 (altyapi/guvenlik turu): FIRMALAR ARASI IZOLASYON testi. Urun ileride baska
otobus firmalarina satilacagi icin "B firmasinin kullanicisi A firmasinin verisini ne
listede gorur ne de id tahmin ederek okuyabilir/degistirebilir" garantisi test altinda olmali.

B firmasi test icinde dogrudan veritabanina kurulur (tenant + sahip kullanici). A firmasi
mevcut seed firmasi (Pilotfirma). id'li uclarda 403 (yetki) de 404 (bulunamadi) de kabul
edilir - ASIL kural: 200 donmemesi ve listelerde A'nin kayitlarinin gorunmemesi."""

import asyncio
import uuid

import pytest
from sqlalchemy.ext.asyncio import create_async_engine
from starlette.websockets import WebSocketDisconnect

from app import yetkiler
from app.db import DATABASE_URL
from app.models import Tenant, User, YetkiGrubu
from app.security import sifre_hashle


async def _b_firmasini_kur(email: str) -> None:
    engine = create_async_engine(DATABASE_URL)
    try:
        from sqlalchemy.ext.asyncio import AsyncSession

        async with AsyncSession(engine) as db:
            tenant = Tenant(
                firma_adi=f"Izolasyon Test Firmasi {uuid.uuid4().hex[:6]}", plan="trial"
            )
            db.add(tenant)
            await db.flush()
            # B'nin sahibine TUM yetkiler verilir: aksi halde yetki_gerekli() uclari 403 donerdi
            # ve test "izolasyon sayesinde" degil "yetkisiz oldugu icin" gecmis olurdu.
            grup = YetkiGrubu(
                tenant_id=tenant.id, ad="B Sahip", aciklama="test", yetkiler=yetkiler.TUM_YETKILER
            )
            db.add(grup)
            await db.flush()
            db.add(
                User(
                    tenant_id=tenant.id,
                    email=email,
                    hashed_password=sifre_hashle("test1234"),
                    ad_soyad="B Firmasi Sahibi",
                    rol="sahip",
                    yetki_grubu_id=grup.id,
                )
            )
            await db.commit()
    finally:
        await engine.dispose()


def _giris(client, email):
    yanit = client.post("/auth/login", data={"username": email, "password": "test1234"})
    assert yanit.status_code == 200, yanit.text
    return yanit.json()["access_token"]


@pytest.fixture(scope="module")
def ortam(client):
    """A firmasinda (seed) birkac kayit olusturur, B firmasini kurar."""
    a_token = _giris(client, "sahip@esturizm.test")
    a = {"Authorization": f"Bearer {a_token}"}
    op = {"Authorization": f"Bearer {_giris(client, 'operasyon@esturizm.test')}"}

    hat = client.post(
        "/hatlar",
        json={
            "ad": f"Izolasyon Hat {uuid.uuid4().hex[:6]}",
            "duraklar": [{"ad": "X"}, {"ad": "Y"}],
        },
        headers=op,
    ).json()
    arac = client.post(
        "/araclar",
        json={
            "plaka": f"TEST {uuid.uuid4().hex[:6].upper()}",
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
    musteri = client.post(
        "/musteriler", json={"ad_soyad": f"Test Musteri {uuid.uuid4().hex[:8]}"}, headers=a
    ).json()
    sube = client.post(
        "/subeler", json={"ad": f"Test Sube {uuid.uuid4().hex[:8]}"}, headers=a
    ).json()
    kullanicilar = client.get("/kullanicilar", headers=a).json()

    b_email = f"test-{uuid.uuid4().hex[:10]}@esturizm.test"
    asyncio.run(_b_firmasini_kur(b_email))
    b_token = _giris(client, b_email)
    return {
        "b": {"Authorization": f"Bearer {b_token}"},
        "b_token": b_token,
        "hat": hat["id"],
        "arac": arac["id"],
        "sefer": sefer["id"],
        "musteri": musteri["id"],
        "sube": sube["id"],
        "a_kullanici_idleri": {k["id"] for k in kullanicilar},
    }


def test_b_firmasi_listelerde_a_verisini_gormez(client, ortam):
    b = ortam["b"]
    beklenen_bos = {
        "/hatlar": ortam["hat"],
        "/araclar": ortam["arac"],
        "/musteriler": ortam["musteri"],
        "/subeler": ortam["sube"],
    }
    for yol, a_id in beklenen_bos.items():
        yanit = client.get(yol, headers=b)
        assert yanit.status_code == 200, (yol, yanit.text)
        assert a_id not in {k["id"] for k in yanit.json()}, f"{yol}: A firmasinin kaydi sizdi"

    kullanicilar = client.get("/kullanicilar", headers=b)
    assert kullanicilar.status_code == 200, kullanicilar.text
    assert not ({k["id"] for k in kullanicilar.json()} & ortam["a_kullanici_idleri"])

    seferler = client.get("/seferler", headers=b)
    assert seferler.status_code == 200, seferler.text
    assert ortam["sefer"] not in {s["id"] for s in seferler.json()}


def test_b_firmasi_a_kayitlarina_id_ile_erisemez(client, ortam):
    b = ortam["b"]
    denemeler = [
        ("get", f"/musteriler/{ortam['musteri']}", None),
        ("get", f"/subeler/{ortam['sube']}", None),
        ("get", f"/seferler/{ortam['sefer']}/koltuklar", None),
        ("get", f"/hatlar/{ortam['hat']}/kurallar", None),
        ("get", f"/hatlar/{ortam['hat']}/kesintiler", None),
        ("patch", f"/hatlar/{ortam['hat']}", {"ad": "ele-gecirildi"}),
        ("patch", f"/araclar/{ortam['arac']}", {"plaka": "ELE GECIRILDI"}),
        ("patch", f"/musteriler/{ortam['musteri']}", {"ad_soyad": "ele-gecirildi"}),
        ("patch", f"/subeler/{ortam['sube']}", {"ad": "ele-gecirildi"}),
        ("patch", f"/seferler/{ortam['sefer']}/taban-fiyat", {"taban_fiyat": "1.00"}),
        ("post", f"/seferler/{ortam['sefer']}/koltuklar/1/kilitle", None),
    ]
    for yontem, yol, govde in denemeler:
        yanit = getattr(client, yontem)(yol, headers=b, **({"json": govde} if govde else {}))
        assert yanit.status_code in (403, 404, 422), (yontem, yol, yanit.status_code, yanit.text)

    for a_kullanici_id in list(ortam["a_kullanici_idleri"])[:2]:
        yanit = client.get(f"/kullanicilar/{a_kullanici_id}", headers=b)
        assert yanit.status_code in (403, 404), yanit.text


def test_b_firmasi_a_seferinin_canli_yayinina_baglanamaz(client, ortam):
    with client.websocket_connect(f"/ws/seferler/{ortam['sefer']}/koltuklar") as ws:
        ws.send_text(ortam["b_token"])
        with pytest.raises(WebSocketDisconnect) as hata:
            ws.receive_text()
        assert hata.value.code == 4403
