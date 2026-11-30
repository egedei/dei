"""Faz 3, Hafta 19: e-Fatura/e-Arsiv kesim denemelerini listeleme ucu -
app/routers/uetds.py'deki GET /uetds/bildirimler ile BIREBIR ayni mantik/rol
kisitlamasi.

Rol: sahip-only - bu operasyonel/teknik bir arac, gise/operasyon/muhasebe
gunluk isinde kullanmiyor."""

from datetime import datetime

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import get_db
from app.deps import rol_gerekli
from app.models import Fatura, User
from app.schemas import FaturaYaniti

router = APIRouter(prefix="/efatura", tags=["e-Fatura"])


@router.get("/faturalar", response_model=list[FaturaYaniti])
async def faturalari_listele(
    durum: str | None = None,
    baslangic: datetime | None = None,
    bitis: datetime | None = None,
    kullanici: User = Depends(rol_gerekli("sahip")),
    db: AsyncSession = Depends(get_db),
):
    """Faz 3, Hafta 19: her bilet kesiminde otomatik denenen fatura
    kesimlerinin gecmisini doner (en yeni once). Saglayici henuz secilmedigi
    icin (bkz. app/efatura_client.py) BUGUN itibariyla hepsi 'hata'
    durumunda olacak - bu ucun amaci, saglayici secilince gercekten calisip
    calismadigini ve o ana kadar kac biletin fatura bekledigini gorebilmek.
    Opsiyonel durum filtresi: 'basarili' | 'hata'.
    2 Ekim 2026 (Ege, "BI panosu" istegi - Raporlar > Finansal Ozet'teki
    Resmi Bildirim Durumu karti ana tarih filtresiyle senkron olmali):
    opsiyonel baslangic/bitis eklendi, olusturulma_tarihi'ne gore filtreler -
    uetds.py::bildirimleri_listele'deki AYNI ekleme, birebir ayni gerekce."""
    sorgu = select(Fatura).where(Fatura.tenant_id == kullanici.tenant_id)
    if durum is not None:
        sorgu = sorgu.where(Fatura.durum == durum)
    if baslangic is not None:
        sorgu = sorgu.where(Fatura.olusturulma_tarihi >= baslangic)
    if bitis is not None:
        sorgu = sorgu.where(Fatura.olusturulma_tarihi <= bitis)
    sorgu = sorgu.order_by(Fatura.olusturulma_tarihi.desc())
    sonuc = await db.execute(sorgu)
    return sonuc.scalars().all()
