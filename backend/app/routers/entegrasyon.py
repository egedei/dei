"""8 Ekim 2026: firmanin kendi online satis platformu baglantilari (obilet, Turna vb.).

Firma sahibi, platformdan aldigi anahtar/kodlari BURADAN girer; gizli alanlar veritabaninda sifreli
saklanir ve tarayiciya hic geri donmez ("********"). Platforma ozel baglanti kodu adaptorlerdedir
(app/entegrasyonlar). Bu ucler `online_kanal` modulu acik olan firmalar icindir (platform
yoneticisi modulu acar, bkz. app/moduller.py). Kural: bir entegrasyon, baglanti testi basarili
olmadan ACILAMAZ; ayarlar degisirse otomatik kapanir ve testin yeniden yapilmasi gerekir."""

import asyncio
from datetime import UTC, datetime

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app import yetkiler
from app.ayar_gizlilik import MASKE, gizli_degeri_coz, metni_sifrele
from app.db import get_db
from app.deps import yetki_gerekli
from app.entegrasyonlar import PLATFORMLAR, PlatformAdaptoru
from app.models import Entegrasyon, EntegrasyonKaydi, User
from app.schemas_entegrasyon import (
    AktifDegistir,
    AlanYaniti,
    BaglantiTestiYaniti,
    EntegrasyonKaydet,
    KayitYaniti,
    KurulumYaniti,
    PlatformYaniti,
)

router = APIRouter(prefix="/entegrasyonlar", tags=["Online Satis Platformlari"])

TEST_ZAMAN_ASIMI_SANIYE = 20
ALAN_AZAMI_UZUNLUK = 500


def adaptoru_getir(platform: str) -> PlatformAdaptoru:
    adaptor = PLATFORMLAR.get(platform)
    if adaptor is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="Bilinmeyen platform")
    return adaptor


def kurulum_yaniti(adaptor: PlatformAdaptoru, kayit: Entegrasyon) -> KurulumYaniti:
    gizliler = {a.anahtar for a in adaptor.alanlar if a.gizli}
    return KurulumYaniti(
        ayarlar={
            anahtar: (MASKE if anahtar in gizliler and deger else deger)
            for anahtar, deger in (kayit.ayarlar or {}).items()
        },
        aktif_mi=kayit.aktif_mi,
        durum=kayit.durum,
        son_deneme_tarihi=kayit.son_deneme_tarihi,
        son_basari_tarihi=kayit.son_basari_tarihi,
        son_hata=kayit.son_hata,
    )


def platform_yaniti(adaptor: PlatformAdaptoru, kayit: Entegrasyon | None) -> PlatformYaniti:
    return PlatformYaniti(
        platform=adaptor.anahtar,
        ad=adaptor.ad,
        aciklama=adaptor.aciklama,
        alanlar=[
            AlanYaniti(
                anahtar=a.anahtar,
                etiket=a.etiket,
                gizli=a.gizli,
                zorunlu=a.zorunlu,
                ipucu=a.ipucu,
            )
            for a in adaptor.alanlar
        ],
        kurulum=kurulum_yaniti(adaptor, kayit) if kayit is not None else None,
    )


async def _kaydi_getir(db: AsyncSession, tenant_id: int, platform: str) -> Entegrasyon | None:
    sonuc = await db.execute(
        select(Entegrasyon).where(
            Entegrasyon.tenant_id == tenant_id, Entegrasyon.platform == platform
        )
    )
    return sonuc.scalar_one_or_none()


def olay_yaz(db: AsyncSession, kayit: Entegrasyon, olay: str, basarili: bool, mesaj: str | None):
    db.add(
        EntegrasyonKaydi(
            tenant_id=kayit.tenant_id,
            entegrasyon_id=kayit.id,
            olay=olay,
            basarili_mi=basarili,
            mesaj=(mesaj or "")[:500] or None,
        )
    )


