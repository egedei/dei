import asyncio
import contextlib
import json

import jwt
from fastapi import APIRouter, WebSocket, WebSocketDisconnect

from app.canli_yayin import _kanal_adi
from app.config import OTURUM_CEREZI, cors_kaynaklari_al
from app.db import AsyncSessionLocal
from app.kilit import redis_client
from app.models import Sefer, Tenant, User
from app.security import token_coz

# Faz 1 - Hafta 11: gise/operasyon ekranlari bir sefer secince bu WebSocket'e
# baglanir. Bir koltugun durumu degisince (kilitle/kilit-ac/bilet-kes uclarindan
# guncelleme_yayinla cagrilinca) tum bagli ekranlara ANINDA bildirim gider - ekran
# sadece o koltugu yerinde gunceller, tum haritayi yeniden cekmesi gerekmez.
#
# 6 Ekim 2026 (altyapi/guvenlik turu): eskiden burada kimlik dogrulama YOKTU.
# Artik baglanti kurulunca istemci ILK mesaj olarak JWT'sini gonderir (tarayici
# WebSocket'i header gonderemez; token'i URL'ye koymak ise sunucu/proxy loglarina
# sizar - bu yuzden ilk-mesaj yontemi). Sunucu 5 saniye icinde gecerli token
# gelmezse 4401, kullanici o sefere ait firmaya bagli degilse 4403 ile kapatir.
# Dogrulama gecince eskisi gibi "baglandi" mesaji gonderilir.
DOGRULAMA_ZAMAN_ASIMI_SANIYE = 5
_IZINLI_KAYNAKLAR = cors_kaynaklari_al()
router = APIRouter()


async def _dogrula(websocket: WebSocket, sefer_id: int) -> bool:
    # Tarayici: oturum cerezi el sikismada otomatik gelir. Cerezle gelen baglantida Origin MUTLAKA
    # izinli adreslerden biri olmali (baska bir sitenin sayfasi cerezimizle WebSocket acamasin).
    # Tarayici disi istemciler (API/test) cerez yerine ilk mesajda token gonderir.
    token = websocket.cookies.get(OTURUM_CEREZI)
    if token:
        origin = websocket.headers.get("origin")
        if origin is not None and origin.rstrip("/") not in _IZINLI_KAYNAKLAR:
            await websocket.close(code=4403)
            return False
    try:
        if not token:
            token = await asyncio.wait_for(
                websocket.receive_text(), timeout=DOGRULAMA_ZAMAN_ASIMI_SANIYE
            )
        payload = token_coz(token)
        kullanici_id = int(payload["sub"])
    except WebSocketDisconnect:
        return False
    except (TimeoutError, jwt.PyJWTError, KeyError, TypeError, ValueError):
        await websocket.close(code=4401)
        return False

    async with AsyncSessionLocal() as db:
        kullanici = await db.get(User, kullanici_id)
        sefer = await db.get(Sefer, sefer_id)
        tenant = await db.get(Tenant, kullanici.tenant_id) if kullanici is not None else None
    if payload.get("amac") or (
        kullanici is not None and payload.get("sv", 0) != kullanici.token_surumu
    ):
        await websocket.close(code=4401)
        return False
    if (
        kullanici is None
        or not kullanici.aktif_mi
        or tenant is None
        or not tenant.aktif_mi
        or sefer is None
        or sefer.tenant_id != kullanici.tenant_id
    ):
        await websocket.close(code=4403)
        return False
    return True


@router.websocket("/ws/seferler/{sefer_id}/koltuklar")
async def koltuk_canli_yayin(websocket: WebSocket, sefer_id: int):
    await websocket.accept()
    if not await _dogrula(websocket, sefer_id):
        return
    pubsub = redis_client.pubsub()
    await pubsub.subscribe(_kanal_adi(sefer_id))

    # Abonelik Redis tarafinda GERCEKTEN aktif olmadan istemciye "hazirim" demis
    # olmuyoruz - subscribe() zaten Redis'ten onay gelene kadar bekliyor (redis-py
    # bunu garanti ediyor), ama bu WebSocket'i acan taraf (test ya da ekran) bu
    # onayi gormeden bir islem tetiklerse (orn. koltuk kilitle) ve o islemin
    # yayini TAM bu abonelikten once/sonra yarisiyorsa mesaj kaybolabilir. Bu
    # kucuk "baglandi" mesaji, alici tarafin subscribe'in tamamlandigindan emin
    # olup sonra islem tetiklemesini saglıyor (bkz. tests/test_canli_yayin.py).
    await websocket.send_text(json.dumps({"koltuk_no": None, "durum": "baglandi"}))

    async def redis_den_gonder():
        async for mesaj in pubsub.listen():
            if mesaj["type"] == "message":
                await websocket.send_text(mesaj["data"])

    gonderen_gorev = asyncio.create_task(redis_den_gonder())

    try:
        # Istemciden bir veri beklemiyoruz - burada dogrudan bekleyerek baglanti
        # kapaninca (WebSocketDisconnect) hemen haberimiz oluyor. Bunu ayri bir
        # "dinleyici" task'i acip asyncio.wait ile yaristirmak yerine DOGRUDAN
        # burada yapiyoruz cunku ikincisi, test istemcisinin baglantiyi kapatma
        # sirasiyla (once disconnect mesaji gonderilip HEMEN ardindan bu task'in
        # da disaridan iptal edilmesi) yarisa girip sahte CancelledError'lara yol
        # aciyordu.
        while True:
            await websocket.receive_text()
    except WebSocketDisconnect:
        pass
    finally:
        gonderen_gorev.cancel()
        with contextlib.suppress(asyncio.CancelledError):
            await gonderen_gorev
        await pubsub.unsubscribe(_kanal_adi(sefer_id))
        await pubsub.aclose()
