from datetime import datetime

from sqlalchemy import JSON, Boolean, DateTime, ForeignKey, String, UniqueConstraint, func
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base


class TenantAyarModulu(Base):
    """16 Eylul 2026 (Oasis sentezi): Ayarlar merkezinin veri kaynagi -
    roadmap dokumanindaki 'TenantAyarModulu' varligiyla birebir ayni
    (bkz. app/ayarlar_katalogu.py modul docstring'i icin kapsam karari).

    Her (tenant_id, modul_anahtari) cifti icin EN FAZLA bir satir olabilir
    (partial degil, tam unique - Duyuru/Rezervasyon'daki gibi 'aktif' bir
    durum ayrimi yok, modul ya hic yapilandirilmamis (satir yok) ya da
    yapilandirilmis (tek satir, en son haliyle uzerine yazilir) olabilir).

    ayar_json serbest bicimli bir JSON blobu - her modulun ic alan semasi
    farkli oldugu icin (Mali Bilgiler'in alanlari Odeme ve POS'unkiyle ayni
    olamaz), tek bir sutunda modul-spesifik anahtar/deger cifti tutuluyor.
    Bu, YetkiGrubu.yetkiler/Duyuru.hedef_sube_idleri'nin kurdugu 'JSON-liste
    yerine surekli yeni tablo/sutun acmiyoruz' geleneginin dogal devami."""

    __tablename__ = "tenant_ayar_modulleri"
    __table_args__ = (
        UniqueConstraint("tenant_id", "modul_anahtari", name="uq_tenant_ayar_modulu"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    tenant_id: Mapped[int] = mapped_column(ForeignKey("tenants.id"), nullable=False, index=True)
    modul_anahtari: Mapped[str] = mapped_column(String(50), nullable=False)
    yapilandirildi_mi: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    ayar_json: Mapped[dict] = mapped_column(JSON, nullable=False, default=dict)
    guncelleme_tarihi: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )
