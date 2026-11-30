from datetime import datetime

from sqlalchemy import Boolean, DateTime, ForeignKey, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base


class Sube(Base):
    """16 Eylul 2026 (Oasis sentezi): firma sube hiyerarsisi. Oasis'te
    goruldu - bizde su ana kadar sube kavrami HIC yoktu (tek tenant = tek
    isletme birimi varsayimiyla calisiyorduk). Bu MVP: hiyerarsi (ust_sube_id
    ile kendine referans) + satis_modu alani.

    KASITLI KAPSAM KARARI: Sefer/Kasa/Bilet gibi mevcut varliklara sube_id
    baglamak bu adimda YAPILMADI - bu, o modullerin kendi filtreleme/
    yetkilendirme mantigini degistirecek daha buyuk, ayri bir is (ileride
    birden fazla fiziksel sube isleten bir musteri geldiginde ele alinacak).
    Simdilik sadece User.sube_id (bir personelin hangi subede calistigi)
    baglandi - organizasyon yapisini kaydetmek/yonetmek icin yeterli."""

    __tablename__ = "subeler"

    id: Mapped[int] = mapped_column(primary_key=True)
    tenant_id: Mapped[int] = mapped_column(ForeignKey("tenants.id"), nullable=False, index=True)
    ad: Mapped[str] = mapped_column(String(255), nullable=False)
    ust_sube_id: Mapped[int | None] = mapped_column(ForeignKey("subeler.id"), nullable=True)
    # "sadece_online" | "sadece_gise" | "karma" - Oasis'teki sube bazli satis
    # modu alanindan (bazi subeler sadece online kanaldan hizmet verebilir).
    satis_modu: Mapped[str] = mapped_column(String(20), nullable=False, default="karma")
    adres: Mapped[str | None] = mapped_column(Text, nullable=True)
    telefon: Mapped[str | None] = mapped_column(String(20), nullable=True)
    aktif_mi: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    olusturulma_tarihi: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    ust_sube: Mapped["Sube | None"] = relationship(remote_side=[id])
