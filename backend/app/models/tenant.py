from datetime import date, datetime
from decimal import Decimal
from typing import TYPE_CHECKING

from sqlalchemy import JSON, Boolean, Date, DateTime, Integer, Numeric, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base
from app.moduller import VARSAYILAN_MODULLER

if TYPE_CHECKING:
    from app.models.user import User


class Tenant(Base):
    """Sisteme kayıtlı her otobüs firması bir Tenant'tır.

    Kullanıcı, sefer, bilet gibi diğer tüm veriler ileride bir Tenant'a bağlı
    olacak — bu sayede aynı sistem birden fazla firmayı birbirine karışmadan
    barındırabiliyor (multi-tenant mimari).
    """

    __tablename__ = "tenants"

    id: Mapped[int] = mapped_column(primary_key=True)
    firma_adi: Mapped[str] = mapped_column(String(255), nullable=False)
    plan: Mapped[str] = mapped_column(String(50), nullable=False, default="trial")
    aktif_mi: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    olusturulma_tarihi: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    # Faz 3, Hafta 19: e-Fatura/e-Arsiv kesebilmek icin tenant'in kendi ticari
    # vergi bilgileri gerekiyor (fatura uzerinde satici bilgisi olarak yer
    # alir). Nullable - entegrator secilene/gercek fatura kesilene kadar bos
    # kalabilir; bos oldugu surece app/efatura_bildirim.py acik bir hatayla
    # (durum="hata") kayit atar, sessizce atlamaz.
    vergi_no: Mapped[str | None] = mapped_column(String(20), nullable=True)
    vergi_dairesi: Mapped[str | None] = mapped_column(String(100), nullable=True)
    adres: Mapped[str | None] = mapped_column(Text, nullable=True)

    # 8 Ekim 2026 (platform yonetimi, migration 0052). tip: "firma" (musteri) ya da "platform"
    # (platform yoneticilerinin ic hesabi - firma listelerinde gorunmez).
    tip: Mapped[str] = mapped_column(
        String(20), nullable=False, default="firma", server_default="firma"
    )
    iletisim_adi: Mapped[str | None] = mapped_column(String(255), nullable=True)
    iletisim_telefon: Mapped[str | None] = mapped_column(String(50), nullable=True)
    iletisim_email: Mapped[str | None] = mapped_column(String(255), nullable=True)
    notlar: Mapped[str | None] = mapped_column(Text, nullable=True)
    # Acik olan opsiyonel moduller (bkz. app/moduller.py). Cekirdek ozellikler hep acik.
    moduller: Mapped[list[str]] = mapped_column(
        JSON, nullable=False, default=lambda: list(VARSAYILAN_MODULLER)
    )
    sozlesme_tarihi: Mapped[date | None] = mapped_column(Date, nullable=True)
    lisans_bitis: Mapped[date | None] = mapped_column(Date, nullable=True)
    aylik_ucret: Mapped[Decimal | None] = mapped_column(Numeric(12, 2), nullable=True)
    maks_kullanici: Mapped[int | None] = mapped_column(Integer, nullable=True)
    askiya_alinma_tarihi: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    askiya_neden: Mapped[str | None] = mapped_column(Text, nullable=True)

    kullanicilar: Mapped[list["User"]] = relationship(back_populates="tenant")
