"""15 Eylul 2026 - Oasis sentezi: 'Yetki Gruplari' admin ekraninin backend'i.
Yazma/yonetme su an icin bilincli olarak sadece "sahip" rolune acik (rol_gerekli
uzerinden) - cunku bu ekranin kendisi butun diger yetkilendirmenin kaynagi;
henuz kimsenin yetki_grubu'nun olmadigi bir sistemde bu ekrani da yetki_gerekli()
ile korumaya calismak kilitlenmeye yol acar. Ileride yetki_grubu.yonet atanmis
kullanicilar da eklenebilir (bkz. app/yetkiler.py)."""

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import get_db
from app.deps import rol_gerekli
from app.models import User, YetkiGrubu
from app.schemas import (
    TopluYetkiAtaIstek,
    YetkiGrubuGuncelle,
    YetkiGrubuOlustur,
    YetkiGrubuYaniti,
)

router = APIRouter(prefix="/yetki-gruplari", tags=["Yetki Gruplari"])


async def _grubu_getir(db: AsyncSession, grup_id: int, tenant_id: int) -> YetkiGrubu:
    grup = await db.get(YetkiGrubu, grup_id)
    if grup is None or grup.tenant_id != tenant_id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Yetki grubu bulunamadi (id={grup_id})",
        )
    return grup


@router.post("", response_model=YetkiGrubuYaniti, status_code=status.HTTP_201_CREATED)
async def yetki_grubu_olustur(
    veri: YetkiGrubuOlustur,
    kullanici: User = Depends(rol_gerekli("sahip")),
    db: AsyncSession = Depends(get_db),
):
    grup = YetkiGrubu(tenant_id=kullanici.tenant_id, **veri.model_dump())
    db.add(grup)
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"'{veri.ad}' adinda bir yetki grubu zaten var",
        )
    await db.refresh(grup)
    return grup


@router.get("", response_model=list[YetkiGrubuYaniti])
async def yetki_gruplarini_listele(
    kullanici: User = Depends(rol_gerekli("sahip")),
    db: AsyncSession = Depends(get_db),
):
    sonuc = await db.execute(
        select(YetkiGrubu)
        .where(YetkiGrubu.tenant_id == kullanici.tenant_id)
        .order_by(YetkiGrubu.ad)
    )
    return sonuc.scalars().all()


@router.get("/{grup_id}", response_model=YetkiGrubuYaniti)
async def yetki_grubu_getir(
    grup_id: int,
    kullanici: User = Depends(rol_gerekli("sahip")),
    db: AsyncSession = Depends(get_db),
):
    return await _grubu_getir(db, grup_id, kullanici.tenant_id)


@router.patch("/{grup_id}", response_model=YetkiGrubuYaniti)
async def yetki_grubu_guncelle(
    grup_id: int,
    veri: YetkiGrubuGuncelle,
    kullanici: User = Depends(rol_gerekli("sahip")),
    db: AsyncSession = Depends(get_db),
):
    grup = await _grubu_getir(db, grup_id, kullanici.tenant_id)
    for alan, deger in veri.model_dump(exclude_unset=True).items():
        setattr(grup, alan, deger)
    await db.commit()
    await db.refresh(grup)
    return grup


@router.post("/toplu-ata", status_code=status.HTTP_200_OK)
async def toplu_yetki_ata(
    istek: TopluYetkiAtaIstek,
    kullanici: User = Depends(rol_gerekli("sahip")),
    db: AsyncSession = Depends(get_db),
):
    """Oasis'teki 'Toplu Yetki Ata' - birden fazla kullaniciya ayni yetki grubunu
    tek istekle atar."""
    grup = await _grubu_getir(db, istek.yetki_grubu_id, kullanici.tenant_id)

    sonuc = await db.execute(
        select(User).where(
            User.id.in_(istek.kullanici_idleri), User.tenant_id == kullanici.tenant_id
        )
    )
    kullanicilar = sonuc.scalars().all()
    bulunan_idler = {k.id for k in kullanicilar}
    eksik_idler = set(istek.kullanici_idleri) - bulunan_idler
    if eksik_idler:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Bu tenant'ta bulunamayan kullanici id'leri: {sorted(eksik_idler)}",
        )

    for k in kullanicilar:
        k.yetki_grubu_id = grup.id
    await db.commit()
    return {"guncellenen_kullanici_sayisi": len(kullanicilar), "yetki_grubu_id": grup.id}
