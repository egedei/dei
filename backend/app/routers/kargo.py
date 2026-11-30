from datetime import UTC, date, datetime, time

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app import kasa_entegrasyon
from app.db import get_db
from app.deps import get_current_user, rol_gerekli
from app.models import GelirGider, Kargo, Sefer, User
from app.routers.operasyon import _tenant_kaydini_getir
from app.schemas import KargoOlustur, KargoYaniti

# Faz 2 - Hafta 16: kargo modulu (Faz 2'nin milestone'u - gunluk operasyon
# artik obus'suz yurutulebiliyor). Gonderi kaydi + teslim durumu takibi. Yazma
# (kayit/teslim) sahip/gise/operasyon - bunlar gunluk operasyonda kargoyla
# muhatap olan roller (aynen bilet satisi gibi). Okuma tum rollere acik -
# muhasebe kargo gelirini gelir-gider raporundan zaten goruyor ama kaydin
# kendisine de bakabilmeli (orn. bir anlasmazlik cikinca).
router = APIRouter(tags=["Kargo"])


@router.post("/kargolar", response_model=KargoYaniti, status_code=status.HTTP_201_CREATED)
async def kargo_olustur(
    veri: KargoOlustur,
    kullanici: User = Depends(rol_gerekli("sahip", "gise", "operasyon")),
    db: AsyncSession = Depends(get_db),
):
    await _tenant_kaydini_getir(db, Sefer, veri.sefer_id, kullanici.tenant_id)

    kargo = Kargo(
        tenant_id=kullanici.tenant_id,
        durum="beklemede",
        olusturan_kullanici_id=kullanici.id,
        **veri.model_dump(),
    )
    db.add(kargo)
    try:
        await db.flush()  # kargo.id'yi kargo_no uretmek icin almamiz lazim
    except IntegrityError as hata:
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Kargo kaydi olusturulamadi.",
        ) from hata

    kargo.kargo_no = f"KRG-{kargo.id:06d}"
    await db.commit()
    await db.refresh(kargo)

    # Bilet satisindaki gibi (bkz. app/routers/bilet.py) - kargo ucreti de
    # otomatik olarak gelir-gider defterine "gelir/kargo" olarak dusuyor.
    gelir_kaydi = GelirGider(
        tenant_id=kullanici.tenant_id,
        tur="gelir",
        kaynak="kargo",
        tutar=kargo.ucret,
        aciklama=f"Kargo ucreti - {kargo.kargo_no}",
        tarih=kargo.olusturulma_tarihi,
    )
    db.add(gelir_kaydi)
    await db.commit()

    # 17 Eylul 2026 gece: bilet satisiyla ayni desende (bkz. app/kasa_entegrasyon.py) -
    # kargo ucreti, olusturan kullanicinin ACIK bir kasa donemi varsa, kisisel
    # Kasa'sina da "gelir" olarak isleniyor. Yoksa sessizce atlanir, kargo kaydi
    # her halukarda basariyla olusturulmus olur (GelirGider zaten yukarida yazildi).
    await kasa_entegrasyon.kargo_gelirini_kasaya_isle(db, kargo)

    return kargo


