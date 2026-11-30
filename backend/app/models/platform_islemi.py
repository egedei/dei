from datetime import datetime

from sqlalchemy import JSON, DateTime, ForeignKey, Index, String, func
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base


class PlatformIslemi(Base):
    """8 Ekim 2026 (platform yonetimi): platform yoneticisinin YAPTIGI HER degistirici islem
    (firma acma, askiya alma, modul degisimi, sifre sifirlama daveti...) burada kayda gecer.
    Genel islem_kayitlari'ndan farki: ne yapildigi (islem) ve hangi firmaya dokunuldugu
    (tenant_id) acikca yazilir. Yolcu/bilet verisi ya da sifre ASLA detay'a konmaz."""

    __tablename__ = "platform_islemleri"
    __table_args__ = (Index("ix_platform_islemleri_tarih", "tarih"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)
    tenant_id: Mapped[int | None] = mapped_column(ForeignKey("tenants.id"), nullable=True)
    islem: Mapped[str] = mapped_column(String(60), nullable=False)
    detay: Mapped[dict] = mapped_column(JSON, nullable=False, default=dict)
    ip: Mapped[str | None] = mapped_column(String(64), nullable=True)
    tarih: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
