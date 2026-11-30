"""6 Ekim 2026 (altyapi/guvenlik turu): kullanici 2FA - TOTP (RFC 6238, Authenticator
uygulamalari: Google Authenticator, Microsoft Authenticator, 1Password, Apple Sifreler...).

Disaridan paket kullanmiyoruz: TOTP sadece HMAC-SHA1 + zaman, standart kutuphane yeter
(tests/test_iki_adim.py RFC 6238'in resmi test vektorleriyle dogrular). QR kod icin
`segno` (saf Python) sadece kurulum ekraninda kullanilir.

Guvenlik kararlari:
  - Gizli anahtar veritabaninda Fernet ile sifreli (bkz. ayar_gizlilik.metni_sifrele).
  - Kod 30 saniyelik adimlar halinde uretilir; saat sapmasi icin +/-1 adim kabul edilir.
  - Ayni kod IKI KEZ kullanilamaz: dogrulanan adim kullanicida saklanir, ayni ya da
    daha eski adimdaki kodlar reddedilir (omuz ustunden bakip tekrar deneme/replay).
  - Kurtarma kodlari (telefon kaybi icin) duz metin saklanmaz; sunucu anahtariyla
    HMAC-SHA256'lanmis haliyle tutulur ve her biri tek kullanimliktir.
"""

import base64
import hashlib
import hmac
import secrets
import struct
import time
from urllib.parse import quote

from app.config import jwt_anahtari_al

ADIM_SANIYE = 30
HANE = 6
TOLERANS_ADIM = 1  # +/- 1 adim (yaklasik 30 sn saat sapmasi)
KURTARMA_KODU_SAYISI = 10
_KURTARMA_ALFABE = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"  # karisan 0/O, 1/I yok


def simdi() -> float:
    """Testlerin zamani kontrol edebilmesi icin ayri fonksiyon."""
    return time.time()


def gizli_uret() -> str:
    """160 bit rastgele, Base32 (Authenticator uygulamalarinin bekledigi bicim)."""
    return base64.b32encode(secrets.token_bytes(20)).decode()


def _hotp(gizli_b32: str, sayac: int) -> str:
    anahtar = base64.b32decode(gizli_b32.upper())
    ozet = hmac.new(anahtar, struct.pack(">Q", sayac), hashlib.sha1).digest()
    ofset = ozet[-1] & 0x0F
    deger = struct.unpack(">I", ozet[ofset : ofset + 4])[0] & 0x7FFFFFFF
    return str(deger % 10**HANE).zfill(HANE)


def adim_no(zaman: float | None = None) -> int:
    return int((simdi() if zaman is None else zaman) // ADIM_SANIYE)


def kod_uret(gizli_b32: str, zaman: float | None = None) -> str:
    return _hotp(gizli_b32, adim_no(zaman))


def kod_dogrula(gizli_b32: str, kod: str, son_adim: int | None) -> int | None:
    """Kod gecerliyse eslesen ADIM numarasini, degilse None doner. `son_adim` (en son
    basariyla kullanilan adim) ve daha eskisi reddedilir."""
    kod = (kod or "").strip().replace(" ", "")
    if len(kod) != HANE or not kod.isdigit():
        return None
    simdiki = adim_no()
    for adim in range(simdiki - TOLERANS_ADIM, simdiki + TOLERANS_ADIM + 1):
        if son_adim is not None and adim <= son_adim:
            continue
        if hmac.compare_digest(_hotp(gizli_b32, adim), kod):
            return adim
    return None


def otpauth_uri(gizli_b32: str, email: str, yayinci: str = "Otobus ERP") -> str:
    etiket = quote(f"{yayinci}:{email}", safe="")
    return (
        f"otpauth://totp/{etiket}?secret={gizli_b32}&issuer={quote(yayinci, safe='')}"
        f"&algorithm=SHA1&digits={HANE}&period={ADIM_SANIYE}"
    )


def qr_svg(veri: str) -> str:
    """`veri` icin QR kodu SVG metni olarak doner (segno'nun matrisinden kendimiz ciziyoruz;
    tarayicida <img src="data:image/svg+xml,..."> olarak gosterilir, betik calistirmaz)."""
    import segno

    matris = segno.make(veri, error="m", micro=False).matrix
    sinir = 4
    n = len(matris) + 2 * sinir
    parcalar = []
    for y, satir in enumerate(matris):
        for x, hucre in enumerate(satir):
            if hucre:
                parcalar.append(f"M{x + sinir},{y + sinir}h1v1h-1z")
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {n} {n}" '
        'shape-rendering="crispEdges">'
        f'<rect width="{n}" height="{n}" fill="#fff"/>'
        f'<path d="{"".join(parcalar)}" fill="#000"/></svg>'
    )


def kurtarma_kodlari_uret() -> list[str]:
    """10 adet XXXX-XXXX-XXXX bicimli tek kullanimlik kod (her biri 60 bit)."""
    kodlar = []
    for _ in range(KURTARMA_KODU_SAYISI):
        ham = "".join(secrets.choice(_KURTARMA_ALFABE) for _ in range(12))
        kodlar.append(f"{ham[:4]}-{ham[4:8]}-{ham[8:]}")
    return kodlar


def kurtarma_kodu_normallestir(kod: str) -> str:
    return "".join(c for c in (kod or "").upper() if c.isalnum())


def kurtarma_kodu_ozeti(kod: str) -> str:
    """Veritabaninda saklanacak ozet (sunucu anahtariyla HMAC-SHA256)."""
    return hmac.new(
        jwt_anahtari_al().encode(),
        b"kurtarma:" + kurtarma_kodu_normallestir(kod).encode(),
        hashlib.sha256,
    ).hexdigest()


def kurtarma_kodu_gibi_mi(kod: str) -> bool:
    return len(kurtarma_kodu_normallestir(kod)) == 12
