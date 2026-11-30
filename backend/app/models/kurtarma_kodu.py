from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, String, func
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base


class KurtarmaKodu(Base):
    """6 Ekim 2026: 2FA kurtarma kodlari (telefon kaybi/bozulmasi icin). Duz metin SAKLANMAZ,
    sadece HMAC ozeti (bkz. app/iki_adim.py::kurtarma_kodu_ozeti). Her kod tek kullanimliktir."""

    __tablename__ = "kurtarma_kodlari"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    kod_ozeti: Mapped[str] = mapped_column(String(64), nullable=False)
    kullanildi_tarihi: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    olusturulma_tarihi: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
