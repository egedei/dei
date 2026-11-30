from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import get_db
from app.deps import get_current_user, rol_gerekli
from app.models import Musteri, User
from app.schemas import MusteriGuncelle, MusteriOlustur, MusteriYaniti

# Faz 2 - Hafta 15: basit musteri defteri (CRM). Su an bilet satisiyla otomatik
# iliskilendirilmiyor - gise/sahip musteriyi elle ekleyip isim/telefondan arayabiliyor.
# Yazma (POST/PATCH) sadece sahip/gise - musteriyle en cok onlar muhatap oluyor.
# Okuma tum authenticated rollere acik (orn. muhasebe bir sikayeti takip ederken
# musteri bilgisine bakabilmeli).
router = APIRouter(tags=["Musteriler"])


async def _musteriyi_getir(db: AsyncSession, musteri_id: int, tenant_id: int) -> Musteri:
    musteri = await db.get(Musteri, musteri_id)
    if musteri is None or musteri.tenant_id != tenant_id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Musteri bulunamadi (id={musteri_id})",
        )
    return musteri


@router.post("/musteriler", response_model=MusteriYaniti, status_code=status.HTTP_201_CREATED)
async def musteri_ekle(
    veri: MusteriOlustur,
    kullanici: User = Depends(rol_gerekli("sahip", "gise")),
    db: AsyncSession = Depends(get_db),
):
    musteri = Musteri(tenant_id=kullanici.tenant_id, **veri.model_dump())
    db.add(musteri)
    await db.commit()
    await db.refresh(musteri)
    return musteri


@router.get("/musteriler", response_model=list[MusteriYaniti])
async def musterileri_listele(
    arama: str | None = None,
    kullanici: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """arama verilirse ad_soyad ya da telefon icinde arar (case-insensitive)."""
    sorgu = select(Musteri).where(Musteri.tenant_id == kullanici.tenant_id)
    if arama:
        desen = f"%{arama}%"
        sorgu = sorgu.where(or_(Musteri.ad_soyad.ilike(desen), Musteri.telefon.ilike(desen)))
    sonuc = await db.execute(sorgu.order_by(Musteri.ad_soyad))
    return sonuc.scalars().all()


@router.get("/musteriler/{musteri_id}", response_model=MusteriYaniti)
async def musteri_getir(
    musteri_id: int,
    kullanici: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    return await _musteriyi_getir(db, musteri_id, kullanici.tenant_id)


@router.patch("/musteriler/{musteri_id}", response_model=MusteriYaniti)
async def musteri_guncelle(
    musteri_id: int,
    veri: MusteriGuncelle,
    kullanici: User = Depends(rol_gerekli("sahip", "gise")),
    db: AsyncSession = Depends(get_db),
):
    musteri = await _musteriyi_getir(db, musteri_id, kullanici.tenant_id)
    for alan, deger in veri.model_dump(exclude_unset=True).items():
        setattr(musteri, alan, deger)
    await db.commit()
    await db.refresh(musteri)
    return musteri
