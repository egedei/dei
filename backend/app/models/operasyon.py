from datetime import date as date_type
from datetime import datetime
from typing import TYPE_CHECKING

from sqlalchemy import (
    Boolean,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy.dialects.postgresql import ARRAY
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base

if TYPE_CHECKING:
    from app.models.route import Hat


def koltuk_haritasi_uret(koltuk_duzeni: str, koltuk_sayisi: int) -> list[dict]:
    """Bir aracin 'koltuk_duzeni' (orn. '2+1', '2+2') ve 'koltuk_sayisi' bilgisinden,
    tek tek koltuklarin listesini (satir, blok, blok_pozisyon) uretir. Koltuk
    numaralandirmasi SATIR BAZLI, SOLDAN SAGA: her satirda once sol blok (pencere ->
    koridor), sonra sag blok, sonra bir sonraki satira gecilir - Pilotfirma'in
    gercek bilet duzenine gore (12 Eylul 2026, Ege ile teyit edildi). koltuk_sayisi
    satir basina dusen koltuk sayisina (sol+sag) tam bolunmezse son satir eksik/kismi
    kalabilir (gercek otobuslerde arka siranin farkli olmasi gibi)."""
    try:
        sol_str, sag_str = koltuk_duzeni.split("+")
        sol_sayisi, sag_sayisi = int(sol_str), int(sag_str)
    except (ValueError, AttributeError):
        sol_sayisi, sag_sayisi = 2, 1  # taninmayan bir duzen girilirse guvenli varsayilan

    koltuklar: list[dict] = []
    koltuk_no = 1
    sira = 1
    while koltuk_no <= koltuk_sayisi:
        for blok, blok_koltuk_sayisi in (("sol", sol_sayisi), ("sag", sag_sayisi)):
            for blok_pozisyon in range(1, blok_koltuk_sayisi + 1):
                if koltuk_no > koltuk_sayisi:
                    break
                koltuklar.append(
                    {
                        "koltuk_no": koltuk_no,
                        "sira": sira,
                        "blok": blok,
                        "blok_pozisyon": blok_pozisyon,
                    }
                )
                koltuk_no += 1
        sira += 1
    return koltuklar


class Arac(Base):
    """Bir firmanin filosundaki tek bir otobus (arac). `koltuk_duzeni` (orn. '2+1',
    '2+2') arac olusturulurken gercek koltuk haritasini (bkz. Koltuk modeli) otomatik
    uretmek icin kullanilir - bkz. koltuk_haritasi_uret()."""

    __tablename__ = "araclar"

    id: Mapped[int] = mapped_column(primary_key=True)
    tenant_id: Mapped[int] = mapped_column(ForeignKey("tenants.id"), nullable=False, index=True)
    plaka: Mapped[str] = mapped_column(String(20), nullable=False)
    koltuk_duzeni: Mapped[str] = mapped_column(String(10), nullable=False, default="2+1")
    koltuk_sayisi: Mapped[int] = mapped_column(Integer, nullable=False)
    # Hafta 12: filo yonetimi ekrani icin serbest metin bakim/ariza notu (orn. "15
    # Kasim'da fren balatasi degisti", "koltuk 23'un kolcagi kirik"). Kasitli olarak
    # yapilandirilmis bir "bakim gecmisi" tablosu degil - sadece operasyonun hizlica
    # yazip okuyabilecegi tek bir not alani, ihtiyac buyurse ileride ayri bir tabloya
    # tasinabilir.
    bakim_notlari: Mapped[str | None] = mapped_column(Text, nullable=True)
    # 25 Eylul 2026 (Ege, "Sidebar Dinamik Bildirim Rozetleri" istegi -
    # migration 0037): bakim_notlari'nin aksine (serbest metin) bu GERCEK bir
    # tarih alani - bakimBekleyenAracSayisi rozeti (7 gunden az kalmis veya
    # gecmis araclar) bundan hesaplaniyor. Nullable - bakim tarihi girilmemis
    # araclar rozete hic girmiyor (uydurma veri yok).
    gelecek_bakim_tarihi: Mapped[date_type | None] = mapped_column(Date, nullable=True)
    aktif_mi: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    olusturulma_tarihi: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    # 27 Eylul 2026 (Ege, "Filo Modulleri Mimari Entegrasyonu" istegi, madde
    # 1+3+4 - AskUserQuestion'da "Gercek Arac modeline tasi" secildi): onceki
    # turun Filo.jsx/OtobusDetay.jsx mock `otobusler` state'indeki AYNI alanlar
    # (bkz. VeriContext.jsx eski notu) artik burada, gercek/kalici sutunlar
    # (migration 0038). `durum` gelecek_bakim_tarihi/aktif_mi'den BAGIMSIZ bir
    # operasyonel durum etiketi - "aktif" | "bakimda" | "hizmet_disi" | "emekli"
    # (bkz. frontend/src/services/filoYardimcilari.js::OTOBUS_DURUM_META).
    durum: Mapped[str] = mapped_column(String(20), nullable=False, default="aktif")
    model: Mapped[str | None] = mapped_column(String(100), nullable=True)
    mulkiyet: Mapped[str | None] = mapped_column(
        String(30), nullable=True
    )  # "Kendi Malı" | "Kiralık"
    km: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    # gelecek_bakim_tarihi'nin (migration 0037) TERSI - en son ne zaman bakima
    # girdigi, sadece bilgi amacli (rozet/uyari hesabi HALA gelecek_bakim_tarihi
    # uzerinden, bu alan degismedi).
    son_bakim_tarihi: Mapped[date_type | None] = mapped_column(Date, nullable=True)
    # Postgres native dizi - "Donanim Ozellikleri" toggle'lari (WiFi/Priz/Klima/
    # USB Girisi/Perde/Tuvalet).
    donanimlar: Mapped[list[str] | None] = mapped_column(ARRAY(String), nullable=True)
    # Murettebat Atamalari paneli (OtobusDetay.jsx) - Kaptan/2. Sofor/Host-Muavin
    # icin GERCEK personeller.id FK'lari (Kaptan ve 2. Sofor ikisi de
    # Personel.gorev == "sofor" havuzundan secilir, ayri bir "kaptan" gorev
    # degeri YOK - bkz. OtobusDetay.jsx::soforler filtresi). Ayni personelin
    # birden fazla araca/role atanmasini engelleyen bir DB kisitlamasi
    # BILINCLI OLARAK yok - bu UI/is mantigina birakildi.
    kaptan_id: Mapped[int | None] = mapped_column(ForeignKey("personeller.id"), nullable=True)
    ikinci_sofor_id: Mapped[int | None] = mapped_column(ForeignKey("personeller.id"), nullable=True)
    host_muavin_id: Mapped[int | None] = mapped_column(ForeignKey("personeller.id"), nullable=True)
    # "Seferde Kullan" anahtari - bu atamanin yeni Sefer olustururken
    # varsayilan sofor_id/muavin_id onerisi olarak kullanilip kullanilmayacagini
    # isaretler (henuz Sefer olusturma akisina baglanmadi, sadece kayit
    # ediliyor - proje hafizasinda gelecek adim olarak not edildi).
    kaptan_seferde_kullan: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    ikinci_sofor_seferde_kullan: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False
    )
    host_muavin_seferde_kullan: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)

    koltuklar: Mapped[list["Koltuk"]] = relationship(
        order_by="Koltuk.koltuk_no", cascade="all, delete-orphan"
    )


