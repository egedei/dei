from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base


class Musteri(Base):
    """Faz 2, Hafta 15: basit musteri defteri (CRM). Su an bilet satisiyla otomatik
    iliskilendirilmiyor - gise/sahip elle ekleyip isim/telefondan arayabiliyor
    (orn. sik giden bir yolcuyu telefonla bulup gecmis taleplerini notlardan
    gorebilmek icin). Ileride (SaaS asamasinda) bilet gecmisiyle otomatik
    iliskilendirme ayrı bir is olarak ele alinacak."""

    __tablename__ = "musteriler"

    id: Mapped[int] = mapped_column(primary_key=True)
    tenant_id: Mapped[int] = mapped_column(ForeignKey("tenants.id"), nullable=False, index=True)
    ad_soyad: Mapped[str] = mapped_column(String(255), nullable=False)
    telefon: Mapped[str | None] = mapped_column(String(20), nullable=True)
    email: Mapped[str | None] = mapped_column(String(255), nullable=True)
    tc_kimlik_no: Mapped[str | None] = mapped_column(String(11), nullable=True)
    notlar: Mapped[str | None] = mapped_column(Text, nullable=True)
    olusturulma_tarihi: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
