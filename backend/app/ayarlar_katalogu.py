"""16 Eylul 2026 (Oasis sentezi): Ayarlar merkezi - roadmap'teki son backend
adimi (8. adim). Oasis'te goruldu: her tenant'in kendi is kurallarini
(mali bilgiler, satis kurallari, komisyon oranlari, vb.) tek bir modul
"kayit defteri" uzerinden yapilandirabildigi bir ekran, artik Rapor
Katalogu/Dashboard'la AYNI felsefeyi izliyor - yeni bir ayar modulu eklemek
kod yazmak degil, bu listeye bir giris eklemek.

KASITLI KAPSAM KARARI: bu round'da GERCEK is kurallarinin hepsi (9 modulun
her birinin ic alan semasi) tasarlanmadi - bu, Ege'yle her modulun gercek
alanlari netlesmeden yapilirsa tahmin/uydurmaya donusur (ayni "WSDL
dogrulamadan kod yazma" hatasindan kacinma prensibi, bkz. proje geneli).
Bunun yerine GENEL AMACLI bir alt yapi kuruldu: her modul icin serbest
bicimli bir JSON ayar blobu (TenantAyarModulu.ayar_json) + "bu modul
yapilandirildi mi" onboarding gostergesi (roadmap dokumanindaki
TenantAyarModulu veri modeli girisiyle birebir ayni). PUAN_BASINA_TUTAR
(app/sadakat_entegrasyon.py) bu alt yapiyi kullanan ilk GERCEK entegrasyon
ornegi - digerleri (SON_DAKIKA_ESIK_SAAT, DASHBOARD_PENCERE_GUN, vb.) ayni
desenle ileride birer birer buraya tasinabilir, simdilik oldukları
yerde "gecici sabit" olarak kaldilar."""

from dataclasses import dataclass


@dataclass(frozen=True)
class AyarModuluKatalogGirisi:
    anahtar: str
    ad: str
    aciklama: str


AYAR_MODULU_KATALOGU: list[AyarModuluKatalogGirisi] = [
    AyarModuluKatalogGirisi(
        anahtar="mali_bilgiler",
        ad="Mali Bilgiler",
        aciklama="Vergi no/dairesi, adres gibi resmi firma bilgileri (Not: bu alanlar su an dogrudan Tenant tablosunda tutuluyor - bu modul ileride bir duzenleme arayuzu olarak ayni veriye baglanabilir).",
    ),
    AyarModuluKatalogGirisi(
        anahtar="satis_rezervasyon",
        ad="Satış ve Rezervasyon",
        aciklama="Rezervasyon varsayılan süresi, iptal kuralları gibi satış akışı ayarları.",
    ),
    AyarModuluKatalogGirisi(
        anahtar="musteri_kategorileri",
        ad="Müşteri Kategorileri",
        aciklama="Müşteri/abone segmentasyon kategorileri.",
    ),
    AyarModuluKatalogGirisi(
        anahtar="terminal_satis_kurallari",
        ad="Terminal Satış Kuralları",
        aciklama="Gişe satış saatleri, koltuk blokaj kuralları gibi terminal-bazlı kısıtlar.",
    ),
    AyarModuluKatalogGirisi(
        anahtar="sadakat_abonelik",
        ad="Sadakat ve Abonelik",
        aciklama="Puan kazanım oranı (örn. puan_basina_tutar) gibi sadakat programı parametreleri - şu an gerçek entegrasyonu olan tek modül (bkz. app/sadakat_entegrasyon.py).",
    ),
    AyarModuluKatalogGirisi(
        anahtar="odeme_pos",
        ad="Ödeme ve POS",
        aciklama="Kabul edilen ödeme yöntemleri, POS entegrasyon ayarları.",
    ),
    AyarModuluKatalogGirisi(
        anahtar="komisyon_ayarlari",
        ad="Komisyon Ayarları",
        aciklama="Acente/bayi komisyon oranları.",
    ),
    AyarModuluKatalogGirisi(
        anahtar="para_birimi",
        ad="Para Birimi",
        aciklama="Varsayılan para birimi ve gösterim biçimi.",
    ),
    AyarModuluKatalogGirisi(
        anahtar="bildirim_ayarlari",
        ad="Bildirim Ayarları",
        aciklama="E-posta/SMS bildirim tercihleri.",
    ),
]

AYAR_MODULU_ANAHTARLARI = {g.anahtar for g in AYAR_MODULU_KATALOGU}
