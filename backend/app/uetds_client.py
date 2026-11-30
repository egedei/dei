"""Faz 3, Hafta 17: U-ETDS (Ulastirma Elektronik Takip ve Denetim Sistemi) SOAP
entegrasyonu icin ince bir istemci sarmalayicisi.

Varsayilan olarak bakanligin TEST ortamina ve teknik tasarim dokumaninda
(UETDS Tarifeli Yolcu Tasimaciligi Kurum Entegrasyonu, "D. Web Servis Test
Entegrasyonu Icin Ornek Bilgiler" bolumu) yayinlanan GENEL/paylasimli test
hesabina (Unet No 999999) bagli calisir - bu hesap herkese acik, firmaya ozel
degil. Gercek/canli hesaba gecmek icin asagidaki 3 environment degiskenini
.env dosyasinda override etmek yeterli, kod tarafinda hicbir degisiklik
gerekmiyor:
    UETDS_WSDL_URL, UETDS_KULLANICI_ADI, UETDS_SIFRE

14 Eylul 2026 guncellemesi: Ege ilk gercek calistirmayi yapti - beklendigi
gibi, zeep ilk denemede net bir hata verdi ("ipListele() got an unexpected
keyword argument 'kullanici'. Signature: wsuser: ...uetdsYtsUser") ve dogru
parametre adini (wsuser) kendisi soyledi, asagida duzeltildi. Bu calisma
AYRICA onemli bir soruyu da ampirik olarak cevapladi: cagri Ege'nin Mac'inin
hicbir yerde bakanlikta tanimli OLMAYAN IP'sinden yapildi ve bakanlik
sunucusu istegi IP sebebiyle reddetmedi (sadece parametre adini yanlis
bulup normal bir hata dondurdu) - yani TEST ortami caller IP'sini kontrol
ETMIYOR. IP tanimlama sadece canli/production ortama gecerken gerekli
olacak.

Ayni gun, ikinci deneme: wsuser parametre adi duzeltildikten sonra bu sefer
bakanlik SUNUCUSUNUN KENDISI "401 Authentication Required" dondurdu - ama bu
cevap XML/SOAP fault DEGIL, duz metin ("Content: b'Authentication Required'").
Bu, SOAP govdesindeki wsuser/sifre kimlik dogrulamasindan TAMAMEN AYRI bir
katmanda, HTTP TASIMA seviyesinde (HTTP Basic Auth ile korunan bir sunucu/
proxy) reddedildigimizi gosteriyor - istek SOAP isleyicisine hic ulasmadan
once, sunucunun onunde bir yerde (ornegin Apache/nginx) Authorization
header'i olmadigi icin kesildi. Duzeltme: zeep'e, ayni Unet No/Sifre
bilgilerini HTTP Basic Auth olarak da gonderen bir Transport/Session
veriyoruz (SOAP govdesindeki wsuser hala oldugu gibi kaliyor - o farkli bir
katman, ikisi ayni credential'lari iki farkli yerde tasiyor).

Ek not: Basic Auth'u ilk denemede WSDL indirme istegine de (Client() olusturma
anina) eklemistik ve bu, WSDL indirmeyi 403'e dusurdu (halbuki auth'suz WSDL
indirme daha once basarili olmustu) - yani auth header'i o istek icin
istenmiyor/zarar veriyor. Bu yuzden simdi Basic Auth'u SADECE gercek is
metodu cagrisindan hemen once ekliyoruz, WSDL indirmeye dokunmuyoruz.
"""

import os

from requests import Session
from requests.auth import HTTPBasicAuth
from zeep import Client
from zeep.helpers import serialize_object
from zeep.transports import Transport

UETDS_WSDL_URL = os.environ.get(
    "UETDS_WSDL_URL",
    "https://servis.turkiye.gov.tr/services/g2g/kdgm/test/uetds?wsdl",
)
UETDS_KULLANICI_ADI = os.environ.get("UETDS_KULLANICI_ADI", "999999")
UETDS_SIFRE = os.environ.get("UETDS_SIFRE", "999999testtest")

_istemci: Client | None = None


def _istemciyi_getir() -> Client:
    """zeep Client'i tembel (lazy) olusturur ve process boyunca tekrar kullanir -
    WSDL'i her cagrida yeniden indirmemek icin. Ilk cagrida bakanlik sunucusuna
    gercek bir HTTP istegi gider (WSDL indirme ve ayristirma).

    ONEMLI: WSDL indirme istegine BASIC AUTH EKLEMIYORUZ - bu zaten
    kimlik dogrulama gerektirmeden calisiyordu (ilk basarili testimiz).
    Basic Auth'u, transport'un session'ina, sadece gercek bir is metodu
    cagirmadan HEMEN ONCE ekliyoruz (bkz. _basic_auth_ekle) - boylece WSDL
    indirmeyi bozma riskini almadan, sadece asil SOAP cagrisina Authorization
    header'i ekliyoruz."""
    global _istemci
    if _istemci is None:
        oturum = Session()
        tasima = Transport(session=oturum)
        _istemci = Client(wsdl=UETDS_WSDL_URL, transport=tasima)
    return _istemci


