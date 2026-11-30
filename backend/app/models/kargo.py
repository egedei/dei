from datetime import datetime
from decimal import Decimal
from typing import TYPE_CHECKING

from sqlalchemy import DateTime, ForeignKey, Numeric, String, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base

if TYPE_CHECKING:
    from app.models.operasyon import Sefer


class Kargo(Base):
    """Faz 2, Hafta 16: kargo modulu - Faz 2'nin milestone'u (gunluk operasyon
    obus'suz yurutulebiliyor). Basit bir gonderi kaydi: kim gonderiyor, kime,
    hangi seferle, ne kadar ucret alindi. Ucret, bilet satisindaki gibi otomatik
    olarak gelir-gider defterine "gelir/kargo" kaydi olarak duser (bkz.
    app/routers/kargo.py).

    Durum yasam dongusu: 'beklemede' (olusturuldu, henuz yola cikmadi) ->
    'yolda' (sefer kalkti, kargo tasiniyor) -> 'teslim_edildi' (alici teslim
    aldi). Iptal/iade senaryosu kasitli olarak kapsam disi - basit bir MVP
    olarak baslatiliyor.

    28 Eylul 2026 (Ege, "Satış modülü - Biletler & Kargolar" istegi -
    Kargolar.jsx'in Oasis-stili tam sayfa haline yukseltilmesi): eskiden
    durum SADECE 'beklemede'/'teslim_edildi' iki degerliydi (aradaki
    "tasiniyor" asamasinin takibi yoktu) - 'yolda' araya eklendi (bkz.
    app/routers/kargo.py::kargo_yolda_isaretle). kargo_teslim_et zaten
    durum'un DEGERINE degil sadece "zaten teslim_edildi mi" kontrolune
    bakiyordu, o yuzden beklemede->teslim_edildi VE yolda->teslim_edildi
    ikisi de degismeden calismaya devam ediyor - hicbir gecis atlanmak
    ZORUNDA degil, gorevli isterse 'yolda' adimini atlayip dogrudan teslim
    de edebilir.

    Ayni turda agirlik_desi (Decimal, nullable - migration 0040) eklendi:
    Kargolar.jsx tablosundaki "Ağırlık/Desi" sutunu icin, ucret hesabini
    ETKILEMIYOR (sadece bilgi amacli, mevcut ucret alani hala gise'nin
    kendi girdigi sabit bir deger)."""

    __tablename__ = "kargolar"

    id: Mapped[int] = mapped_column(primary_key=True)
    tenant_id: Mapped[int] = mapped_column(ForeignKey("tenants.id"), nullable=False, index=True)
    sefer_id: Mapped[int] = mapped_column(ForeignKey("seferler.id"), nullable=False, index=True)
    # id alinip formatlandiktan sonra (INSERT sonrasi) doldurulur - bilet_no'daki
    # ayni pattern (bkz. app/models/bilet.py).
    kargo_no: Mapped[str | None] = mapped_column(String(20), nullable=True, unique=True)
    gonderen_ad_soyad: Mapped[str] = mapped_column(String(255), nullable=False)
    gonderen_telefon: Mapped[str] = mapped_column(String(20), nullable=False)
    alici_ad_soyad: Mapped[str] = mapped_column(String(255), nullable=False)
    alici_telefon: Mapped[str] = mapped_column(String(20), nullable=False)
    icerik_aciklamasi: Mapped[str] = mapped_column(String(255), nullable=False)
    ucret: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    durum: Mapped[str] = mapped_column(String(20), nullable=False, default="beklemede")
    # 28 Eylul 2026 (yukaridaki not) - sadece bilgi amacli, ucret hesabini etkilemiyor.
    agirlik_desi: Mapped[Decimal | None] = mapped_column(Numeric(10, 2), nullable=True)
    # 17 Eylul 2026 gece: Kasa modulunun kargo gelirini SATAN/OLUSTURAN
    # kullanicinin kisisel kasasina isleyebilmesi icin (bkz. app/kasa_entegrasyon.py,
    # Bilet.satan_kullanici_id ile ayni desen). Nullable - bu tarihten once
    # olusturulmus kargolarin kimin islettigi bilinmiyor.
    olusturan_kullanici_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.id"), nullable=True
    )
    olusturulma_tarihi: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    teslim_tarihi: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    sefer: Mapped["Sefer"] = relationship()
