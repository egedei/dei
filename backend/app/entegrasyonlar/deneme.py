"""SADECE gelistirme/testte kayitli sahte platform: gercek bir dis servise baglanmaz. Entegrasyon
ekranlarini ve akisini (kaydet, test et, ac/kapa) gercek bir platform anlasmasi olmadan denemek
icindir; canlida (APP_ENV=canli) KAYITLI DEGILDIR."""

from app.entegrasyonlar.temel import AlanTanimi, PlatformAdaptoru

GECERLI_ANAHTAR = "gecerli-anahtar"


class DenemePlatformu(PlatformAdaptoru):
    anahtar = "deneme"
    ad = "Deneme Platformu (sahte)"
    aciklama = "Gelistirme/test icin: api_anahtari 'gecerli-anahtar' ise baglanti basarili sayilir."
    alanlar = (
        AlanTanimi(anahtar="firma_kodu", etiket="Firma kodu", ipucu="Herhangi bir metin"),
        AlanTanimi(anahtar="api_anahtari", etiket="API anahtari", gizli=True),
    )

    async def baglanti_testi(self, ayarlar: dict[str, str]) -> tuple[bool, str]:
        if ayarlar.get("api_anahtari") == GECERLI_ANAHTAR:
            return True, "Baglanti basarili (sahte platform)."
        return False, "API anahtari gecersiz (sahte platform)."