def cozulmus_ayarlar(adaptor: PlatformAdaptoru, kayit: Entegrasyon) -> dict[str, str]:
    """Adaptore verilecek AYARLAR: gizli alanlar cozulmus. Sadece adaptorun bildigi alanlar."""
    bilinen = {a.anahtar for a in adaptor.alanlar}
    return {
        anahtar: gizli_degeri_coz(deger)
        for anahtar, deger in (kayit.ayarlar or {}).items()
        if anahtar in bilinen
    }


@router.get("", response_model=list[PlatformYaniti])
async def platformlari_listele(
    kullanici: User = Depends(yetki_gerekli(yetkiler.AYARLAR_GORUNTULE)),
    db: AsyncSession = Depends(get_db),
):
    """Baglanabilecek (adaptoru yazilmis) platformlar ve bu firmanin her biri icin kurulum durumu."""
    sonuc = await db.execute(
        select(Entegrasyon).where(Entegrasyon.tenant_id == kullanici.tenant_id)
    )
    mevcut = {k.platform: k for k in sonuc.scalars().all()}
    return [platform_yaniti(a, mevcut.get(anahtar)) for anahtar, a in PLATFORMLAR.items()]


@router.put("/{platform}", response_model=PlatformYaniti)
async def entegrasyonu_kaydet(
    platform: str,
    veri: EntegrasyonKaydet,
    kullanici: User = Depends(yetki_gerekli(yetkiler.AYARLAR_YONET)),
    db: AsyncSession = Depends(get_db),
):
    """Anahtar/kod alanlarini kaydeder. Gizli alan "********" olarak gelirse eski deger korunur.
    Ayarlar degistiyse entegrasyon kapanir ve 'kurulmadi' durumuna doner (yeniden test gerekir)."""
    adaptor = adaptoru_getir(platform)
    tanimlar = {a.anahtar: a for a in adaptor.alanlar}
    bilinmeyen = set(veri.ayarlar) - set(tanimlar)
    if bilinmeyen:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST, detail=f"Bilinmeyen alan: {sorted(bilinmeyen)[0]}"
        )
    for anahtar, deger in veri.ayarlar.items():
        if len(deger) > ALAN_AZAMI_UZUNLUK:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, detail=f"'{anahtar}' alani cok uzun")

    kayit = await _kaydi_getir(db, kullanici.tenant_id, platform)
    eski = dict(kayit.ayarlar or {}) if kayit is not None else {}
    yeni: dict[str, str] = {}
    for anahtar, tanim in tanimlar.items():
        deger = veri.ayarlar.get(anahtar, "").strip()
        if tanim.gizli:
            if deger == MASKE:
                deger = eski.get(anahtar, "")  # degismedi: eski SIFRELI deger korunur
            elif deger:
                deger = metni_sifrele(deger)
        if not deger and tanim.zorunlu:
            raise HTTPException(
                status.HTTP_400_BAD_REQUEST, detail=f"'{tanim.etiket}' alani zorunlu"
            )
        yeni[anahtar] = deger

    if kayit is None:
        kayit = Entegrasyon(tenant_id=kullanici.tenant_id, platform=platform, ayarlar=yeni)
        db.add(kayit)
        await db.flush()
        degisti = True
    else:
        degisti = yeni != eski
        kayit.ayarlar = yeni
    if degisti:
        kayit.aktif_mi = False
        kayit.durum = "kurulmadi"
        kayit.son_hata = None
        olay_yaz(db, kayit, "ayarlar_kaydedildi", True, None)
    await db.commit()
    await db.refresh(kayit)
    return platform_yaniti(adaptor, kayit)


