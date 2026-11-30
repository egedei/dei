from datetime import datetime
from typing import TYPE_CHECKING

from sqlalchemy import DateTime, ForeignKey, Index, Integer, String, Text, func, text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base

if TYPE_CHECKING:
    from app.models.operasyon import Sefer
    from app.models.user import User


class KaraListeKaydi(Base):
    """16 Eylul 2026 (Oasis sentezi): riskli/istenmeyen yolcu kaydi - Oasis
    demosunda gorulen, obus'te olmayan bir guvenlik ozelligi. Bir kimlik
    (TC kimlik no ya da telefon) burada AKTIF olarak bulunuyorsa, o kimlikle
    bilet KESILEMEZ (bkz. app/kara_liste_kontrolu.py - gercek bir engelleme,
    salt bilgilendirme degil).

    Ayni (tenant, tip, kimlik) icin ayni anda birden fazla AKTIF kayit
    olmasin diye kismi/partial unique index - Bilet/Rezervasyon'daki
    "durum='aktif'/'acik' satirlar icin gecerli unique index" desenimizle
    ayni mantik. Bir kayit pasife alinip yeniden ayni kimlik icin kayit
    acilabilir (gecmis kayit denetim izi olarak kalir, silinmez)."""

    __tablename__ = "kara_liste_kayitlari"
    __table_args__ = (
        Index(
            "uq_kara_liste_tenant_tip_kimlik_aktif",
            "tenant_id",
            "tip",
            "kimlik",
            unique=True,
            postgresql_where=text("durum = 'aktif'"),
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    tenant_id: Mapped[int] = mapped_column(ForeignKey("tenants.id"), nullable=False, index=True)
    # "tc" | "telefon" - hangi alanla eslestirilecegini belirler.
    tip: Mapped[str] = mapped_column(String(10), nullable=False)
    kimlik: Mapped[str] = mapped_column(String(50), nullable=False, index=True)
    neden: Mapped[str] = mapped_column(Text, nullable=False)
    ekleyen_kullanici_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)
    # "aktif" | "pasif" - pasife alinca engelleme durur ama kayit (ve gecmis
    # denemeleri) denetim izi olarak kalir.
    durum: Mapped[str] = mapped_column(String(20), nullable=False, default="aktif")
    olusturulma_tarihi: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    guncelleme_tarihi: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )

    ekleyen_kullanici: Mapped["User"] = relationship()


class KaraListeDenemesi(Base):
    """16 Eylul 2026 (Oasis sentezi): bir kara liste kaydina karsi engellenen
    HER bilet-kesme denemesinin guvenlik audit izi (Oasis'teki "Kara Liste
    Denemesi" ekraniyla ayni fikir). app/kara_liste_kontrolu.py::kontrol_et
    engelledigi HER durumda bir satir yazar - hicbir zaman sessizce
    gecilmez."""

    __tablename__ = "kara_liste_denemeleri"

    id: Mapped[int] = mapped_column(primary_key=True)
    tenant_id: Mapped[int] = mapped_column(ForeignKey("tenants.id"), nullable=False, index=True)
    kara_liste_kaydi_id: Mapped[int] = mapped_column(
        ForeignKey("kara_liste_kayitlari.id"), nullable=False, index=True
    )
    # Denemeyi yapan (bilet kesmeye calisan) kullanici - nullable degil, satis
    # her zaman authenticated bir kullanici tarafindan yapilir.
    kullanici_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)
    sefer_id: Mapped[int | None] = mapped_column(ForeignKey("seferler.id"), nullable=True)
    koltuk_no: Mapped[int | None] = mapped_column(Integer, nullable=True)
    detay: Mapped[str | None] = mapped_column(Text, nullable=True)
    olusturulma_tarihi: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    kara_liste_kaydi: Mapped["KaraListeKaydi"] = relationship()
    kullanici: Mapped["User"] = relationship()
    sefer: Mapped["Sefer | None"] = relationship()