def _basic_auth_ekle(istemci: Client) -> None:
    """Gercek bir SOAP is metodu cagirmadan hemen once, transport'un
    session'ina HTTP Basic Auth ekler (bkz. modul docstring'indeki 14 Eylul,
    ikinci deneme notu). WSDL indirme bu fonksiyonu HIC cagirmiyor, sadece
    ipListele gibi gercek cagrilar cagiriyor.

    14 Eylul 2026, Hafta 18 notu: TAZE bir Session() da atiyoruz. _istemci
    (ve onun transport'u/session'i) process boyunca TEK SEFER olusturulup
    tekrar kullaniliyor (bkz. _istemciyi_getir) - ama bir sonraki gercek
    cagriya kadar (dakikalar/saatler) session bos beklerken, bakanlik
    sunucusu (ya da aradaki bir proxy) o TCP baglantisini kendi tarafinda
    zaman asimiyla kapatabiliyor. Eski, sunucu tarafinda zaten kapanmis bir
    baglantiya yazmaya calismak "Connection aborted: BrokenPipeError" ile
    sonuclaniyor - Ege'nin ilk gercek sefer_bildir denemesinde tam olarak bu
    oldu (ip_listele testinden bu yana session bosta kalmisti). Cozum: WSDL'i
    (ve ayristirilmis Client nesnesini) cache'te tutmaya devam ediyoruz ama
    her gercek is metodu cagrisindan hemen once session'i yeniliyoruz, boylece
    her zaman taze bir TCP baglantisi kuruluyor."""
    istemci.transport.session = Session()
    istemci.transport.session.auth = HTTPBasicAuth(UETDS_KULLANICI_ADI, UETDS_SIFRE)


def _tekrar_denenebilir_cagir(cagri_fn, istemci: Client):
    """cagri_fn: parametresiz bir callable (gercek istemci.service.X(...)
    cagrisini sarmalar). Baglanti seviyesinde bir hata olursa (Hafta 18, 14
    Eylul: gercek sefer_bildir denemelerinde BrokenPipeError, ardindan
    ConnectionResetError goruldu - bakanligin PAYLASIMLI/herkese acik test
    sunucusu bazen baglantiyi anlik olarak kesiyor, bu dis bir SOAP servisiyle
    calisirken beklenen/gecici bir durum) TAZE bir session ile TEK SEFER
    tekrar dener. Ikinci deneme de basarisiz olursa hatayi oldugu gibi yukari
    firlatir - cagiran fonksiyon zaten kendi try/except'inde yakalayip
    (basarili=False, hata_mesaji) olarak donduruyor, yani bu ikinci hata da
    hicbir zaman gercek bilet/sefer/personel islemini engellemiyor."""
    try:
        return cagri_fn()
    except Exception:
        _basic_auth_ekle(istemci)
        return cagri_fn()


def _kullanici_bilgisi() -> dict:
    """Her SOAP cagrisinda gonderilmesi gereken kimlik dogrulama bilgisi.
    zeep'e duz bir dict olarak veriyoruz - zeep bunu WSDL'deki karmasik tipe
    (UetdsYtsUser) otomatik donusturuyor, tip adini/namespace'ini elle tahmin
    etmemize gerek kalmiyor."""
    return {"kullaniciAdi": UETDS_KULLANICI_ADI, "sifre": UETDS_SIFRE}


def servis_metodlarini_getir() -> list[str]:
    """WSDL'de tanimli tum SOAP metodlarinin adlarini dondurur. Hicbir is
    parametresi tahmini icermiyor - sadece WSDL'in gercekten indirilebildigini
    ve zeep'in basariyla ayristirdigini kanitlayan, en dusuk riskli ilk test."""
    istemci = _istemciyi_getir()
    metodlar: set[str] = set()
    for servis in istemci.wsdl.services.values():
        for port in servis.ports.values():
            metodlar.update(port.binding._operations.keys())
    return sorted(metodlar)


def ip_listele() -> list[dict]:
    """Test hesabina (Unet No 999999) tanimli IP adreslerini dondurur. Hem
    kimlik dogrulamayi hem de gercek bir is metodunu test eden ilk cagri
    olarak secildi - ayrica Ege'nin merak ettigi soruya da ampirik cevap
    verecek: bu cagri (sunucumuzun IP'si bakanlikta hicbir yerde onceden
    tanimli degilken) basarili donerse, TEST ortaminin caller IP'sini kontrol
    ETMEDIGINI kanitlamis oluruz.

    14 Eylul 2026, ucuncu deneme notu: baglanti basarili oldu ama ilk halimiz
    (dogrudan `list(sonuc)`) yanlis sonuc veriyordu - zeep'in dondurdugu
    cevap nesnesi (sonucKodu/sonucMesaji/ipListesi alanlarina sahip bir
    "CompoundValue") uzerinde list() cagirmak, ic degerleri degil ALAN
    ADLARINI dondurur (tipki bir dict uzerinde list(sozluk) yapmanin
    degerleri degil anahtarlari vermesi gibi). Dogrusu: zeep.helpers.
    serialize_object ile nesneyi once duz bir Python dict'ine cevirip,
    icinden gercekten "ipListesi" alanini almak."""
    istemci = _istemciyi_getir()
    _basic_auth_ekle(istemci)
    ham_sonuc = istemci.service.ipListele(wsuser=_kullanici_bilgisi())
    if ham_sonuc is None:
        return []
    sonuc = serialize_object(ham_sonuc, target_cls=dict)
    ip_listesi = sonuc.get("ipListesi")
    if ip_listesi is None:
        return []
    if isinstance(ip_listesi, dict):
        # Bazi WSDL'lerde diziler tek elemanli bir sarmalayici icinde gelir
        # (ör. {"string": [...]}) - o durumda ic listeyi aliyoruz.
        degerler = list(ip_listesi.values())
        ip_listesi = degerler[0] if degerler else []
    return list(ip_listesi)


