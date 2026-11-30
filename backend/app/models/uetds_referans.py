from datetime import datetime
from typing import TYPE_CHECKING

from sqlalchemy import DateTime, ForeignKey, String, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base

if TYPE_CHECKING:
    from app.models.route import Durak, Hat, Ucret

"""21 Eylul 2026 (Oasis sentezi, Yonetim/UETDS/e-Bilet buyuk genisletmesi):
Oasis'in ayri bir UETDS sidebar bolumunde gosterdigi 'UETDS Hatlari' /
'UETDS Duraklari' / 'Fiyat Tarifeleri' ekranlarinin veri modeli.

KASITLI TASARIM KARARI: bu uc model, kendi Hat/Durak/Ucret verimizi TEKRAR
KOPYALAMAK yerine onlara FK ile referans verip sadece 'bakanliga bildirim
durumu' (durum + son_senkron_tarihi) tutuyor - Oasis'teki 'Senkronize et'
butonu bizde, tenant'in kendi Hat/Durak/Ucret satirlarindan henuz karsiligi
olmayan UetdsHat/UetdsDurak/UetdsFiyatTarifesi kayitlarini otomatik
olusturan bir POST /uetds/.../senkronize-et cagrisina karsilik geliyor.
Gercek bakanlik senkronizasyonu (WSDL cagrisi) HENUZ YOK (bkz.
uetds_client.py'nin bilincli stub'u) - durum alani simdilik hep
'beklemede' baslıyor, ileride gercek entegrasyon baglandiginda
'bildirildi'/'hata'ya gecebilecek sekilde tasarlandi (UetdsBildirim'deki
durum deseniyle tutarli). Her biri hat_id/durak_id/ucret_id uzerinde
unique - bir Hat/Durak/Ucret'in en fazla bir UETDS referans kaydi olur,
senkronize-et cagrisi idempotent (tekrar tekrar cagrilinca kopya
uretmez)."""


class UetdsHat(Base):
    __tablename__ = "uetds_hatlari"

    id: Mapped[int] = mapped_column(primary_key=True)
    tenant_id: Mapped[int] = mapped_column(ForeignKey("tenants.id"), nullable=False, index=True)
    hat_id: Mapped[int] = mapped_column(ForeignKey("hatlar.id"), nullable=False, unique=True)
    durum: Mapped[str] = mapped_column(String(20), nullable=False, default="beklemede")
    son_senkron_tarihi: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    olusturulma_tarihi: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    hat: Mapped["Hat"] = relationship()


class UetdsDurak(Base):
    __tablename__ = "uetds_duraklari"

    id: Mapped[int] = mapped_column(primary_key=True)
    tenant_id: Mapped[int] = mapped_column(ForeignKey("tenants.id"), nullable=False, index=True)
    durak_id: Mapped[int] = mapped_column(ForeignKey("duraklar.id"), nullable=False, unique=True)
    durum: Mapped[str] = mapped_column(String(20), nullable=False, default="beklemede")
    son_senkron_tarihi: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    olusturulma_tarihi: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    durak: Mapped["Durak"] = relationship()


class UetdsFiyatTarifesi(Base):
    __tablename__ = "uetds_fiyat_tarifeleri"

    id: Mapped[int] = mapped_column(primary_key=True)
    tenant_id: Mapped[int] = mapped_column(ForeignKey("tenants.id"), nullable=False, index=True)
    ucret_id: Mapped[int] = mapped_column(ForeignKey("ucretler.id"), nullable=False, unique=True)
    durum: Mapped[str] = mapped_column(String(20), nullable=False, default="beklemede")
    son_senkron_tarihi: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    olusturulma_tarihi: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    ucret: Mapped["Ucret"] = relationship()