class Personel(Base):
    """Şoför veya muavin kaydı. Bunlar sisteme GİRİŞ YAPAN 'User' hesapları DEĞİL -
    sadece sefere atanabilecek personel bilgisi (ad, telefon, görev)."""

    __tablename__ = "personeller"

    id: Mapped[int] = mapped_column(primary_key=True)
    tenant_id: Mapped[int] = mapped_column(ForeignKey("tenants.id"), nullable=False, index=True)
    ad_soyad: Mapped[str] = mapped_column(String(255), nullable=False)
    telefon: Mapped[str] = mapped_column(String(20), nullable=False)
    gorev: Mapped[str] = mapped_column(String(20), nullable=False)  # "sofor" | "muavin"
    # Faz 3, Hafta 18: U-ETDS personelEkle cagrisi icin zorunlu kimlik bilgileri.
    # DB'de nullable (eski kayitlarla geriye donuk uyumluluk icin) ama yeni personel
    # eklenirken PersonelOlustur semasi bunlari zorunlu tutuyor.
    tc_kimlik_no: Mapped[str | None] = mapped_column(String(11), nullable=True)
    cinsiyet: Mapped[str | None] = mapped_column(String(1), nullable=True)  # "E" | "K"
    uyruk_ulke: Mapped[str] = mapped_column(String(10), nullable=False, default="TC")
    # 1 Ekim 2026 (Ege, "Personeller" istegi: kayitta dogum tarihi zorunlu +
    # tiklaninca yas/giris tarihi de gosterilsin): DB'de nullable (eski
    # kayitlarla geriye donuk uyumluluk icin, tc_kimlik_no/cinsiyet ile AYNI
    # desen) ama PersonelOlustur semasi dogum_tarihi'ni zorunlu tutuyor.
    dogum_tarihi: Mapped[date_type | None] = mapped_column(Date, nullable=True)
    # Sirkete giris tarihi - sadece bilgi amacli (PersonelDetay'da gosteriliyor),
    # zorunlu DEGIL (Ege'nin "kayitta zorunlu olsun" listesinde yoktu).
    ise_baslama_tarihi: Mapped[date_type | None] = mapped_column(Date, nullable=True)
    # 16 Eylul 2026 (Oasis sentezi): SRC belgesi/psikoteknik/saglik raporu gibi
    # sofor icin gecerlilik suresi olan belgelerin TEK, basitlestirilmis bir
    # "en yakin gecerlilik son tarihi" alani - Genel Bakis Dashboard'daki
    # "Kritik Aksiyonlar" karti bunu okuyup suresi yaklasan/gecmis personeli
    # listeler (bkz. app/routers/dashboard.py). Muavin icin de doldurulabilir
    # ama pratikte cogunlukla soforler icin anlamli.
    belge_gecerlilik_tarihi: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    aktif_mi: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    olusturulma_tarihi: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class Sefer(Base):
    """Bir hattın, belirli bir tarih/saatte yapılan tek bir yolculuğu (trip).
    `arac_id`, `sofor_id`, `muavin_id` şimdilik nullable - sefer önce oluşturulup
    atamalar (araç/şoför/muavin) sonradan yapılabilir olsun diye."""

    __tablename__ = "seferler"

    id: Mapped[int] = mapped_column(primary_key=True)
    tenant_id: Mapped[int] = mapped_column(ForeignKey("tenants.id"), nullable=False, index=True)
    hat_id: Mapped[int] = mapped_column(ForeignKey("hatlar.id"), nullable=False, index=True)
    arac_id: Mapped[int | None] = mapped_column(ForeignKey("araclar.id"), nullable=True)
    sofor_id: Mapped[int | None] = mapped_column(ForeignKey("personeller.id"), nullable=True)
    muavin_id: Mapped[int | None] = mapped_column(ForeignKey("personeller.id"), nullable=True)
    kalkis_zamani: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    # "planlandi" | "iptal" - Faz 3, Hafta 21'e kadar bu alan hep "planlandi" kaldi,
    # hicbir uc onu degistirmiyordu. POST /seferler/{id}/iptal artik degistiriyor -
    # bkz. iptal_aciklamasi/iptal_tarihi (migration 0016, Bilet.iptal_* ile ayni desen).
    durum: Mapped[str] = mapped_column(String(20), nullable=False, default="planlandi")
    iptal_aciklamasi: Mapped[str | None] = mapped_column(Text, nullable=True)
    iptal_tarihi: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    # Faz 3, Hafta 18: basariyla U-ETDS'ye bildirilince bakanligin verdigi referans
    # numarasi - personelEkle/yolcuBiletEkle cagrilarinin GEREKSINIM DUYDUGU deger,
    # bu yuzden her sefer icin en fazla bir kez uretilip burada saklaniyor. None ise
    # bu sefer henuz (basariyla) bildirilmemis demektir.
    uetds_sefer_referans_no: Mapped[str | None] = mapped_column(String(50), nullable=True)
    # 1 Ekim 2026: bu sefer bir DuzenliSeferSablonu'ndan otomatik
    # uretildiyse o kalibin id'si - sadece izlenebilirlik/rozet icin
    # (bkz. Seferler.jsx 'Duzenli' etiketi), BAGLAYICI/zorunlu hicbir
    # davranisi yok - bu Sefer satiri her zamanki gibi tek basina
    # duzenlenebilir/iptal edilebilir.
    duzenli_sefer_sablonu_id: Mapped[int | None] = mapped_column(
        ForeignKey("duzenli_sefer_sablonlari.id"), nullable=True
    )
    # 22 Eylul 2026 (Ege: yazihanedeki pazarliklar icin bilet fiyati sabit
    # kalamaz): bu seferin varsayilan/onerilen bilet fiyati - satis formu
    # acilinca fiyati BUNUNLA (doluysa) doldurur, ama gise dolu deger uzerine
    # farkli bir rakam yazip GONDEREBILIR (bkz. BiletKes.fiyat /
    # RezervasyonSatisaDonustur.fiyat override'i, app/routers/bilet.py ve
    # rezervasyon.py). None ise satis formu her zaman oldugu gibi
    # Hat/Durak/Ucret tablosundaki kanal fiyatini onerir. Bu alan Ucret
    # tablosunun YERINE GECMIYOR - sadece bu TEK seferin gise'deki baslangic
    # onerisini degistiren opsiyonel bir override.
    taban_fiyat: Mapped[float | None] = mapped_column(Float, nullable=True)
    # 23 Eylul 2026 (Ege: "ana sayfaya ilk geldiğimde en yakındaki sefer
    # gözüksün, ama geçmiş bir sefer için hesap kes yapılmadıysa geçmiş
    # sefer ekranda kalmaya devam etsin, hesap kesilir kesilmez bir sonraki
    # sefere geçsin"): o zamana kadar "Hesap Kes" SADECE bu seferin bilet+
    # kargo kayitlarindan ANLIK hesaplanan bir ozet MODALIYDI - hicbir
    # kalici durum tutmuyordu (bkz. SeferOperasyonMerkezi.jsx::
    # hesapKesModaliniAc). Otomatik sefer secimi bu bilgiye ihtiyac
    # duydugu icin ilk kez KALICI hale getirildi. Varsayilan False - migration
    # 0035'te eski TUM seferler icin de False'a ayarlaniyor (gecmis
    # verilerin hepsini "hesap kesilmemis" gostermek, aslinda cogu zaten
    # kesilmis olsa bile, yanlislikla bir seyin atlanmasindan DAHA GUVENLI -
    # gerekirse Ege/personel tek tek isaretleyebilir).
    hesap_kesildi_mi: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    hesap_kesildi_tarihi: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    olusturulma_tarihi: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    hat: Mapped["Hat"] = relationship()
    arac: Mapped["Arac | None"] = relationship()
    sofor: Mapped["Personel | None"] = relationship(foreign_keys=[sofor_id])
    muavin: Mapped["Personel | None"] = relationship(foreign_keys=[muavin_id])