def _soap_listesini_duzlestir(ham_sonuc) -> list[dict]:
    """ip_listele()'de kesfedilen iki ayri quirk'u (CompoundValue uzerinde
    dogrudan list() alan adlarini degil ALAN ADLARINI dondurur; bazi
    WSDL'lerde ic liste tek elemanli bir sarmalayici icinde gelir, ör.
    {"string": [...]}) genel bir yardimciya cikarir - hat_izinleri_sorgula()
    ve guzergah_yer_listesi() ikisi de bunu kullaniyor, cunku hangi UST alan
    adinin (hatIzinleri/guzergahYerleri vb.) kullanildigi henuz gercek bir
    cagriyla dogrulanmadi (bkz. hat_izinleri_sorgula() docstring'i) - bu
    fonksiyon sonuc dict'indeki TEK list/dict degerli alani, adini BILMEDEN
    bulup duzlestiriyor."""
    if ham_sonuc is None:
        return []
    sonuc = serialize_object(ham_sonuc, target_cls=dict)
    for deger in sonuc.values():
        if isinstance(deger, dict):
            alt_degerler = list(deger.values())
            deger = alt_degerler[0] if alt_degerler else []
        if isinstance(deger, list) and deger:
            return [
                e if isinstance(e, dict) else serialize_object(e, target_cls=dict) for e in deger
            ]
    return []


def hat_izinleri_sorgula() -> list[dict]:
    """Firmanin (test hesabinda: Unet No 999999'un) bakanlik tarafindan
    kendisine tanimli/izinli YURT ICI hat izinlerini sorgular -
    hatIzinleriSorgulaYurtIci SOAP cagrisi (resmi teknik tasarim
    dokumaninda adi gecen, uetds_tip_sorgula.py ile WSDL'de GERCEKTEN var
    oldugu dogrulanmis bir islem).

    4 Ekim 2026 (Ege, "hat kodu otomatik cekilsin" istegi - derin arastirma
    sonucu, bkz. notlar/): bu fonksiyon + guzergah_yer_listesi(), Hat Ekle
    akisinda nereden/nereye secildigi anda unet_guzergah_kodu/kalkis_uetds_
    kodu/varis_uetds_kodu'nu otomatik doldurmaya calisan hat_kodu_tahmini_
    bul()'un temel tasi.

    IKI KATMANLI BELIRSIZLIK (Ege'ye acikca bildirildi, kod yorumunda da
    tekrarlaniyor cunku onemli):
    1) Alan adlari: ip_listele()'nin aksine bu cagri HENUZ gercek bir
       denemeyle kalibre EDILMEDI (bkz. modul docstring'indeki "WSDL her
       zaman otorite kaynak" dersi, Hafta 17/18) - bu yuzden donus degeri
       KASITLI OLARAK ham/genel birakildi (_soap_listesini_duzlestir),
       hat_kodu_tahmini_bul() sabit bir alan adina GUVENMEDEN tum string
       degerleri tarayarak eslestirme yapiyor.
    2) Kapsam: test hesabi (Unet No 999999) bakanligin PAYLASIMLI/genel
       test hesabi, Pilotfirma'e ozel DEGIL. Bu cagri test ortaminda basarili
       calissa bile donen liste muhtemelen Pilotfirma'in gercek lisansli
       hatlari degil, bakanligin kendi ornek/test hatlaridir. Pilotfirma'in
       KENDI hatlarinin gercekten eslesmesi icin gercek/canli hesaba gecmek
       gerekiyor (bkz. modul docstring'indeki UETDS_WSDL_URL/KULLANICI_ADI/
       SIFRE environment degiskeni notu - kod degisikligi gerektirmiyor)."""
    istemci = _istemciyi_getir()
    _basic_auth_ekle(istemci)
    ham_sonuc = _tekrar_denenebilir_cagir(
        lambda: istemci.service.hatIzinleriSorgulaYurtIci(wsuser=_kullanici_bilgisi()),
        istemci,
    )
    return _soap_listesini_duzlestir(ham_sonuc)


def guzergah_yer_listesi(guzergah_no: str) -> list[dict]:
    """Verilen guzergah numarasinin (hat_izinleri_sorgula()'dan ya da Ege'nin
    elle bildigi bir koddan) durak/yer kodlarini doner - guzergahYerListesi
    SOAP cagrisi (Hafta 18'de uetds_tip_sorgula.py ile WSDL'de var oldugu
    dogrulandi, Hat.kalkis_uetds_kodu/varis_uetds_kodu alanlarinin nereden
    geldigini belgeleyen yorum da buna isaret ediyor - ama o zamanki cagri
    sadece imza/deneme amacliydi, donen SONUCUN gercek alan adlari hala
    kalibre edilmedi, bkz. hat_izinleri_sorgula() docstring'indeki ayni
    uyari)."""
    istemci = _istemciyi_getir()
    _basic_auth_ekle(istemci)
    ham_sonuc = _tekrar_denenebilir_cagir(
        lambda: istemci.service.guzergahYerListesi(
            wsuser=_kullanici_bilgisi(), guzergahNo=guzergah_no
        ),
        istemci,
    )
    return _soap_listesini_duzlestir(ham_sonuc)