@router.post("/{platform}/baglanti-testi", response_model=BaglantiTestiYaniti)
async def baglanti_testi_yap(
    platform: str,
    kullanici: User = Depends(yetki_gerekli(yetkiler.AYARLAR_YONET)),
    db: AsyncSession = Depends(get_db),
):
    adaptor = adaptoru_getir(platform)
    kayit = await _kaydi_getir(db, kullanici.tenant_id, platform)
    if kayit is None:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, detail="Once ayarlari kaydedin")

    try:
        basarili, mesaj = await asyncio.wait_for(
            adaptor.baglanti_testi(cozulmus_ayarlar(adaptor, kayit)),
            timeout=TEST_ZAMAN_ASIMI_SANIYE,
        )
    except TimeoutError:
        basarili, mesaj = False, "Platform zamaninda cevap vermedi."
    except Exception as hata:  # adaptor hatasi (gizli degerler mesaja SIZMASIN: sadece tur yazilir)
        basarili, mesaj = False, f"Beklenmeyen hata ({type(hata).__name__})."

    simdi = datetime.now(UTC)
    kayit.son_deneme_tarihi = simdi
    if basarili:
        kayit.durum = "baglandi"
        kayit.son_basari_tarihi = simdi
        kayit.son_hata = None
    else:
        kayit.durum = "hata"
        kayit.aktif_mi = False
        kayit.son_hata = mesaj[:500]
    olay_yaz(db, kayit, "baglanti_testi", basarili, mesaj)
    await db.commit()
    return BaglantiTestiYaniti(basarili=basarili, mesaj=mesaj)


@router.patch("/{platform}/aktif", response_model=PlatformYaniti)
async def aktifligi_degistir(
    platform: str,
    veri: AktifDegistir,
    kullanici: User = Depends(yetki_gerekli(yetkiler.AYARLAR_YONET)),
    db: AsyncSession = Depends(get_db),
):
    adaptor = adaptoru_getir(platform)
    kayit = await _kaydi_getir(db, kullanici.tenant_id, platform)
    if kayit is None:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, detail="Once ayarlari kaydedin")
    if veri.aktif and kayit.durum != "baglandi":
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            detail="Acmadan once baglanti testi basarili olmali",
        )
    if kayit.aktif_mi != veri.aktif:
        kayit.aktif_mi = veri.aktif
        olay_yaz(db, kayit, "acildi" if veri.aktif else "kapatildi", True, None)
    await db.commit()
    await db.refresh(kayit)
    return platform_yaniti(adaptor, kayit)


@router.get("/{platform}/kayitlar", response_model=list[KayitYaniti])
async def olay_kayitlarini_listele(
    platform: str,
    kullanici: User = Depends(yetki_gerekli(yetkiler.AYARLAR_GORUNTULE)),
    db: AsyncSession = Depends(get_db),
):
    adaptoru_getir(platform)  # yalnizca platformun varligini dogrular
    kayit = await _kaydi_getir(db, kullanici.tenant_id, platform)
    if kayit is None:
        return []
    sonuc = await db.execute(
        select(EntegrasyonKaydi)
        .where(
            EntegrasyonKaydi.entegrasyon_id == kayit.id,
            EntegrasyonKaydi.tenant_id == kullanici.tenant_id,
        )
        .order_by(EntegrasyonKaydi.tarih.desc(), EntegrasyonKaydi.id.desc())
        .limit(50)
    )
    return sonuc.scalars().all()


@router.delete("/{platform}", status_code=status.HTTP_204_NO_CONTENT)
async def entegrasyonu_kaldir(
    platform: str,
    kullanici: User = Depends(yetki_gerekli(yetkiler.AYARLAR_YONET)),
    db: AsyncSession = Depends(get_db),
):
    """Kayitli anahtarlari ve bu entegrasyonun olay gunlugunu siler."""
    adaptoru_getir(platform)
    kayit = await _kaydi_getir(db, kullanici.tenant_id, platform)
    if kayit is None:
        return
    await db.execute(
        delete(EntegrasyonKaydi).where(
            EntegrasyonKaydi.entegrasyon_id == kayit.id,
            EntegrasyonKaydi.tenant_id == kullanici.tenant_id,
        )
    )
    await db.delete(kayit)
    await db.commit()
