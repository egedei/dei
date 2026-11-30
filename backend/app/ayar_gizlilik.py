"""6 Ekim 2026 (altyapi/guvenlik turu): Ayarlar modullerindeki gizli degerlerin (sifre,
API anahtari, token vb.) tarayiciya hic geri donmemesi. `tenant_ayar_modulleri.ayar_json`
serbest bicimli oldugu icin (Odeme ve POS, Bildirim Ayarlari gibi modullere ileride
gercek entegrasyon bilgileri girilecek) gizlilik ALAN ADINA gore uygulanir:

  - GET/PUT yanitlarinda anahtar adi asagidaki parcalardan birini iceren ve DOLU olan
    degerler "********" olarak doner.
  - PUT'ta istemci o alani "********" olarak geri gonderirse (kullanici degistirmedi),
    veritabanindaki mevcut deger KORUNUR.

Veritabaninda saklama: gizli alanlarin metin degerleri kaydedilirken Fernet (AES-128-CBC +
HMAC) ile sifrelenir ve "enc:v1:" onekiyle saklanir (anahtar: AYAR_SIFRELEME_ANAHTARI, bkz.
app/config.py). Onekli olmayan eski/duz degerler oldugu gibi okunur, bir sonraki kayitta
sifrelenir. Entegrasyon kodu gercek degere ihtiyac duyarsa `gizli_degeri_coz()` kullanmali."""

from cryptography.fernet import Fernet, InvalidToken, MultiFernet

from app.config import ayar_sifreleme_anahtarlari_al

MASKE = "********"
SIFRE_ONEKI = "enc:v1:"
_FERNET = MultiFernet([Fernet(k.encode()) for k in ayar_sifreleme_anahtarlari_al()])
_GIZLI_PARCALAR = ("sifre", "parola", "password", "secret", "token", "api_key", "apikey")


def _gizli_mi(anahtar: str) -> bool:
    k = anahtar.lower()
    return any(p in k for p in _GIZLI_PARCALAR)


def maskele(veri):
    if isinstance(veri, dict):
        return {
            k: (MASKE if _gizli_mi(str(k)) and v not in (None, "") else maskele(v))
            for k, v in veri.items()
        }
    if isinstance(veri, list):
        return [maskele(v) for v in veri]
    return veri


def maskeli_degerleri_koru(yeni, eski):
    """PUT icin: yeni verideki MASKE'li gizli alanlari eski gercek degerle degistirir."""
    if isinstance(yeni, dict):
        eski = eski if isinstance(eski, dict) else {}
        return {
            k: (
                eski.get(k)
                if _gizli_mi(str(k)) and v == MASKE
                else maskeli_degerleri_koru(v, eski.get(k))
            )
            for k, v in yeni.items()
        }
    if isinstance(yeni, list):
        eski = eski if isinstance(eski, list) else []
        return [
            maskeli_degerleri_koru(v, eski[i] if i < len(eski) else None)
            for i, v in enumerate(yeni)
        ]
    return yeni


def metni_sifrele(metin: str) -> str:
    """Tek bir metni (orn. kullanici 2FA anahtari) ayarlardaki gizli degerlerle ayni
    yontemle sifreler; 'enc:v1:' onekli doner, gizli_degeri_coz() ile acilir."""
    return SIFRE_ONEKI + _FERNET.encrypt(metin.encode()).decode()


def gizli_degeri_coz(deger):
    """Veritabaninda saklanan gizli degeri gercek haline cevirir (onekli degilse aynen doner)."""
    if isinstance(deger, str) and deger.startswith(SIFRE_ONEKI):
        try:
            return _FERNET.decrypt(deger[len(SIFRE_ONEKI) :].encode()).decode()
        except InvalidToken as hata:
            raise ValueError(
                "Gizli ayar degeri cozulemedi (AYAR_SIFRELEME_ANAHTARI degismis olabilir)."
            ) from hata
    return deger


def gizlileri_sifrele(veri):
    """Kaydetmeden once: gizli alanlardaki DOLU metin degerleri sifreler (zaten sifreliyse aynen)."""
    if isinstance(veri, dict):
        return {
            k: (
                SIFRE_ONEKI + _FERNET.encrypt(v.encode()).decode()
                if _gizli_mi(str(k)) and isinstance(v, str) and v and not v.startswith(SIFRE_ONEKI)
                else gizlileri_sifrele(v)
            )
            for k, v in veri.items()
        }
    if isinstance(veri, list):
        return [gizlileri_sifrele(v) for v in veri]
    return veri