def hat_kodu_tahmini_bul(nereden: str, nereye: str) -> dict | None:
    """HatYonetimi.jsx'teki Yeni Hat modalinda nereden/nereye secildigi anda
    cagrilir (bkz. routers/uetds.py::hat_kodu_tahmini_getir) - hat_izinleri_
    sorgula()'nin donus listesinde nereden VE nereye isimlerini (serbest
    metin, buyuk/kucuk harf farki onemsiz) ayni satirda gecen bir hat
    bulmaya calisir, bulursa guzergah_yer_listesi() ile o hattin kalkis/
    varis yer kodunu da eslemeye calisir.

    4 Ekim 2026: alan adlari HENUZ kalibre edilmedigi icin (bkz. hat_izinleri_
    sorgula() docstring'i) esleme, belirli bir alan adina GUVENMEDEN, her
    satirin TUM string degerlerini tarayarak yapiliyor - gercek alan adlari
    ne olursa olsun (orn. "kalkisYeri" ya da "kalkisIl" ya da bambaska bir
    isim) calisabilmesi icin kasitli bir tasarim. Kod alanini bulmak icin
    ayni satirdaki anahtar adi icinde "kod" gecen ilk dolu degeri aliyor -
    bu bir sezgi (heuristic), garanti degil.

    ASLA HATA FIRLATMAZ - herhangi bir adimda (baglanti, eslesme, kod
    bulma) basarisiz olursa None doner; cagiran taraf (routers/uetds.py)
    bunu "otomatik doldurulamadi, Ege elle girecek" olarak ele alir - tipki
    var olan PATCH /hatlar/{id} akisinin bugun zaten yaptigi gibi (bkz. Hat
    modeli docstring'i). Otomatik doldurma basarisiz olsa da Hat olusturma
    HICBIR SEKILDE engellenmez."""
    try:
        hatlar = hat_izinleri_sorgula()
    except Exception:
        return None

    def metinde_var_mi(satir: dict, aranan: str) -> bool:
        aranan_kucuk = aranan.strip().casefold()
        if not aranan_kucuk:
            return False
        return any(
            isinstance(deger, str) and aranan_kucuk in deger.casefold() for deger in satir.values()
        )

    def kod_alanini_bul(satir: dict) -> str | None:
        for anahtar, deger in satir.items():
            if "kod" in anahtar.casefold() and deger not in (None, ""):
                return str(deger)
        return None

    eslesen = next(
        (
            satir
            for satir in hatlar
            if isinstance(satir, dict)
            and metinde_var_mi(satir, nereden)
            and metinde_var_mi(satir, nereye)
        ),
        None,
    )
    if eslesen is None:
        return None

    unet_guzergah_kodu = kod_alanini_bul(eslesen)
    if unet_guzergah_kodu is None:
        return None

    sonuc = {
        "unet_guzergah_kodu": unet_guzergah_kodu,
        "kalkis_uetds_kodu": None,
        "varis_uetds_kodu": None,
    }

    try:
        yerler = guzergah_yer_listesi(unet_guzergah_kodu)
    except Exception:
        return sonuc

    kalkis_satiri = next(
        (y for y in yerler if isinstance(y, dict) and metinde_var_mi(y, nereden)), None
    )
    varis_satiri = next(
        (y for y in yerler if isinstance(y, dict) and metinde_var_mi(y, nereye)), None
    )
    if kalkis_satiri is not None:
        sonuc["kalkis_uetds_kodu"] = kod_alanini_bul(kalkis_satiri)
    if varis_satiri is not None:
        sonuc["varis_uetds_kodu"] = kod_alanini_bul(varis_satiri)
    return sonuc


# ---------------------------------------------------------------------------
# Faz 3, Hafta 18: sefer/personel/yolcu bildirim cagrilari.
#
# ONEMLI UYARI: asagidaki alan adlari (hareketTarihi, unetGuzergahKodu vb.)
# bakanligin RESMI teknik tasarim dokumanindan cikarildi (WSDL'in kendisinden
# DEGIL - Hafta 17'deki wsuser/ipListele gibi zeep'in kendi hata mesajindan
# dogrulanmadi). Yani bunlar "en iyi tahmin" - Ege ilk gercek denemeyi
# yaptiginda zeep, tipki Hafta 17'de oldugu gibi, yanlis/eksik alan varsa
# TAM OLARAK hangi alanin adini/tipini bekledigini soyleyecek. O geri
# bildirimle buradaki alan adlari kesinlestirilecek - bu beklenen, normal
# bir kalibrasyon adimi.
#
# 14 Eylul 2026 guncellemesi: Ege'nin ilk gercek denemesinde beklenmedik
# BrokenPipeError/ConnectionResetError hatalari alindi - once bir bağlanti
# sorunu sanildi (session yenileme + tekrar deneme eklendi), ama gecici debug
# loglarinda WSDL'in kendi islem listesinde "seferEkle" diye bir SOAP metodu
# HIC OLMADIGI ortaya cikti - gercek metodun adi "seferEkleYerKodlu". Kod
# asagida buna gore duzeltildi. Parametre adlari (unetGuzergahKodu vb.) hala
# dokumandan gelen tahmin - "YerKodlu" adindan, gercekte kalkis/varis YER
# KODU bekliyor olabilecegi de mumkun; bir sonraki gercek denemede zeep'in
# kendi hatasi kesin cevabi verecek.


