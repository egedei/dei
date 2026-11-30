from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import CANLI_MI, cors_kaynaklari_al
from app.hiz_siniri import hiz_siniri_middleware
from app.islem_kaydi_middleware import islem_kaydi_middleware
from app.routers import (
    abone,
    auth,
    ayarlar,
    bilet,
    canli_yayin,
    dashboard,
    davet,
    duyuru,
    efatura,
    entegrasyon,
    gelir_gider,
    hatlar,
    islem_kayitlari,
    kara_liste,
    kargo,
    kasa,
    kullanici,
    musteri,
    musteri_analiz,
    operasyon,
    ornek,
    platform,
    raporlar,
    rezervasyon,
    sadakat,
    sube,
    uetds,
    yetki,
)

# Canlida API dokumani (/docs, /redoc, /openapi.json) kapali - saldirgana uc haritasi vermeyelim.
app = FastAPI(
    title="Otobüs ERP API",
    docs_url=None if CANLI_MI else "/docs",
    redoc_url=None if CANLI_MI else "/redoc",
    openapi_url=None if CANLI_MI else "/openapi.json",
)

# Sira ONEMLI: Starlette'ta ilk eklenen en ICTE kalir. Hiz siniri CORS'tan ONCE eklenir ki
# 429 yanitlari da CORS basliklarini alsin (yoksa tarayici gercek hata yerine CORS hatasi gosterir).
app.middleware("http")(hiz_siniri_middleware)

app.add_middleware(
    CORSMiddleware,
    allow_origins=cors_kaynaklari_al(),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.middleware("http")(islem_kaydi_middleware)

app.include_router(auth.router)
app.include_router(davet.router)
app.include_router(platform.router)
if not CANLI_MI:  # RBAC demo uclari sadece gelistirme/testte
    app.include_router(ornek.router)
app.include_router(hatlar.router)
app.include_router(operasyon.router)
app.include_router(bilet.router)
app.include_router(canli_yayin.router)
app.include_router(raporlar.router)
app.include_router(gelir_gider.router)
app.include_router(musteri.router)
app.include_router(musteri_analiz.router)
app.include_router(kargo.router)
app.include_router(uetds.router)
app.include_router(efatura.router)
app.include_router(entegrasyon.router)
app.include_router(yetki.router)
app.include_router(kasa.router)
app.include_router(rezervasyon.router)
app.include_router(abone.router)
app.include_router(kara_liste.router)
app.include_router(sadakat.router)
app.include_router(sube.router)
app.include_router(kullanici.router)
app.include_router(duyuru.router)
app.include_router(dashboard.router)
app.include_router(ayarlar.router)
app.include_router(islem_kayitlari.router)


@app.get("/")
async def kok():
    return {"mesaj": "Otobüs ERP backend çalışıyor"}


@app.get("/saglik")
async def saglik_kontrolu():
    return {"durum": "ok"}
