"""6 Ekim 2026: oturum cerezinin yazilmasi/silinmesi (bkz. app/config.py OTURUM_CEREZI)."""

from fastapi import Response

from app.config import CANLI_MI, OTURUM_CEREZI
from app.security import ACCESS_TOKEN_EXPIRE_MINUTES


def cerezi_ayarla(response: Response, token: str) -> None:
    """httpOnly: JavaScript okuyamaz. secure: canlida sadece HTTPS (gelistirmede http://localhost
    oldugu icin kapali). samesite=lax: baska sitelerden gelen POST/fetch isteklerine cerez eklenmez.
    """
    response.set_cookie(
        key=OTURUM_CEREZI,
        value=token,
        max_age=ACCESS_TOKEN_EXPIRE_MINUTES * 60,
        httponly=True,
        secure=CANLI_MI,
        samesite="lax",
        path="/",
    )


def cerezi_sil(response: Response) -> None:
    response.delete_cookie(
        key=OTURUM_CEREZI, path="/", httponly=True, secure=CANLI_MI, samesite="lax"
    )
