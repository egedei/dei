"""8 Ekim 2026 (platform yonetimi): davet baglantisini kabul etme (kimlik GEREKTIRMEZ - baglanti
sahibi kisi henuz hesaba sahip degil ya da sifresini unuttu). Guvenlik: 256 bitlik rastgele
token (tahmin edilemez), tek kullanimlik, 7 gun gecerli, veritabaninda yalnizca HMAC ozeti;
gecersiz/kullanilmis/suresi dolmus hepsi AYNI 404'u doner (ayrim yapmaz)."""

from datetime import UTC, datetime

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app import yetkiler
from app.davet import token_ozeti
from app.db import get_db
from app.models import Davet, KurtarmaKodu, Tenant, User, YetkiGrubu
from app.oturum_cerezi import cerezi_ayarla
from app.schemas_platform import DavetKabul
from app.security import sifre_hashle, token_olustur

router = APIRouter(prefix="/auth/davet", tags=["Davet"])


async def _gecerli_davet(db: AsyncSession, token: str, kilitle: bool = False):
    gecersiz = HTTPException(
        status.HTTP_404_NOT_FOUND, detail="Davet baglantisi gecersiz veya suresi dolmus"
    )
    sorgu = select(Davet).where(Davet.token_ozeti == token_ozeti(token))
    if kilitle:
        sorgu = sorgu.with_for_update()
    davet = (await db.execute(sorgu)).scalar_one_or_none()
    if (
        davet is None
        or davet.kullanildi_tarihi is not None
        or davet.iptal_edildi
        or davet.son_gecerlilik <= datetime.now(UTC)
    ):
        raise gecersiz
    tenant = await db.get(Tenant, davet.tenant_id)
    if tenant is None or not tenant.aktif_mi:
        raise gecersiz
    return davet, tenant


@router.get("/{token}")
async def davet_bilgisi(token: str, db: AsyncSession = Depends(get_db)):
    davet, tenant = await _gecerli_davet(db, token)
    return {
        "tip": davet.tip,
        "firma_adi": tenant.firma_adi,
        "email": davet.email,
        "ad_soyad": davet.ad_soyad,
        "iki_adim_sifirlanacak": davet.iki_adim_sifirla,
        "son_gecerlilik": davet.son_gecerlilik,
    }


@router.post("/{token}")
async def davet_kabul(
    token: str,
    veri: DavetKabul,
    response: Response,
    db: AsyncSession = Depends(get_db),
):
    """yeni_kullanici: sahip hesabini olusturur ve oturumu acar (arayuz hemen 2FA kurulumuna
    yonlendirir). sifre_sifirla: sifreyi degistirir, eski TUM oturumlari dusurur; 2FA hesapta
    hala aciksa oturum ACILMAZ (kisi normal girisle sifre + kod girer)."""
    davet, tenant = await _gecerli_davet(db, token, kilitle=True)

    if davet.tip == "yeni_kullanici":
        if await db.scalar(select(User.id).where(User.email == davet.email)) is not None:
            raise HTTPException(status.HTTP_409_CONFLICT, detail="Bu e-posta zaten kayitli")
        grup = (
            await db.execute(
                select(YetkiGrubu).where(
                    YetkiGrubu.tenant_id == tenant.id, YetkiGrubu.ad == "Sahip / Yonetici"
                )
            )
        ).scalar_one_or_none()
        if grup is None:
            grup = YetkiGrubu(
                tenant_id=tenant.id,
                ad="Sahip / Yonetici",
                aciklama="Tum sistem yetkileri.",
                yetkiler=yetkiler.TUM_YETKILER,
            )
            db.add(grup)
            await db.flush()
        kullanici = User(
            tenant_id=tenant.id,
            email=davet.email,
            hashed_password=sifre_hashle(veri.sifre),
            ad_soyad=davet.ad_soyad,
            rol="sahip",
            yetki_grubu_id=grup.id,
        )
        db.add(kullanici)
    else:
        kullanici = await db.get(User, davet.kullanici_id)
        if kullanici is None or kullanici.tenant_id != tenant.id:
            raise HTTPException(
                status.HTTP_404_NOT_FOUND, detail="Davet baglantisi gecersiz veya suresi dolmus"
            )
        kullanici.hashed_password = sifre_hashle(veri.sifre)
        kullanici.token_surumu += 1
        if davet.iki_adim_sifirla:
            kullanici.iki_adim_aktif = False
            kullanici.iki_adim_gizli = None
            kullanici.iki_adim_son_adim = None
            await db.execute(delete(KurtarmaKodu).where(KurtarmaKodu.user_id == kullanici.id))

    davet.kullanildi_tarihi = datetime.now(UTC)
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, detail="Bu e-posta zaten kayitli")

    if kullanici.iki_adim_aktif:
        return {"giris_yapildi": False}
    cerezi_ayarla(
        response,
        token_olustur(kullanici.id, kullanici.tenant_id, kullanici.rol, kullanici.token_surumu),
    )
    return {"giris_yapildi": True}
