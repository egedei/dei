from datetime import datetime
from decimal import Decimal
from typing import TYPE_CHECKING

from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, Numeric, String, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base

if TYPE_CHECKING:
    from app.models.tenant import Tenant


class Hat(Base):
    """Bir otobüs firmasının işlettiği güzergah (route). Örnek: 'AŞTİ - Kırıkkale'.

    Her Hat bir Tenant'a (firmaya) bağlıdır — böylece iki farklı firma aynı isimde
    ya da kesişen güzergahlar tanımlasa bile veriler birbirine karışmaz."""

    __tablename__ = "hatlar"

    id: Mapped[int] = mapped_column(primary_key=True)
    tenant_id: Mapped[int] = mapped_column(ForeignKey("tenants.id"), nullable=False, index=True)
    ad: Mapped[str] = mapped_column(String(255), nullable=False)
    # 25 Eylul 2026 (Ege, "Hat Yonetimi'ni gercek yap" istegi - migration 0036):
    # HatYonetimi.jsx ekraninin "Hat Kodu" alani (orn. "HT-001") - eskiden
    # sadece o sayfanin mock/taslak state'inde vardi, artik gercek bir sutun.
    # Nullable: eski (seed.py ile olusturulmus) hatlarda bos olabilir, frontend
    # bos oldugunda "HT-{id}" gibi sentetik bir kod uretip gosteriyor.
    kodu: Mapped[str | None] = mapped_column(String(20), nullable=True)
    aktif_mi: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    # Faz 3, Hafta 18: U-ETDS'nin kendi guzergah kodu (obus sisteminde zaten
    # kayitli, ornek: "51673"). Nullable - her hat icin Ege'nin PATCH /hatlar/{id}
    # ile tek tek girmesi gerekiyor. Doluymus olmadan bu hatta sefer acilirsa
    # otomatik U-ETDS sefer bildirimi atlanir (bkz. app/uetds_bildirim.py).
    unet_guzergah_kodu: Mapped[str | None] = mapped_column(String(20), nullable=True)
    # U-ETDS seferEkleYerKodlu cagrisinda cok duraklı hatlar icin ZORUNLU olan
    # kalkis/varis "yer kodu" (orn. "TR65001") - guzergahYerListesi(guzergahNo=...)
    # cagrisindan alinir, unet_guzergah_kodu'ndan AYRI bir kod (Hafta 18'de,
    # gercek U-ETDS test sunucusuyla ugrasirken kesfedildi - bkz. uetds_client.py).
    kalkis_uetds_kodu: Mapped[str | None] = mapped_column(String(20), nullable=True)
    varis_uetds_kodu: Mapped[str | None] = mapped_column(String(20), nullable=True)
    # U-ETDS seferEkle'nin zorunlu "seyahatSuresi" alani icin - saat cinsinden,
    # ondalikli tahmini yolculuk suresi (orn. 5.50 = 5 saat 30 dakika).
    tahmini_sure_saat: Mapped[Decimal | None] = mapped_column(Numeric(4, 2), nullable=True)
    # 28 Eylul 2026 (Ege, "Fiyatlandirma mantigini statikten dinamige gecir"
    # istegi - migration 0039): hattin "Standart Bilet Fiyati" - bilet kesme
    # (routers/bilet.py::bilet_kes) ARTIK bu degeri (ya da Sefer.taban_fiyat
    # doluysa onu) gise formuna VARSAYILAN olarak dolduruyor, gise dilerse
    # degistirebiliyor. Eskiden (Ucret tablosu, durak cifti+kanal bazli)
    # zorunlu bir eslesme araniyordu - Ucret satiri tanimli olmayan hatlarda
    # bu, bilet kesmeyi TAMAMEN imkansiz kiliyordu (bkz. bilet_kes docstring'i).
    standart_fiyat: Mapped[Decimal | None] = mapped_column(Numeric(10, 2), nullable=True)
    # 4 Ekim 2026 (Ege, derin arastirma sonrasi karar - "tavan fiyat / %30
    # taban fiyat" istegi, bkz. migration 0047 docstring'i): Ege'nin bu hat
    # icin ELLE belirledigi tavan fiyat - bakanliktan gelen bir deger DEGIL
    # (arastirma boyle bir kaynagin gecerli olmadigini gosterdi), TAMAMEN
    # Ege'nin kendi is kurali. Nullable + opt-in: bos oldugu surece
    # app/fiyat_kontrol.py::tavan_fiyat_kontrol_et() hicbir kisitlama
    # uygulamaz. standart_fiyat'tan (varsayilan/onerilen satis fiyati) FARKLI
    # bir alan - tavan_fiyat sadece "bunun %30 altina inilemez" sinirini
    # tanimlar, kendisi otomatik bir varsayilan fiyat OLARAK kullanilmaz.
    tavan_fiyat: Mapped[Decimal | None] = mapped_column(Numeric(10, 2), nullable=True)
    olusturulma_tarihi: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    tenant: Mapped["Tenant"] = relationship()
    duraklar: Mapped[list["Durak"]] = relationship(
        back_populates="hat", order_by="Durak.sira", cascade="all, delete-orphan"
    )
    ucretler: Mapped[list["Ucret"]] = relationship(
        back_populates="hat", cascade="all, delete-orphan"
    )