def sefer_bildir(
    unet_guzergah_kodu: str,
    arac_plaka: str,
    hareket_tarihi,
    hareket_saati: str,
    seyahat_suresi_saat: str,
    kalkis_uetds_kodu: str | None = None,
    varis_uetds_kodu: str | None = None,
) -> tuple[bool, str, str | None]:
    """Bir seferi U-ETDS'ye bildirir (seferEkleYerKodlu). Basarili olursa
    bakanligin verdigi referans numarasini (sonraki personel/yolcu
    bildirimlerinde kullanilmasi ZORUNLU) doner - (basarili, mesaj,
    referans_no).

    14 Eylul 2026, Hafta 18 - IKINCI kalibrasyon adimi: zeep'in ilk gercek
    hatasi ("seferEkleYerKodlu() got an unexpected keyword argument
    'unetGuzergahKodu'... Signature: wsuser, tarifeliSeferBilgileriInput")
    bize operasyonun DUZ (flat) parametreler DEGIL, tek bir karmasik/nested
    obje (uetdsTarifeliSeferBilgileriKodluInput) bekledigini gosterdi. O
    tipin gercek ic alanlarini (WSDL'den dogrudan sorgulayarak, bkz.
    backend/uetds_tip_sorgula.py) su sekilde dogruladik: aracPlaka (string),
    unetGuzergahKodu (SAYI - xsd:long, bizim onceki tahminimiz olan string
    DEGIL), hareketTarihi (xsd:dateTime - dogrudan bir datetime nesnesi
    olarak veriyoruz, zeep XML serilestirmesini kendisi yapiyor), hareketSaati
    (string), seyahatSuresi (xsd:decimal).

    14 Eylul 2026, Hafta 18 - UCUNCU kalibrasyon adimi: gercek U-ETDS test
    sunucusu route 3503 (cok duraklı bir hat) icin "Kalkış ve varış uetds
    kodları boş olamaz" hatasi verdi - yani kalkisUetdsKodu/varisUetdsKodu
    COK DURAKLI hatlarda ZORUNLU (tek duraklı/dogrudan hatlarda muhtemelen
    opsiyonel). Bu ikisi guzergahYerListesi(guzergahNo=...) cagrisindan
    alinan YER kodlari (orn. "TR65001") - unet_guzergah_kodu'ndan AYRI,
    Hat modelinde artik kalici alanlar (kalkis_uetds_kodu/varis_uetds_kodu).
    Burada opsiyonel/None kabul ediyoruz ve SADECE doluysa gonderiyoruz -
    boylece tek duraklı hatlar (bu ikisi None) etkilenmez."""
    istemci = _istemciyi_getir()
    _basic_auth_ekle(istemci)
    try:
        ham_sonuc = _tekrar_denenebilir_cagir(
            lambda: istemci.service.seferEkleYerKodlu(
                wsuser=_kullanici_bilgisi(),
                tarifeliSeferBilgileriInput={
                    "aracPlaka": arac_plaka,
                    "unetGuzergahKodu": int(unet_guzergah_kodu),
                    "hareketTarihi": hareket_tarihi,
                    "hareketSaati": hareket_saati,
                    "seyahatSuresi": seyahat_suresi_saat,
                    **({"kalkisUetdsKodu": kalkis_uetds_kodu} if kalkis_uetds_kodu else {}),
                    **({"varisUetdsKodu": varis_uetds_kodu} if varis_uetds_kodu else {}),
                },
            ),
            istemci,
        )
    except Exception as hata:
        return False, str(hata), None

    sonuc = serialize_object(ham_sonuc, target_cls=dict) if ham_sonuc is not None else {}
    sonuc_kodu = sonuc.get("sonucKodu")
    mesaj = str(sonuc.get("sonucMesaji") or "")
    referans_no = sonuc.get("uetdsSeferReferansNo")
    basarili = sonuc_kodu == 0
    return basarili, mesaj, (str(referans_no) if referans_no is not None else None)


