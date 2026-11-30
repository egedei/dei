from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app import yetkiler
from app.db import get_db
from app.deps import yetki_gerekli
from app.models import Musteri, SadakatPuanHareketi, User
from app.schemas import SadakatBakiyeYaniti, SadakatPuanEkle, SadakatPuanHareketiYaniti

# 16 Eylul 2026 (Oasis sentezi): sadakat/puan programi. Elle puan ekleme/dusme
# SADAKAT_YONET (seed.py'de sadece sahip/operasyon), bakiye/gecmis goruntuleme
# SADAKAT_GORUNTULE (sahip/operasyon/gise/muhasebe).
router = APIRouter(tags=["Sadakat"])


async def _musteriyi_dogrula(db: AsyncSession, musteri_id: int, tenant_id: int) -> Musteri:
    musteri = await db.get(Musteri, musteri_id)
    if musteri is None or musteri.tenant_id != tenant_id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Musteri bulunamadi (id={musteri_id})",
        )
    return musteri


@router.post(
    "/sadakat/puan-ekle",
    response_model=SadakatPuanHareketiYaniti,
    status_code=status.HTTP_201_CREATED,
)
async def puan_ekle(
    veri: SadakatPuanEkle,
    kullanici: User = Depends(yetki_gerekli(yetkiler.SADAKAT_YONET)),
    db: AsyncSession = Depends(get_db),
):
    """Otomatik bilet-satisi kazanimi disinda, elle bir puan ekleme/dusme
    (orn. bir jest ya da telafi) - bkz. app/sadakat_entegrasyon.py otomatik
    akis icin."""
    await _musteriyi_dogrula(db, veri.musteri_id, kullanici.tenant_id)
    if veri.puan == 0:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="puan 0 olamaz")

    hareket = SadakatPuanHareketi(
        tenant_id=kullanici.tenant_id,
        musteri_id=veri.musteri_id,
        puan=veri.puan,
        tur="kazanim" if veri.puan > 0 else "kullanim",
        aciklama=veri.aciklama,
    )
    db.add(hareket)
    await db.commit()
    await db.refresh(hareket)
    return hareket


@router.get("/sadakat/musteriler/{musteri_id}/bakiye", response_model=SadakatBakiyeYaniti)
async def bakiyeyi_getir(
    musteri_id: int,
    kullanici: User = Depends(yetki_gerekli(yetkiler.SADAKAT_GORUNTULE)),
    db: AsyncSession = Depends(get_db),
):
    await _musteriyi_dogrula(db, musteri_id, kullanici.tenant_id)
    sonuc = await db.execute(
        select(func.coalesce(func.sum(SadakatPuanHareketi.puan), 0)).where(
            SadakatPuanHareketi.tenant_id == kullanici.tenant_id,
            SadakatPuanHareketi.musteri_id == musteri_id,
        )
    )
    return SadakatBakiyeYaniti(musteri_id=musteri_id, bakiye=int(sonuc.scalar_one()))


@router.get(
    "/sadakat/musteriler/{musteri_id}/hareketler",
    response_model=list[SadakatPuanHareketiYaniti],
)
async def hareketleri_listele(
    musteri_id: int,
    kullanici: User = Depends(yetki_gerekli(yetkiler.SADAKAT_GORUNTULE)),
    db: AsyncSession = Depends(get_db),
):
    await _musteriyi_dogrula(db, musteri_id, kullanici.tenant_id)
    sonuc = await db.execute(
        select(SadakatPuanHareketi)
        .where(
            SadakatPuanHareketi.tenant_id == kullanici.tenant_id,
            SadakatPuanHareketi.musteri_id == musteri_id,
        )
        .order_by(SadakatPuanHareketi.olusturulma_tarihi.desc())
    )
    return sonuc.scalars().all()
