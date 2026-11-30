from datetime import UTC, datetime

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app import yetkiler
from app.db import get_db
from app.deps import yetki_gerekli
from app.models import Duyuru, DuyuruOkundu, Sube, User
from app.schemas import (
    DuyuruGuncelle,
    DuyuruOkunduYaniti,
    DuyuruOlustur,
    DuyuruYaniti,
)

# 16 Eylul 2026 (Oasis sentezi): firma ici iletisim + okundu teyidi.
# Yazma (olustur/guncelle) yetki_gerekli(DUYURU_YONET) (seed.py'de sahip/
# operasyon), goruntuleme yetki_gerekli(DUYURU_GORUNTULE) - BILINCLI olarak
# gise/muhasebe dahil HERKESE acik (bir sirket duyurusunun ic iletisim
# amacini karsilamasi icin herkese ulasmasi gerekiyor).
router = APIRouter(tags=["Duyurular"])


async def _duyuruyu_getir(db: AsyncSession, duyuru_id: int, tenant_id: int) -> Duyuru:
    duyuru = await db.get(Duyuru, duyuru_id)
    if duyuru is None or duyuru.tenant_id != tenant_id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Duyuru bulunamadi (id={duyuru_id})",
        )
    return duyuru


async def _sube_idlerini_dogrula(db: AsyncSession, sube_idleri: list[int], tenant_id: int) -> None:
    for sube_id in sube_idleri:
        sube = await db.get(Sube, sube_id)
        if sube is None or sube.tenant_id != tenant_id:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Sube bulunamadi (id={sube_id})",
            )


def _duyuruya_gorunurluk_uygula(
    duyuru: Duyuru, kullanici: User, okunan_duyuru_idleri: set[int]
) -> DuyuruYaniti:
    yaniti = DuyuruYaniti.model_validate(duyuru)
    yaniti.okudu_mu = duyuru.id in okunan_duyuru_idleri
    return yaniti


@router.post("/duyurular", response_model=DuyuruYaniti, status_code=status.HTTP_201_CREATED)
async def duyuru_olustur(
    veri: DuyuruOlustur,
    kullanici: User = Depends(yetki_gerekli(yetkiler.DUYURU_YONET)),
    db: AsyncSession = Depends(get_db),
):
    await _sube_idlerini_dogrula(db, veri.hedef_sube_idleri, kullanici.tenant_id)

    duyuru = Duyuru(
        tenant_id=kullanici.tenant_id,
        olusturan_kullanici_id=kullanici.id,
        baslik=veri.baslik,
        icerik=veri.icerik,
        hedef_sube_idleri=veri.hedef_sube_idleri,
    )
    if veri.yayin_tarihi is not None:
        duyuru.yayin_tarihi = veri.yayin_tarihi
    db.add(duyuru)
    await db.commit()
    await db.refresh(duyuru)
    return DuyuruYaniti.model_validate(duyuru)


@router.get("/duyurular", response_model=list[DuyuruYaniti])
async def duyurulari_listele(
    kullanici: User = Depends(yetki_gerekli(yetkiler.DUYURU_GORUNTULE)),
    db: AsyncSession = Depends(get_db),
):
    """SADECE yayin_tarihi GECMIS/su anki duyurulari, ve SADECE kullaniciya
    hedeflenmis (hedef_sube_idleri bos [genel] ya da kullanicinin sube_id'sini
    iceren) duyurulari doner - filtreleme Python tarafinda yapiliyor (JSON
    kolonu icin SQL sorgusu yazmak yerine, bu olcekte performans sorunu
    yaratmaz - bkz. app/models/duyuru.py docstring'i)."""
    simdi = datetime.now(UTC)
    sonuc = await db.execute(
        select(Duyuru)
        .where(Duyuru.tenant_id == kullanici.tenant_id, Duyuru.yayin_tarihi <= simdi)
        .order_by(Duyuru.yayin_tarihi.desc())
    )
    tum_duyurular = sonuc.scalars().all()
    gorunur_duyurular = [
        d
        for d in tum_duyurular
        if not d.hedef_sube_idleri or kullanici.sube_id in d.hedef_sube_idleri
    ]

    okuma_sonucu = await db.execute(
        select(DuyuruOkundu.duyuru_id).where(DuyuruOkundu.user_id == kullanici.id)
    )
    okunan_idler = set(okuma_sonucu.scalars().all())

    return [_duyuruya_gorunurluk_uygula(d, kullanici, okunan_idler) for d in gorunur_duyurular]


