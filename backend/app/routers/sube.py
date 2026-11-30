from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app import yetkiler
from app.db import get_db
from app.deps import yetki_gerekli
from app.models import Sube, User
from app.schemas import SubeGuncelle, SubeOlustur, SubeYaniti

# 16 Eylul 2026 (Oasis sentezi): sube hiyerarsisi + satis modu. yetki_gerekli()
# kullaniyor (Kasa/Rezervasyon/Abone/Kara Liste/Sadakat desenindeki gibi) -
# Kullanici Yonetimi/Oturum Sonlandir'in AKSINE, sube CRUD'u guvenlik-kritik
# bir ekran degil (bkz. app/routers/kullanici.py docstring'i, orada neden
# rol_gerekli("sahip") kullanildigi anlatiliyor).
router = APIRouter(tags=["Subeler"])


async def _subeyi_getir(db: AsyncSession, sube_id: int, tenant_id: int) -> Sube:
    sube = await db.get(Sube, sube_id)
    if sube is None or sube.tenant_id != tenant_id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Sube bulunamadi (id={sube_id})",
        )
    return sube


@router.post("/subeler", response_model=SubeYaniti, status_code=status.HTTP_201_CREATED)
async def sube_ekle(
    veri: SubeOlustur,
    kullanici: User = Depends(yetki_gerekli(yetkiler.SUBE_YONET)),
    db: AsyncSession = Depends(get_db),
):
    if veri.satis_modu not in ("sadece_online", "sadece_gise", "karma"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="satis_modu sadece 'sadece_online', 'sadece_gise' veya 'karma' olabilir",
        )
    if veri.ust_sube_id is not None:
        await _subeyi_getir(db, veri.ust_sube_id, kullanici.tenant_id)

    sube = Sube(tenant_id=kullanici.tenant_id, **veri.model_dump())
    db.add(sube)
    await db.commit()
    await db.refresh(sube)
    return sube


@router.get("/subeler", response_model=list[SubeYaniti])
async def subeleri_listele(
    kullanici: User = Depends(yetki_gerekli(yetkiler.SUBE_GORUNTULE)),
    db: AsyncSession = Depends(get_db),
):
    sonuc = await db.execute(
        select(Sube).where(Sube.tenant_id == kullanici.tenant_id).order_by(Sube.ad)
    )
    return sonuc.scalars().all()


@router.get("/subeler/{sube_id}", response_model=SubeYaniti)
async def sube_getir(
    sube_id: int,
    kullanici: User = Depends(yetki_gerekli(yetkiler.SUBE_GORUNTULE)),
    db: AsyncSession = Depends(get_db),
):
    return await _subeyi_getir(db, sube_id, kullanici.tenant_id)


@router.patch("/subeler/{sube_id}", response_model=SubeYaniti)
async def sube_guncelle(
    sube_id: int,
    veri: SubeGuncelle,
    kullanici: User = Depends(yetki_gerekli(yetkiler.SUBE_YONET)),
    db: AsyncSession = Depends(get_db),
):
    sube = await _subeyi_getir(db, sube_id, kullanici.tenant_id)
    if veri.satis_modu is not None and veri.satis_modu not in (
        "sadece_online",
        "sadece_gise",
        "karma",
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="satis_modu sadece 'sadece_online', 'sadece_gise' veya 'karma' olabilir",
        )
    if veri.ust_sube_id is not None:
        if veri.ust_sube_id == sube_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="bir sube kendi ust subesi olamaz",
            )
        await _subeyi_getir(db, veri.ust_sube_id, kullanici.tenant_id)

    for alan, deger in veri.model_dump(exclude_unset=True).items():
        setattr(sube, alan, deger)
    await db.commit()
    await db.refresh(sube)
    return sube
