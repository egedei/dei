from fastapi import APIRouter, Depends

from app import yetkiler
from app.deps import rol_gerekli, yetki_gerekli
from app.models import User

# Bu router sadece RBAC'in (rol bazli yetkilendirme) gercekten calistigini gostermek
# icin var - her biri farkli bir role/role kombinasyonuna acik, ornek/deneme amacli uc.
router = APIRouter(prefix="/ornek", tags=["RBAC Ornek Uclar"])


@router.get("/sahip-paneli")
async def sahip_paneli(kullanici: User = Depends(rol_gerekli("sahip"))):
    return {"mesaj": f"Hos geldin {kullanici.ad_soyad}, sadece sirket sahibi burayi gorebilir"}


@router.get("/muhasebe-raporu")
async def muhasebe_raporu(kullanici: User = Depends(rol_gerekli("sahip", "muhasebe"))):
    return {"mesaj": f"Hos geldin {kullanici.ad_soyad}, muhasebe raporuna erisimin var"}


@router.get("/gise-ekrani")
async def gise_ekrani(kullanici: User = Depends(rol_gerekli("sahip", "gise"))):
    return {"mesaj": f"Hos geldin {kullanici.ad_soyad}, gise ekranina erisimin var"}


@router.get("/yetki-gerekli-ornek")
async def yetki_gerekli_ornek(kullanici: User = Depends(yetki_gerekli(yetkiler.RAPOR_GORUNTULE))):
    """15 Eylul 2026 (Oasis sentezi): yetki_gerekli()'nin (atomik/ince taneli RBAC)
    calistigini gostermek icin - rapor.goruntule yetkisi olan herhangi bir yetki
    grubuna atanmis kullanici buraya erisebilir, rol_gerekli()'den bagimsiz olarak."""
    return {"mesaj": f"Hos geldin {kullanici.ad_soyad}, rapor.goruntule yetkin var"}