@router.get("/duyurular/{duyuru_id}", response_model=DuyuruYaniti)
async def duyuru_getir(
    duyuru_id: int,
    kullanici: User = Depends(yetki_gerekli(yetkiler.DUYURU_GORUNTULE)),
    db: AsyncSession = Depends(get_db),
):
    duyuru = await _duyuruyu_getir(db, duyuru_id, kullanici.tenant_id)
    okuma_sonucu = await db.execute(
        select(DuyuruOkundu).where(
            DuyuruOkundu.duyuru_id == duyuru_id, DuyuruOkundu.user_id == kullanici.id
        )
    )
    okundu = okuma_sonucu.scalar_one_or_none() is not None
    yaniti = DuyuruYaniti.model_validate(duyuru)
    yaniti.okudu_mu = okundu
    return yaniti


@router.patch("/duyurular/{duyuru_id}", response_model=DuyuruYaniti)
async def duyuru_guncelle(
    duyuru_id: int,
    veri: DuyuruGuncelle,
    kullanici: User = Depends(yetki_gerekli(yetkiler.DUYURU_YONET)),
    db: AsyncSession = Depends(get_db),
):
    duyuru = await _duyuruyu_getir(db, duyuru_id, kullanici.tenant_id)
    if veri.hedef_sube_idleri is not None:
        await _sube_idlerini_dogrula(db, veri.hedef_sube_idleri, kullanici.tenant_id)

    for alan, deger in veri.model_dump(exclude_unset=True).items():
        setattr(duyuru, alan, deger)
    await db.commit()
    await db.refresh(duyuru)
    return DuyuruYaniti.model_validate(duyuru)


@router.post("/duyurular/{duyuru_id}/okundu-isaretle", response_model=DuyuruOkunduYaniti)
async def duyuruyu_okundu_isaretle(
    duyuru_id: int,
    kullanici: User = Depends(yetki_gerekli(yetkiler.DUYURU_GORUNTULE)),
    db: AsyncSession = Depends(get_db),
):
    """Idempotent: kullanici bu duyuruyu daha once isaretlemisse, YENI bir
    kayit acmadan mevcut olani doner (bkz. app/models/duyuru.py::DuyuruOkundu
    unique constraint'i)."""
    await _duyuruyu_getir(db, duyuru_id, kullanici.tenant_id)

    sonuc = await db.execute(
        select(DuyuruOkundu).where(
            DuyuruOkundu.duyuru_id == duyuru_id, DuyuruOkundu.user_id == kullanici.id
        )
    )
    mevcut = sonuc.scalar_one_or_none()
    if mevcut is not None:
        return mevcut

    okundu = DuyuruOkundu(duyuru_id=duyuru_id, user_id=kullanici.id)
    db.add(okundu)
    await db.commit()
    await db.refresh(okundu)
    return okundu


@router.get("/duyurular/{duyuru_id}/okuyanlar", response_model=list[DuyuruOkunduYaniti])
async def okuyanlari_listele(
    duyuru_id: int,
    kullanici: User = Depends(yetki_gerekli(yetkiler.DUYURU_YONET)),
    db: AsyncSession = Depends(get_db),
):
    """Kim okumus - compliance/takip amacli, bu yuzden goruntuleme degil
    yonetim yetkisi istiyor (bkz. router docstring'i)."""
    await _duyuruyu_getir(db, duyuru_id, kullanici.tenant_id)
    sonuc = await db.execute(
        select(DuyuruOkundu)
        .where(DuyuruOkundu.duyuru_id == duyuru_id)
        .order_by(DuyuruOkundu.okuma_tarihi)
    )
    return sonuc.scalars().all()
