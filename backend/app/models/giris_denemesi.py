from datetime import datetime

from sqlalchemy import Boolean, DateTime, ForeignKey, String, func
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base


class GirisDenemesi(Base):
    """16 Eylul 2026 (Oasis sentezi): login audit log - Oasis'teki 'Giris
    Denemeleri' ekraniyla ayni fikir. KVKK bilinciyle VERI-MINIMIZE: sifre,
    IP adresi ya da baska bir parmak izi TUTULMUYOR - sadece "kim, ne zaman,
    basarili mi" sorularina cevap veren asgari alanlar.

    user_id NULLABLE: basarisiz bir denemede (yanlis email/sifre) email
    sistemde hic kayitli olmayabilir - bu durumda user_id bos kalir ama
    denenen_email hep dolu, boylece "biri bu email ile sürekli deniyor"
    gibi bir paternin farkina varilabilir.

    tenant_id de NULLABLE: login asamasinda henuz hangi tenant'a ait
    oldugu bilinmeyebilir (email bulunamadiysa) - bulunabildiginde
    doldurulur, boylece sahip kendi tenant'inin denemelerini
    filtreleyebilir."""

    __tablename__ = "giris_denemeleri"

    id: Mapped[int] = mapped_column(primary_key=True)
    tenant_id: Mapped[int | None] = mapped_column(
        ForeignKey("tenants.id"), nullable=True, index=True
    )
    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    denenen_email: Mapped[str] = mapped_column(String(255), nullable=False)
    basarili_mi: Mapped[bool] = mapped_column(Boolean, nullable=False)
    # "basarili" | "hatali_sifre" | "kullanici_yok" | "hesap_pasif"
    olay_tipi: Mapped[str] = mapped_column(String(20), nullable=False)
    tarih: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
