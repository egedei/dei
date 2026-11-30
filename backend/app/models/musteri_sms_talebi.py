from datetime import datetime
from typing import TYPE_CHECKING

from sqlalchemy import DateTime, ForeignKey, String, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base

if TYPE_CHECKING:
    from app.models.user import User


class MusteriSmsTalebi(Base):
    """28 Eylul 2026 (Ege, "Musteri modulu" istegi, madde 3 - "SMS Gonder"):
    sistemde HICBIR GERCEK SMS/telekom saglayici entegrasyonu yok (grep ile
    dogrulandi - sadece ayarlar_katalogu.py'de bir "tercih" metni var, gercek
    bir gateway/API baglantisi hicbir yerde yok). Bu yuzden "SMS Gonder"
    butonu GERCEKTEN bir SMS GONDEREMEZ - sahte bir "gonderildi" durumu
    UYDURMAK ("KATI MIMARI KURAL: hicbir yerde mock veri kullanilmayacak"
    ilkesine acikca aykiri olurdu) yerine, bu tablo SADECE yoneticinin "bu
    musteriye indirim SMS'i gonderilsin" TALEBINI GERCEKTEN kaydeder -
    ileride gercek bir SMS saglayicisi entegre edildiginde bu kayitlar
    islenmeyi bekleyen bir kuyruk olarak kullanilabilir. Frontend (Aboneler.
    jsx) bunu kullaniciya HER ZAMAN "Talep Kaydedildi" diye gosterir, asla
    "SMS Gonderildi" DEMEZ - bkz. o dosyadaki ayni tarihli not."""

    __tablename__ = "musteri_sms_talepleri"

    id: Mapped[int] = mapped_column(primary_key=True)
    tenant_id: Mapped[int] = mapped_column(ForeignKey("tenants.id"), nullable=False, index=True)
    tc_kimlik_no: Mapped[str] = mapped_column(String(11), nullable=False, index=True)
    # Talep aninda Bilet gecmisinden okunan yolcu adi - salt goruntuleme
    # amacli, ayri bir Musteri/Abone kaydina baglanmiyor (bkz. router'daki
    # churn analizi, aynı prensip: TC tek gercek anahtar).
    yolcu_ad_soyad: Mapped[str | None] = mapped_column(String(255), nullable=True)
    talep_eden_kullanici_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)
    olusturulma_tarihi: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    talep_eden_kullanici: Mapped["User"] = relationship()