def personel_bildir(
    uetds_sefer_referans_no: str,
    tur_kodu: int,
    tc_kimlik_no: str,
    cinsiyet: str,
    ad: str,
    soyad: str,
    telefon: str,
    uyruk_ulke: str = "TC",
) -> tuple[bool, str]:
    """Bir sefere atanmis personeli (sofor/muavin) U-ETDS'ye bildirir (personelEkle).
    tur_kodu bakanligin kod listesine gore (dokumana gore: 0=Kaptan/Sofor,
    1=Sofor Yrd., 2=Host, 3=Hostes, 4=Diger) - bkz. app/uetds_bildirim.py'deki
    gorev->tur_kodu eslemesi (bu esleme de bir varsayim, ilk gercek hatada
    kesinlesecek).

    14 Eylul 2026, Hafta 18 - DORDUNCU/BESINCI/ALTINCI kalibrasyon adimi:
    seferEkleYerKodlu'da yasadigimiz "aslinda nested obje bekliyor" durumunun
    ayni si personelEkle icin de gecerli oldugu, GERCEK cagriyi denemeden ONCE
    WSDL'den dogrudan sorgulanarak (bkz. backend/uetds_personel_yolcu_sorgula.py)
    dogrulandi: operasyon DUZ kwargs degil, uetdsSeferReferansNo (xsd:long -
    SAYI, bizim string alanimizdan int()'e cevirmemiz gerekiyor) + TEK
    ELEMANLI bir seferPersonelBilgileriInput LISTESI (WSDL'de "[]" ile
    isaretli - tek kisi icin bile liste icinde gonderiyoruz) bekliyor. Liste
    icindeki tipin ZORUNLU alanlari (min_occurs=1, ayni script ile
    dogrulandi): turKodu, uyrukUlke, tcKimlikPasaportNo (buyuk N - bizim eski
    kodumuzdaki "tcKimlikPasaportno" YANLIS yaziliyordu), cinsiyet, adi,
    soyadi. telefon/adres/hesKodu OPSIYONEL (min_occurs=0) - telefon
    doluysa gonderiyoruz, adres/hesKodu icin elimizde veri yok, simdilik
    disarida birakiyoruz."""
    istemci = _istemciyi_getir()
    _basic_auth_ekle(istemci)
    try:
        ham_sonuc = _tekrar_denenebilir_cagir(
            lambda: istemci.service.personelEkle(
                wsuser=_kullanici_bilgisi(),
                uetdsSeferReferansNo=int(uetds_sefer_referans_no),
                seferPersonelBilgileriInput=[
                    {
                        "turKodu": tur_kodu,
                        "uyrukUlke": uyruk_ulke,
                        "tcKimlikPasaportNo": tc_kimlik_no,
                        "cinsiyet": cinsiyet,
                        "adi": ad,
                        "soyadi": soyad,
                        **({"telefon": telefon} if telefon else {}),
                    }
                ],
            ),
            istemci,
        )
    except Exception as hata:
        return False, str(hata)

    sonuc = serialize_object(ham_sonuc, target_cls=dict) if ham_sonuc is not None else {}
    basarili = sonuc.get("sonucKodu") == 0
    mesaj = str(sonuc.get("sonucMesaji") or "")
    return basarili, mesaj


def yolcu_bilet_bildir(
    uetds_sefer_referans_no: str,
    tc_kimlik_no: str,
    cinsiyet: str,
    ad: str,
    soyad: str,
    koltuk_no: int,
    bilet_no: str,
    tutar: str,
    bilet_duzenleme_tarihi,
    binis_yer_kodu: str,
    inis_yer_kodu: str,
    bilet_duzenleme_yeri: int,
    bilet_turu: int = 0,
    uyruk_ulke: str = "TC",
) -> tuple[bool, str, str | None]:
    """Kesilmis bir bileti/yolcuyu U-ETDS'ye bildirir (yolcuBiletEkle). Basarili
    olursa bakanligin verdigi bilet referansini doner - (basarili, mesaj,
    referans_no).

    14 Eylul 2026, Hafta 18 - YEDINCI kalibrasyon adimi: personelEkle'de oldugu
    gibi, GERCEK cagriyi denemeden ONCE WSDL'den dogrudan sorgulayarak (bkz.
    backend/uetds_personel_yolcu_sorgula.py) su duzeltmeler yapildi:
    - uetdsSeferReferansNo int (xsd:long)
    - seferYolcuBilgileriInput TEK bir nested obje (personelEkle'nin aksine
      liste DEGIL - WSDL'de "[]" yok)
    - koltukNo STRING (WSDL: xsd:string) - eski kodumuz int gonderiyordu
    - binisYerKodu/inisYerKodu ZORUNLU (min_occurs=1) - resmi dokumanin
      (sayfa 18) alan aciklamasina gore "Biniş yer kodu"/"İniş yer kodu",
      guzergahYerListesi'nden alinan YER kodlari - Hat.kalkis_uetds_kodu'ndan
      AYRI, artik Durak.uetds_yer_kodu olarak saklaniyor (durak bazli, cunku
      yolcu ara bir durakta binip/inebilir)
    - biletDuzenlemeYeri ZORUNLU int, resmi dokumana gore kod listesi:
      0-Acente 1-İnternet 2-Diğer (bkz. app/uetds_bildirim.py'deki
      kanal->biletDuzenlemeYeri eslemesi)
    - biletTuru ZORUNLU int, kod listesi: 0-Normal 1-Çocuk 2-Engelli 3-Diğer
      4-Misafir 5-Emekli - Bilet modelimiz yolcu turunu ayirt etmiyor, varsayilan
      0 (Normal) kullaniyoruz (bilinen bir sinirlama - ileride Bilet.yolcu_turu
      gibi bir alan eklenirse duzeltilebilir)
    - biletDuzenlemeTarihi de hareketTarihi gibi dogrudan bir datetime nesnesi
      olmali (onceden hatali sekilde onceden formatlanmis bir string
      gonderiyorduk)
    - eski kod uetdsSeferReferansNo'yu (yanlislikla sefer referansini) yolcu
      bilet referansi sanip donduruyordu - cevap tipi (uetdsYtsYolcuSonuc)
      dogrulaninca zaten uetdsBiletRefNo dogru okunuyordu, degismedi."""
    istemci = _istemciyi_getir()
    _basic_auth_ekle(istemci)
    try:
        ham_sonuc = _tekrar_denenebilir_cagir(
            lambda: istemci.service.yolcuBiletEkle(
                wsuser=_kullanici_bilgisi(),
                uetdsSeferReferansNo=int(uetds_sefer_referans_no),
                seferYolcuBilgileriInput={
                    "uyrukUlke": uyruk_ulke,
                    "tcKimlikPasaportNo": tc_kimlik_no,
                    "cinsiyet": cinsiyet,
                    "adi": ad,
                    "soyadi": soyad,
                    "koltukNo": str(koltuk_no),
                    "binisYerKodu": binis_yer_kodu,
                    "inisYerKodu": inis_yer_kodu,
                    "biletDuzenlemeTarihi": bilet_duzenleme_tarihi,
                    "biletDuzenlemeYeri": bilet_duzenleme_yeri,
                    "tutar": tutar,
                    "biletTuru": bilet_turu,
                    **({"biletSeriNo": bilet_no} if bilet_no else {}),
                    **({"ebiletNumarasi": bilet_no} if bilet_no else {}),
                },
            ),
            istemci,
        )
    except Exception as hata:
        return False, str(hata), None

    sonuc = serialize_object(ham_sonuc, target_cls=dict) if ham_sonuc is not None else {}
    sonuc_kodu = sonuc.get("sonucKodu")
    mesaj = str(sonuc.get("sonucMesaji") or "")
    referans_no = sonuc.get("uetdsBiletRefNo")
    basarili = sonuc_kodu == 0
    return basarili, mesaj, (str(referans_no) if referans_no is not None else None)


