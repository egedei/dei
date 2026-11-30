from datetime import datetime

from sqlalchemy import Boolean, DateTime, ForeignKey, String, func
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base


class Davet(Base):
    """8 Ekim 2026 (platform yonetimi): tek kullanimlik davet baglantisi. Iki amac:
      - tip="yeni_kullanici": firmanin ILK sahip hesabini (sifreyi ve 2FA'yi kisi kendi kurar,
        platform yoneticisi sifreyi hic bilmez);
      - tip="sifre_sifirla": mevcut bir kullanicinin sifresini (istenirse 2FA'sini da) sifirlama.
    Ham token SADECE olusturuldugu an platform yoneticisine gosterilir; veritabaninda yalnizca
    HMAC ozeti tutulur (bkz. app/davet.py), yani veritabani sizsa bile baglanti uretilemez."""

    __tablename__ = "davetler"

    id: Mapped[int] = mapped_column(primary_key=True)
    tenant_id: Mapped[int] = mapped_column(ForeignKey("tenants.id"), nullable=False, index=True)
    tip: Mapped[str] = mapped_column(String(20), nullable=False)
    email: Mapped[str] = mapped_column(String(255), nullable=False)
    ad_soyad: Mapped[str] = mapped_column(String(255), nullable=False)
    # tip="sifre_sifirla" ise hedef kullanici; "yeni_kullanici" ise None.
    kullanici_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    iki_adim_sifirla: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default="false"
    )
    token_ozeti: Mapped[str] = mapped_column(String(64), nullable=False, unique=True)
    son_gecerlilik: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    kullanildi_tarihi: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    iptal_edildi: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default="false"
    )
    olusturan_user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)
    olusturulma_tarihi: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
