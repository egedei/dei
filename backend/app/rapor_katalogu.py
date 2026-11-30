"""16 Eylul 2026 (Oasis sentezi): Rapor Kataloğu - Oasis'teki "genel amacli,
yeniden kullanilabilir" rapor listesi ekraninin backend karsiligi.

Amac: yeni bir rapor eklemek "kod yazmak" degil "bu kayit defterine bir
giris eklemek" olmali. GET /raporlar/katalog gercek rapor endpoint'lerinin
SONUCUNU degil, sadece METADATA'sini (anahtar/ad/aciklama/kategori/kapsam)
doner - frontend bu listeden arama/kategori-sekmeli bir kart grid'i cizer,
her karta tiklaninca ilgili GERCEK rapor endpoint'ine (orn.
/raporlar/ileri-tarihli-satislar) gider.

KASITLI KAPSAM KARARI: 'kapsam' alani su an icin HER ZAMAN "firma" - Sefer/
Bilet/Kasa henuz Sube'ye baglanmadi (bkz. app/models/sube.py modul
docstring'indeki ayni kapsam karari). Sefer'e sube_id eklendiginde bu alan
gercek bir "sadece bu subenin verisi" filtrelemesi kazanacak."""

from dataclasses import dataclass


@dataclass(frozen=True)
class RaporKatalogGirisi:
    anahtar: str
    ad: str
    aciklama: str
    kategori: str
    kapsam: str  # "firma" | "sube" - bkz. modul docstring'i


RAPOR_KATALOGU: list[RaporKatalogGirisi] = [
    RaporKatalogGirisi(
        anahtar="sefer-ozeti",
        ad="Sefer Özeti",
        aciklama="Her sefer için doluluk oranı ve toplam gelir (GET /raporlar/sefer-ozeti).",
        kategori="Operasyon Raporları",
        kapsam="firma",
    ),
    RaporKatalogGirisi(
        anahtar="ileri-tarihli-satislar",
        ad="İleri Tarihli Satışlar",
        aciklama="Kalkış tarihi henüz gelmemiş seferler için yapılmış aktif satışlar.",
        kategori="Satış Raporları",
        kapsam="firma",
    ),
    RaporKatalogGirisi(
        anahtar="son-dakika-biletleri",
        ad="Son Dakika Biletleri",
        aciklama="Sefer kalkışına kısa süre kala kesilmiş biletler.",
        kategori="Satış Raporları",
        kapsam="firma",
    ),
    RaporKatalogGirisi(
        anahtar="aboneye-satislar",
        ad="Aboneye Satışlar",
        aciklama="Bir Abone kaydıyla ilişkilendirilmiş bilet satışları.",
        kategori="Satış Raporları",
        kapsam="firma",
    ),
    RaporKatalogGirisi(
        anahtar="iadeler",
        ad="İadeler",
        aciklama="İptal edilmiş (iade edilmiş) biletler.",
        kategori="Muhasebe Raporları",
        kapsam="firma",
    ),
]
