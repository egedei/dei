import os

import jwt
from fastapi import Depends, HTTPException, Request, status
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import CSRF_BASLIGI, CSRF_DEGERI, OTURUM_CEREZI
from app.db import get_db
from app.models import Tenant, User, YetkiGrubu
from app.moduller import yoldan_modul
from app.security import token_coz

# tokenUrl, Swagger UI'daki "Authorize" butonunun hangi endpoint'e giris yapacagini soyler.
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="auth/login", auto_error=False)

_GUVENLI_METODLAR = {"GET", "HEAD", "OPTIONS"}


async def get_current_user(
    request: Request,
    bearer_token: str | None = Depends(oauth2_scheme),
    db: AsyncSession = Depends(get_db),
) -> User:
    """Token'i Authorization: Bearer basligindan (API istemcileri/testler) ya da, baslik yoksa,
    httpOnly oturum cerezinden (tarayici) alir, cozer, ait oldugu kullaniciyi getirir.
    Token yok/gecersiz/suresi dolmus ya da kullanici bulunamazsa 401 doner.
    Cerezle gelen state-degistiren isteklerde CSRF basligi zorunludur (yoksa 403)."""
    kimlik_hatasi = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Gecersiz veya suresi dolmus token",
        headers={"WWW-Authenticate": "Bearer"},
    )
    token = bearer_token
    if token is None:
        token = request.cookies.get(OTURUM_CEREZI)
        if token is None:
            raise kimlik_hatasi
        if (
            request.method not in _GUVENLI_METODLAR
            and request.headers.get(CSRF_BASLIGI) != CSRF_DEGERI
        ):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Gecersiz istek kaynagi (CSRF korumasi)",
            )
    try:
        payload = token_coz(token)
        if payload.get("amac"):  # 2FA gecici tokeni oturum yerine GECMEZ
            raise kimlik_hatasi
        user_id = int(payload.get("sub"))
    except (jwt.PyJWTError, TypeError, ValueError):
        raise kimlik_hatasi

    kullanici = await db.get(User, user_id)
    if kullanici is None or not kullanici.aktif_mi:
        raise kimlik_hatasi
    # Sifre degisince token_surumu artar -> eski tokenlar (claim'i olmayanlar 0 sayilir) duser.
    if payload.get("sv", 0) != kullanici.token_surumu:
        raise kimlik_hatasi

    # 8 Ekim 2026 (platform yonetimi): askiya alinan firmanin HICBIR kullanicisi (acik oturumlari
    # dahil) calisamaz; kapali moduller de 403 doner. Tenant, bu istekte ayni oturumdan tekrar
    # okunsa bile ek sorgu yaratmaz (SQLAlchemy kimlik haritasi).
    tenant = await db.get(Tenant, kullanici.tenant_id)
    if tenant is None or not tenant.aktif_mi:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Firma hesabi askiya alindi, platform yoneticisiyle iletisime gecin",
        )
    if tenant.tip != "platform":
        modul = yoldan_modul(request.url.path)
        if modul is not None and modul not in (tenant.moduller or []):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Bu modul firmaniz icin acik degil",
            )
    return kullanici


def rol_gerekli(*izinli_roller: str):
    """RBAC'in kalbi: belirtilen rollerden birine sahip olmayan kullaniciyi 403 ile reddeden
    bir FastAPI dependency uretir. Kullanimi: Depends(rol_gerekli("sahip", "muhasebe"))"""

    async def kontrol(kullanici: User = Depends(get_current_user)) -> User:
        if kullanici.rol not in izinli_roller:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Bu islem icin yetkin yok (gerekli rol: {', '.join(izinli_roller)})",
            )
        return kullanici

    return kontrol


def yetki_gerekli(*gerekli_yetkiler: str):
    """Atomik yetki sistemi (Oasis 'Yetki Gruplari' sablonlarindan esinlenerek,
    15 Eylul 2026 sentezinde eklendi). rol_gerekli()'nin daha ince taneli
    kardesi - yeni gelistirilen modullerde kullanilacak (mevcut ~30 endpoint
    kasitli olarak rol_gerekli()'de birakildi, gecis kademeli olacak).

    Kullanicinin atanmis bir YetkiGrubu'nun GEREKLI YETKILERIN HEPSINE sahip
    olmasini ister. Henuz bir yetki_grubu atanmamis kullanici (yetki_grubu_id=None)
    hicbir yetki_gerekli() kontrolunu gecemez - guvenli varsayilan budur.
    Kullanimi: Depends(yetki_gerekli(yetkiler.RAPOR_GORUNTULE))"""

    async def kontrol(
        kullanici: User = Depends(get_current_user),
        db: AsyncSession = Depends(get_db),
    ) -> User:
        if kullanici.yetki_grubu_id is None:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Bu kullaniciya henuz bir yetki grubu atanmamis",
            )
        grup = await db.get(YetkiGrubu, kullanici.yetki_grubu_id)
        if grup is None or not grup.aktif_mi:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Atanmis yetki grubu bulunamadi ya da pasif",
            )
        sahip_oldugu = set(grup.yetkiler)
        eksikler = [y for y in gerekli_yetkiler if y not in sahip_oldugu]
        if eksikler:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Bu islem icin eksik yetki(ler): {', '.join(eksikler)}",
            )
        return kullanici

    return kontrol


def platform_izinli_ipler() -> set[str]:
    """PLATFORM_IZINLI_IPLER (virgullu, opsiyonel): doluysa /platform/* SADECE bu IP'lerden
    erisilebilir (orn. ofis IP'si). Bos birakilirsa kisitlama yoktur."""
    ham = os.environ.get("PLATFORM_IZINLI_IPLER", "")
    return {ip.strip() for ip in ham.split(",") if ip.strip()}


async def platform_gerekli(request: Request, kullanici: User = Depends(get_current_user)) -> User:
    """8 Ekim 2026 (platform yonetimi): /platform/* uclari icin. Sartlar: (1) hesap
    platform_yoneticisi, (2) 2FA ACIK (zorunlu), (3) varsa IP izin listesi. Platform
    yoneticisi olmayan biri icin uclarin varligini bile belli etmemek adina 404 doner."""
    if not kullanici.platform_yoneticisi:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Not Found")
    izinli = platform_izinli_ipler()
    ip = request.client.host if request.client else ""
    if izinli and ip not in izinli:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Platform yonetimine bu agdan erisilemez",
        )
    if not kullanici.iki_adim_aktif:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Platform yonetimi icin iki adimli dogrulama (2FA) zorunlu",
        )
    return kullanici
