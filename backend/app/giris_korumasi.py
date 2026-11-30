"""6 Ekim 2026 (altyapi/guvenlik turu): /auth/login icin kaba-kuvvet (brute-force) korumasi.

Basarisiz girisler ZATEN giris_denemeleri tablosuna yaziliyordu ama hic bir
sinir yoktu - biri bir hesabin sifresini sinirsiz deneyebilirdi. Burada Redis
(koltuk kilidi icin zaten kullanilan ayni sunucu) ile iki sayac tutuluyor:

  - e-posta basina: ardisik 5 basarisiz denemeden sonra 15 dakika kilit
  - IP basina: 15 dakikada 30 basarisiz deneme (tek kaynaktan cok hesap denemeyi keser)

Kilitliyken DOGRU sifre bile reddedilir (429) - aksi halde saldirgan kilit
sirasinda dogru sifreyi bulup yine girebilirdi. Basarili girisler e-posta
sayacini sifirlar. Redis'e ulasilamazsa koruma "acik birakilir" (fail-open):
Redis'in cokmesi tum firmanin girisini kilitlemesin diye bilincli secim.

Varsayilan olarak sadece canlida (APP_ENV=canli) ya da GIRIS_KORUMASI=1 iken
aktif - gelistirmede Ege'nin kendi yanlis sifre denemeleri onu kilitlemesin ve
pytest'in seed hesaplarla yaptigi basarisiz giris testleri birbirini kilitlemesin.
"""

import logging
import os

from redis.exceptions import RedisError

from app.config import CANLI_MI
from app.kilit import redis_client

logger = logging.getLogger(__name__)

PENCERE_SANIYE = 15 * 60
EPOSTA_LIMIT = 5
IP_LIMIT = 30


def aktif_mi() -> bool:
    return CANLI_MI or os.environ.get("GIRIS_KORUMASI", "") == "1"


def _anahtarlar(email: str, ip: str) -> tuple[str, str]:
    return f"giris_hata:e:{email.strip().lower()}", f"giris_hata:ip:{ip}"


async def kilit_suresi(email: str, ip: str) -> int | None:
    """Kilitliyse kalan saniyeyi, degilse None doner."""
    if not aktif_mi():
        return None
    try:
        for anahtar, limit in zip(_anahtarlar(email, ip), (EPOSTA_LIMIT, IP_LIMIT), strict=True):
            sayi = await redis_client.get(anahtar)
            if sayi is not None and int(sayi) >= limit:
                return max(await redis_client.ttl(anahtar), 1)
    except RedisError:
        logger.warning("Giris korumasi: Redis'e ulasilamadi, kontrol atlandi")
    return None


async def basarisiz_say(email: str, ip: str) -> None:
    if not aktif_mi():
        return
    try:
        for anahtar, limit in zip(_anahtarlar(email, ip), (EPOSTA_LIMIT, IP_LIMIT), strict=True):
            sayi = await redis_client.incr(anahtar)
            # Pencere ilk hatada baslar; limite ulasilinca kilit tam PENCERE_SANIYE surer.
            if sayi == 1 or sayi == limit:
                await redis_client.expire(anahtar, PENCERE_SANIYE)
    except RedisError:
        logger.warning("Giris korumasi: Redis'e ulasilamadi, sayac artirilamadi")


async def basarili_temizle(email: str, ip: str) -> None:
    if not aktif_mi():
        return
    try:
        await redis_client.delete(_anahtarlar(email, ip)[0])
    except RedisError:
        logger.warning("Giris korumasi: Redis'e ulasilamadi, sayac sifirlanamadi")


async def eposta_kilidini_ac(email: str) -> bool:
    """8 Ekim 2026 (platform yonetimi): platform yoneticisi, firma personelinin e-posta bazli
    giris kilidini (5 hatali deneme) el ile kaldirabilir. IP sayaci DOKUNULMAZ."""
    try:
        return bool(await redis_client.delete(_anahtarlar(email, "")[0]))
    except RedisError:
        logger.warning("Giris korumasi: Redis'e ulasilamadi, kilit acilamadi")
        return False
