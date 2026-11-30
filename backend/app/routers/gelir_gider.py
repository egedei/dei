from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import get_db
from app.deps import rol_gerekli
from app.models import GelirGider, User
from app.schemas import DisSatisKaydi, GelirGiderYaniti, GiderEkle

# Faz 2 - Hafta 14: cok kanalli gelir-gider defteri. Gise satislari bilet.py
# tarafindan OTOMATIK olarak buraya yazilir (bkz. bilet_kes) - burada elle
# eklenen iki kaynak var: dis kanal satislari (obilet/turna, muhasebe elle
# aktarir) ve giderler (yakit/bakim/maas gibi, muhasebe elle girer).
router = APIRouter(tags=["Gelir-Gider"])


@router.post(
    "/gelir-gider/dis-satis-aktar",
    response_model=list[GelirGiderYaniti],
    status_code=status.HTTP_201_CREATED,
)
async def dis_satis_aktar(
    kayitlar: list[DisSatisKaydi],
    kullanici: User = Depends(rol_gerekli("sahip", "muhasebe")),
    db: AsyncSession = Depends(get_db),
):
    """obilet/Turna gibi dis kanallardan toplu satis aktarimi - muhasebe genelde
    gun sonunda dis panelden indirdigi listeyi buraya aktarir."""
    olusturulanlar = []
    for kayit in kayitlar:
        if kayit.kaynak not in ("obilet", "turna"):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="kaynak sadece 'obilet' veya 'turna' olabilir",
            )
        gelir_gider = GelirGider(
            tenant_id=kullanici.tenant_id,
            tur="gelir",
            kaynak=kayit.kaynak,
            tutar=kayit.tutar,
            aciklama=kayit.aciklama,
            tarih=kayit.tarih,
        )
        db.add(gelir_gider)
        olusturulanlar.append(gelir_gider)
    await db.commit()
    for gelir_gider in olusturulanlar:
        await db.refresh(gelir_gider)
    return olusturulanlar


@router.post(
    "/gelir-gider/gider-ekle",
    response_model=GelirGiderYaniti,
    status_code=status.HTTP_201_CREATED,
)
async def gider_ekle(
    veri: GiderEkle,
    kullanici: User = Depends(rol_gerekli("sahip", "muhasebe")),
    db: AsyncSession = Depends(get_db),
):
    gelir_gider = GelirGider(
        tenant_id=kullanici.tenant_id,
        tur="gider",
        kaynak="manuel",
        tutar=veri.tutar,
        aciklama=veri.aciklama,
        tarih=veri.tarih or datetime.now(),
    )
    db.add(gelir_gider)
    await db.commit()
    await db.refresh(gelir_gider)
    return gelir_gider


@router.get("/gelir-gider", response_model=list[GelirGiderYaniti])
async def gelir_gideri_listele(
    tur: str | None = None,
    kaynak: str | None = None,
    baslangic: datetime | None = None,
    bitis: datetime | None = None,
    kullanici: User = Depends(rol_gerekli("sahip", "muhasebe")),
    db: AsyncSession = Depends(get_db),
):
    sorgu = select(GelirGider).where(GelirGider.tenant_id == kullanici.tenant_id)
    if tur is not None:
        sorgu = sorgu.where(GelirGider.tur == tur)
    if kaynak is not None:
        sorgu = sorgu.where(GelirGider.kaynak == kaynak)
    if baslangic is not None:
        sorgu = sorgu.where(GelirGider.tarih >= baslangic)
    if bitis is not None:
        sorgu = sorgu.where(GelirGider.tarih <= bitis)
    sonuc = await db.execute(sorgu.order_by(GelirGider.tarih.desc()))
    return sonuc.scalars().all()
