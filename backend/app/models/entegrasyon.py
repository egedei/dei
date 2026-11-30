from datetime import datetime

from sqlalchemy import (
    JSON,
    Boolean,
    DateTime,
    ForeignKey,
    Index,
    String,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base


class Entegrasyon(Base):
    """8 Ekim 2026: bir firmanin bir online satis platformuyla (obilet, Turna vb.) baglantisi.
    Platforma ozel kod app/entegrasyonlar/ altindaki adaptorlerdedir; burada sadece FIRMAYA ozel
    bilgiler tutulur: anahtar/kod gibi alanlar (`ayarlar`, gizli olanlar SIFRELI), acik/kapali
    anahtari ve son baglanti durumu. (tenant_id, platform) benzersizdir."""

    __tablename__ = "entegrasyonlar"
    __table_args__ = (
        UniqueConstraint("tenant_id", "platform", name="uq_entegrasyon_firma_platform"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    tenant_id: Mapped[int] = mapped_column(ForeignKey("tenants.id"), nullable=False, index=True)
    platform: Mapped[str] = mapped_column(String(40), nullable=False)
    ayarlar: Mapped[dict] = mapped_column(JSON, nullable=False, default=dict)
    aktif_mi: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    # "kurulmadi" | "baglandi" | "hata"
    durum: Mapped[str] = mapped_column(String(20), nullable=False, default="kurulmadi")
    son_deneme_tarihi: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    son_basari_tarihi: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    son_hata: Mapped[str | None] = mapped_column(Text, nullable=True)
    olusturulma_tarihi: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    guncelleme_tarihi: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class EntegrasyonKaydi(Base):
    """Entegrasyonun olay gunlugu (baglanti testi, aktif/pasif, ileride senkron ve satis olaylari).
    Mesaj kisa tutulur; API anahtari, sifre ya da yolcu verisi ASLA yazilmaz."""

    __tablename__ = "entegrasyon_kayitlari"
    __table_args__ = (
        Index("ix_entegrasyon_kayitlari_entegrasyon_tarih", "entegrasyon_id", "tarih"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    tenant_id: Mapped[int] = mapped_column(ForeignKey("tenants.id"), nullable=False, index=True)
    entegrasyon_id: Mapped[int] = mapped_column(ForeignKey("entegrasyonlar.id"), nullable=False)
    olay: Mapped[str] = mapped_column(String(40), nullable=False)
    basarili_mi: Mapped[bool] = mapped_column(Boolean, nullable=False)
    mesaj: Mapped[str | None] = mapped_column(String(500), nullable=True)
    tarih: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
