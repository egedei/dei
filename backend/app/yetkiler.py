"""Atomik, aksiyon bazli yetki anahtarlarinin merkezi kayit defteri.

15 Eylul 2026 - Oasis (ucuzabilet'in rakip demo sistemi) incelemesinde gorulen
"Yetki Gruplari" (murettebat=4 yetki, company_admin=200+ yetki gibi ince taneli
sablonlar) bizim su anki kaba User.rol (sahip/gise/operasyon/muhasebe) sistemimizden
cok daha esnek bir model oneriyor. Bu dosya sistemdeki her atomik aksiyonu tek bir
string sabitle tanimlar; YetkiGrubu (app/models/yetki.py) bu anahtarlardan bir alt
kumeyi bir araya getirip kullaniciya atanabilen bir sablon haline getirir.

ONEMLI - gecis stratejisi: mevcut rol_gerekli() / User.rol mekanizmasi BOZULMADAN
yerinde duruyor, hicbir mevcut endpoint buradan degistirilmedi. Bu yeni sistem
paralel calisiyor ve yeni gelistirilecek modullerde (Kasa, Rezervasyon, Rapor
Katalogu, vb.) kullanilacak. Mevcut ~30 endpoint'in rol_gerekli()'den
yetki_gerekli()'ye tasinmasi kasitli olarak ayri, kademeli bir is - tek seferde
buyuk bir refactor riski almak yerine, her modul zaten elden gecerken oraya
tasinacak.

Yeni bir yetki eklemek icin: burada bir sabit tanimla, TUM_YETKILER'e ekle, ilgili
YetkiGrubu'na (seed.py veya /yetki-gruplari uzerinden) dahil et - sema degisikligi
gerekmez."""

# Musteri (CRM)
MUSTERI_OLUSTUR = "musteri.olustur"
MUSTERI_GUNCELLE = "musteri.guncelle"
MUSTERI_GORUNTULE = "musteri.goruntule"

# Bilet / Sefer / Hat (operasyon)
BILET_SAT = "bilet.sat"
BILET_IPTAL_ET = "bilet.iptal_et"
BILET_GORUNTULE = "bilet.goruntule"
SEFER_YONET = "sefer.yonet"  # olustur, iptal et, personel/arac ata, yolcu gelmedi isaretle
SEFER_GORUNTULE = "sefer.goruntule"
HAT_YONET = "hat.yonet"

# Mali isler
GELIR_GIDER_KAYDET = "gelir_gider.kaydet"
GELIR_GIDER_GORUNTULE = "gelir_gider.goruntule"

# Kargo
KARGO_YONET = "kargo.yonet"
KARGO_GORUNTULE = "kargo.goruntule"

# Raporlama
RAPOR_GORUNTULE = "rapor.goruntule"

# Resmi entegrasyonlar
UETDS_YONET = "uetds.yonet"
EFATURA_YONET = "efatura.yonet"

# Rezervasyon (Oasis sentezi, 16 Eylul 2026: sureli opsiyon/tutma)
REZERVASYON_YONET = "rezervasyon.yonet"  # olustur, iptal et, satisa donustur

# Kasa (Oasis sentezi, 15 Eylul 2026: kisi+donem bazli kasa)
KASA_KENDI_YONET = (
    "kasa.kendi_yonet"  # kendi donemini ac/kapat, gelir/gider ekle, devir/tahsilat talebi
)
KASA_TUM_GORUNTULE = "kasa.tum_goruntule"  # "Kullanici Kasalari" - baskalarinin kasasini gorme
KASA_KATEGORI_YONET = "kasa.kategori_yonet"  # gelir/gider kategorisi CRUD

# Abonelik (Oasis+obus sentezi, 16 Eylul 2026: duzenli yolcu/indirim programi)
ABONE_YONET = "abone.yonet"  # olustur, guncelle, durumunu degistir
ABONE_GORUNTULE = "abone.goruntule"

# Kara Liste (Oasis sentezi, 16 Eylul 2026: riskli kimlik engelleme)
KARA_LISTE_YONET = "kara_liste.yonet"  # kayit ekle/pasife al
KARA_LISTE_GORUNTULE = "kara_liste.goruntule"  # kayitlari ve denemeleri gorme

# Sadakat/Puan programi (Oasis sentezi, 16 Eylul 2026)
SADAKAT_YONET = "sadakat.yonet"  # elle puan ekle/duş
SADAKAT_GORUNTULE = "sadakat.goruntule"  # puan bakiyesi/hareket gecmisi gorme

# Subeler (Oasis sentezi, 16 Eylul 2026: hiyerarsi + satis modu)
SUBE_YONET = "sube.yonet"
SUBE_GORUNTULE = "sube.goruntule"

# Duyurular (Oasis sentezi, 16 Eylul 2026: ic iletisim + okundu teyidi)
DUYURU_YONET = "duyuru.yonet"
DUYURU_GORUNTULE = "duyuru.goruntule"

# Genel Bakis Dashboard (Oasis sentezi, 16 Eylul 2026)
DASHBOARD_GORUNTULE = "dashboard.goruntule"

# Ayarlar merkezi (Oasis sentezi, 16 Eylul 2026: modul bazli tenant config)
AYARLAR_YONET = "ayarlar.yonet"  # herhangi bir ayar modulunu guncelleme - kasitli olarak
# SADECE sahip'e verildi (seed.py) - Mali Bilgiler/Odeme/Komisyon gibi mali sonucu
# olan modulleri de kapsadigi icin, digerleri gibi operasyon/muhasebe'ye
# dagitilmadi (bkz. app/routers/ayarlar.py modul docstring'i).
AYARLAR_GORUNTULE = "ayarlar.goruntule"  # mevcut ayarlari gorme (duzenleme degil)

# Yonetim
YETKI_GRUBU_YONET = "yetki_grubu.yonet"  # Yetki Gruplari CRUD + kullaniciya atama

TUM_YETKILER = [
    MUSTERI_OLUSTUR,
    MUSTERI_GUNCELLE,
    MUSTERI_GORUNTULE,
    BILET_SAT,
    BILET_IPTAL_ET,
    BILET_GORUNTULE,
    SEFER_YONET,
    SEFER_GORUNTULE,
    HAT_YONET,
    GELIR_GIDER_KAYDET,
    GELIR_GIDER_GORUNTULE,
    KARGO_YONET,
    KARGO_GORUNTULE,
    RAPOR_GORUNTULE,
    UETDS_YONET,
    EFATURA_YONET,
    KASA_KENDI_YONET,
    KASA_TUM_GORUNTULE,
    KASA_KATEGORI_YONET,
    REZERVASYON_YONET,
    YETKI_GRUBU_YONET,
    SUBE_YONET,
    SUBE_GORUNTULE,
    DUYURU_YONET,
    DUYURU_GORUNTULE,
    DASHBOARD_GORUNTULE,
    ABONE_YONET,
    ABONE_GORUNTULE,
    KARA_LISTE_YONET,
    KARA_LISTE_GORUNTULE,
    SADAKAT_YONET,
    SADAKAT_GORUNTULE,
    AYARLAR_YONET,
    AYARLAR_GORUNTULE,
]
