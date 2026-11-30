from datetime import datetime
from typing import TYPE_CHECKING

from sqlalchemy import DateTime, ForeignKey, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base

if TYPE_CHECKING:
    from app.models.bilet import Bilet


class Fatura(Base):
    """Faz 3, Hafta 19: bir e-Fatura/e-Arsiv kesim DENEMESININ kalici kaydi -
    app/models/uetds_bildirim.py'deki UetdsBildirim ile BIREBIR ayni append-log
    tasarimi (bkz. o dosyanin docstring'i - ayni gerekce burada da gecerli).

    15 Eylul 2026 notu: bu satirlar, entegrator henuz secilmedigi icin
    (app/efatura_client.py bilerek bir STUB) simdilik hep durum="hata" ile
    olusacak - bu bir hata degil, beklenen gecici durum. GET /efatura/faturalar
    ile, entegrator secilince gercekten calisip calismadigi ve o ana kadar kac
    biletin fatura bekledigi gorulebilir.

    ONEMLI TASARIM KARARI (U-ETDS ile ayni): bir fatura kesimi BASARISIZ olursa
    bu HICBIR ZAMAN asil bilet satisini BASARISIZ KILMAZ/GERI ALMAZ - sadece
    burada "hata" durumuyla kaydedilir (bkz. app/efatura_bildirim.py)."""

    __tablename__ = "faturalar"

    id: Mapped[int] = mapped_column(primary_key=True)
    tenant_id: Mapped[int] = mapped_column(ForeignKey("tenants.id"), nullable=False, index=True)
    bilet_id: Mapped[int] = mapped_column(ForeignKey("biletler.id"), nullable=False, index=True)
    # 15 Eylul 2026 duzeltmesi (bkz. migration 0015): varsayilan "e-bilet" -
    # D1 yetki belgeli seherlerarasi otobus firmalari (Pilotfirma bu) 1 Ocak
    # 2021'den beri yolcu bilet satislarinda e-Bilet kullanmak ZORUNDA,
    # e-Arsiv Fatura DEGIL (ilk varsayimimiz yanlisti - WebSearch/WebFetch ile
    # dogrulandi: muhasebenews.com/e-bilet-uygulamasi, innova.com.tr/blog/
    # elektronik-bilet-e-bilet-nedir). Gercek istek/yanit formati (JSON/XML,
    # zorunlu alanlar) hala entegrator secimine bagli - bkz. efatura_client.py.
    belge_turu: Mapped[str] = mapped_column(String(30), nullable=False, default="e-bilet")
    ubl_uuid: Mapped[str] = mapped_column(String(36), nullable=False)
    fatura_no: Mapped[str | None] = mapped_column(String(50), nullable=True)
    durum: Mapped[str] = mapped_column(String(20), nullable=False)  # "basarili" | "hata"
    hata_mesaji: Mapped[str | None] = mapped_column(Text, nullable=True)
    ubl_xml: Mapped[str | None] = mapped_column(Text, nullable=True)
    olusturulma_tarihi: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    bilet: Mapped["Bilet"] = relationship()
