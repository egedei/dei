from datetime import datetime
from decimal import Decimal

from sqlalchemy import (
    Boolean,
    DateTime,
    ForeignKey,
    Integer,
    Numeric,
    String,
    UniqueConstraint,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base

# 17 Eylul 2026 gece (Oasis'in "Sefer Detayi" ekranindaki Kurallar/Kesintiler/Sube
# sekmelerinden esinlenerek): Oasis bu ayarlari bir SEFERE ozel gibi gosteriyor ama
# metinleri ("Hat bazli satis... kurallarini yonetin", "Hat icin varsayilan
# satilabilir koltuklari yonetin") aslinda HAT (guzergah) seviyesinde oldugunu
# gosteriyor - bizde de bu sekilde: Hat'a bagli, sefer'e degil. Sefer detay
# ekraninda (ileride) "bu seferin hatti icin ayarlar" olarak gosterilebilir.
#
# BILINCLI KAPSAM KARARI: bu ayarlar su an sadece VERI/KONFIGURASYON katmani -
# TenantAyarModulu'nde oldugu gibi, her alanin gercek satis akisina (bilet
# kesme, rezervasyon, iptal vb.) baglanmasi ayri, sonraki bir is. Ornegin
# tc_kimlik_zorunlu=True olsa bile su an bilet_kes formu hala TC kimlik
# istemiyor - kaydediliyor ama henuz zorlanmiyor. Bunu her yeni ayar eklerken
# acikca not ediyoruz (Ayarlar merkezi'ndeki TenantAyarModulu'yla ayni durus).


class HatKural(Base):
    """Bir hattin satis/koltuk/gorunurluk kurallari - Oasis'teki 'Kurallar'
    sekmesine karsilik gelir. Hat basina EN FAZLA 1 satir (hat_id unique)."""

    __tablename__ = "hat_kurallari"

    id: Mapped[int] = mapped_column(primary_key=True)
    hat_id: Mapped[int] = mapped_column(
        ForeignKey("hatlar.id"), nullable=False, unique=True, index=True
    )
    internetten_satisa_acik: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    ara_duraklara_satis_acik: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    indirim_uygulanabilir: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    rezervasyon_acik: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    e_bilet_otomatik_gonder: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    koltuk_secimi_zorunlu: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    tc_kimlik_zorunlu: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    bay_bayan_ayrimi_var: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    bilet_degisikligi_acik: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    # "gun" | "ay"
    acik_bilet_sure_birimi: Mapped[str] = mapped_column(String(10), nullable=False, default="gun")
    acik_bilet_sure_miktari: Mapped[int | None] = mapped_column(Integer, nullable=True)
    guncellenme_tarihi: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class HatKesinti(Base):
    """Bir hattin komisyon/kesinti OVERRIDE'lari - Oasis'teki 'Kesintiler'
    sekmesine karsilik gelir. Her alan NULLABLE: bos birakilirsa
    TenantKesintiVarsayilani kullanilir (Oasis'teki 'Bos birakilirsa firma
    varsayilani uygulanir' notuyla ayni mantik - biz Sube-seviyesi araya
    girmeden, dogrudan Hat->Tenant iki kademeli, bilincli sadelestirme)."""

    __tablename__ = "hat_kesintileri"

    id: Mapped[int] = mapped_column(primary_key=True)
    hat_id: Mapped[int] = mapped_column(
        ForeignKey("hatlar.id"), nullable=False, unique=True, index=True
    )
    kendi_duragi_komisyon_yuzdesi: Mapped[Decimal | None] = mapped_column(
        Numeric(5, 2), nullable=True
    )
    kendi_duragi_komisyon_yuzdesi_firma_araci: Mapped[Decimal | None] = mapped_column(
        Numeric(5, 2), nullable=True
    )
    diger_duraklardan_komisyon_yuzdesi: Mapped[Decimal | None] = mapped_column(
        Numeric(5, 2), nullable=True
    )
    sigorta_primi_tutari: Mapped[Decimal | None] = mapped_column(Numeric(10, 2), nullable=True)
    iscilik_kesintisi_tutari: Mapped[Decimal | None] = mapped_column(Numeric(10, 2), nullable=True)
    guncellenme_tarihi: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class TenantKesintiVarsayilani(Base):
    """Bir firmanin (tenant) TUM hatlar icin gecerli varsayilan komisyon/kesinti
    degerleri - HatKesinti'nin herhangi bir alani bos oldugunda buraya duser.
    Tenant basina en fazla 1 satir."""

    __tablename__ = "tenant_kesinti_varsayilanlari"

    id: Mapped[int] = mapped_column(primary_key=True)
    tenant_id: Mapped[int] = mapped_column(
        ForeignKey("tenants.id"), nullable=False, unique=True, index=True
    )
    kendi_duragi_komisyon_yuzdesi: Mapped[Decimal] = mapped_column(
        Numeric(5, 2), nullable=False, default=0
    )
    kendi_duragi_komisyon_yuzdesi_firma_araci: Mapped[Decimal] = mapped_column(
        Numeric(5, 2), nullable=False, default=0
    )
    diger_duraklardan_komisyon_yuzdesi: Mapped[Decimal] = mapped_column(
        Numeric(5, 2), nullable=False, default=0
    )
    sigorta_primi_tutari: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False, default=0)
    iscilik_kesintisi_tutari: Mapped[Decimal] = mapped_column(
        Numeric(10, 2), nullable=False, default=0
    )
    guncellenme_tarihi: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class HatYetkiliSube(Base):
    """Bir hatta satis yetkisi olan bir sube - Oasis'teki 'Sube' sekmesine
    karsilik gelir ('Yetkili Subeler'). BILINCLI KAPSAM KARARI: bu sadece
    Hat<->Sube iliskisi (hangi sube bu hatta satis yapabilir GORUNUYOR) -
    Sube modelinin kendi docstring'indeki "Sefer/Kasa/Bilet gibi mevcut
    varliklara sube_id baglamak bu adimda YAPILMADI" karari hala geçerli:
    gercek bilet satisi/kasa akisi bu tabloyu KONTROL ETMIYOR, sadece
    goruntuleme/yonetim amacli."""

    __tablename__ = "hat_yetkili_subeler"
    __table_args__ = (UniqueConstraint("hat_id", "sube_id", name="uq_hat_yetkili_sube"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    hat_id: Mapped[int] = mapped_column(ForeignKey("hatlar.id"), nullable=False, index=True)
    sube_id: Mapped[int] = mapped_column(ForeignKey("subeler.id"), nullable=False, index=True)