# ---------------------------------------------------------------------------
# Faz 3, Hafta 20: bilet iptal bildirimi.
#
# 15 Eylul 2026 notu: WSDL'den (backend/uetds_iptal_sorgula.py ile, kod
# yazmadan ONCE) dogrulandi - yolcuBiletIptalUetdsBiletRefNoIle metodu
# yolcuBiletIptal'in aksine (o karmasik bir uetdsYolcuIptalInput objesi
# istiyor) DUZ iki sayi istiyor: uetdsSeferReferansNo, uetdsBiletReferansNo.
# Ikisi de zaten bizim veritabanimizda (Sefer.uetds_sefer_referans_no,
# UetdsBildirim.uetds_referans_no) kayitli - hicbir ek veri modeli/tahmin
# gerekmedi, bu yuzden daha karmasik yolcuBiletIptal yerine bu metod secildi.


def yolcu_bilet_iptal_bildir(
    uetds_sefer_referans_no: str,
    uetds_bilet_referans_no: str,
) -> tuple[bool, str]:
    """Daha once basariyla bildirilmis bir yolcu biletini U-ETDS'de iptal eder
    (yolcuBiletIptalUetdsBiletRefNoIle) - (basarili, mesaj) doner."""
    istemci = _istemciyi_getir()
    _basic_auth_ekle(istemci)
    try:
        ham_sonuc = _tekrar_denenebilir_cagir(
            lambda: istemci.service.yolcuBiletIptalUetdsBiletRefNoIle(
                wsuser=_kullanici_bilgisi(),
                uetdsSeferReferansNo=int(uetds_sefer_referans_no),
                uetdsBiletReferansNo=int(uetds_bilet_referans_no),
            ),
            istemci,
        )
    except Exception as hata:
        return False, str(hata)

    sonuc = serialize_object(ham_sonuc, target_cls=dict) if ham_sonuc is not None else {}
    sonuc_kodu = sonuc.get("sonucKodu")
    mesaj = str(sonuc.get("sonucMesaji") or "")
    return sonuc_kodu == 0, mesaj


# ---------------------------------------------------------------------------
# Faz 3, Hafta 21 (2): sefere atanan personelin (sofor/muavin) DEGISMESI -
# eski personelin bildirimini iptal etme.
#
# 15 Eylul 2026 notu: WSDL'den dogrulandi (backend/uetds_personel_iptal_sorgula.py)
# - personelIptal'in ikinci parametresi (iptalPersonelBilgileri) NESTED bir tip
# (uetdsPersonelIptalInput): personelTCKimlikPasaportNo (zorunlu),
# iptalAciklama (opsiyonel), uetdsSeferReferansNo (zorunlu - DIKKAT: hem ust
# seviyede hem de bu nested objenin ICINDE tekrar isteniyor, WSDL boyle -
# tahmin degil, iki yerde de ayni deger gonderiliyor).


def personel_iptal_bildir(
    uetds_sefer_referans_no: str,
    personel_tc_kimlik_no: str,
    iptal_aciklama: str | None = None,
) -> tuple[bool, str]:
    """Daha once basariyla bildirilmis bir personelin (sofor/muavin) sefer
    atamasini U-ETDS'de iptal eder (personelIptal) - (basarili, mesaj) doner."""
    istemci = _istemciyi_getir()
    _basic_auth_ekle(istemci)
    try:
        ham_sonuc = _tekrar_denenebilir_cagir(
            lambda: istemci.service.personelIptal(
                wsuser=_kullanici_bilgisi(),
                uetdsSeferReferansNo=int(uetds_sefer_referans_no),
                iptalPersonelBilgileri={
                    "personelTCKimlikPasaportNo": personel_tc_kimlik_no,
                    "iptalAciklama": iptal_aciklama or "Personel degisikligi",
                    "uetdsSeferReferansNo": int(uetds_sefer_referans_no),
                },
            ),
            istemci,
        )
    except Exception as hata:
        return False, str(hata)

    sonuc = serialize_object(ham_sonuc, target_cls=dict) if ham_sonuc is not None else {}
    sonuc_kodu = sonuc.get("sonucKodu")
    mesaj = str(sonuc.get("sonucMesaji") or "")
    return sonuc_kodu == 0, mesaj