class DuzenliSeferSablonu(Base):
    """1 Ekim 2026 (Ege, "bazi seferler haftalik olarak duzenli oluyor,
    sefer eklerken duzenli ekleme secenegi de olsun, ama bu da gun gunden
    degisebilir olmali" istegi): belirli bir hatta, haftanin belirli
    gunlerinde, sabit bir saatte tekrarlanan seferleri tanimlayan bir
    "kalip". Kalibin kendisi hicbir zaman dogrudan goruntulenen/satisa
    acik bir Sefer DEGIL - sadece gercek Sefer satirlari URETMEK icin bir
    sablon (bkz. app/routers/operasyon.py::_duzenli_sablondan_sefer_uret).
    Uretilen her Sefer (bkz. Sefer.duzenli_sefer_sablonu_id) TAMAMEN
    bagimsiz, normal bir sefer gibi tek tek duzenlenebilir/iptal
    edilebilir. Kalibi sonradan degistirmek (gun/saat/arac/sofor/muavin)
    SADECE bundan sonra uretilecek YENI seferleri etkiler, daha once
    uretilmis olanlara DOKUNMAZ - Ege'nin acikca sectigi davranis."""

    __tablename__ = "duzenli_sefer_sablonlari"

    id: Mapped[int] = mapped_column(primary_key=True)
    tenant_id: Mapped[int] = mapped_column(ForeignKey("tenants.id"), nullable=False, index=True)
    hat_id: Mapped[int] = mapped_column(ForeignKey("hatlar.id"), nullable=False)
    arac_id: Mapped[int | None] = mapped_column(ForeignKey("araclar.id"), nullable=True)
    sofor_id: Mapped[int | None] = mapped_column(ForeignKey("personeller.id"), nullable=True)
    muavin_id: Mapped[int | None] = mapped_column(ForeignKey("personeller.id"), nullable=True)
    # Python date.weekday() ile ayni kural: 0=Pazartesi ... 6=Pazar.
    haftanin_gunleri: Mapped[list[int]] = mapped_column(ARRAY(Integer), nullable=False)
    kalkis_saat: Mapped[int] = mapped_column(Integer, nullable=False)
    kalkis_dakika: Mapped[int] = mapped_column(Integer, nullable=False)
    taban_fiyat: Mapped[float | None] = mapped_column(Float, nullable=True)
    # False = kalip "durduruldu" - yeni sefer uretimi durur ama daha once
    # uretilmis seferlere (gecmis/gelecek) hicbir sekilde dokunulmaz. Hat
    # Yonetimi'ndeki soft-delete ile AYNI felsefe (gecmis kayitlari koru).
    aktif_mi: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    # Bu kaliptan en son hangi tarihe KADAR gercek Sefer uretildigi - kayan
    # pencereyi devam ettirmek icin bir "yer imi". None ise henuz hic
    # uretim yapilmadi (kalip yeni olusturuldu).
    son_uretilen_tarih: Mapped[date_type | None] = mapped_column(Date, nullable=True)
    olusturulma_tarihi: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    hat: Mapped["Hat"] = relationship()
    arac: Mapped["Arac | None"] = relationship()
    sofor: Mapped["Personel | None"] = relationship(foreign_keys=[sofor_id])
    muavin: Mapped["Personel | None"] = relationship(foreign_keys=[muavin_id])


