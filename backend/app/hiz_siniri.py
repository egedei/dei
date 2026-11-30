"""7 Ekim 2026 (altyapi/guvenlik turu): genel API hiz siniri (rate limit).

Giris denemelerinin kendi korumasi zaten var (bkz. giris_korumasi.py). Bu dosya KALAN
butun uclari kapsar: tek bir IP adresi kisa surede cok fazla istek atarsa (hatali bir
istemci, tarama/otomatik saldiri, ileride bir platform entegrasyonundaki dongu) 429 doner
ve sunucuyu/veritabanini bogmasi engellenir. Redis sabit-pencere sayaci (60 sn):

  - "genel" kova: IP basina dakikada GENEL_LIMIT istek (varsayilan 1200 = saniyede 20,
    bir ofisteki onlarca calisanin ayni internet cikisindan normal kullanimina rahat yeter)
  - "auth" kova: /auth/* uclari (giris, 2FA, sifre...) IP basina dakikada AUTH_LIMIT (60);
    /auth/me bunun disinda (sayfa yuklemede cagriliyor)

/saglik (konteyner saglik kontrolu) sayilmaz. Redis'e ulasilamazsa koruma "acik birakilir"
(fail-open): Redis'in cokmesi tum firmanin calismasini durdurmasin. Varsayilan olarak sadece
canlida (APP_ENV=canli) ya da HIZ_SINIRI=1 iken aktif. Limitler HIZ_SINIRI_GENEL ve
HIZ_SINIRI_AUTH ortam degiskenleriyle ayarlanabilir.

NOT: Sinir IP basinadir; ayni IP'yi paylasan bircok kullanici (ofis NAT'i) ortak bir kovayi
kullanir, bu yuzden genel limit bilincli olarak genis tutuldu."""

import logging
import os

from fastapi import Request
from fastapi.responses import JSONResponse
from redis.exceptions import RedisError

from app.config import CANLI_MI
from app.kilit import redis_client

logger = logging.getLogger(__name__)

PENCERE_SANIYE = 60
GENEL_LIMIT = int(os.environ.get("HIZ_SINIRI_GENEL", "1200"))
AUTH_LIMIT = int(os.environ.get("HIZ_SINIRI_AUTH", "60"))
ATLANACAK_YOLLAR = {"/saglik"}
ANAHTAR_ONEKI = "hiz"  # testler benzersiz bir onek kullanip kendi sayaclarini ayirir


def aktif_mi() -> bool:
    return CANLI_MI or os.environ.get("HIZ_SINIRI", "") == "1"


def _kova(yol: str) -> tuple[str, int]:
    if yol.startswith("/auth/") and yol != "/auth/me":
        return "auth", AUTH_LIMIT
    return "genel", GENEL_LIMIT


async def _say(anahtar: str) -> tuple[int, int]:
    """Sayaci artirir, (sayi, kalan_saniye) doner."""
    sayi = await redis_client.incr(anahtar)
    kalan = await redis_client.ttl(anahtar)
    if sayi == 1 or kalan < 0:  # kalan<0: bir sebeple TTL'siz kalmis anahtari da toparla
        await redis_client.expire(anahtar, PENCERE_SANIYE)
        kalan = PENCERE_SANIYE
    return sayi, kalan


async def hiz_siniri_middleware(request: Request, call_next):
    if request.url.path in ATLANACAK_YOLLAR or not aktif_mi():
        return await call_next(request)
    ip = request.client.host if request.client else "bilinmiyor"
    kova, limit = _kova(request.url.path)
    try:
        sayi, kalan = await _say(f"{ANAHTAR_ONEKI}:{kova}:{ip}")
    except RedisError:
        logger.warning("Hiz siniri: Redis'e ulasilamadi, kontrol atlandi")
        return await call_next(request)
    if sayi > limit:
        return JSONResponse(
            status_code=429,
            content={"detail": "Cok fazla istek. Biraz bekleyip tekrar deneyin."},
            headers={"Retry-After": str(max(kalan, 1))},
        )
    return await call_next(request)
