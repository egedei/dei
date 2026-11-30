from datetime import datetime

from sqlalchemy import JSON, Boolean, DateTime, ForeignKey, String, Text, UniqueConstraint, func
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base


class YetkiGrubu(Base):
    """15 Eylul 2026 - Oasis sentezi: Oasis'teki 'Yetki Gruplari' sablon sistemine
    karsilik gelir - app/yetkiler.py'deki atomik yetki anahtarlarindan olusan,
    kullaniciya atanabilen yeniden kullanilabilir izin paketleri (orn. "Gise
    Personeli" = [bilet.sat, bilet.goruntule, musteri.olustur, ...]).

    User.rol (sahip/gise/operasyon/muhasebe) hala mevcut ve rol_gerekli() ile
    calismaya devam ediyor - bu tablo ONA EK, paralel bir katman (bkz.
    app/deps.py: yetki_gerekli()). Bir kullanicinin yetki_grubu_id'si atanmamissa
    (None), henuz bu sisteme gecmemis demektir ve yetki_gerekli() gerektiren
    endpoint'lere erisemez - guvenli varsayilan budur."""

    __tablename__ = "yetki_gruplari"
    __table_args__ = (UniqueConstraint("tenant_id", "ad", name="uq_yetki_grubu_tenant_ad"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    tenant_id: Mapped[int] = mapped_column(ForeignKey("tenants.id"), nullable=False, index=True)
    ad: Mapped[str] = mapped_column(String(100), nullable=False)
    aciklama: Mapped[str | None] = mapped_column(Text, nullable=True)
    # Atomik yetki anahtarlarinin (app/yetkiler.py) JSON listesi, orn. ["bilet.sat", ...]
    yetkiler: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    aktif_mi: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    olusturulma_tarihi: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    # 4 Ekim 2026 (Ege, Oasis "Yetki Gruplari" ekran goruntusu referansiyla
    # liste sayfasini yeniden tasarlama istegi - "Guncelleme" sutunu icin):
    # ayar.py/hat_ayarlari.py/kara_liste.py'deki AYNI onupdate=func.now()
    # deseni - grup PATCH ile her guncellendiginde otomatik tazeleniyor,
    # elle set edilmesi gerekmiyor.
    guncelleme_tarihi: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )
