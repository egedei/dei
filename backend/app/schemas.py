from datetime import date, datetime
from decimal import Decimal

from pydantic import BaseModel, ConfigDict, field_validator

from app.sifre_politikasi import sifre_kontrol


class TokenYaniti(BaseModel):
    access_token: str
    token_type: str = "bearer"


class IkiAdimGerekliYaniti(BaseModel):
    """6 Ekim 2026: sifre dogru ama hesapta 2FA acik - oturum HENUZ acilmadi (cerez yok).
    gecici_token sadece /auth/giris-ikinci-adim'da kullanilabilir ve 5 dakika gecerlidir."""

    iki_adim_gerekli: bool = True
    gecici_token: str


class IkiAdimGirisDogrula(BaseModel):
    gecici_token: str
    kod: str  # 6 haneli Authenticator kodu ya da XXXX-XXXX-XXXX kurtarma kodu


class IkiAdimKurulumYaniti(BaseModel):
    gizli: str  # QR okutulamazsa elle girilecek anahtar
    otpauth_uri: str
    qr_svg: str


class IkiAdimKod(BaseModel):
    kod: str


class IkiAdimIslem(BaseModel):
    """2FA'yi kapatma / kurtarma kodlarini yenileme: sifre VE gecerli bir kod birlikte."""

    sifre: str
    kod: str


class IkiAdimKurtarmaYaniti(BaseModel):
    kurtarma_kodlari: list[str]


