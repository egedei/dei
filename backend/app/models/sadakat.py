from datetime import datetime
from typing import TYPE_CHECKING

from sqlalchemy import DateTime, ForeignKey, Integer, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base

if TYPE_CHECKING:
    from app.models.bilet import Bilet
    from app.models.musteri import Musteri


class SadakatPuanHareketi(Base):
    """16 Eylul 2026 (Oasis sentezi): sadakat/puan programinin hareket kaydi -
    Oasis'te goruldu, obus'te ve bizim onceki sistemimizde hic yoktu (Ege'nin
    onayladigi potansiyel farklilastirici ozellik).

    Musteri (CRM) kaydina baglanir - Abone'ye DEGIL: Abone (app/models/abone.py)
    bilincli olarak verilen bir uyelik/program statusu, Musteri ise herhangi bir
    bilinen yolcunun genel defteri. Sadakat puani "her bilinen musteriye" acik
    olmasi gereken genel bir ozellik oldugu icin Musteri'ye baglanmasi daha doal -
    boylece abone olmayan ama sik gelen bir musteri de puan biriktirebiliyor.

    puan pozitif (kazanim) ya da negatif (kullanim/geri alma) olabilir - bakiye
    hep SUM(puan) ile hesaplanir, ayrica bir "bakiye" alani TUTULMAZ (Kasa
    modulundeki _bakiye_hesapla ile ayni felsefe - tek dogru kaynak hareket
    tablosu)."""

    __tablename__ = "sadakat_puan_hareketleri"

    id: Mapped[int] = mapped_column(primary_key=True)
    tenant_id: Mapped[int] = mapped_column(ForeignKey("tenants.id"), nullable=False, index=True)
    musteri_id: Mapped[int] = mapped_column(ForeignKey("musteriler.id"), nullable=False, index=True)
    puan: Mapped[int] = mapped_column(Integer, nullable=False)
    # "kazanim" | "kullanim" - "kullanim" satirlarinda puan negatif olur.
    tur: Mapped[str] = mapped_column(String(10), nullable=False)
    bilet_id: Mapped[int | None] = mapped_column(ForeignKey("biletler.id"), nullable=True)
    aciklama: Mapped[str | None] = mapped_column(Text, nullable=True)
    olusturulma_tarihi: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    musteri: Mapped["Musteri"] = relationship()
    bilet: Mapped["Bilet | None"] = relationship()
