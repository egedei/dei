"""Hat/durak/ucret testleri - Faz 1, Hafta 6: guzergah ve durak/kanal bazli fiyatlandirma.

Bu testler ARTIK seed.py'nin olusturdugu hatta BAGIMLI DEGIL (6 Ekim 2026): seed
hatti Hat Yonetimi'nden silinebiliyor (soft delete, aktif_mi=False -> GET /hatlar
listesinden kaybolur) ve test paketi gercek, kalici bir local Postgres kullandigi
icin veritabaninda o hatta guvenilemez. Bunun yerine modul basina TEK bir ornek hat
kuruluyor (POST /hatlar + 5 durak, ucretler dogrudan veritabanina - ucretleri
olusturan bir API ucu yok, bkz. app/schemas.py::HatOlustur docstring'i) ve
modul bitince soft-delete ile temizleniyor."""

import asyncio
import uuid
from decimal import Decimal
from itertools import combinations

import pytest
from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine

from app.db import DATABASE_URL
from app.models.route import Ucret

DURAK_ADLARI = ["AŞTİ", "Akköprü", "Keçiören Köprü", "Mamak Köprü", "Kırıkkale Otogar"]
SABIT_FIYAT = Decimal("200.00")


def _giris_yap(client, email: str, sifre: str = "test1234") -> str:
    yanit = client.post("/auth/login", data={"username": email, "password": sifre})
    assert yanit.status_code == 200, yanit.text
    return yanit.json()["access_token"]


async def _ucretleri_ekle(hat_id: int, duraklar: list[dict]) -> None:
    # Ayri bir engine: TestClient kendi event loop'unu (baska bir thread'de) kullaniyor,
    # onun baglanti havuzunu paylasmak "farkli event loop" hatasi verirdi.
    engine = create_async_engine(DATABASE_URL)
    try:
        async with AsyncSession(engine) as db:
            for binis, inis in combinations(duraklar, 2):
                for kanal in ("gise", "online"):
                    db.add(
                        Ucret(
                            hat_id=hat_id,
                            binis_durak_id=binis["id"],
                            inis_durak_id=inis["id"],
                            kanal=kanal,
                            fiyat=SABIT_FIYAT,
                        )
                    )
            await db.commit()
    finally:
        await engine.dispose()


@pytest.fixture(scope="module")
def ornek_hat(client):
    op_headers = {"Authorization": f"Bearer {_giris_yap(client, 'operasyon@esturizm.test')}"}
    yanit = client.post(
        "/hatlar",
        json={
            "ad": f"Hat Testi {uuid.uuid4().hex[:6]}",
            "duraklar": [{"ad": ad} for ad in DURAK_ADLARI],
        },
        headers=op_headers,
    )
    assert yanit.status_code == 201, yanit.text
    hat = yanit.json()
    hat["duraklar"] = sorted(hat["duraklar"], key=lambda d: d["sira"])
    asyncio.run(_ucretleri_ekle(hat["id"], hat["duraklar"]))
    yield hat
    client.delete(f"/hatlar/{hat['id']}", headers=op_headers)


def test_gise_hatlari_listeleyebilir(client, ornek_hat):
    token = _giris_yap(client, "gise@esturizm.test")
    yanit = client.get("/hatlar", headers={"Authorization": f"Bearer {token}"})
    assert yanit.status_code == 200

    hatlar = yanit.json()
    assert len(hatlar) >= 1

    hat = next((h for h in hatlar if h["id"] == ornek_hat["id"]), None)
    assert hat is not None, "ornek hat gise kullanicisinin hat listesinde yok"
    assert [d["ad"] for d in sorted(hat["duraklar"], key=lambda d: d["sira"])] == DURAK_ADLARI


def test_ucret_sabit_fiyat_donuyor(client, ornek_hat):
    token = _giris_yap(client, "gise@esturizm.test")
    headers = {"Authorization": f"Bearer {token}"}

    duraklar = {d["ad"]: d["id"] for d in ornek_hat["duraklar"]}

    for kanal in ("gise", "online"):
        yanit = client.get(
            f"/hatlar/{ornek_hat['id']}/ucret",
            params={
                "binis_durak_id": duraklar["AŞTİ"],
                "inis_durak_id": duraklar["Kırıkkale Otogar"],
                "kanal": kanal,
            },
            headers=headers,
        )
        assert yanit.status_code == 200, yanit.text
        assert yanit.json()["fiyat"] == "200.00"


def test_tanimsiz_durak_cifti_404_doner(client, ornek_hat):
    token = _giris_yap(client, "gise@esturizm.test")
    headers = {"Authorization": f"Bearer {token}"}

    yanit = client.get(
        f"/hatlar/{ornek_hat['id']}/ucret",
        params={"binis_durak_id": 99999, "inis_durak_id": 88888, "kanal": "gise"},
        headers=headers,
    )
    assert yanit.status_code == 404