class Durak(Base):
    """Bir Hat üzerindeki tek bir durak (örn. 'Akköprü'). `sira` alanı, durağın
    güzergah üzerindeki sırasını (0, 1, 2, ...) belirtir — başlangıçtan bitişe doğru."""

    __tablename__ = "duraklar"

    id: Mapped[int] = mapped_column(primary_key=True)
    hat_id: Mapped[int] = mapped_column(ForeignKey("hatlar.id"), nullable=False, index=True)
    ad: Mapped[str] = mapped_column(String(255), nullable=False)
    sira: Mapped[int] = mapped_column(Integer, nullable=False)
    # Faz 3, Hafta 18: U-ETDS yolcuBiletEkle cagrisinin ZORUNLU tuttugu
    # binisYerKodu/inisYerKodu icin - Hat.kalkis_uetds_kodu/varis_uetds_kodu'ndan
    # FARKLI bir alan: o ikisi sadece hattin baslangic/bitis noktasi icin, bu ise
    # HER durak icin ayri (bir yolcu ara bir durakta binip/inebilir). guzergahYerListesi
    # cagrisindan alinir (bkz. app/uetds_client.py). Nullable - Ege PATCH
    # /hatlar/{hat_id}/duraklar/{durak_id} ile dolduracak; doluymus olmadan o
    # duraktan binen/inen yolcunun bilet bildirimi sessizce atlanir.
    uetds_yer_kodu: Mapped[str | None] = mapped_column(String(20), nullable=True)
    # 25 Eylul 2026 (Ege, "Hat Yonetimi'ni gercek yap" istegi - migration 0036):
    # HatYonetimi.jsx'teki durak-durak "onceki duraktan mesafe/sure" verisi -
    # bir onceki duraktan (sirada bir onceki Durak'tan, hattin ilk duragi icin
    # 0/0) bu duraga kadar olan karayolu mesafesi (km) / suresi (dk). OSRM API'den
    # (services/routeService.js, frontend) veya "Ara Durak Ekle" sabit tahmini
    # degerinden geliyor - server_default="0" ile eski/seed.py kayitlari da
    # gecerli (0/0) bir deger alir.
    mesafe_km: Mapped[int] = mapped_column(Integer, nullable=False, server_default="0")
    sure_dk: Mapped[int] = mapped_column(Integer, nullable=False, server_default="0")

    hat: Mapped["Hat"] = relationship(back_populates="duraklar")


class Ucret(Base):
    """İki durak arasındaki, bir satış kanalına (gişe/online) özel fiyat.

    Aynı hatta binis->inis durak çiftine göre farklı fiyatlar tanımlanabilir
    (durak bazlı fiyatlandırma) ve aynı durak çifti için gişe/online farklı
    fiyatlanabilir (kanal bazlı fiyatlandırma) — ikisi de veri, kodda sabit değil."""

    __tablename__ = "ucretler"

    id: Mapped[int] = mapped_column(primary_key=True)
    hat_id: Mapped[int] = mapped_column(ForeignKey("hatlar.id"), nullable=False, index=True)
    binis_durak_id: Mapped[int] = mapped_column(ForeignKey("duraklar.id"), nullable=False)
    inis_durak_id: Mapped[int] = mapped_column(ForeignKey("duraklar.id"), nullable=False)
    kanal: Mapped[str] = mapped_column(String(20), nullable=False)  # "gise" | "online"
    fiyat: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)

    hat: Mapped["Hat"] = relationship(back_populates="ucretler")
