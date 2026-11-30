from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base


class Abone(Base):
    """16 Eylul 2026 (Oasis+obus sentezi): duzenli yolcu/indirim programi kaydi.
    obus'teki "Yeni Abonelik Tanimla" ekraniyla ayni aile - firmanin duzenli
    (orn. her hafta ayni hatta seyahat eden) yolcularina ozel bir "abone" statusu
    tanimlayabilmesi icin. Musteri (CRM) kaydindan FARKLI bir varlik: Musteri genel
    bir defter (herkes eklenebilir), Abone ise BILINCLI olarak verilen bir uyelik/
    program durumu (aktif/pasif) tasir - ileride abone-ozel fiyatlandirma/indirim
    kurallarinin dayanacagi kayit budur.

    abone_no, id alinip formatlandiktan sonra (INSERT sonrasi) doldurulur - bilet_no
    ile ayni desen (bkz. app/models/bilet.py)."""

    __tablename__ = "aboneler"

    id: Mapped[int] = mapped_column(primary_key=True)
    tenant_id: Mapped[int] = mapped_column(ForeignKey("tenants.id"), nullable=False, index=True)
    abone_no: Mapped[str | None] = mapped_column(String(20), nullable=True, unique=True)
    ad_soyad: Mapped[str] = mapped_column(String(255), nullable=False)
    telefon: Mapped[str | None] = mapped_column(String(20), nullable=True)
    tc_kimlik_no: Mapped[str | None] = mapped_column(String(11), nullable=True)
    # "aktif" | "pasif" - pasif abonelerin gecmis biletleri korunur, sadece
    # yeni abone avantajlarindan yararlanamazlar.
    durum: Mapped[str] = mapped_column(String(20), nullable=False, default="aktif")
    # Oasis'teki "kaynak" alanindan: bu abonelik nereden geldi - "elle" (gise/sahip
    # elle tanimladi) | "online" (ileride kendi web sitesi/online basvuru gelirse).
    kaynak: Mapped[str] = mapped_column(String(20), nullable=False, default="elle")
    notlar: Mapped[str | None] = mapped_column(Text, nullable=True)
    olusturulma_tarihi: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
