"""8 Ekim 2026 (platform yonetimi): "sistem sagligi" ekrani icin okuma-sadece kontroller.
Hicbir sey degistirmez; kaynak eksikse (orn. yerelde yedek klasoru yok) sessizce 'yok' der."""

import os
import shutil
from datetime import UTC, datetime
from pathlib import Path

from redis.exceptions import RedisError
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app import giris_korumasi, hiz_siniri
from app.config import CANLI_MI
from app.kilit import redis_client

YEDEK_KLASORU = Path(os.environ.get("YEDEK_KLASORU", "/yedekler"))
DIS_YEDEK_DURUM_DOSYASI = "dis-yedek-durum.txt"


def _yas_saat(zaman: datetime) -> float:
    return round((datetime.now(UTC) - zaman).total_seconds() / 3600, 1)


def yerel_yedek_durumu() -> dict:
    """Gecelik veritabani dokumleri (sunucuda ~/otobus-erp/yedekler, konteynere salt-okunur)."""
    try:
        dosyalar = sorted(YEDEK_KLASORU.glob("*.dump"), key=lambda f: f.stat().st_mtime)
    except OSError:
        dosyalar = []
    if not dosyalar:
        return {"var": False}
    son = dosyalar[-1]
    bilgi = son.stat()
    zaman = datetime.fromtimestamp(bilgi.st_mtime, UTC)
    return {
        "var": True,
        "adet": len(dosyalar),
        "son_dosya": son.name,
        "son_tarih": zaman.isoformat(),
        "boyut": bilgi.st_size,
        "yas_saat": _yas_saat(zaman),
    }


def dis_yedek_durumu() -> dict:
    """Sunucu disi (Storage Box) kopya: scripts/yedek_disari_kopyala.sh her calismada
    yedekler/dis-yedek-durum.txt dosyasina 'tamam|zaman|dosya|boyut' ya da 'hata|zaman' yazar."""
    try:
        ham = (YEDEK_KLASORU / DIS_YEDEK_DURUM_DOSYASI).read_text(encoding="utf-8").strip()
    except OSError:
        return {"durum": "bilinmiyor"}
    parcalar = ham.split("|")
    try:
        zaman = datetime.fromisoformat(parcalar[1].replace("Z", "+00:00"))
    except (IndexError, ValueError):
        return {"durum": "bilinmiyor"}
    sonuc = {"durum": parcalar[0], "tarih": zaman.isoformat(), "yas_saat": _yas_saat(zaman)}
    if parcalar[0] == "tamam" and len(parcalar) >= 4:
        sonuc["dosya"] = parcalar[2]
        sonuc["boyut"] = int(parcalar[3]) if parcalar[3].isdigit() else None
    return sonuc


def disk_durumu() -> dict:
    try:
        toplam, kullanilan, bos = shutil.disk_usage("/")
    except OSError:
        return {}
    return {"toplam": toplam, "kullanilan": kullanilan, "bos": bos}


async def tum_durum(db: AsyncSession) -> dict:
    try:
        await db.execute(text("SELECT 1"))
        veritabani = True
    except Exception:
        veritabani = False
    try:
        redis = bool(await redis_client.ping())
    except (RedisError, OSError):
        redis = False
    surum = None
    try:
        surum = (await db.execute(text("SELECT version_num FROM alembic_version"))).scalar()
    except Exception:
        pass
    return {
        "veritabani": veritabani,
        "redis": redis,
        "migration_surumu": surum,
        "canli_mod": CANLI_MI,
        "hiz_siniri_aktif": hiz_siniri.aktif_mi(),
        "giris_korumasi_aktif": giris_korumasi.aktif_mi(),
        "yerel_yedek": yerel_yedek_durumu(),
        "dis_yedek": dis_yedek_durumu(),
        "disk": disk_durumu(),
        "sunucu_zamani": datetime.now(UTC).isoformat(),
    }
