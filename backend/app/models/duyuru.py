from datetime import datetime

from sqlalchemy import (
    JSON,
    DateTime,
    ForeignKey,
    String,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base


class Duyuru(Base):
    """16 Eylul 2026 (Oasis sentezi): firma ici iletisim - Oasis'te goruldu,
    obus'te ve bizde hic yoktu.

    hedef_sube_idleri: YetkiGrubu.yetkiler (app/models/yetki.py) ile AYNI
    JSON-liste idiomu - bos liste [] "genel duyuru" (herkese acik) anlamina
    gelir, dolu liste SADECE o sube id'lerindeki (User.sube_id) kullanicilara
    gosterilir. Ayri bir cok-cok iliski tablosu yerine bu deseni sectik cunku
    zaten bu kod tabaninda kanitlanmis/tutarli bir yaklasim.

    yayin_tarihi ileri bir tarihe ayarlanip "zamanlanmis" bir duyuru
    olusturulabilir - GET /duyurular bu tarih GECMEDEN o duyuruyu
    kullanicilara GOSTERMEZ (bkz. app/routers/duyuru.py)."""

    __tablename__ = "duyurular"

    id: Mapped[int] = mapped_column(primary_key=True)
    tenant_id: Mapped[int] = mapped_column(ForeignKey("tenants.id"), nullable=False, index=True)
    baslik: Mapped[str] = mapped_column(String(255), nullable=False)
    icerik: Mapped[str] = mapped_column(Text, nullable=False)
    hedef_sube_idleri: Mapped[list[int]] = mapped_column(JSON, nullable=False, default=list)
    yayin_tarihi: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    olusturan_kullanici_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)
    olusturulma_tarihi: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class DuyuruOkundu(Base):
    """Bir kullanicinin bir duyuruyu okudugunu isaretlemesinin teyit kaydi -
    Oasis'teki 'okuma teyidi' ozelligi (compliance duyurularinda "kim
    gormedi" sorusuna cevap verebilmek icin degerli). (duyuru_id, user_id)
    icin en fazla BIR kayit olabilir - tekrar isaretlemek hata vermez,
    router idempotent davranir (bkz. app/routers/duyuru.py)."""

    __tablename__ = "duyuru_okundu"
    __table_args__ = (UniqueConstraint("duyuru_id", "user_id", name="uq_duyuru_okundu_kullanici"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    duyuru_id: Mapped[int] = mapped_column(ForeignKey("duyurular.id"), nullable=False, index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False, index=True)
    okuma_tarihi: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
