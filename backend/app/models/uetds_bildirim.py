from datetime import datetime
from typing import TYPE_CHECKING

from sqlalchemy import DateTime, ForeignKey, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base

if TYPE_CHECKING:
    from app.models.operasyon import Sefer


class UetdsBildirim(Base):
    """Faz 3, Hafta 18: bir U-ETDS bildirim DENEMESININ kalici kaydi (sefer,
    personel ya da bilet bildirimi). Her gercek SOAP cagrisi (basarili ya da
    basarisiz) burada bir satir olarak birikiyor - hem denetim izi (bakanliga ne
    zaman ne bildirdik) hem de basarisiz olanlari sonradan gorup incelemek/tekrar
    denemek icin.

    ONEMLI TASARIM KARARI: bir U-ETDS bildirimi BASARISIZ olursa bu HICBIR ZAMAN
    asil is islemini (sefer atamasi, bilet satisi) BASARISIZ KILMAZ/GERI ALMAZ -
    sadece burada "hata" durumuyla kaydedilir. Gercek bir musteriye bilet satmak,
    bakanlik sunucusunun o an ayakta olmasindan daha oncelikli - bkz.
    app/uetds_bildirim.py icindeki orkestrasyon fonksiyonlari (hepsi try/except
    ile sarili, hicbiri exception yukseltmez)."""

    __tablename__ = "uetds_bildirimler"

    id: Mapped[int] = mapped_column(primary_key=True)
    tenant_id: Mapped[int] = mapped_column(ForeignKey("tenants.id"), nullable=False, index=True)
    tur: Mapped[str] = mapped_column(String(20), nullable=False)  # "sefer" | "personel" | "bilet"
    sefer_id: Mapped[int] = mapped_column(ForeignKey("seferler.id"), nullable=False, index=True)
    personel_id: Mapped[int | None] = mapped_column(ForeignKey("personeller.id"), nullable=True)
    bilet_id: Mapped[int | None] = mapped_column(ForeignKey("biletler.id"), nullable=True)
    durum: Mapped[str] = mapped_column(String(20), nullable=False)  # "basarili" | "hata"
    uetds_referans_no: Mapped[str | None] = mapped_column(String(50), nullable=True)
    hata_mesaji: Mapped[str | None] = mapped_column(Text, nullable=True)
    olusturulma_tarihi: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    sefer: Mapped["Sefer"] = relationship()
