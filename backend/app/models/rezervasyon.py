from datetime import datetime
from typing import TYPE_CHECKING

from sqlalchemy import DateTime, ForeignKey, Index, Integer, String, func, text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base

if TYPE_CHECKING:
    from app.models.bilet import Bilet


class Rezervasyon(Base):
    """16 Eylul 2026 (Oasis sentezi): obus'teki 'ucretsiz telefon tutmasi' /
    Oasis'teki sureli 'Rezervasyon' (opsiyon) kavrami - bir koltugun bilet
    SATIN ALINMADAN once belirli bir sure (varsayilan birkac saat, bkz.
    app/routers/rezervasyon.py) boyunca tutulmasi.

    app/kilit.py'deki 3 dakikalik Redis 'kilit'inden KASITLI olarak farkli:
    kilit sadece odeme adimina gecerken anlik UI-eszamanlilik korumasi
    (kisa omurlu, DB'de iz birakmaz); Rezervasyon ise telefonda musteriye
    "sizi X saate kadar tutuyorum" denilen GERCEK, kalici bir is sureci -
    GelirGider'e/Kasa'ya HICBIR etkisi yok (henuz satis degil, bkz.
    durum='satisa_donustu' oldugunda olusan gercek Bilet).

    durum: 'acik' (hala gecerli) -> 'satisa_donustu' (bilet_id dolar) ya da
    'iptal_edildi' ya da 'suresi_doldu' (LAZY hesaplanir - okuma anlarinda
    sure_bitis gecmisse yazilir, ayri bir zamanlanmis is YOK, bkz. router).

    Ayni (sefer_id, koltuk_no) icin ayni anda en fazla BIR 'acik' rezervasyon
    olabilir - Bilet'teki 'uq_bilet_sefer_koltuk_aktif' ile AYNI kalip
    (kismi unique index, sadece durum='acik' satirlar icin gecerli)."""

    __tablename__ = "rezervasyonlar"
    __table_args__ = (
        Index(
            "uq_rezervasyon_sefer_koltuk_acik",
            "sefer_id",
            "koltuk_no",
            unique=True,
            postgresql_where=text("durum = 'acik'"),
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    tenant_id: Mapped[int] = mapped_column(ForeignKey("tenants.id"), nullable=False, index=True)
    sefer_id: Mapped[int] = mapped_column(ForeignKey("seferler.id"), nullable=False, index=True)
    koltuk_no: Mapped[int] = mapped_column(Integer, nullable=False)
    yolcu_ad_soyad: Mapped[str] = mapped_column(String(255), nullable=False)
    yolcu_telefon: Mapped[str | None] = mapped_column(String(20), nullable=True)
    # 4 Ekim 2026 (Ege, "rezervasyon asamasinda TC ve cinsiyet de istenmeli,
    # satisa donustururken TEKRAR sorulmamali, sadece degistirilebilir
    # sekilde ekranda cikmali" istegi): Bilet.yolcu_tc_kimlik_no/cinsiyet ile
    # AYNI kalip (DB'de nullable - eski rezervasyonlarla geriye donuk
    # uyumluluk - ama RezervasyonOlustur semasi artik zorunlu tutuyor, bkz.
    # schemas.py). Eskiden (16 Eylul 2026) TC BILEREK sadece satisa donustur
    # aninda ilk kez isteniyordu (yorum asagida hala rezervasyon_satisa_
    # donustur'de duruyor) - bu karar Ege'nin acik istegiyle TERSINE
    # cevrildi, TC/cinsiyet artik rezervasyon olusturulurken toplaniyor.
    # 4 Ekim 2026, ayni gun 2. duzeltme: String(11) -> String(20) - pasaport
    # numaralari (yabanci yolcular) 11 haneyi asabiliyor/harf icerebiliyor,
    # bkz. migration 0045 docstring'i.
    yolcu_tc_kimlik_no: Mapped[str | None] = mapped_column(String(20), nullable=True)
    cinsiyet: Mapped[str | None] = mapped_column(String(1), nullable=True)  # "E" | "K"
    olusturan_kullanici_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)
    olusturulma_tarihi: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    sure_bitis: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    # "acik" | "satisa_donustu" | "iptal_edildi" | "suresi_doldu"
    durum: Mapped[str] = mapped_column(String(20), nullable=False, default="acik")
    bilet_id: Mapped[int | None] = mapped_column(ForeignKey("biletler.id"), nullable=True)
    iptal_tarihi: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    bilet: Mapped["Bilet | None"] = relationship()