class Koltuk(Base):
    """Bir aracin fiziksel koltuk haritasindaki TEK BIR koltuk. Arac olusturulurken
    (POST /araclar) koltuk_duzeni + koltuk_sayisi'na gore OTOMATIK uretilir - bkz.
    koltuk_haritasi_uret(). Faz 1, Hafta 8: bu tablo sadece FIZIKSEL yerlesimi tutar
    (bir sefere ozel doluluk/rezervasyon durumu degil) - bilet satisi (Hafta 10) ve
    koltuk kilitleme (Hafta 9, Redis) bu koltuklara REFERANS verecek, ayri bir
    'Bilet' tablosu uzerinden.

    koltuk_no: biletle satilan/gosterilen numara (1'den baslar, satir bazli soldan saga).
    blok: 'sol' | 'sag' (koridorun hangi tarafinda).
    blok_pozisyon: o blok icindeki sirasi (1'den baslar, pencere tarafi=1) - arayuzde
    koltuklari koridorun iki yaninda dogru siralamak icin kullanilir."""

    __tablename__ = "koltuklar"
    __table_args__ = (UniqueConstraint("arac_id", "koltuk_no", name="uq_koltuk_arac_no"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    arac_id: Mapped[int] = mapped_column(
        ForeignKey("araclar.id", ondelete="CASCADE"), nullable=False, index=True
    )
    koltuk_no: Mapped[int] = mapped_column(Integer, nullable=False)
    sira: Mapped[int] = mapped_column(Integer, nullable=False)
    blok: Mapped[str] = mapped_column(String(5), nullable=False)
    blok_pozisyon: Mapped[int] = mapped_column(Integer, nullable=False)
