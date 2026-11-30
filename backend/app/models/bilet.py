from datetime import datetime
from decimal import Decimal
from typing import TYPE_CHECKING

from sqlalchemy import (
    Boolean,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    String,
    Text,
    func,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base

if TYPE_CHECKING:
    from app.models.operasyon import Sefer
    from app.models.route import Durak
    from app.models.user import User


class Bilet(Base):
    """Faz 1, Hafta 10: gercek kesilmis bir bilet.

    Bir (sefer_id, koltuk_no) cifti icin en fazla BIR AKTIF Bilet olabilir (asagidaki
    kismi/partial unique index) - bu, bir koltugun ayni seferde iki kez satilmasini
    VERITABANI SEVIYESINDE imkansiz kilar. Hafta 9'daki Redis kilidi sadece GECICI bir
    "tutma" adimiydi (odeme adimina gecerken); asil "bu koltuk satildi mi" sorusunun tek
    dogru cevabi artik bu tablo.

    Faz 3, Hafta 20: bilet IPTAL edilince SATIR SILINMIYOR (denetim izi + U-ETDS
    iptal bildirimi icin referans no hala lazim) - durum="iptal" olarak isaretlenir,
    koltuk kismi unique index sayesinde tekrar satisa aciliyor.

    fiyat, bilet kesilirken Ucret tablosundan OKUNUP KOPYALANIYOR (musteri/gise
    kendi fiyat girmiyor) - hem fiyat manipulasyonunu engellemek, hem de ileride
    fiyatlar degisse bile eski biletlerin kesildigi anki gercek fiyati korumasi icin.

    yolcu_tc_kimlik_no opsiyonel: gercek biletlerde guvenlik/yolcu listesi geregi
    genelde isteniyor ama MVP asamasinda zorunlu tutmuyoruz (U-ETDS entegrasyonu
    geldiginde muhtemelen zorunlu hale gelecek)."""

    __tablename__ = "biletler"
    # Faz 3, Hafta 20: eski TAM UniqueConstraint yerine SADECE durum='aktif'
    # satirlar icin gecerli kismi (partial) unique index - bir bilet iptal
    # edilince ayni koltuk icin yeni bir aktif bilet kesilebilsin diye (bkz.
    # migration 0014 ve modul docstring'i).
    __table_args__ = (
        Index(
            "uq_bilet_sefer_koltuk_aktif",
            "sefer_id",
            "koltuk_no",
            unique=True,
            postgresql_where=text("durum = 'aktif'"),
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    tenant_id: Mapped[int] = mapped_column(ForeignKey("tenants.id"), nullable=False, index=True)
    sefer_id: Mapped[int] = mapped_column(ForeignKey("seferler.id"), nullable=False, index=True)
    koltuk_no: Mapped[int] = mapped_column(Integer, nullable=False)
    binis_durak_id: Mapped[int] = mapped_column(ForeignKey("duraklar.id"), nullable=False)
    inis_durak_id: Mapped[int] = mapped_column(ForeignKey("duraklar.id"), nullable=False)
    kanal: Mapped[str] = mapped_column(String(20), nullable=False)  # "gise" | "online"
    fiyat: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    odeme_yontemi: Mapped[str] = mapped_column(String(10), nullable=False)  # "nakit" | "pos"
    yolcu_ad_soyad: Mapped[str] = mapped_column(String(255), nullable=False)
    yolcu_telefon: Mapped[str | None] = mapped_column(String(20), nullable=True)
    # 4 Ekim 2026 (Ege, "yabanciya bilet kesiliyorsa TC Kimlik No alani
    # pasaport no'yu da kabul etmeli" istegi): String(11) -> String(20),
    # bkz. migration 0046.
    yolcu_tc_kimlik_no: Mapped[str | None] = mapped_column(String(20), nullable=True)
    # Faz 3, Hafta 18: U-ETDS yolcuBiletEkle cagrisi icin zorunlu. DB'de nullable
    # (eski biletlerle geriye donuk uyumluluk) ama BiletKes semasi artik zorunlu
    # tutuyor - yani bu tarihten sonra kesilen HER biletde dolu olacak.
    cinsiyet: Mapped[str | None] = mapped_column(String(1), nullable=True)  # "E" | "K"
    uyruk_ulke: Mapped[str] = mapped_column(String(10), nullable=False, default="TC")
    # id alinip formatlandiktan sonra (INSERT sonrasi) doldurulur, bu yuzden DB'de
    # nullable - ama uygulama her zaman commit'ten once dolduruyor.
    bilet_no: Mapped[str | None] = mapped_column(String(20), nullable=True, unique=True)
    # Faz 3, Hafta 20: "aktif" | "iptal". Varsayilan "aktif" - eski (Hafta 20
    # oncesi kesilmis) biletler migration'da server_default ile otomatik "aktif"
    # oluyor.
    durum: Mapped[str] = mapped_column(String(20), nullable=False, default="aktif")
    iptal_aciklamasi: Mapped[str | None] = mapped_column(Text, nullable=True)
    iptal_tarihi: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    # Faz 3, Hafta 21: SADECE sefer iptali yuzunden iptal olan biletlerde dolu -
    # None | "bekliyor" | "iade_edildi" | "sefer_degistirildi". Yolcunun kendi
    # istegiyle iptal ettirdigi biletlerde hep None kalir (bkz. models docstring'i
    # ve app/routers/bilet.py::_bileti_iptal_et).
    iptal_takip_durumu: Mapped[str | None] = mapped_column(String(20), nullable=True)
    iptal_takip_aciklamasi: Mapped[str | None] = mapped_column(Text, nullable=True)
    iptal_takip_guncelleme_tarihi: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    # Faz 3, Hafta 21: yolcu gelmedi (no-show) - bilet IPTAL EDILMIYOR (satis
    # gecerli, iade yok), sadece bu bilgi kaydediliyor + U-ETDS'ye bildiriliyor
    # (bkz. app/uetds_bildirim.py::yolcu_gelmedi_bildirimini_dene).
    yolcu_gelmedi_mi: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    yolcu_gelmedi_tarihi: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    yolcu_gelmedi_aciklamasi: Mapped[str | None] = mapped_column(Text, nullable=True)
    olusturulma_tarihi: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    # 15 Eylul 2026 (Oasis sentezi): bileti FIILEN kesen kullanici - Kasa
    # modulunun (app/kasa_entegrasyon.py) DOGRU kisinin kasasina isleyebilmesi
    # icin sart (iptali baskasi yapsa bile gelir/gider hep SATANIN kasasina
    # yazilir/geri alinir). Nullable - bu tarihten ONCE kesilmis eski biletlerde
    # bos kalir, o biletler icin kasa entegrasyonu sessizce atlanir.
    satan_kullanici_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    # 16 Eylul 2026 (Oasis+obus sentezi): bu bilet bir Abone'ye mi satildi -
    # "aboneye satis" raporlari/gelecekteki abone-ozel fiyatlandirma icin.
    # Nullable - abone olmayan (cogunluk) yolculara satista bos kalir.
    abone_id: Mapped[int | None] = mapped_column(ForeignKey("aboneler.id"), nullable=True)
    # 16 Eylul 2026 (Oasis sentezi): bu bilet bilinen bir Musteri (CRM) kaydiyla
    # mi eslesti - Sadakat puan programinin dayandigi baglanti (bkz.
    # app/sadakat_entegrasyon.py). Nullable - musteri kaydi olmayan/eslesmemis
    # satislarda bos kalir.
    musteri_id: Mapped[int | None] = mapped_column(ForeignKey("musteriler.id"), nullable=True)

    sefer: Mapped["Sefer"] = relationship()
    satan_kullanici: Mapped["User | None"] = relationship()
    binis_duragi: Mapped["Durak"] = relationship(foreign_keys=[binis_durak_id])
    inis_duragi: Mapped["Durak"] = relationship(foreign_keys=[inis_durak_id])
