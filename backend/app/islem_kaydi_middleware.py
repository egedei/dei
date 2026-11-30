"""6 Ekim 2026: degistirici her istegi (POST/PUT/PATCH/DELETE) denetim tablosuna yazar.
Kimlik, Authorization basligindaki ya da (tarayicida) oturum cerezindeki JWT'den cozulur (ek DB sorgusu yok); token yoksa/gecersizse
(orn. basarisiz giris) kayit atilmaz - giris denemeleri zaten giris_denemeleri tablosunda.
Yazma isi yanit gonderildikten SONRA yapilir ve hata verirse sessizce yutulur: denetim
kaydi bir sebeple yazilamasa bile kullanicinin islemi asla bozulmaz."""

import logging

import jwt
from fastapi import Request

from app.config import OTURUM_CEREZI
from app.db import AsyncSessionLocal
from app.models import IslemKaydi
from app.security import token_coz

logger = logging.getLogger(__name__)

DEGISTIRICI_YONTEMLER = {"POST", "PUT", "PATCH", "DELETE"}
ATLANACAK_YOLLAR = {"/auth/login"}
# Davet baglantisinin yolu gizli token icerir (/auth/davet/{token}); yola yazilmasin.
ATLANACAK_YOL_ONEKLERI = ("/auth/davet/",)


async def islem_kaydi_middleware(request: Request, call_next):
    yanit = await call_next(request)
    yol = request.url.path
    if (
        request.method in DEGISTIRICI_YONTEMLER
        and yol not in ATLANACAK_YOLLAR
        and not yol.startswith(ATLANACAK_YOL_ONEKLERI)
    ):
        await _kaydet(request, yanit.status_code)
    return yanit


async def _kaydet(request: Request, durum_kodu: int) -> None:
    baslik = request.headers.get("authorization", "")
    if baslik.lower().startswith("bearer "):
        token = baslik[7:]
    else:
        token = request.cookies.get(OTURUM_CEREZI)
    if not token:
        return
    try:
        payload = token_coz(token)
        kullanici_id = int(payload["sub"])
        tenant_id = int(payload["tenant_id"])
    except (jwt.PyJWTError, KeyError, TypeError, ValueError):
        return
    try:
        async with AsyncSessionLocal() as db:
            db.add(
                IslemKaydi(
                    tenant_id=tenant_id,
                    user_id=kullanici_id,
                    yontem=request.method,
                    yol=request.url.path[:500],
                    durum_kodu=durum_kodu,
                )
            )
            await db.commit()
    except Exception:
        logger.exception("Islem kaydi yazilamadi")
