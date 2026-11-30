"""8 Ekim 2026: online satis platformu (obilet, Turna vb.) adaptorlerinin ortak sozlesmesi.

Her platformun kendi API'si/kurallari farkli oldugu icin platforma OZEL kod tek bir adaptor
sinifinda toplanir; firmaya ozel bilgiler (anahtar, firma kodu) veritabaninda durur. Yeni
platform eklemek = (1) platformun teknik dokumanina gore bir PlatformAdaptoru alt sinifi yazmak,
(2) app/entegrasyonlar/__init__.py icinde kaydetmek. Firma ayarlari ekrani, sifreli saklama,
baglanti testi, acma/kapama ve olay gunlugu adaptor yazilir yazilmaz KENDILIGINDEN calisir.

Adaptor kurallari: ag cagrilarinda mutlaka zaman asimi kullan; log/mesajlara API anahtari ya da
yolcu verisi YAZMA; ayarlar sozlugundeki gizli degerler cagiran tarafindan zaten cozulmus gelir.
"""

from dataclasses import dataclass


@dataclass(frozen=True)
class AlanTanimi:
    anahtar: str
    etiket: str
    gizli: bool = False
    zorunlu: bool = True
    ipucu: str = ""


class PlatformAdaptoru:
    anahtar: str = ""
    ad: str = ""
    aciklama: str = ""
    alanlar: tuple[AlanTanimi, ...] = ()

    async def baglanti_testi(self, ayarlar: dict[str, str]) -> tuple[bool, str]:
        """Verilen ayarlarla platforma baglanilabiliyor mu? (basarili_mi, kisa_mesaj) doner.
        Mesaj kullaniciya gosterilir ve gunluge yazilir: gizli deger icermemeli."""
        raise NotImplementedError
