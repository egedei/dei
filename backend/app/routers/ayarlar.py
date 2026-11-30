"""16 Eylul 2026 (Oasis sentezi): Ayarlar merkezi - roadmap'teki 8. (ve bu
round'un SON) backend adimi. app/ayarlar_katalogu.py'deki modul docstring'i
kapsam kararini aciklar - burada sadece uc katmani var.

Yetki modeli KASITLI olarak asimetrik: AYARLAR_GORUNTULE sahip+operasyon+
muhasebe'ye verildi (Dashboard/Rapor Katalogu ile ayni "yonetim rolleri
gorebilir" niyeti), ama AYARLAR_YONET SADECE sahip'e (seed.py'de
distribute edilmedi, sadece TUM_YETKILER uzerinden sahip'te var) - cunku
API modul-agnostik (yetki_gerekli(AYARLAR_YONET) sahibi HERHANGI bir
moduld duzenleyebilir) ve modullerden bazilari (Mali Bilgiler, Odeme ve
POS, Komisyon Ayarlari) doğrudan mali sonucu olan ayarlar - per-modul
ince taneli yetkilendirme (orn. muhasebe sadece Mali Bilgiler'i duzenlesin)
bu round'un kapsami disinda birakildi, roadmap'te de belirtilmedi."""

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app import yetkiler
from app.ayar_gizlilik import gizlileri_sifrele, maskele, maskeli_degerleri_koru
from app.ayarlar_katalogu import AYAR_MODULU_ANAHTARLARI, AYAR_MODULU_KATALOGU
from app.db import get_db
from app.deps import yetki_gerekli
from app.models import TenantAyarModulu, User
from app.schemas import AyarKatalogGirisiYaniti, AyarModuluGuncelle, AyarModuluYaniti

router = APIRouter(prefix="/ayarlar", tags=["Ayarlar Merkezi"])


async def _modul_satirini_bul(
    db: AsyncSession, tenant_id: int, modul_anahtari: str
) -> TenantAyarModulu | None:
    sonuc = await db.execute(
        select(TenantAyarModulu).where(
            TenantAyarModulu.tenant_id == tenant_id,
            TenantAyarModulu.modul_anahtari == modul_anahtari,
        )
    )
    return sonuc.scalar_one_or_none()


def _anahtari_dogrula(modul_anahtari: str) -> None:
    if modul_anahtari not in AYAR_MODULU_ANAHTARLARI:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Bilinmeyen ayar modulu: {modul_anahtari}",
        )


@router.get("/katalog", response_model=list[AyarKatalogGirisiYaniti])
async def ayar_katalogunu_getir(
    kullanici: User = Depends(yetki_gerekli(yetkiler.AYARLAR_GORUNTULE)),
    db: AsyncSession = Depends(get_db),
):
    """Her modulun yapilandirilma DURUMUNU doner (icerigini degil) - Ayarlar
    ekraninin 'X modul yapilandirilmamis' onboarding gostergesinin veri
    kaynagi (roadmap dokumaninda tarif edilen)."""
    sonuc = await db.execute(
        select(TenantAyarModulu).where(TenantAyarModulu.tenant_id == kullanici.tenant_id)
    )
    satirlar = {satir.modul_anahtari: satir for satir in sonuc.scalars().all()}

    return [
        AyarKatalogGirisiYaniti(
            anahtar=giris.anahtar,
            ad=giris.ad,
            aciklama=giris.aciklama,
            yapilandirildi_mi=(
                satirlar[giris.anahtar].yapilandirildi_mi if giris.anahtar in satirlar else False
            ),
            guncelleme_tarihi=(
                satirlar[giris.anahtar].guncelleme_tarihi if giris.anahtar in satirlar else None
            ),
        )
        for giris in AYAR_MODULU_KATALOGU
    ]


@router.get("/{modul_anahtari}", response_model=AyarModuluYaniti)
async def ayar_modulunu_getir(
    modul_anahtari: str,
    kullanici: User = Depends(yetki_gerekli(yetkiler.AYARLAR_GORUNTULE)),
    db: AsyncSession = Depends(get_db),
):
    _anahtari_dogrula(modul_anahtari)
    satir = await _modul_satirini_bul(db, kullanici.tenant_id, modul_anahtari)
    if satir is None:
        # Henuz hic yapilandirilmamis - bos/varsayilan durumu don, 404 verme
        # (frontend'in "yapilandirilmamis" ile "hata" ayrimini yapmasi kolaylasir).
        return AyarModuluYaniti(
            modul_anahtari=modul_anahtari,
            yapilandirildi_mi=False,
            ayar_json={},
            guncelleme_tarihi=None,
        )
    return AyarModuluYaniti(
        modul_anahtari=satir.modul_anahtari,
        yapilandirildi_mi=satir.yapilandirildi_mi,
        ayar_json=maskele(satir.ayar_json),
        guncelleme_tarihi=satir.guncelleme_tarihi,
    )


@router.put("/{modul_anahtari}", response_model=AyarModuluYaniti)
async def ayar_modulunu_guncelle(
    modul_anahtari: str,
    veri: AyarModuluGuncelle,
    kullanici: User = Depends(yetki_gerekli(yetkiler.AYARLAR_YONET)),
    db: AsyncSession = Depends(get_db),
):
    """Upsert - modul ilk kez yapilandiriliyorsa satir olusturulur, aksi
    halde ayar_json'un TAMAMI uzerine yazilir (kismi guncelleme degil -
    frontend'in tum modul formunu gonderdigi varsayiliyor, PATCH degil
    PUT semantigi bu yuzden secildi)."""
    _anahtari_dogrula(modul_anahtari)
    satir = await _modul_satirini_bul(db, kullanici.tenant_id, modul_anahtari)
    if satir is None:
        satir = TenantAyarModulu(
            tenant_id=kullanici.tenant_id,
            modul_anahtari=modul_anahtari,
            ayar_json=gizlileri_sifrele(veri.ayar_json),
            yapilandirildi_mi=True,
        )
        db.add(satir)
    else:
        satir.ayar_json = gizlileri_sifrele(maskeli_degerleri_koru(veri.ayar_json, satir.ayar_json))
        satir.yapilandirildi_mi = True
    await db.commit()
    await db.refresh(satir)
    return AyarModuluYaniti(
        modul_anahtari=satir.modul_anahtari,
        yapilandirildi_mi=satir.yapilandirildi_mi,
        ayar_json=maskele(satir.ayar_json),
        guncelleme_tarihi=satir.guncelleme_tarihi,
    )