@router.get("/kargolar", response_model=list[KargoYaniti])
async def kargolari_listele(
    sefer_id: int | None = None,
    durum: str | None = None,
    arama: str | None = None,
    # 23 Eylul 2026 (Ege, rakip Oasis demosundaki "Kargo Bul" arama modaline
    # karsilik - bkz. frontend/src/components/KargoBulModal.jsx): `arama`
    # (genel serbest metin, kargo_no/gonderen_telefon/alici_telefon icinde
    # arayan eski/paylasilan alan - pages/Kargo.jsx hala kullaniyor,
    # DAVRANISI DEGISTIRILMEDI) ile AYNI ANDA da kullanilabilen, her biri
    # kendi alaninda kesin arayan AYRI filtreler eklendi (Oasis'teki coklu-
    # alanli arama formuyla eslesmesi icin). Bilinctli olarak limit
    # EKLENMEDI - pages/Kargo.jsx zaten bu ucu sinirsiz bekliyor (ornegin
    # "beklemede" backlog'unun tamamini gormek icin), KargoBulModal ise
    # bos sorguyu client tarafinda engelliyor (bkz. modal docstring'i).
    kargo_no: str | None = None,
    gonderen_ad_soyad: str | None = None,
    gonderen_telefon: str | None = None,
    alici_ad_soyad: str | None = None,
    alici_telefon: str | None = None,
    baslangic_tarihi: date | None = None,
    bitis_tarihi: date | None = None,
    kullanici: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """arama verilirse kargo_no, gonderen_telefon ya da alici_telefon icinde arar."""
    sorgu = select(Kargo).where(Kargo.tenant_id == kullanici.tenant_id)
    if sefer_id is not None:
        sorgu = sorgu.where(Kargo.sefer_id == sefer_id)
    if durum is not None:
        sorgu = sorgu.where(Kargo.durum == durum)
    if arama:
        desen = f"%{arama}%"
        sorgu = sorgu.where(
            or_(
                Kargo.kargo_no.ilike(desen),
                Kargo.gonderen_telefon.ilike(desen),
                Kargo.alici_telefon.ilike(desen),
            )
        )
    if kargo_no:
        sorgu = sorgu.where(Kargo.kargo_no.ilike(f"%{kargo_no}%"))
    if gonderen_ad_soyad:
        sorgu = sorgu.where(Kargo.gonderen_ad_soyad.ilike(f"%{gonderen_ad_soyad}%"))
    if gonderen_telefon:
        sorgu = sorgu.where(Kargo.gonderen_telefon.ilike(f"%{gonderen_telefon}%"))
    if alici_ad_soyad:
        sorgu = sorgu.where(Kargo.alici_ad_soyad.ilike(f"%{alici_ad_soyad}%"))
    if alici_telefon:
        sorgu = sorgu.where(Kargo.alici_telefon.ilike(f"%{alici_telefon}%"))
    if baslangic_tarihi:
        sorgu = sorgu.where(
            Kargo.olusturulma_tarihi >= datetime.combine(baslangic_tarihi, time.min, tzinfo=UTC)
        )
    if bitis_tarihi:
        sorgu = sorgu.where(
            Kargo.olusturulma_tarihi <= datetime.combine(bitis_tarihi, time.max, tzinfo=UTC)
        )
    sonuc = await db.execute(sorgu.order_by(Kargo.olusturulma_tarihi.desc()))
    return sonuc.scalars().all()


async def _kargoyu_getir(db: AsyncSession, kargo_id: int, tenant_id: int) -> Kargo:
    kargo = await db.get(Kargo, kargo_id)
    if kargo is None or kargo.tenant_id != tenant_id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Kargo bulunamadi (id={kargo_id})",
        )
    return kargo


@router.patch("/kargolar/{kargo_id}/yolda-isaretle", response_model=KargoYaniti)
async def kargo_yolda_isaretle(
    kargo_id: int,
    kullanici: User = Depends(rol_gerekli("sahip", "gise", "operasyon")),
    db: AsyncSession = Depends(get_db),
):
    """28 Eylul 2026 (Ege, "Satış modülü - Biletler & Kargolar" istegi -
    Kargolar.jsx'teki 3 durumlu Durum badge'i: Alındı/Yolda/Teslim Edildi):
    'beklemede' -> 'yolda' gecisi. Sadece 'beklemede' durumundaki bir
    kargoda calisir - zaten yolda ya da teslim edilmis bir kargoyu tekrar
    "yolda" yapmaya calismak 400 doner (kargo_teslim_et'teki ayni desen)."""
    kargo = await _kargoyu_getir(db, kargo_id, kullanici.tenant_id)
    if kargo.durum != "beklemede":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Bu kargo zaten '{kargo.durum}' durumunda - sadece beklemedeki bir kargo yola cikarilabilir.",
        )
    kargo.durum = "yolda"
    await db.commit()
    await db.refresh(kargo)
    return kargo


@router.patch("/kargolar/{kargo_id}/teslim-et", response_model=KargoYaniti)
async def kargo_teslim_et(
    kargo_id: int,
    kullanici: User = Depends(rol_gerekli("sahip", "gise", "operasyon")),
    db: AsyncSession = Depends(get_db),
):
    """Hem 'beklemede' hem 'yolda' durumundaki bir kargo dogrudan teslim
    edilebilir (gorevli isterse "yolda" adimini atlayabilir - bkz.
    kargo_yolda_isaretle ve models/kargo.py'deki durum yasam dongusu notu).
    Sadece zaten teslim edilmis bir kargoyu TEKRAR teslim etmeye calismak
    engelleniyor."""
    kargo = await _kargoyu_getir(db, kargo_id, kullanici.tenant_id)
    if kargo.durum == "teslim_edildi":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Bu kargo zaten teslim edildi.",
        )
    kargo.durum = "teslim_edildi"
    kargo.teslim_tarihi = datetime.now()
    await db.commit()
    await db.refresh(kargo)
    return kargo
