"""6 Ekim 2026 (altyapi/guvenlik turu): uygulamanin ortam bazli ayarlari TEK yerde.

APP_ENV degeri:
  - "gelistirme" (varsayilan): Ege'nin kendi bilgisayari. Guvenli olmayan
    varsayilanlara (gecici JWT anahtari, localhost CORS) izin verir.
  - "test": pytest. Gelistirmeyle ayni gevsek kurallar.
  - "canli": sunucu. JWT anahtari ZORUNLU ve guclu olmali, /docs kapali,
    CORS sadece CORS_ORIGINS'te yazan adresler. Eksik/zayif ayar varsa
    uygulama HIC ACILMAZ (yanlis ayarla sessizce calismasindan iyidir).
"""

import base64
import hashlib
import os

ORTAM = os.environ.get("APP_ENV", "gelistirme").strip().lower()
CANLI_MI = ORTAM == "canli"

_VARSAYILAN_JWT_ANAHTARI = "gelistirme-ortami-icin-gecici-anahtar-degistir"


def jwt_anahtari_al() -> str:
    """JWT_SECRET_KEY (tercih edilen) ya da SECRET_KEY (eski .env.example adi) okunur.
    Eskiden kod sadece JWT_SECRET_KEY'i okuyup compose SECRET_KEY verdigi icin
    sunucuda herkesce bilinen varsayilan anahtar sessizce kullaniliyordu."""
    anahtar = os.environ.get("JWT_SECRET_KEY") or os.environ.get("SECRET_KEY")
    if CANLI_MI:
        if not anahtar or anahtar == _VARSAYILAN_JWT_ANAHTARI:
            raise RuntimeError(
                "APP_ENV=canli iken JWT_SECRET_KEY zorunlu (bos veya varsayilan olamaz)."
            )
        if len(anahtar) < 32:
            raise RuntimeError("JWT_SECRET_KEY en az 32 karakter olmali.")
        return anahtar
    return anahtar or _VARSAYILAN_JWT_ANAHTARI


def cors_kaynaklari_al() -> list[str]:
    ham = os.environ.get("CORS_ORIGINS", "")
    liste = [k.strip().rstrip("/") for k in ham.split(",") if k.strip()]
    if liste:
        return liste
    if CANLI_MI:
        raise RuntimeError("APP_ENV=canli iken CORS_ORIGINS zorunlu (orn: https://erp.firma.com).")
    return ["http://localhost:5173", "http://127.0.0.1:5173"]


def ayar_sifreleme_anahtarlari_al() -> list[str]:
    """AYAR_SIFRELEME_ANAHTARI: Ayarlar modullerindeki gizli degerleri (API anahtari, sifre...)
    veritabaninda sifrelemek icin Fernet anahtari. Virgulle ayrilmis birden fazla anahtar
    verilebilir: ILK anahtar yeni sifrelemede kullanilir, hepsi eski degerleri cozmek icin
    denenir (anahtar degistirme/rotasyon bu sayede veri kaybetmeden yapilir).
    Canli ortamda ZORUNLU - anahtar kaybolursa sifrelenmis degerler geri getirilemez."""
    ham = os.environ.get("AYAR_SIFRELEME_ANAHTARI", "")
    liste = [k.strip() for k in ham.split(",") if k.strip()]
    if liste:
        return liste
    if CANLI_MI:
        raise RuntimeError(
            "APP_ENV=canli iken AYAR_SIFRELEME_ANAHTARI zorunlu "
            "(uretmek icin: openssl rand -base64 32 | tr '+/' '-_')."
        )
    # Gelistirme/test: sabit, herkesce bilinen anahtar - SADECE gercek sir icermeyen ortamlar icin.
    sabit = hashlib.sha256(b"gelistirme-ortami-ayar-sifreleme").digest()
    return [base64.urlsafe_b64encode(sabit).decode()]


# 6 Ekim 2026: oturum JWT'si artik tarayicida JS'in OKUYAMAYACAGI bir httpOnly cerezde tutulur
# (XSS ile calinamaz). Cerez ile gelen state-degistiren isteklerde (POST/PUT/PATCH/DELETE)
# ek olarak CSRF_BASLIGI istenir: baska bir sitenin formu/istegi bu basligi ekleyemez.
OTURUM_CEREZI = "oturum"
CSRF_BASLIGI = "x-istemci"
CSRF_DEGERI = "web"
