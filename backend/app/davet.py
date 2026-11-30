"""8 Ekim 2026 (platform yonetimi): davet baglantisi tokenlari. Ham token yalnizca olusturuldugu
anda platform yoneticisine gosterilir; veritabaninda sunucu anahtariyla HMAC ozeti saklanir."""

import hashlib
import hmac
import secrets

from app.config import jwt_anahtari_al

DAVET_GECERLILIK_GUN = 7


def token_uret() -> str:
    return secrets.token_urlsafe(32)


def token_ozeti(token: str) -> str:
    return hmac.new(
        jwt_anahtari_al().encode(), b"davet:" + token.strip().encode(), hashlib.sha256
    ).hexdigest()