# ---------------------------------------------------------------------------
# Faz 3, Hafta 21: sefere atanan aracin (plakanin) DEGISMESI bildirimi.
#
# 15 Eylul 2026 notu: WSDL'den dogrulandi (backend/uetds_iptal_sorgula.py) -
# seferPlakaDegistir metodu duz iki alan istiyor: uetdsSeferReferansNo,
# tasitPlakaNo - karmasik bir nested tip yok, tahmine gerek kalmadi.


def sefer_plaka_degistir(
    uetds_sefer_referans_no: str,
    arac_plaka: str,
) -> tuple[bool, str]:
    """Daha once basariyla bildirilmis bir sefere atanan aracin plakasi
    DEGISTIGINDE (ariza, yedek arac vb.) U-ETDS'ye bildirir
    (seferPlakaDegistir) - (basarili, mesaj) doner."""
    istemci = _istemciyi_getir()
    _basic_auth_ekle(istemci)
    try:
        ham_sonuc = _tekrar_denenebilir_cagir(
            lambda: istemci.service.seferPlakaDegistir(
                wsuser=_kullanici_bilgisi(),
                uetdsSeferReferansNo=int(uetds_sefer_referans_no),
                tasitPlakaNo=arac_plaka,
            ),
            istemci,
        )
    except Exception as hata:
        return False, str(hata)

    sonuc = serialize_object(ham_sonuc, target_cls=dict) if ham_sonuc is not None else {}
    sonuc_kodu = sonuc.get("sonucKodu")
    mesaj = str(sonuc.get("sonucMesaji") or "")
    return sonuc_kodu == 0, mesaj


# ---------------------------------------------------------------------------
# Faz 3, Hafta 21: bir seferin TAMAMININ iptali.
#
# 15 Eylul 2026 notu: WSDL'den dogrulandi (backend/uetds_iptal_sorgula.py) -
# seferIptal duz iki alan istiyor: uetdsSeferReferansNo, iptalAciklama (ikisi
# de nested tip degil, ayrica dogrulama gerekmedi - personelIptal/bilet iptal
# metodlarinin aksine).


def sefer_iptal_bildir(
    uetds_sefer_referans_no: str,
    iptal_aciklama: str,
) -> tuple[bool, str]:
    """Daha once basariyla bildirilmis bir seferi TAMAMEN U-ETDS'de iptal eder
    (seferIptal) - (basarili, mesaj) doner."""
    istemci = _istemciyi_getir()
    _basic_auth_ekle(istemci)
    try:
        ham_sonuc = _tekrar_denenebilir_cagir(
            lambda: istemci.service.seferIptal(
                wsuser=_kullanici_bilgisi(),
                uetdsSeferReferansNo=int(uetds_sefer_referans_no),
                iptalAciklama=iptal_aciklama,
            ),
            istemci,
        )
    except Exception as hata:
        return False, str(hata)

    sonuc = serialize_object(ham_sonuc, target_cls=dict) if ham_sonuc is not None else {}
    sonuc_kodu = sonuc.get("sonucKodu")
    mesaj = str(sonuc.get("sonucMesaji") or "")
    return sonuc_kodu == 0, mesaj


# ---------------------------------------------------------------------------
# Faz 3, Hafta 21: yolcu gelmedi (no-show) bildirimi.
#
# 15 Eylul 2026 notu: WSDL'den dogrulandi (backend/uetds_gelmeyen_sorgula.py) -
# gelmeyenYolcu (uetdsYolcuGelmeyenInput) icinde koltukNo VE
# yolcuTCKimlikPasaportNo ZORUNLU, biletSeriNo VE aciklama OPSIYONEL.


def yolcu_gelmedi_bildir(
    uetds_sefer_referans_no: str,
    koltuk_no: int,
    yolcu_tc_kimlik_no: str,
    bilet_no: str | None = None,
    aciklama: str | None = None,
) -> tuple[bool, str]:
    """Bir sefere bileti olan ama binmeyen yolcuyu U-ETDS'ye bildirir
    (yolcuBiletGelmeyenBildir) - (basarili, mesaj) doner."""
    istemci = _istemciyi_getir()
    _basic_auth_ekle(istemci)
    try:
        ham_sonuc = _tekrar_denenebilir_cagir(
            lambda: istemci.service.yolcuBiletGelmeyenBildir(
                wsuser=_kullanici_bilgisi(),
                uetdsSeferReferansNo=int(uetds_sefer_referans_no),
                gelmeyenYolcu={
                    "koltukNo": str(koltuk_no),
                    "yolcuTCKimlikPasaportNo": yolcu_tc_kimlik_no,
                    **({"biletSeriNo": bilet_no} if bilet_no else {}),
                    **({"aciklama": aciklama} if aciklama else {}),
                },
            ),
            istemci,
        )
    except Exception as hata:
        return False, str(hata)

    sonuc = serialize_object(ham_sonuc, target_cls=dict) if ham_sonuc is not None else {}
    sonuc_kodu = sonuc.get("sonucKodu")
    mesaj = str(sonuc.get("sonucMesaji") or "")
    return sonuc_kodu == 0, mesaj
