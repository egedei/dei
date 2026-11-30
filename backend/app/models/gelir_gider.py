from datetime import datetime
from decimal import Decimal
from typing import TYPE_CHECKING

from sqlalchemy import DateTime, ForeignKey, Numeric, String, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base

if TYPE_CHECKING:
    from app.models.bilet import Bilet


class GelirGider(Base):
    """Faz 2, Hafta 14: cok kanalli gelir-gider kaydi.

    Iki tur kayit var: "gelir" (para giren) ve "gider" (para cikan). `kaynak`
    nereden geldigini gosterir:
      - "gise": kendi sistemimizden, gercek bir Bilet'e (bilet_id) bagli - bir gise
        bileti satildiginda OTOMATIK olusuyor (bkz. app/routers/bilet.py::bilet_kes).
      - "obilet" / "turna": 3. parti platformlardan aktarilan satis geliri. Bu HENUZ
        gercek zamanli bir API entegrasyonu degil (bu Faz 5'e birakildi, bkz.
        oBilet/Turna Envanter Senkronizasyonu) - su an icin "hafif" bir aktarma ucu
        (POST /gelir-gider/dis-satis-aktar) uzerinden, elle ya da ileride gercek
        entegrasyon hazir olunca otomatik olarak besleniyor.
      - "manuel": elle girilen gider (yakit, bakim, kira vb.) - su an otomatik bir
        gider kaynagi yok, hepsi elle giriliyor (bkz. POST /gelir-gider/gider-ekle).
    """

    __tablename__ = "gelir_giderler"

    id: Mapped[int] = mapped_column(primary_key=True)
    tenant_id: Mapped[int] = mapped_column(ForeignKey("tenants.id"), nullable=False, index=True)
    tur: Mapped[str] = mapped_column(String(10), nullable=False)  # "gelir" | "gider"
    kaynak: Mapped[str] = mapped_column(
        String(20), nullable=False
    )  # "gise"|"obilet"|"turna"|"manuel"
    tutar: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    aciklama: Mapped[str] = mapped_column(String(255), nullable=False)
    tarih: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    bilet_id: Mapped[int | None] = mapped_column(ForeignKey("biletler.id"), nullable=True)
    olusturulma_tarihi: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    bilet: Mapped["Bilet | None"] = relationship()
