from datetime import UTC, datetime

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app import yetkiler
from app.db import get_db
from app.deps import yetki_gerekli
from app.models import KaraListeDenemesi, KaraListeKaydi, User
from app.schemas import (
    KaraListeDenemesiYaniti,
    KaraListeKaydiGuncelle,
    KaraListeKaydiOlustur,
    KaraListeKaydiYaniti,
)

# 16 Eylul 2026 (Oasis sentezi): riskli kimlik engelleme + engellenen
# denemelerin audit izi. Yazma (ekle/durum degistir) KARA_LISTE_YONET
# (seed.py'de sadece sahip/operasyon), goruntuleme KARA_LISTE_GORUNTULE
# (sahip/operasyon/gise).
router = APIRouter(tags=["Kara Liste"])


async def _kaydi_getir(db: AsyncSession, kayit_id: int, tenant_id: int) -> KaraListeKaydi:
    kayit = await db.get(KaraListeKaydi, kayit_id)
    if kayit is None or kayit.tenant_id != tenant_id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Kara liste kaydi bulunamadi (id={kayit_id})",
        )
    return kayit


@router.post(
    "/kara-liste", response_model=KaraListeKaydiYaniti, status_code=status.HTTP_201_CREATED
)
async def kara_liste_kaydi_ekle(
    veri: KaraListeKaydiOlustur,
    kullanici: User = Depends(yetki_gerekli(yetkiler.KARA_LISTE_YONET)),
    db: AsyncSession = Depends(get_db),
):
    if veri.tip not in ("tc", "telefon"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="tip sadece 'tc' veya 'telefon' olabilir",
        )

    sonuc = await db.execute(
        select(KaraListeKaydi).where(
            KaraListeKaydi.tenant_id == kullanici.tenant_id,
            KaraListeKaydi.tip == veri.tip,
            KaraListeKaydi.kimlik == veri.kimlik,
            KaraListeKaydi.durum == "aktif",
        )
    )
    if sonuc.scalar_one_or_none() is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Bu kimlik icin zaten aktif bir kara liste kaydi var.",
        )

    kayit = KaraListeKaydi(
        tenant_id=kullanici.tenant_id,
        tip=veri.tip,
        kimlik=veri.kimlik,
        neden=veri.neden,
        ekleyen_kullanici_id=kullanici.id,
    )
    db.add(kayit)
    await db.commit()
    await db.refresh(kayit)
    return kayit


@router.get("/kara-liste", response_model=list[KaraListeKaydiYaniti])
async def kara_liste_kayitlarini_listele(
    durum: str | None = None,
    kullanici: User = Depends(yetki_gerekli(yetkiler.KARA_LISTE_GORUNTULE)),
    db: AsyncSession = Depends(get_db),
):
    sorgu = select(KaraListeKaydi).where(KaraListeKaydi.tenant_id == kullanici.tenant_id)
    if durum:
        sorgu = sorgu.where(KaraListeKaydi.durum == durum)
    sonuc = await db.execute(sorgu.order_by(KaraListeKaydi.olusturulma_tarihi.desc()))
    return sonuc.scalars().all()


@router.get("/kara-liste/{kayit_id}", response_model=KaraListeKaydiYaniti)
async def kara_liste_kaydi_getir(
    kayit_id: int,
    kullanici: User = Depends(yetki_gerekli(yetkiler.KARA_LISTE_GORUNTULE)),
    db: AsyncSession = Depends(get_db),
):
    return await _kaydi_getir(db, kayit_id, kullanici.tenant_id)


@router.patch("/kara-liste/{kayit_id}", response_model=KaraListeKaydiYaniti)
async def kara_liste_kaydi_guncelle(
    kayit_id: int,
    veri: KaraListeKaydiGuncelle,
    kullanici: User = Depends(yetki_gerekli(yetkiler.KARA_LISTE_YONET)),
    db: AsyncSession = Depends(get_db),
):
    kayit = await _kaydi_getir(db, kayit_id, kullanici.tenant_id)
    if veri.durum is not None and veri.durum not in ("aktif", "pasif"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="durum sadece 'aktif' veya 'pasif' olabilir",
        )
    for alan, deger in veri.model_dump(exclude_unset=True).items():
        setattr(kayit, alan, deger)
    kayit.guncelleme_tarihi = datetime.now(UTC)
    await db.commit()
    await db.refresh(kayit)
    return kayit


@router.get("/kara-liste/{kayit_id}/denemeler", response_model=list[KaraListeDenemesiYaniti])
async def kara_liste_denemelerini_listele(
    kayit_id: int,
    kullanici: User = Depends(yetki_gerekli(yetkiler.KARA_LISTE_GORUNTULE)),
    db: AsyncSession = Depends(get_db),
):
    await _kaydi_getir(db, kayit_id, kullanici.tenant_id)
    sonuc = await db.execute(
        select(KaraListeDenemesi)
        .where(
            KaraListeDenemesi.tenant_id == kullanici.tenant_id,
            KaraListeDenemesi.kara_liste_kaydi_id == kayit_id,
        )
        .order_by(KaraListeDenemesi.olusturulma_tarihi.desc())
    )
    return sonuc.scalars().all()
