from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app import yetkiler
from app.db import get_db
from app.deps import yetki_gerekli
from app.models import Abone, User
from app.schemas import AboneGuncelle, AboneOlustur, AboneYaniti

# 16 Eylul 2026 (Oasis+obus sentezi): duzenli yolcu/indirim programi (obus'teki
# "Yeni Abonelik Tanimla" ile ayni aile). Musteri (CRM) defterinden ayri -
# yetki_gerekli() (Yetki Gruplari) kullanan yeni modullerin deseniyle uyumlu.
router = APIRouter(tags=["Abonelik"])


async def _aboneyi_getir(db: AsyncSession, abone_id: int, tenant_id: int) -> Abone:
    abone = await db.get(Abone, abone_id)
    if abone is None or abone.tenant_id != tenant_id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Abone bulunamadi (id={abone_id})",
        )
    return abone


@router.post("/aboneler", response_model=AboneYaniti, status_code=status.HTTP_201_CREATED)
async def abone_ekle(
    veri: AboneOlustur,
    kullanici: User = Depends(yetki_gerekli(yetkiler.ABONE_YONET)),
    db: AsyncSession = Depends(get_db),
):
    abone = Abone(tenant_id=kullanici.tenant_id, **veri.model_dump())
    db.add(abone)
    await db.flush()  # abone.id'yi abone_no uretmek icin almamiz lazim
    abone.abone_no = f"ABN-{abone.id:06d}"
    await db.commit()
    await db.refresh(abone)
    return abone


@router.get("/aboneler", response_model=list[AboneYaniti])
async def aboneleri_listele(
    arama: str | None = None,
    durum: str | None = None,
    kullanici: User = Depends(yetki_gerekli(yetkiler.ABONE_GORUNTULE)),
    db: AsyncSession = Depends(get_db),
):
    """arama verilirse ad_soyad, telefon ya da abone_no icinde arar
    (case-insensitive). durum verilirse ("aktif"/"pasif") ayrica filtreler."""
    sorgu = select(Abone).where(Abone.tenant_id == kullanici.tenant_id)
    if arama:
        desen = f"%{arama}%"
        sorgu = sorgu.where(
            or_(
                Abone.ad_soyad.ilike(desen),
                Abone.telefon.ilike(desen),
                Abone.abone_no.ilike(desen),
            )
        )
    if durum:
        sorgu = sorgu.where(Abone.durum == durum)
    sonuc = await db.execute(sorgu.order_by(Abone.ad_soyad))
    return sonuc.scalars().all()


@router.get("/aboneler/{abone_id}", response_model=AboneYaniti)
async def abone_getir(
    abone_id: int,
    kullanici: User = Depends(yetki_gerekli(yetkiler.ABONE_GORUNTULE)),
    db: AsyncSession = Depends(get_db),
):
    return await _aboneyi_getir(db, abone_id, kullanici.tenant_id)


@router.patch("/aboneler/{abone_id}", response_model=AboneYaniti)
async def abone_guncelle(
    abone_id: int,
    veri: AboneGuncelle,
    kullanici: User = Depends(yetki_gerekli(yetkiler.ABONE_YONET)),
    db: AsyncSession = Depends(get_db),
):
    abone = await _aboneyi_getir(db, abone_id, kullanici.tenant_id)
    if veri.durum is not None and veri.durum not in ("aktif", "pasif"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="durum sadece 'aktif' veya 'pasif' olabilir",
        )
    for alan, deger in veri.model_dump(exclude_unset=True).items():
        setattr(abone, alan, deger)
    await db.commit()
    await db.refresh(abone)
    return abone