class KullaniciYaniti(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    tenant_id: int
    email: str
    ad_soyad: str
    rol: str
    aktif_mi: bool
    yetki_grubu_id: int | None
    sube_id: int | None
    # 2 Ekim 2026 (Ege, Yonetim > Kullanicilar ekraninin Oasis'teki gibi
    # yeniden tasarimi istegi - "yetkili kisiler ... ne gibi detaylar
    # gorebilecek"): sadece GET /kullanicilar (liste) ucunda doldurulan
    # TUREV alan - GirisDenemesi tablosundaki en son basarili girisin
    # tarihi (bkz. kullanici.py::kullanicilari_listele). Diger uclarda
    # (olustur/getir/guncelle/oturum-sonlandir) User ORM nesnesinde bu
    # attribute hic yok - pydantic'in from_attributes + varsayilan deger
    # davranisiyla sessizce None doner, raporlar.py::SeferOzetYaniti
    # desenindeki gibi ayrica elle insa edilmesi GEREKMIYOR (bu alan
    # opsiyonel oldugu icin).
    son_giris_tarihi: datetime | None = None


class KullaniciBenYaniti(KullaniciYaniti):
    """16 Eylul 2026 (konsolide frontend fazi baslangici): /auth/me icin
    KullaniciYaniti'nin, frontend'in ince taneli yetki_gerekli() ekranlarini
    (Kasa/Rezervasyon/Dashboard/Ayarlar vb.) dogru gosterip gizleyebilmesi
    icin kullanicinin COZUMLENMIS yetkiler listesiyle genisletilmis hali.
    KASITLI KARAR: KullaniciYaniti kullanan diger uclar (GET/POST/PATCH
    /kullanicilar) DEGISTIRILMEDI - yetkiler alani sadece /me'de dolduruluyor,
    orada da elle (ORM nesnesinden degil) insa ediliyor.

    21 Eylul 2026 (Ege, B2B SaaS header/logo revizyonu - ust cubukta "hangi
    firmanin workspace'indeyim" net gorulsun istedi): `firma_adi` eklendi -
    Tenant.firma_adi'nin duz bir kopyasi, ayri bir /tenant ucu YOK, sadece
    /me'de (auth.py::ben_kimim) elle dolduruluyor."""

    yetkiler: list[str] = []
    firma_adi: str
    # 6 Ekim 2026: kullanici 2FA durumu (bkz. app/iki_adim.py); kurtarma_kodu_kalan sadece
    # 2FA aciksa dolu - az kaldiysa arayuz uyarabilsin.
    iki_adim_aktif: bool = False
    kurtarma_kodu_kalan: int | None = None
    # 8 Ekim 2026 (platform yonetimi): platform yoneticisi mi, ve firmanin acik opsiyonel
    # modulleri (arayuz menuyu buna gore daraltir).
    platform_yoneticisi: bool = False
    moduller: list[str] = []


class KullaniciOlustur(BaseModel):
    """16 Eylul 2026 (Oasis sentezi): sahip'in yeni bir personel hesabi
    olusturmasi - su ana kadar kullanicilar SADECE seed.py ile olusuyordu,
    gercek bir uretim sistemi icin bu eksikti.

    4 Ekim 2026 (Ege, "Yonetim > Kullanicilar - yetki grubu kaldirilsin,
    sube zorunlu olsun" istegi): sube_id artik ZORUNLU (int, varsayilansiz) -
    firma sahibinin subeler bazinda satis analizi gorebilmesi icin HER
    kullanicinin bir subeye bagli olmasi gerekiyor. yetki_grubu_id KASITLI
    OLARAK DEGISMEDI (hala opsiyonel) - frontend (Yonetim.jsx) bu alani
    Kullanici Ekle formundan kaldirdi (rol zaten atandigi icin tekrar
    gibiydi) ama YetkiGrubu KAVRAMININ/modelin/atama mekanizmasinin KENDISI
    (app/routers/yetki.py::toplu_ata) hic degismedi - bu yuzden burada alan
    olarak durmaya devam ediyor, sadece artik bu uctan GONDERILMIYOR."""

    email: str
    sifre: str
    ad_soyad: str
    rol: str  # "sahip" | "gise" | "operasyon" | "muhasebe"
    yetki_grubu_id: int | None = None
    sube_id: int

    @field_validator("sifre")
    @classmethod
    def _sifre_gecerli(cls, v: str) -> str:
        return sifre_kontrol(v)


class SifreDegistir(BaseModel):
    mevcut_sifre: str
    yeni_sifre: str

    @field_validator("yeni_sifre")
    @classmethod
    def _yeni_sifre_gecerli(cls, v: str) -> str:
        return sifre_kontrol(v)


class KullaniciGuncelle(BaseModel):
    """16 Eylul 2026 (Oasis sentezi): sahip'in bir kullaniciyi guncellemesi -
    rol, yetki_grubu_id, sube_id, aktif_mi (aktif_mi=False, o kullanicinin
    BIR SONRAKI istegini aninda reddeder - bkz. app/deps.py::get_current_user,
    bu yuzden ayni alan hem 'hesabi pasife al' hem de fiili 'oturumu
    sonlandir' iscilikleri gorur)."""

    rol: str | None = None
    yetki_grubu_id: int | None = None
    sube_id: int | None = None
    aktif_mi: bool | None = None


class DurakYaniti(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    ad: str
    sira: int
    uetds_yer_kodu: str | None
    # 25 Eylul 2026 (Ege, "Hat Yonetimi'ni gercek yap" istegi): bkz.
    # migration 0036 / Durak modeli docstring'i.
    mesafe_km: int
    sure_dk: int


class DurakGuncelle(BaseModel):
    """Faz 3, Hafta 18: U-ETDS yolcuBiletEkle cagrisinin ZORUNLU tuttugu
    binisYerKodu/inisYerKodu icin - bu duragin kendi U-ETDS yer kodunu
    girmek/degistirmek icin var (guzergahYerListesi cagrisindan alinir).
    25 Eylul 2026: ad/mesafe_km/sure_dk eklendi (Hat Yonetimi'ni gercek yap)."""

    uetds_yer_kodu: str | None = None
    ad: str | None = None
    mesafe_km: int | None = None
    sure_dk: int | None = None


class DurakEkle(BaseModel):
    """25 Eylul 2026 (Ege, "Hat Yonetimi'ni gercek yap" istegi): HatYonetimi.jsx'teki
    "Ara Durak Ekle" akisi icin - yeni durak, hattin o anki SON duragindan
    (Varis) hemen ONCE eklenir. varis_mesafe_km/varis_sure_dk, eski Varis
    duraginin YENI bacak degerleridir (artik bir onceki duragi bu yeni durak
    oldugu icin, o bacagin mesafesi/suresi de degisir)."""

    ad: str
    mesafe_km: int = 0
    sure_dk: int = 0
    varis_mesafe_km: int = 0
    varis_sure_dk: int = 0


class HatYaniti(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    ad: str
    # 25 Eylul 2026 (Ege, "Hat Yonetimi'ni gercek yap" istegi): bkz.
    # migration 0036 / Hat modeli docstring'i.
    kodu: str | None
    aktif_mi: bool
    unet_guzergah_kodu: str | None
    tahmini_sure_saat: Decimal | None
    kalkis_uetds_kodu: str | None
    varis_uetds_kodu: str | None
    # 28 Eylul 2026 (Ege, fiyatlandirmayi dinamiklestirme istegi): bkz. Hat
    # modeli / migration 0039 docstring'i.
    standart_fiyat: Decimal | None
    # 4 Ekim 2026 (Ege, "tavan fiyat / %30 taban fiyat" istegi - derin
    # arastirma sonrasi karar): bkz. Hat modeli / migration 0047 docstring'i.
    tavan_fiyat: Decimal | None
    duraklar: list[DurakYaniti]


class HatDurakOlustur(BaseModel):
    """HatOlustur.duraklar icindeki her satir - sirasiyla (index = sira)
    gonderilir, ilk eleman Kalkis, son eleman Varis kabul edilir."""

    ad: str
    mesafe_km: int = 0
    sure_dk: int = 0


class HatOlustur(BaseModel):
    """Faz 3, Hafta 18: hatlar SADECE seed.py ile olusturulabiliyordu (test/
    gelistirme kolayligi icin eklendi, duraklar/ucretler bu ucun kapsami
    disindaydi - hala ucretler icin gecerli, sadece seed.py/dogrudan
    veritabani ile ekleniyor).

    25 Eylul 2026 (Ege, "Hat Yonetimi'ni gercek yap" istegi): `kodu` ve
    opsiyonel `duraklar` eklendi - artik HatYonetimi.jsx "Yeni Hat Oluştur"
    modali, OSRM'den hesapladigi Kalkis+Varis duraklarini TEK bir POST
    cagrisinda, hatla birlikte gercekten olusturabiliyor."""

    ad: str
    kodu: str | None = None
    unet_guzergah_kodu: str | None = None
    tahmini_sure_saat: Decimal | None = None
    kalkis_uetds_kodu: str | None = None
    varis_uetds_kodu: str | None = None
    # 28 Eylul 2026 (Ege, fiyatlandirmayi dinamiklestirme istegi): bkz. Hat
    # modeli / migration 0039 docstring'i.
    standart_fiyat: Decimal | None = None
    # 4 Ekim 2026 (Ege, "tavan fiyat / %30 taban fiyat" istegi): bkz. Hat
    # modeli / migration 0047 docstring'i.
    tavan_fiyat: Decimal | None = None
    duraklar: list[HatDurakOlustur] | None = None


class HatGuncelle(BaseModel):
    """Faz 3, Hafta 18: U-ETDS otomatik sefer bildirimi icin gereken alanlari
    (obus sisteminden alinan guzergah kodu, tahmini sure, + cok duraklı
    hatlarda zorunlu olan kalkis/varis yer kodlari) girmek/degistirmek icin
    var - unet_guzergah_kodu ve tahmini_sure_saat doluymus olmadan bu hattaki
    seferler U-ETDS'ye otomatik bildirilmez (sessizce atlanir, hata vermez);
    kalkis/varis_uetds_kodu ise SADECE cok duraklı hatlarda zorunlu (bkz.
    uetds_client.py).

    21 Eylul 2026 (Ege, hat isminin ekranlarda gosterilen halini duzeltmek
    istedi - orn. "AŞTİ - Kırıkkale" yerine "Ankara → Kırıkkale"): `ad` alani
    eklendi - artik hattin gorunen adi da bu ucla degistirilebiliyor
    (onceden hic bir yerden - ne backend ne frontend - degistirilemiyordu)."""

    ad: str | None = None
    kodu: str | None = None
    aktif_mi: bool | None = None
    unet_guzergah_kodu: str | None = None
    tahmini_sure_saat: Decimal | None = None
    kalkis_uetds_kodu: str | None = None
    varis_uetds_kodu: str | None = None
    # 28 Eylul 2026 (Ege, fiyatlandirmayi dinamiklestirme istegi): bkz. Hat
    # modeli / migration 0039 docstring'i.
    standart_fiyat: Decimal | None = None
    # 4 Ekim 2026 (Ege, "tavan fiyat / %30 taban fiyat" istegi): bkz. Hat
    # modeli / migration 0047 docstring'i.
    tavan_fiyat: Decimal | None = None


class HatKuralYaniti(BaseModel):
    """17 Eylul 2026 (Oasis sentezi): Oasis'teki 'Kurallar' sekmesinin
    karsiligi - hat bazli satis/koltuk kurallari. KAPSAM: su an sadece
    kayit/goruntuleme - hicbir alan henuz gercek satis/rezervasyon/iptal
    akisina baglanmadi (bkz. app/models/hat_ayarlari.py)."""

    model_config = ConfigDict(from_attributes=True)

    hat_id: int
    internetten_satisa_acik: bool
    ara_duraklara_satis_acik: bool
    indirim_uygulanabilir: bool
    rezervasyon_acik: bool
    e_bilet_otomatik_gonder: bool
    koltuk_secimi_zorunlu: bool
    tc_kimlik_zorunlu: bool
    bay_bayan_ayrimi_var: bool
    bilet_degisikligi_acik: bool
    acik_bilet_sure_birimi: str
    acik_bilet_sure_miktari: int | None
    guncellenme_tarihi: datetime


class HatKuralGuncelle(BaseModel):
    """Sadece doldurulan alanlar guncellenir (PATCH). Kayit yoksa ilk PATCH
    ile varsayilanlar uzerine yaratilir (upsert)."""

    internetten_satisa_acik: bool | None = None
    ara_duraklara_satis_acik: bool | None = None
    indirim_uygulanabilir: bool | None = None
    rezervasyon_acik: bool | None = None
    e_bilet_otomatik_gonder: bool | None = None
    koltuk_secimi_zorunlu: bool | None = None
    tc_kimlik_zorunlu: bool | None = None
    bay_bayan_ayrimi_var: bool | None = None
    bilet_degisikligi_acik: bool | None = None
    acik_bilet_sure_birimi: str | None = None
    acik_bilet_sure_miktari: int | None = None


class HatKesintiYaniti(BaseModel):
    """Oasis'teki 'Kesintiler' sekmesinin karsiligi. Her alan NULL olabilir -
    bos alanlar TenantKesintiVarsayilani'ndan gelir (bkz. GET yanitindaki
    etkin_* alanlari, bu ham kayittaki override'lari gosterir)."""

    model_config = ConfigDict(from_attributes=True)

    hat_id: int
    kendi_duragi_komisyon_yuzdesi: Decimal | None
    kendi_duragi_komisyon_yuzdesi_firma_araci: Decimal | None
    diger_duraklardan_komisyon_yuzdesi: Decimal | None
    sigorta_primi_tutari: Decimal | None
    iscilik_kesintisi_tutari: Decimal | None
    guncellenme_tarihi: datetime


class HatKesintiGuncelle(BaseModel):
    """Sadece doldurulan alanlar guncellenir (PATCH). Bir alani tekrar bos
    birakmak (tenant varsayilanina donmek) icin ayni alana null gonderilir -
    bu yuzden bu semada 'gonderilmedi' ile 'null gonderildi' ayrimi onemlidir,
    PATCH endpoint'i bu yuzden model_fields_set ile calisir."""

    kendi_duragi_komisyon_yuzdesi: Decimal | None = None
    kendi_duragi_komisyon_yuzdesi_firma_araci: Decimal | None = None
    diger_duraklardan_komisyon_yuzdesi: Decimal | None = None
    sigorta_primi_tutari: Decimal | None = None
    iscilik_kesintisi_tutari: Decimal | None = None


class TenantKesintiVarsayilaniYaniti(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    tenant_id: int
    kendi_duragi_komisyon_yuzdesi: Decimal
    kendi_duragi_komisyon_yuzdesi_firma_araci: Decimal
    diger_duraklardan_komisyon_yuzdesi: Decimal
    sigorta_primi_tutari: Decimal
    iscilik_kesintisi_tutari: Decimal
    guncellenme_tarihi: datetime


class TenantKesintiVarsayilaniGuncelle(BaseModel):
    """Sadece doldurulan alanlar guncellenir (PATCH)."""

    kendi_duragi_komisyon_yuzdesi: Decimal | None = None
    kendi_duragi_komisyon_yuzdesi_firma_araci: Decimal | None = None
    diger_duraklardan_komisyon_yuzdesi: Decimal | None = None
    sigorta_primi_tutari: Decimal | None = None
    iscilik_kesintisi_tutari: Decimal | None = None


class HatYetkiliSubeYaniti(BaseModel):
    """Oasis'teki 'Sube' sekmesinin karsiligi. BILINCLI KAPSAM KARARI: bu
    sadece Hat<->Sube goruntuleme/yonetim iliskisi - gercek bilet satisi/kasa
    akisini KONTROL ETMIYOR (bkz. app/models/hat_ayarlari.py)."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    hat_id: int
    sube_id: int
    sube_adi: str


class HatYetkiliSubelerGuncelle(BaseModel):
    """Bir hattin yetkili sube listesini TAMAMEN degistirir (PUT semantigi) -
    gonderilen sube_id listesi disinda kalan mevcut kayitlar silinir."""

    sube_idler: list[int]


class UcretYaniti(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    # 21 Eylul 2026 (Yonetim/UETDS genislemesi): id ve hat_id eklendi - daha
    # once bu semada YOKTU (Ucret sadece HatYaniti.duraklar gibi baska bir
    # yanitin icinden dolayli olarak kullaniliyordu). UETDS Fiyat Tarifeleri
    # ekraninin "+ Ekle" secicisinin bir Ucret satirini tek basina
    # referans alabilmesi icin gerekli - geriye donuk uyumlu (sadece alan
    # eklendi, hicbir mevcut tuketici bozulmadi).
    id: int
    hat_id: int
    binis_durak_id: int
    inis_durak_id: int
    kanal: str
    fiyat: Decimal


class AracOlustur(BaseModel):
    plaka: str
    koltuk_duzeni: str = "2+1"
    koltuk_sayisi: int
    # 27 Eylul 2026 (Filo Mimari Entegrasyonu, madde 1+3): onceki turun mock
    # `otobusler` olusturma formunun (Filo.jsx) gercek karsiligi - migration 0038.
    durum: str = "aktif"
    model: str | None = None
    mulkiyet: str | None = None
    km: int = 0
    son_bakim_tarihi: date | None = None
    donanimlar: list[str] | None = None
    kaptan_id: int | None = None
    ikinci_sofor_id: int | None = None
    host_muavin_id: int | None = None
    kaptan_seferde_kullan: bool = False
    ikinci_sofor_seferde_kullan: bool = False
    host_muavin_seferde_kullan: bool = False


class AracYaniti(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    plaka: str
    koltuk_duzeni: str
    koltuk_sayisi: int
    bakim_notlari: str | None
    # 25 Eylul 2026 (Ege, "Sidebar Dinamik Bildirim Rozetleri" istegi):
    # bakimBekleyenAracSayisi rozeti icin - gercek bir tarih alani, migration
    # 0037. Nullable: bakim tarihi girilmemis araclar rozete hic girmiyor.
    gelecek_bakim_tarihi: date | None
    aktif_mi: bool
    # 27 Eylul 2026 (Filo Mimari Entegrasyonu, madde 1+3+4) - migration 0038,
    # bkz. app/models/operasyon.py::Arac.
    durum: str
    model: str | None
    mulkiyet: str | None
    km: int
    son_bakim_tarihi: date | None
    donanimlar: list[str] | None
    kaptan_id: int | None
    ikinci_sofor_id: int | None
    host_muavin_id: int | None
    kaptan_seferde_kullan: bool
    ikinci_sofor_seferde_kullan: bool
    host_muavin_seferde_kullan: bool


class AracGuncelle(BaseModel):
    """Hafta 12: filo yonetimi ekrani. Sadece doldurulan alanlar guncellenir - koltuk
    duzeni/sayisi bilerek disarida birakildi: mevcut koltuk haritasi + satilmis
    biletlerle celisebilecegi icin, bir aracin fiziksel koltuk yapisini degistirmek
    ayri (ve daha dikkatli dusunulmesi gereken) bir ozellik olarak birakildi.

    27 Eylul 2026: router artik bunu (personel_guncelle ile AYNI sekilde)
    `model_dump(exclude_unset=True)` ile isliyor - yani kaptan_id/ikinci_sofor_id/
    host_muavin_id GERCEKTEN null gonderilerek atama kaldirilabilir (Murettebat
    Atamalari panelindeki "Secilmedi" secimi bunu gerektiriyor)."""

    plaka: str | None = None
    bakim_notlari: str | None = None
    gelecek_bakim_tarihi: date | None = None
    aktif_mi: bool | None = None
    durum: str | None = None
    model: str | None = None
    mulkiyet: str | None = None
    km: int | None = None
    son_bakim_tarihi: date | None = None
    donanimlar: list[str] | None = None
    kaptan_id: int | None = None
    ikinci_sofor_id: int | None = None
    host_muavin_id: int | None = None
    kaptan_seferde_kullan: bool | None = None
    ikinci_sofor_seferde_kullan: bool | None = None
    host_muavin_seferde_kullan: bool | None = None


class PersonelOlustur(BaseModel):
    ad_soyad: str
    telefon: str
    gorev: str  # "sofor" | "muavin"
    # Faz 3, Hafta 18: U-ETDS personelEkle cagrisi icin zorunlu (bkz. Personel modeli
    # docstring'i). uyruk_ulke varsayilan "TC" - yabanci personel simdilik elle
    # override edilebilir.
    tc_kimlik_no: str
    cinsiyet: str  # "E" | "K"
    uyruk_ulke: str = "TC"
    # 1 Ekim 2026 (Ege: "kayit esnasinda ... son gecerlilik tarihi, dogum
    # tarihi zorunlu olmali"): ikisi de artik ZORUNLU - eskiden
    # belge_gecerlilik_tarihi opsiyoneldi (16 Eylul, Oasis sentezi).
    belge_gecerlilik_tarihi: datetime
    dogum_tarihi: date
    # Sirkete giris tarihi - sadece bilgi amacli (PersonelDetay), zorunlu
    # DEGIL (Ege'nin zorunlu alan listesinde yoktu).
    ise_baslama_tarihi: date | None = None


class PersonelGuncelle(BaseModel):
    """Sadece doldurulan alanlar guncellenir (PATCH) - en cok belge
    gecerlilik tarihini yenilemek icin kullanilacak."""

    ad_soyad: str | None = None
    telefon: str | None = None
    tc_kimlik_no: str | None = None
    cinsiyet: str | None = None
    belge_gecerlilik_tarihi: datetime | None = None
    dogum_tarihi: date | None = None
    ise_baslama_tarihi: date | None = None
    gorev: str | None = None
    aktif_mi: bool | None = None


class PersonelYaniti(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    ad_soyad: str
    telefon: str
    gorev: str
    tc_kimlik_no: str | None
    cinsiyet: str | None
    uyruk_ulke: str
    belge_gecerlilik_tarihi: datetime | None
    dogum_tarihi: date | None
    ise_baslama_tarihi: date | None
    aktif_mi: bool


class SeferOlustur(BaseModel):
    hat_id: int
    kalkis_zamani: datetime
    arac_id: int | None = None
    # 22 Eylul 2026 (Ege, pazarlik ozelligi): opsiyonel - satis formunun
    # bu sefer icin baslangicta onerecegi fiyat (bkz. Sefer.taban_fiyat
    # docstring'i). Bos birakilirsa satis formu her zaman oldugu gibi
    # Hat/Durak/Ucret kanal fiyatini onerir.
    taban_fiyat: float | None = None


class SeferAtama(BaseModel):
    arac_id: int | None = None
    sofor_id: int | None = None
    muavin_id: int | None = None


class SeferTabanFiyatGuncelle(BaseModel):
    """22 Eylul 2026: HatGuncelle (PATCH /hatlar/{id} ad alani) ile AYNI
    desen - tek bir alani guncellemek icin kucuk, ozel bir uc. Sefer
    olusturulduktan SONRA da taban fiyat degistirilebilsin diye."""

    taban_fiyat: float | None = None


class SeferYaniti(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    hat_id: int
    arac_id: int | None
    sofor_id: int | None
    muavin_id: int | None
    kalkis_zamani: datetime
    durum: str
    iptal_aciklamasi: str | None
    iptal_tarihi: datetime | None
    uetds_sefer_referans_no: str | None
    taban_fiyat: float | None
    # 23 Eylul 2026 (Ege, akilli otomatik sefer secimi istegi): bkz.
    # models/operasyon.py::Sefer.hesap_kesildi_mi dokstring'i.
    hesap_kesildi_mi: bool
    hesap_kesildi_tarihi: datetime | None


class SeferIptalYaniti(SeferYaniti):
    """22 Eylul 2026 (Ege, iptal edilen biletlerin yolcularina haber verme
    ihtiyaci): POST /seferler/{id}/iptal'in kendi yaniti - SeferYaniti'nin
    TUMUNU icerir, tek farki `etkilenen_bilet_sayisi` - o an iptal edilen
    (ve "aranmasi gereken yolcular" listesine eklenen) aktif bilet sayisi.
    Frontend bunu okuyup "N bilet icin yolcuyla iletisime gecilmesi
    gerekiyor" seklinde ANINDA bir bildirim gosterebiliyor (ayrica bkz.
    GET /dashboard/kritik-aksiyonlar - ayni veri, kalici/Bildirimler
    tarafi)."""

    etkilenen_bilet_sayisi: int


class SeferListeYaniti(SeferYaniti):
    """23 Eylul 2026 (Ege, "ileri düzey operasyon paneli" görsel revizyonu -
    sol taraftaki sefer listesindeki her karta bir "Doluluk Oranı" rozeti
    eklenmesi istegi): GET /seferler'in yaniti - SeferYaniti'nin TUMUNU icerir,
    tek farki `satilan_koltuk_sayisi` - o seferin o an ALDIGI aktif (iptal
    edilmemis) bilet sayisi. Aracin koltuk kapasitesi burada TEKRAR
    donmuyor - frontend zaten ayri bir /araclar cagrisiyla TUM araclari (ve
    onlarin koltuk_sayisi'ni) yukluyor, sefer.arac_id'den oraya bakip kendisi
    hesapliyor (bkz. SeferOperasyonMerkezi.jsx::doluluk). Ayni "satilan =
    sadece durum='aktif'" mantigi app/routers/raporlar.py::sefer_ozeti_raporu
    ile KASITLI OLARAK AYNI DEGIL - o rapor ucu TUM biletleri (iptal dahil)
    sayiyor, bu ise gercek zamanli/gecerli doluluk gostermek istedigi icin
    bilerek sadece aktif biletleri sayiyor."""

    satilan_koltuk_sayisi: int


# 1 Ekim 2026 (Ege, "Sefer Ekle" ekraninda duzenli/tekrarlayan sefer ekleme
# istegi): bkz. app/models/operasyon.py::DuzenliSeferSablonu docstring'i.
class DuzenliSeferSablonuOlustur(BaseModel):
    hat_id: int
    arac_id: int | None = None
    sofor_id: int | None = None
    muavin_id: int | None = None
    # 0=Pazartesi ... 6=Pazar, en az bir gun zorunlu.
    haftanin_gunleri: list[int]
    kalkis_saat: int
    kalkis_dakika: int
    taban_fiyat: float | None = None


class DuzenliSeferSablonuGuncelle(BaseModel):
    """Butun alanlar opsiyonel - sadece doldurulanlar guncellenir (Arac/
    Personel guncelleme ucalarindaki AYNI exclude_unset deseni). Kalipta
    yapilan bir degisiklik SADECE bundan sonra uretilecek YENI seferleri
    etkiler - daha once uretilmis olanlara DOKUNMAZ (Ege'nin tercihi)."""

    hat_id: int | None = None
    arac_id: int | None = None
    sofor_id: int | None = None
    muavin_id: int | None = None
    haftanin_gunleri: list[int] | None = None
    kalkis_saat: int | None = None
    kalkis_dakika: int | None = None
    taban_fiyat: float | None = None
    aktif_mi: bool | None = None


class DuzenliSeferSablonuYaniti(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    hat_id: int
    arac_id: int | None
    sofor_id: int | None
    muavin_id: int | None
    haftanin_gunleri: list[int]
    kalkis_saat: int
    kalkis_dakika: int
    taban_fiyat: float | None
    aktif_mi: bool
    son_uretilen_tarih: date | None
    olusturulma_tarihi: datetime


class DuzenliSeferUretimYaniti(BaseModel):
    """POST /seferler/duzenli/uret-tumunu yaniti - kac yeni Sefer satiri
    olusturuldugunu doner (frontend bu sayi 0'dan buyukse sefer listesini
    yeniler, Ege hicbir sey yapmadan sayfayi her actiginda pencere
    kendiliginden ileri kaymis olur)."""

    uretilen_sefer_sayisi: int


class KoltukYaniti(BaseModel):
    """Faz 1, Hafta 8: bir seferin koltuk haritasindaki tek bir koltuk. 'durum':
    'bos' | 'kilitli' (Hafta 9, Redis'te aktif bir kilit var) | 'satildi'
    (Hafta 10, bu koltuk icin gercek bir Bilet kesilmis)."""

    model_config = ConfigDict(from_attributes=True)

    koltuk_no: int
    sira: int
    blok: str
    blok_pozisyon: int
    durum: str


class KilitYaniti(BaseModel):
    """Faz 1, Hafta 9: bir koltuk basariyla kilitlenince donen bilgi. kilit_id, o
    kilidi erken acmak icin (DELETE .../kilit ucunda) gereken tek token - sadece bu
    kilidi alan kisi bilir, boylece baskasinin kilidini acamaz."""

    kilit_id: str
    sure_saniye: int


class MesajYaniti(BaseModel):
    mesaj: str


class BiletKes(BaseModel):
    """Faz 1, Hafta 10: bilet kesme istegi.

    22 Eylul 2026 (Ege, pazarlik ozelligi) - ONCEKI KURAL TERSINE CEVRILDI:
    "fiyat burada YOK, backend Ucret tablosundan hesaplar" karari artik
    gecerli DEGIL. `fiyat` gise'nin formda gordugu (ve dilerse degistirdigi)
    rakam.

    28 Eylul 2026 (Ege, "Fiyatlandirmayi dinamiklestir" istegi) - bir adim
    daha ileri gidildi: `fiyat` hala tip olarak Optional (None gelirse
    bilet_kes net bir 400 dondurur, ham bir Ucret-tablosu 404'u degil), ama
    ARTIK HICBIR fallback'i YOK - eskiden bos/None ise Ucret tablosundan
    hesaplaniyordu, bu satir tamamen kaldirildi (bkz. bilet_kes docstring'i).
    Frontend formu her zaman Hat.standart_fiyat (ya da Sefer.taban_fiyat
    tanimliysa o) ile varsayilan doldurup gonderiyor.

    Faz 3, Hafta 18: yolcu_tc_kimlik_no ve cinsiyet artik ZORUNLU (Hafta 10'da
    opsiyoneldi) - U-ETDS yolcuBiletEkle cagrisi ikisini de istiyor, Ege'nin
    onayiyla gise formuna eklendi (bkz. Hafta 18 notlari).

    2 Ekim 2026 (Ege, "Ana sayfada bilet kesme islemlerinde telefon
    opsiyonel olmasin, numara alinimi zorunlu olsun" istegi): yolcu_telefon
    da ayni gerekcelerle (Hafta 18'deki TC/cinsiyet gecisiyle BIREBIR ayni
    desen) Optional'dan zorunluya cevrildi - bu sema SADECE gise'nin
    POST .../bilet-kes'ine (SeferOperasyonMerkezi.jsx::biletiKes, Ana
    Sayfa'da gomulu) hizmet ediyor, baska hicbir cagiran yok, o yuzden bu
    degisiklik baska bir akisi etkilemiyor."""

    kilit_id: str
    binis_durak_id: int
    inis_durak_id: int
    kanal: str  # "gise" | "online"
    odeme_yontemi: str  # "nakit" | "pos"
    yolcu_ad_soyad: str
    yolcu_telefon: str
    yolcu_tc_kimlik_no: str
    cinsiyet: str  # "E" | "K"
    uyruk_ulke: str = "TC"
    # 16 Eylul 2026 (Oasis+obus sentezi): opsiyonel - gise bu satisi bilinen bir
    # Abone/Musteri kaydiyla iliskilendirmek isterse ID'yi burada gonderir.
    abone_id: int | None = None
    musteri_id: int | None = None
    # 22 Eylul 2026 (Ege, pazarlik ozelligi): bkz. sinif docstring'i.
    fiyat: float | None = None


class BiletYaniti(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    bilet_no: str
    sefer_id: int
    koltuk_no: int
    binis_durak_id: int
    inis_durak_id: int
    kanal: str
    fiyat: Decimal
    odeme_yontemi: str
    yolcu_ad_soyad: str
    yolcu_telefon: str | None
    yolcu_tc_kimlik_no: str | None
    cinsiyet: str | None
    uyruk_ulke: str
    abone_id: int | None
    musteri_id: int | None
    # Faz 3, Hafta 20: "aktif" | "iptal" - bkz. app/models/bilet.py.
    durum: str
    iptal_aciklamasi: str | None
    iptal_tarihi: datetime | None
    iptal_takip_durumu: str | None
    iptal_takip_aciklamasi: str | None
    iptal_takip_guncelleme_tarihi: datetime | None
    yolcu_gelmedi_mi: bool
    yolcu_gelmedi_tarihi: datetime | None
    yolcu_gelmedi_aciklamasi: str | None
    olusturulma_tarihi: datetime


class YolcuGelmedi(BaseModel):
    """Faz 3, Hafta 21: yolcu sefere binmedi (no-show) - bilet IPTAL EDILMIYOR,
    sadece bu bilgi kaydedilip (varsa) U-ETDS'ye bildiriliyor."""

    aciklama: str | None = None


class IptalBekleyenBiletYaniti(BaseModel):
    """Faz 3, Hafta 21: GET /biletler/iptal-bekleyenler icin - gise/operasyon'un
    "kimi aramam lazim" listesi. Sefer bilgisini (hat adi + kalkis zamani) de
    tasir ki ayrica GET /seferler/{id} cagirmaya gerek kalmasin."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    bilet_no: str | None
    yolcu_ad_soyad: str
    yolcu_telefon: str | None
    fiyat: Decimal
    kanal: str
    sefer_id: int
    hat_adi: str
    sefer_kalkis_zamani: datetime
    iptal_aciklamasi: str | None
    iptal_tarihi: datetime | None


class BiletAramaYaniti(BaseModel):
    """23 Eylul 2026 (Ege, Oasis'teki "Bilet Bul" arama modaline karsilik):
    GET /biletler/ara icin - IptalBekleyenBiletYaniti ile ayni prensip
    (sefer bilgisini de tasir ki ayrica GET /seferler/{id} cagirmaya gerek
    kalmasin), ama SADECE iptal-takip bekleyenler degil, kriterlere uyan
    TUM biletler icin kullanilir (koltuk_no, durum, olusturulma_tarihi de
    eklendi - arama sonuc tablosunda gosterilmesi icin).

    28 Eylul 2026 (Ege, "Satış modülü - Biletler & Kargolar" istegi - bu uc
    artik BiletBulModal.jsx'in yaninda pages/Biletler.jsx tarafindan da
    kullaniliyor): satis_yeri eklendi - Bilet'in KENDISINE sube_id
    baglanmadi (bkz. app/models/sube.py'deki kasitli kapsam karari, hala
    gecerli), bunun yerine SADECE GORUNTULEME icin satan_kullanici_id ->
    User.sube_id -> Sube.ad uzerinden turetiliyor (bkz. routers/bilet.py).
    satan_kullanici_id bos olan (eski/online) biletlerde None kalir -
    frontend "—" gosterir."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    bilet_no: str | None
    sefer_id: int
    koltuk_no: int
    kanal: str
    fiyat: Decimal
    odeme_yontemi: str
    yolcu_ad_soyad: str
    yolcu_telefon: str | None
    yolcu_tc_kimlik_no: str | None
    durum: str
    olusturulma_tarihi: datetime
    hat_adi: str
    sefer_kalkis_zamani: datetime
    satis_yeri: str | None = None


class BiletIptalTakipGuncelle(BaseModel):
    """Faz 3, Hafta 21: yolcu arandiktan sonra sonucu isaretlemek icin."""

    sonuc: str  # "iade_edildi" | "sefer_degistirildi"
    aciklama: str | None = None


class BiletSeferDegistir(BaseModel):
    """25 Eylul 2026 (Ege, "İptal Bekleyenler Sayfası İş Mantığı" istegi):
    "Sefer Değiştirildi" akışı icin - iptal edilmis (ve hala iptal takibi
    "bekliyor" durumunda olan) bir bileti, AYNI hattaki baska (gelecek
    tarihli) bir sefere gercekten aktarir (yeni bir Bilet olusturur, eskisini
    "sefer_degistirildi" olarak isaretler) - bkz. POST /biletler/{id}/sefer-degistir.

    25 Eylul 2026, 2. tur (Ege, "İade ve Değişim Sayfası -> Yeni Sefer Seç
    Modalı Evrimi" istegi): `yeni_koltuk_no` EKLENDI - artik gorevli, acilan
    Koltuk Haritasi'ndan BOS bir koltugu ELLE seciyor (eskiden bu alan yoktu,
    backend her zaman otomatik ilk-bos-koltugu seciyordu). Frontend ARTIK HER
    ZAMAN bu alani gonderiyor (secim yapilmadan "Onayla" butonu pasif), ama
    alan opsiyonel birakildi - gelecekte baska bir cagiran (veya eski bir
    istemci) bos gonderirse eski otomatik-secim davranisina duser."""

    yeni_sefer_id: int
    yeni_koltuk_no: int | None = None


class SeferIptal(BaseModel):
    """Faz 3, Hafta 21: bir seferin TAMAMININ iptali - aciklama BURADA ZORUNLU
    (BiletIptal'in aksine): U-ETDS'nin seferIptal metodu bir iptalAciklama
    alani ISTIYOR (WSDL'den dogrulandi, bkz. app/uetds_client.py), ayrica
    gercek is ihtiyaci da bunu gerektiriyor - bir seferi (ve icindeki tum
    aktif biletleri) iptal etmek gise/operasyon icin buyuk/geri alinamaz bir
    islem, bir sebep girilmesi zorunlu tutuluyor."""

    iptal_aciklamasi: str


class BiletIptal(BaseModel):
    """Faz 3, Hafta 20: bilet iptal istegi - sebep opsiyonel (ic denetim/rapor
    amacli, U-ETDS'nin yolcuBiletIptalUetdsBiletRefNoIle metodu bir aciklama
    ISTEMIYOR, bkz. app/uetds_bildirim.py)."""

    iptal_aciklamasi: str | None = None


class SeferOzetYaniti(BaseModel):
    """Faz 2, Hafta 13: sefer bazli doluluk/gelir ozeti (bkz. app/routers/raporlar.py)."""

    sefer_id: int
    hat_id: int
    kalkis_zamani: datetime
    arac_id: int | None
    koltuk_sayisi: int | None  # arac atanmamissa None
    satilan_koltuk_sayisi: int
    doluluk_orani: float  # 0-100 arasi yuzde; arac atanmamissa 0.0
    toplam_gelir: Decimal


class SubeOzetYaniti(BaseModel):
    """4 Ekim 2026 (Ege, "firma sahibi subelere gore satis analizlerini de
    gormek istiyor" istegi): sube bazinda satis ozeti (bkz.
    app/routers/raporlar.py::sube_ozeti_raporu). Bilet.satan_kullanici_id /
    Kargo.olusturan_kullanici_id -> User.sube_id uzerinden TURETILIYOR
    (Bilet/Kargo'nun KENDISINDE bir sube_id yok - bilet.py::biletleri_ara'daki
    "Satis Yeri" ile AYNI desen). sube_id=None, henuz bir subeye atanmamis
    kullanicilarin yaptigi satislari temsil eden "Atanmamış" satiridir -
    veriyi sessizce kaybetmemek icin ayrica donduruluyor."""

    sube_id: int | None
    sube_adi: str
    kullanici_sayisi: int
    bilet_sayisi: int
    bilet_geliri: Decimal
    kargo_sayisi: int
    kargo_geliri: Decimal
    toplam_gelir: Decimal


class DisSatisKaydi(BaseModel):
    """Faz 2, Hafta 14: obilet/Turna gibi dis kanallardan gelen bir satisi
    gelir-gider defterine aktarmak icin kullanilan tek bir kayit. Bizim
    sistemimizde bilet/koltuk karsiligi YOK (dis kanalin kendi sistemi var) -
    sadece gelirin muhasebede gorunmesi icin."""

    kaynak: str  # "obilet" | "turna"
    tutar: Decimal
    aciklama: str
    tarih: datetime


class GiderEkle(BaseModel):
    """Faz 2, Hafta 14: elle girilen bir gider kaydi (yakit, bakim, maas, vb.)."""

    tutar: Decimal
    aciklama: str
    tarih: datetime | None = None


class GelirGiderYaniti(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    tur: str
    kaynak: str
    tutar: Decimal
    aciklama: str
    tarih: datetime
    bilet_id: int | None
    olusturulma_tarihi: datetime


class MusteriOlustur(BaseModel):
    """Faz 2, Hafta 15: yeni musteri kaydi. ad_soyad disinda hepsi opsiyonel -
    telefonla arayan bir musteriyi hemen kaydedebilmek icin asgari bilgi yeterli."""

    ad_soyad: str
    telefon: str | None = None
    email: str | None = None
    tc_kimlik_no: str | None = None
    notlar: str | None = None


class MusteriGuncelle(BaseModel):
    """Sadece doldurulan alanlar guncellenir (PATCH)."""

    ad_soyad: str | None = None
    telefon: str | None = None
    email: str | None = None
    tc_kimlik_no: str | None = None
    notlar: str | None = None


class MusteriYaniti(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    ad_soyad: str
    telefon: str | None
    email: str | None
    tc_kimlik_no: str | None
    notlar: str | None
    olusturulma_tarihi: datetime


class KargoOlustur(BaseModel):
    """Faz 2, Hafta 16: yeni kargo kaydi. kargo_no ve durum burada YOK - kargo_no
    backend tarafinda otomatik uretilir (KRG-000123), durum daima 'beklemede'
    baslar.

    28 Eylul 2026 (Ege, "Satış modülü - Biletler & Kargolar" istegi):
    agirlik_desi eklendi - opsiyonel, Kargolar.jsx'teki "Ağırlık/Desi"
    sutunu icin, ucret hesabini etkilemiyor (bkz. app/models/kargo.py)."""

    sefer_id: int
    gonderen_ad_soyad: str
    gonderen_telefon: str
    alici_ad_soyad: str
    alici_telefon: str
    icerik_aciklamasi: str
    ucret: Decimal
    agirlik_desi: Decimal | None = None


class KargoYaniti(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    kargo_no: str
    sefer_id: int
    gonderen_ad_soyad: str
    gonderen_telefon: str
    alici_ad_soyad: str
    alici_telefon: str
    icerik_aciklamasi: str
    ucret: Decimal
    agirlik_desi: Decimal | None
    durum: str
    olusturulma_tarihi: datetime
    teslim_tarihi: datetime | None


class UetdsBaglantiTestYaniti(BaseModel):
    """Hafta 17: U-ETDS test ortamina yapilan ilk gercek baglanti denemesinin
    sonucu. basarili=False donerse mesaj alaninda zeep'in verdigi ham hata
    metni bulunur - hata ayiklama icin gerekli.

    14 Eylul 2026 notu: ipler alani ilk basta list[str] olarak tahmin
    edilmisti (duz IP metinleri beklenerek) ama bakanligin GERCEK cevabi
    her kaydi bir obje olarak donduruyor (ornegin {"id": "4061", ...:
    "95.173.166.33"} gibi alanlar) - yani her IP kaydinin kendi id'si ve
    ek bilgileri var, duz bir metin degil. Tam alan adlarini garanti
    edemedigimiz icin (WSDL'in ic yapisini birebir modellemek yerine)
    esnek birer dict olarak birakiyoruz - ileride ihtiyac olursa daha
    dar bir model tanimlanabilir."""

    basarili: bool
    mesaj: str
    ipler: list[dict] | None = None


class UetdsHatKoduTahminiYaniti(BaseModel):
    """4 Ekim 2026 (Ege, "hat kodu otomatik cekilsin" istegi - derin arastirma
    sonucu): GET /uetds/hat-kodu-tahmini yanitinin semasi - HatYonetimi.jsx
    Yeni Hat modalinda nereden/nereye secildigi anda cagrilir. bulundu=False
    ise diger alanlarin hepsi None - bu bir HATA degil, sadece otomatik
    eslesme bulunamadi demek (bkz. uetds_client.hat_kodu_tahmini_bul
    docstring'i - ozellikle test hesabinda (Unet No 999999) Pilotfirma'in
    gercek hatlari kayitli olmayabilecegi notu); bu durumda Ege alanlari
    PATCH /hatlar/{id} ile eskisi gibi elle doldurur."""

    bulundu: bool
    unet_guzergah_kodu: str | None = None
    kalkis_uetds_kodu: str | None = None
    varis_uetds_kodu: str | None = None


class UetdsBildirimYaniti(BaseModel):
    """Faz 3, Hafta 18: bir U-ETDS bildirim denemesinin (sefer/personel/bilet)
    kaydi - denetim/hata inceleme amacli, GET /uetds/bildirimler ile listelenir."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    tur: str
    sefer_id: int
    personel_id: int | None
    bilet_id: int | None
    durum: str
    uetds_referans_no: str | None
    hata_mesaji: str | None
    olusturulma_tarihi: datetime


class UetdsHatYaniti(BaseModel):
    """21 Eylul 2026 (Oasis sentezi, Yonetim/UETDS genislemesi): Oasis'teki
    ayri 'UETDS Hatlari' ekraninin karsiligi - tenant'in kendi Hat
    satirlarindan hangilerinin bakanliga 'senkronize edildigi' (bkz.
    app/models/uetds_referans.py). Elle (ORM'den from_attributes ile degil)
    insa ediliyor - Hat ile join'lenmis alanlari (hat_adi, unet_guzergah_kodu)
    tek yanitta tasimak icin."""

    id: int
    hat_id: int
    hat_adi: str
    unet_guzergah_kodu: str | None
    durum: str
    son_senkron_tarihi: datetime | None
    olusturulma_tarihi: datetime


class UetdsDurakYaniti(BaseModel):
    """UetdsHatYaniti ile ayni desen - tenant'in kendi Durak satirlarindan
    hangilerinin bakanliga senkronize edildigi."""

    id: int
    durak_id: int
    durak_adi: str
    hat_adi: str
    uetds_yer_kodu: str | None
    durum: str
    son_senkron_tarihi: datetime | None
    olusturulma_tarihi: datetime


class UetdsFiyatTarifesiYaniti(BaseModel):
    """UetdsHatYaniti ile ayni desen - tenant'in kendi Ucret satirlarindan
    hangilerinin bakanliga bildirilecek 'fiyat tarifesi' olarak
    isaretlendigi."""

    id: int
    ucret_id: int
    hat_adi: str
    binis_durak_adi: str
    inis_durak_adi: str
    kanal: str
    fiyat: Decimal
    durum: str
    son_senkron_tarihi: datetime | None
    olusturulma_tarihi: datetime


class UetdsFiyatTarifesiOlustur(BaseModel):
    """UETDS Fiyat Tarifeleri ekranindaki '+ Ekle' - var olan bir Ucret
    satirini secip bakanliga bildirilecek tarifeler listesine ekler (yeni
    bir fiyat TANIMLAMIYOR, o Hatlar modulunun isi - bkz. HatOlustur
    docstring'indeki kasitli kapsam karari)."""

    ucret_id: int


class UetdsSecilebilirUcretYaniti(BaseModel):
    """Fiyat Tarifeleri '+ Ekle' secicisinde gosterilecek, henuz bir
    UetdsFiyatTarifesi kaydi olmayan Ucret satirlari."""

    ucret_id: int
    hat_adi: str
    binis_durak_adi: str
    inis_durak_adi: str
    kanal: str
    fiyat: Decimal


class FaturaYaniti(BaseModel):
    """Faz 3, Hafta 19: bir e-Fatura/e-Arsiv kesim denemesinin kaydi -
    UetdsBildirimYaniti ile ayni amac, GET /efatura/faturalar ile listelenir."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    bilet_id: int
    belge_turu: str
    ubl_uuid: str
    fatura_no: str | None
    durum: str
    hata_mesaji: str | None
    olusturulma_tarihi: datetime


class YetkiGrubuOlustur(BaseModel):
    """15 Eylul 2026 (Oasis sentezi): yeni bir Yetki Grubu (atomik izin sablonu).
    yetkiler, app/yetkiler.py'deki anahtarlardan bir liste (orn. ["bilet.sat"])."""

    ad: str
    aciklama: str | None = None
    yetkiler: list[str] = []


class YetkiGrubuGuncelle(BaseModel):
    """Sadece doldurulan alanlar guncellenir (PATCH)."""

    ad: str | None = None
    aciklama: str | None = None
    yetkiler: list[str] | None = None
    aktif_mi: bool | None = None


class YetkiGrubuYaniti(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    tenant_id: int
    ad: str
    aciklama: str | None
    yetkiler: list[str]
    aktif_mi: bool
    # 4 Ekim 2026 (Ege, Oasis referansli liste sayfasi - "Guncelleme" sutunu).
    guncelleme_tarihi: datetime


class TopluYetkiAtaIstek(BaseModel):
    """Oasis'teki 'Toplu Yetki Ata' - birden fazla kullaniciya ayni yetki grubunu
    tek istekle atamak icin."""

    kullanici_idleri: list[int]
    yetki_grubu_id: int


class KasaKategoriOlustur(BaseModel):
    """15 Eylul 2026 (Oasis sentezi): yeni gelir/gider kategorisi."""

    ad: str
    tur: str  # "gelir" | "gider"


class KasaKategoriGuncelle(BaseModel):
    ad: str | None = None
    aktif_mi: bool | None = None


class KasaKategoriYaniti(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    ad: str
    tur: str
    aktif_mi: bool


class KasaHareketYaniti(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    donem_id: int
    tur: str
    kategori_id: int | None
    tutar: Decimal
    belge_no: str | None
    aciklama: str | None
    hat_id: int | None
    plaka_id: int | None
    sefer_id: int | None
    olusturulma_tarihi: datetime
    # 28 Eylul 2026 (Ege, "Kasam Tablosu Detay Cekmecesi" istegi - bilet
    # hareketlerinde "Yolcu Adi" gosterilsin): DB kolonu DEGIL - KasaHareket'te
    # yolcu bilgisi tutulmuyor, sadece belge_no = Bilet.bilet_no esitligiyle
    # /kasa/kasam ucunda AYRI bir sorguyla dolduruluyor (bkz.
    # routers/kasa.py::kasami_getir). Bilet disi hareketlerde (manuel/devir/
    # tahsilat/kargo) hep None kalir - model_validate bunu otomatik doldurmaz.
    yolcu_adi: str | None = None


class KasaGelirGiderEkle(BaseModel):
    """Oasis'teki 'Gelir Ekle' / 'Gider Ekle' modallarina karsilik gelir -
    ayni sema, tur (gelir/gider) endpoint tarafindan belirleniyor."""

    tutar: Decimal
    kategori_id: int
    belge_no: str | None = None
    aciklama: str | None = None
    hat_id: int | None = None
    plaka_id: int | None = None
    sefer_id: int | None = None


class KasaDonemYaniti(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    user_id: int
    acilis_zamani: datetime
    kapanis_zamani: datetime | None
    durum: str


class KasamYaniti(BaseModel):
    """Oasis'teki 'Kasam' ekraninin ozeti: aktif donem + bakiye + hareketler."""

    donem: KasaDonemYaniti
    bakiye: Decimal
    hareketler: list[KasaHareketYaniti]


class KullaniciKasaOzetiYaniti(BaseModel):
    """'Kullanici Kasalari' (yonetici gorunumu) - tek bir kullanicinin ozet satiri."""

    user_id: int
    ad_soyad: str
    email: str
    aktif_donem: KasaDonemYaniti | None
    bakiye: Decimal


class KasaDevirTalebiOlustur(BaseModel):
    alici_user_id: int
    tutar: Decimal
    aciklama: str | None = None


class KasaDevirTalebiYaniti(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    gonderen_user_id: int
    alici_user_id: int
    tutar: Decimal
    aciklama: str | None
    durum: str
    olusturulma_tarihi: datetime
    karar_tarihi: datetime | None


class KasaTahsilatTalebiOlustur(BaseModel):
    hedef_user_id: int
    tutar: Decimal
    aciklama: str | None = None


class KasaTahsilatTalebiYaniti(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    talep_eden_user_id: int
    hedef_user_id: int
    tutar: Decimal
    aciklama: str | None
    durum: str
    olusturulma_tarihi: datetime
    karar_tarihi: datetime | None


class KasaTalepKarar(BaseModel):
    """Devir/tahsilat talebini onayla/reddet - PATCH gövdesi."""

    durum: str  # "onaylandi" | "reddedildi"


class KasaHedefKullaniciYaniti(BaseModel):
    """16 Eylul 2026 (konsolide frontend fazi): Kasa frontend'inde devir/
    tahsilat talebi olustururken 'hangi meslektasima' secebilmek icin -
    GET /kullanicilar SADECE sahip'e acik oldugu icin (bkz. app/routers/
    kullanici.py docstring'i), KASA_KENDI_YONET sahibi gise/operasyon
    personelinin de erisebilecegi, KASITLI OLARAK minimal (rol/yetki_grubu_id/
    sube_id gibi hassas alanlar OLMADAN) bir liste."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    ad_soyad: str
    email: str


class RezervasyonOlustur(BaseModel):
    """16 Eylul 2026 (Oasis sentezi): telefonda bir koltugun sureli tutulmasi -
    obus'teki 'ucretsiz telefon tutmasi'. gecerlilik_saat verilmezse
    VARSAYILAN_REZERVASYON_SURESI_SAAT (app/routers/rezervasyon.py) kullanilir.

    4 Ekim 2026 (Ege, "rezervasyon asamasinda TC ve cinsiyet de istenmeli,
    satisa donustururken TEKRAR sorulmamali, sadece degistirilebilir sekilde
    ekranda cikmali" istegi): yolcu_tc_kimlik_no ve cinsiyet artik ZORUNLU -
    BiletKes'teki Hafta 18 gecisiyle (opsiyonelden zorunluya) AYNI desen.
    DB sutunlari yine de nullable (app/models/rezervasyon.py) - eski
    rezervasyonlarla geriye donuk uyumluluk icin."""

    yolcu_ad_soyad: str
    yolcu_telefon: str | None = None
    yolcu_tc_kimlik_no: str
    cinsiyet: str  # "E" | "K"
    gecerlilik_saat: int | None = None


class RezervasyonYaniti(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    sefer_id: int
    koltuk_no: int
    yolcu_ad_soyad: str
    yolcu_telefon: str | None
    # 4 Ekim 2026: bkz. RezervasyonOlustur docstring'i.
    yolcu_tc_kimlik_no: str | None
    cinsiyet: str | None
    olusturan_kullanici_id: int
    olusturulma_tarihi: datetime
    sure_bitis: datetime
    durum: str
    bilet_id: int | None
    iptal_tarihi: datetime | None


class RezervasyonSatisaDonustur(BaseModel):
    """Rezervasyonu gercek bir Bilet'e cevirir - BiletKes ile ayni alanlar,
    ama kilit_id YOK (rezervasyonun kendisi zaten koltugu tutuyor).
    `fiyat` BiletKes ile TAM AYNI: tip olarak Optional ama fallback'i YOK -
    None gelirse net bir 400 doner, Ucret tablosuna hic bakilmaz (1 Ekim
    2026 duzeltmesi, bkz. rezervasyon.py::rezervasyon_satisa_donustur).

    4 Ekim 2026 (Ege, "rezervasyon asamasinda toplanan bilgiler satisa
    donustururken TEKRAR sorulmamali, sadece degistirilebilir sekilde
    ekranda cikmali" istegi): ONCEDEN yolcu_ad_soyad/yolcu_telefon burada
    YOKTU, rezervasyondan SESSIZCE aynen kopyalaniyordu (asagidaki docstring
    satiri eskiden boyle diyordu). Artik IKISI DE burada - frontend formu
    rezervasyondan gelen degerlerle ONCEDEN DOLU aciyor (bkz.
    SeferOperasyonMerkezi.jsx::satisaDonusturFormunuAc) ama gise isterse
    degistirebiliyor, gonderilen deger ne ise bilette O kullaniliyor.
    yolcu_tc_kimlik_no/cinsiyet de ayni mantikla: artik rezervasyon
    olusturulurken zaten toplaniyor (bkz. RezervasyonOlustur), burada hala
    ZORUNLU alanlar ama formda bos degil, rezervasyonun kendi degeriyle
    onceden dolu geliyor."""

    yolcu_ad_soyad: str
    yolcu_telefon: str | None = None
    binis_durak_id: int
    inis_durak_id: int
    kanal: str  # "gise" | "online"
    odeme_yontemi: str  # "nakit" | "pos"
    yolcu_tc_kimlik_no: str
    cinsiyet: str  # "E" | "K"
    uyruk_ulke: str = "TC"
    fiyat: float | None = None


class AboneOlustur(BaseModel):
    """16 Eylul 2026 (Oasis+obus sentezi): yeni abone kaydi. abone_no burada
    YOK - backend tarafinda otomatik uretilir (ABN-000123), durum daima
    "aktif" baslar."""

    ad_soyad: str
    telefon: str | None = None
    tc_kimlik_no: str | None = None
    kaynak: str = "elle"
    notlar: str | None = None


class AboneGuncelle(BaseModel):
    """Sadece doldurulan alanlar guncellenir (PATCH) - durum degistirme
    (aktif/pasif) de bu ucla yapilir."""

    ad_soyad: str | None = None
    telefon: str | None = None
    tc_kimlik_no: str | None = None
    durum: str | None = None
    notlar: str | None = None


class AboneYaniti(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    abone_no: str | None
    ad_soyad: str
    telefon: str | None
    tc_kimlik_no: str | None
    durum: str
    kaynak: str
    notlar: str | None
    olusturulma_tarihi: datetime


class KaraListeKaydiOlustur(BaseModel):
    """16 Eylul 2026 (Oasis sentezi): yeni kara liste kaydi. tip "tc" ya da
    "telefon" olmali - kimlik o alana gore eslestirilir (bkz.
    app/kara_liste_kontrolu.py)."""

    tip: str
    kimlik: str
    neden: str


class KaraListeKaydiGuncelle(BaseModel):
    """Sadece durum degistirme (aktif/pasif) ve neden guncellemesi icin."""

    durum: str | None = None
    neden: str | None = None


class KaraListeKaydiYaniti(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    tip: str
    kimlik: str
    neden: str
    ekleyen_kullanici_id: int
    durum: str
    olusturulma_tarihi: datetime
    guncelleme_tarihi: datetime | None


class KaraListeDenemesiYaniti(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    kara_liste_kaydi_id: int
    kullanici_id: int
    sefer_id: int | None
    koltuk_no: int | None
    detay: str | None
    olusturulma_tarihi: datetime


# 28 Eylul 2026 (Ege, "Musteri modulu" istegi - 5 adimlik spec'in 2. maddesi):
# Ege'nin istedigi "Aboneler" ESKI Abone (elle uyelik defteri, app/models/
# abone.py - AskUserQuestion sonrasi Ege'nin "eski Abonelik sistemini tamamen
# kaldir, yerine yenisini koy" karariyla frontend'den kaldirildi) modelinden
# TAMAMEN FARKLI bir kavram: TC kimlik numarasina gore GERCEK bilet
# gecmisinden OTOMATIK hesaplanan bir "musteri kaybi riski" (churn) analizi.
class AboneAnalizYaniti(BaseModel):
    """DB'den birebir okunan bir satir DEGIL - Bilet (+ Sefer) uzerinden
    CANLI hesaplanan bir agregasyon satiri (bkz. routers/musteri_analiz.py).
    Bilerek from_attributes YOK: ORM nesnesi degil, router'in kendi
    olusturdugu bir deger."""

    tc_kimlik_no: str
    yolcu_ad_soyad: str
    toplam_binis: int
    son_seyahat_tarihi: datetime
    durum: str  # "aktif" | "riskli"
    # En son ne zaman bir yonetici bu musteri icin "SMS Gonder" talebinde
    # bulundu - hicbir zaman talep edilmediyse None. GERCEK bir SMS
    # gonderimini DEGIL, sadece yoneticinin talebini temsil eder (bkz.
    # models/musteri_sms_talebi.py docstring'i).
    son_sms_talebi_tarihi: datetime | None = None


class MusteriSmsTalebiOlustur(BaseModel):
    tc_kimlik_no: str
    yolcu_ad_soyad: str | None = None


class MusteriSmsTalebiYaniti(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    tc_kimlik_no: str
    yolcu_ad_soyad: str | None
    talep_eden_kullanici_id: int
    olusturulma_tarihi: datetime


class SadakatPuanEkle(BaseModel):
    """16 Eylul 2026 (Oasis sentezi): sahip/operasyonun elle puan ekleme/dusme
    yapabilmesi (otomatik kazanim disinda, orn. bir jest/telafi puani).
    puan negatif verilirse tur otomatik 'kullanim' olur."""

    musteri_id: int
    puan: int
    aciklama: str | None = None


class SadakatPuanHareketiYaniti(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    musteri_id: int
    puan: int
    tur: str
    bilet_id: int | None
    aciklama: str | None
    olusturulma_tarihi: datetime


class SadakatBakiyeYaniti(BaseModel):
    musteri_id: int
    bakiye: int


class SubeOlustur(BaseModel):
    """16 Eylul 2026 (Oasis sentezi): yeni sube kaydi."""

    ad: str
    ust_sube_id: int | None = None
    satis_modu: str = "karma"  # "sadece_online" | "sadece_gise" | "karma"
    adres: str | None = None
    telefon: str | None = None


class SubeGuncelle(BaseModel):
    """Sadece doldurulan alanlar guncellenir (PATCH)."""

    ad: str | None = None
    ust_sube_id: int | None = None
    satis_modu: str | None = None
    adres: str | None = None
    telefon: str | None = None
    aktif_mi: bool | None = None


class SubeYaniti(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    ad: str
    ust_sube_id: int | None
    satis_modu: str
    adres: str | None
    telefon: str | None
    aktif_mi: bool
    olusturulma_tarihi: datetime


class GirisDenemesiYaniti(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    user_id: int | None
    denenen_email: str
    basarili_mi: bool
    olay_tipi: str
    tarih: datetime


class IslemKaydiYaniti(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    user_id: int | None
    yontem: str
    yol: str
    durum_kodu: int
    tarih: datetime


class DuyuruOlustur(BaseModel):
    """16 Eylul 2026 (Oasis sentezi): yeni duyuru. hedef_sube_idleri bos
    birakilirsa (varsayilan) TUM firmaya gosterilir. yayin_tarihi
    verilmezse simdi (server_default) yayinlanir - ileri bir tarih verilirse
    o tarihe kadar GET /duyurular listesinde GORUNMEZ (bkz.
    app/routers/duyuru.py)."""

    baslik: str
    icerik: str
    hedef_sube_idleri: list[int] = []
    yayin_tarihi: datetime | None = None


class DuyuruGuncelle(BaseModel):
    """Sadece doldurulan alanlar guncellenir (PATCH)."""

    baslik: str | None = None
    icerik: str | None = None
    hedef_sube_idleri: list[int] | None = None
    yayin_tarihi: datetime | None = None


class DuyuruYaniti(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    baslik: str
    icerik: str
    hedef_sube_idleri: list[int]
    yayin_tarihi: datetime
    olusturan_kullanici_id: int
    olusturulma_tarihi: datetime
    # DB'den gelmiyor - GET /duyurular ve GET /duyurular/{id} bunu ISTEGI
    # YAPAN kullaniciya gore hesaplayip dolduruyor (bkz. app/routers/duyuru.py).
    okudu_mu: bool = False


class DuyuruOkunduYaniti(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    duyuru_id: int
    user_id: int
    okuma_tarihi: datetime


class RaporKatalogGirisiYaniti(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    anahtar: str
    ad: str
    aciklama: str
    kategori: str
    kapsam: str


class DashboardKpiYaniti(BaseModel):
    """16 Eylul 2026 (Oasis sentezi): Genel Bakis Dashboard'un ust kisminda
    duran KPI kartlari."""

    bugun_satilan_bilet_sayisi: int
    bugun_gelir: Decimal
    bu_ay_satilan_bilet_sayisi: int
    bu_ay_gelir: Decimal
    ortalama_doluluk_orani: float
    aktif_rezervasyon_sayisi: int
    bekleyen_iptal_takip_sayisi: int


class SatisTrendiGunuYaniti(BaseModel):
    tarih: str  # "YYYY-MM-DD"
    bilet_sayisi: int
    gelir: Decimal


class DolulukIsiHaritasiSatiriYaniti(BaseModel):
    hat_id: int
    hat_adi: str
    sefer_sayisi: int
    ortalama_doluluk_orani: float


class PerformansSiralamasiSatiriYaniti(BaseModel):
    kullanici_id: int
    ad_soyad: str
    satilan_bilet_sayisi: int
    toplam_gelir: Decimal


class KritikAksiyonYaniti(BaseModel):
    """16 Eylul 2026 (Oasis sentezi): Genel Bakis Dashboard'daki 'Kritik
    Aksiyonlar' - is kurali gerektiren bir to-do motoru (bkz.
    app/routers/dashboard.py::kritik_aksiyonlari_getir)."""

    tur: str
    onem: str  # "yuksek" | "orta"
    baslik: str
    aciklama: str
    ilgili_id: int | None = None
    # 25 Eylul 2026 (Ege, "Acil Durum Bildirimi (Kriz Zekasi)" istegi):
    # tur=="iptal_takip_bekliyor" icin - frontend'in kendi (zaten kanitlanmis,
    # hour12:false) saat formatlama mantigiyla "[Saat] [Hat Adi] seferi iptal
    # edildi..." mesajini kurabilmesi icin yapilandirilmis alanlar. Diger tum
    # tur degerlerinde None kalir.
    sefer_id: int | None = None
    hat_adi: str | None = None
    sefer_kalkis_zamani: datetime | None = None
    magdur_yolcu_sayisi: int | None = None
    # 4 Ekim 2026 (Ege, bildirim zilindeki "Sefer #89 (ISO tarih)" gibi
    # "bilgisayar dili" metinleri insan-okunur hale getirme istegi): genel
    # amacli tarih alani - tur=="rezervasyon_suresi_yaklasiyor" icin
    # sure_bitis, tur=="surucu_belgesi_suresi" icin belge_gecerlilik_tarihi.
    # sefer_kalkis_zamani zaten sefer-iliskili turler (arac_eksik/
    # personel_eksik/iptal_takip_bekliyor) icin ayrica var, buraya tekrar
    # eklenmedi.
    tarih: datetime | None = None


class EntegrasyonDurumuYaniti(BaseModel):
    """Genel Bakis Dashboard'daki 'Resmi Bildirim Uyumu / e-Bilet Durumu /
    Canli Filo Durumu' kartlari - UETDS uyum orani GERCEK veriden
    hesaplaniyor (UetdsBildirim tablosu zaten test ortaminda dolduruluyor),
    e-Bilet ve GPS ise henuz harici entegrasyon bagli olmadigi icin
    ("efatura_client.py hala KASITLI STUB", "Trio Mobil yanit bekleniyor")
    placeholder doner - bkz. app/routers/dashboard.py."""

    uetds_uyum_orani: float | None
    uetds_son_30_gun_deneme_sayisi: int
    ebilet_durumu: str  # "yapilandirilmadi" (entegrator secilince degisecek)
    canli_filo_durumu: str  # "yapilandirilmadi" (GPS/telemetri baglaninca degisecek)


class AyarKatalogGirisiYaniti(BaseModel):
    """16 Eylul 2026 (Oasis sentezi): GET /ayarlar/katalog - Rapor Katalogu/
    Dashboard'daki 'X yapilandirilmadi' onboarding gostergesiyle ayni amac,
    ayar_json'un icerigini DEGIL sadece durumu doner (bkz. app/ayarlar_katalogu.py)."""

    anahtar: str
    ad: str
    aciklama: str
    yapilandirildi_mi: bool
    guncelleme_tarihi: datetime | None = None


class AyarModuluYaniti(BaseModel):
    modul_anahtari: str
    yapilandirildi_mi: bool
    ayar_json: dict
    guncelleme_tarihi: datetime | None = None


class AyarModuluGuncelle(BaseModel):
    ayar_json: dict
