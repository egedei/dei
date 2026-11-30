from datetime import datetime
from decimal import Decimal

from sqlalchemy import Boolean, DateTime, ForeignKey, Numeric, String, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base


class KasaKategori(Base):
    """15 Eylul 2026 (Oasis sentezi): serbestce tanimlanabilir gelir/gider
    kategorileri (Oasis'teki 'Kasa Kategorileri' ekrani) - KasaHareket'in
    kategori_id'si buraya baglanir. Mevcut GelirGider'deki sabit 'kaynak'
    alanindan (gise/obilet/turna/manuel) farkli olarak, burada kategoriler
    tenant tarafindan serbestce tanimlanir (orn. "Yakit", "Bakim", "Ikram")."""

    __tablename__ = "kasa_kategorileri"

    id: Mapped[int] = mapped_column(primary_key=True)
    tenant_id: Mapped[int] = mapped_column(ForeignKey("tenants.id"), nullable=False, index=True)
    ad: Mapped[str] = mapped_column(String(100), nullable=False)
    tur: Mapped[str] = mapped_column(String(10), nullable=False)  # "gelir" | "gider"
    aktif_mi: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)


class KasaDonem(Base):
    """Oasis'teki 'Kasam' ekranindaki donem/vardiya kavrami - obus/mevcut
    GelirGider'deki tek supheli (tenant genelinde duz) kayittan farkli olarak,
    her KULLANICININ kendi kasasi var ve zaman icinde ac/kapa donemlere
    bolunuyor ("Sifirla" = donemi kapat, yeni doneme gec). Bir kullanicinin
    ayni anda sadece 1 ACIK donemi olabilir - bu kural router seviyesinde
    uygulaniyor (burada degil, cunku ayni kullanicinin GECMIS kapali donemleri
    de tabloda kalmali)."""

    __tablename__ = "kasa_donemleri"

    id: Mapped[int] = mapped_column(primary_key=True)
    tenant_id: Mapped[int] = mapped_column(ForeignKey("tenants.id"), nullable=False, index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False, index=True)
    acilis_zamani: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    kapanis_zamani: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    durum: Mapped[str] = mapped_column(
        String(10), nullable=False, default="acik"
    )  # "acik"|"kapali"

    hareketler: Mapped[list["KasaHareket"]] = relationship(back_populates="donem")


class KasaHareket(Base):
    """Bir KasaDonem icindeki tek nakit hareketi. tur:
      - "gelir" / "gider": Gelir Ekle / Gider Ekle formlarindan elle girilir.
      - "devir_giren" / "devir_cikan": KasaDevirTalebi onaylaninca otomatik
        olusur (gonderende cikan, alicida giren).
      - "tahsilat_giren" / "tahsilat_cikan": KasaTahsilatTalebi onaylaninca
        otomatik olusur (hedefte cikan, talep edende giren).
    hat_id/plaka_id/sefer_id opsiyonel - Oasis'te kasa hareketleri belirli bir
    hat/plaka/sefer ile iliskilendirilebiliyordu (orn. "Sefer Teslimati"
    aciklamali kayitlar)."""

    __tablename__ = "kasa_hareketleri"

    id: Mapped[int] = mapped_column(primary_key=True)
    donem_id: Mapped[int] = mapped_column(
        ForeignKey("kasa_donemleri.id"), nullable=False, index=True
    )
    tur: Mapped[str] = mapped_column(String(20), nullable=False)
    kategori_id: Mapped[int | None] = mapped_column(
        ForeignKey("kasa_kategorileri.id"), nullable=True
    )
    tutar: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    belge_no: Mapped[str | None] = mapped_column(String(50), nullable=True)
    aciklama: Mapped[str | None] = mapped_column(String(255), nullable=True)
    hat_id: Mapped[int | None] = mapped_column(ForeignKey("hatlar.id"), nullable=True)
    plaka_id: Mapped[int | None] = mapped_column(ForeignKey("araclar.id"), nullable=True)
    # 28 Eylul 2026 (Ege, "Kasa (Finans) modulu" istegi - Gelir/Gider Kaydet
    # Modalindeki "Ilgili Sefer" dropdown'u): hat_id/plaka_id'nin YANINA,
    # migration 0041 ile eklendi - belirli bir SEFERLE iliskilendirmek icin
    # (hat_id gibi genel guzergah degil, tekil bir kalkis).
    sefer_id: Mapped[int | None] = mapped_column(ForeignKey("seferler.id"), nullable=True)
    olusturulma_tarihi: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    donem: Mapped["KasaDonem"] = relationship(back_populates="hareketler")


class KasaDevirTalebi(Base):
    """Bir kullanicinin kendi kasasindan baska bir kullaniciya nakit 'devir'
    (el degistirme) talebi. ALICI (ya da sahip) onaylar/reddeder - onaylaninca
    gonderenin acik donemine 'devir_cikan', alicinin acik donemine
    'devir_giren' hareketi otomatik eklenir (bkz. app/routers/kasa.py)."""

    __tablename__ = "kasa_devir_talepleri"

    id: Mapped[int] = mapped_column(primary_key=True)
    tenant_id: Mapped[int] = mapped_column(ForeignKey("tenants.id"), nullable=False, index=True)
    gonderen_user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)
    alici_user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)
    tutar: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    aciklama: Mapped[str | None] = mapped_column(String(255), nullable=True)
    durum: Mapped[str] = mapped_column(String(15), nullable=False, default="bekliyor")
    olusturulma_tarihi: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    karar_tarihi: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class KasaTahsilatTalebi(Base):
    """Devir'den farkli: bir kullanicinin/yoneticinin BASKA bir kullanicidan
    nakit 'tahsil etme' (toplama) talebi - orn. sahip bir gise personelinden
    gun sonu kasa tahsilati istiyor. HEDEF kullanici (parayi verecek taraf,
    ya da sahip) onaylar/reddeder."""

    __tablename__ = "kasa_tahsilat_talepleri"

    id: Mapped[int] = mapped_column(primary_key=True)
    tenant_id: Mapped[int] = mapped_column(ForeignKey("tenants.id"), nullable=False, index=True)
    talep_eden_user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)
    hedef_user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)
    tutar: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    aciklama: Mapped[str | None] = mapped_column(String(255), nullable=True)
    durum: Mapped[str] = mapped_column(String(15), nullable=False, default="bekliyor")
    olusturulma_tarihi: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    karar_tarihi: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
