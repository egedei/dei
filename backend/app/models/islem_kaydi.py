from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Index, Integer, String, func
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base


class IslemKaydi(Base):
    """6 Ekim 2026 (altyapi/guvenlik turu): denetim (audit) kaydi - "kim, ne zaman, hangi
    veriyi olusturdu/degistirdi/sildi/iptal etti". app/islem_kaydi_middleware.py her
    degistirici istek (POST/PUT/PATCH/DELETE) icin bir satir birakir.

    KVKK bilinciyle VERI-MINIMIZE (GirisDenemesi ile ayni ilke): istek GOVDESI, IP adresi
    ve yanit icerigi TUTULMAZ - sadece kim (user_id), hangi yol/yontem, sonuc durum kodu
    ve zaman. Boylece kayit yolcu bilgisi/sifre gibi hassas veri barindirmaz."""

    __tablename__ = "islem_kayitlari"
    __table_args__ = (Index("ix_islem_kayitlari_tenant_tarih", "tenant_id", "tarih"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    tenant_id: Mapped[int] = mapped_column(ForeignKey("tenants.id"), nullable=False)
    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    yontem: Mapped[str] = mapped_column(String(10), nullable=False)
    yol: Mapped[str] = mapped_column(String(500), nullable=False)
    durum_kodu: Mapped[int] = mapped_column(Integer, nullable=False)
    tarih: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
