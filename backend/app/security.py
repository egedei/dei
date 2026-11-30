from datetime import UTC, datetime, timedelta

import bcrypt
import jwt

from app.config import jwt_anahtari_al

# Gelistirmede gecici anahtar; canlida (APP_ENV=canli) guclu JWT_SECRET_KEY ZORUNLU
# (bkz. app/config.py - eksik/zayifsa uygulama acilmaz).
SECRET_KEY = jwt_anahtari_al()
ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = 60 * 8  # 8 saat


def sifre_hashle(sifre: str) -> str:
    """Duz metin sifreyi bcrypt ile hashler - veritabaninda hic bir zaman duz sifre tutulmaz."""
    return bcrypt.hashpw(sifre.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")


def sifre_dogrula(sifre: str, hashlenmis: str) -> bool:
    """Girilen sifreyi, veritabanindaki hash ile karsilastirir. bcrypt 72 bayttan uzun girdiyi
    kabul etmez (ValueError) - sifre politikasi zaten bunu engelliyor, dolayisiyla boyle bir
    girdi dogru sifre olamaz: 500 hatasi yerine sessizce False doner."""
    ham = sifre.encode("utf-8")
    if len(ham) > 72:
        return False
    try:
        return bcrypt.checkpw(ham, hashlenmis.encode("utf-8"))
    except ValueError:
        return False


# Giriste kullanici bulunamazsa da bcrypt calistirilir (zamanlama farki "bu e-posta kayitli mi"
# bilgisini sizdirmasin). Sabit, gecerli bir bcrypt hash'i; hicbir sifreyle eslesmez.
_SAHTE_HASH = bcrypt.hashpw(b"zamanlama-korumasi-sahte-sifre", bcrypt.gensalt()).decode("utf-8")


def sahte_sifre_dogrula(sifre: str) -> None:
    """Gercek bir hash'e karsi bcrypt calistirip sonucu atar (bkz. _SAHTE_HASH)."""
    sifre_dogrula(sifre, _SAHTE_HASH)


def token_olustur(user_id: int, tenant_id: int, rol: str, token_surumu: int = 0) -> str:
    """Basarili girişten sonra verilen JWT (JSON Web Token) - kullanicinin kimligini
    ve rolunu tasir, sunucu her istekte bunu cozerek kullaniciyi tekrar dogrular."""
    simdi = datetime.now(UTC)
    payload = {
        "sub": str(user_id),
        "tenant_id": tenant_id,
        "rol": rol,
        "sv": token_surumu,
        "iat": simdi,
        "exp": simdi + timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES),
    }
    return jwt.encode(payload, SECRET_KEY, algorithm=ALGORITHM)


IKI_ADIM_TOKEN_DAKIKA = 5


def iki_adim_token_olustur(user_id: int) -> str:
    """Sifre dogrulandi ama 2FA kodu henuz girilmedi: SADECE /auth/giris-ikinci-adim'da gecerli,
    kisa omurlu token. 'amac' claim'i oldugu icin normal oturum olarak ASLA kabul edilmez
    (bkz. deps.get_current_user ve canli_yayin._dogrula)."""
    simdi = datetime.now(UTC)
    payload = {
        "sub": str(user_id),
        "amac": "2fa",
        "iat": simdi,
        "exp": simdi + timedelta(minutes=IKI_ADIM_TOKEN_DAKIKA),
    }
    return jwt.encode(payload, SECRET_KEY, algorithm=ALGORITHM)


def token_coz(token: str) -> dict:
    return jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
