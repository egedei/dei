from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import get_db
from app.deps import rol_gerekli
from app.models import GirisDenemesi, Sube, Tenant, User, YetkiGrubu
from app.schemas import KullaniciGuncelle, KullaniciOlustur, KullaniciYaniti
from app.security import sifre_hashle

# 16 Eylul 2026 (Oasis sentezi): Kullanici Yonetimi - Oasis'te goruldu, bizde
# HIC yoktu (kullanicilar sadece seed.py ile olusuyordu, listeleme/guncelleme
# ucu yoktu - /yetki-gruplari/toplu-ata bile 'var olan' kullanici id'lerini
# ONCEDEN bilmeyi varsayiyordu). Bu dosya o gercek eksigi kapatiyor.
#
# BILINCLI TASARIM KARARI: yetki_gerekli() DEGIL, rol_gerekli("sahip")
# kullaniyor - app/routers/yetki.py'nin docstring'indeki AYNI gerekce: bu
# ekranin kendisi butun diger yetkilendirmenin (kim hangi yetki grubunda,
# kim hangi subede, kim aktif) KAYNAGI - onu da yetki_gerekli() ile
# korumaya calismak, henuz kimsenin yetki_grubu'nun olmadigi bir tenant'ta
# kilitlenmeye yol acar.
router = APIRouter(prefix="/kullanicilar", tags=["Kullanici Yonetimi"])

GECERLI_ROLLER = ("sahip", "gise", "operasyon", "muhasebe")


async def _kullaniciyi_getir(db: AsyncSession, kullanici_id: int, tenant_id: int) -> User:
    hedef = await db.get(User, kullanici_id)
    if hedef is None or hedef.tenant_id != tenant_id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Kullanici bulunamadi (id={kullanici_id})",
        )
    return hedef


@router.post("", response_model=KullaniciYaniti, status_code=status.HTTP_201_CREATED)
async def kullanici_olustur(
    veri: KullaniciOlustur,
    kullanici: User = Depends(rol_gerekli("sahip")),
    db: AsyncSession = Depends(get_db),
):
    if veri.rol not in GECERLI_ROLLER:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="rol sadece 'sahip', 'gise', 'operasyon' veya 'muhasebe' olabilir",
        )
    if veri.yetki_grubu_id is not None:
        grup = await db.get(YetkiGrubu, veri.yetki_grubu_id)
        if grup is None or grup.tenant_id != kullanici.tenant_id:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Yetki grubu bulunamadi (id={veri.yetki_grubu_id})",
            )
    # 4 Ekim 2026: sube_id artik KullaniciOlustur'da zorunlu (int, None
    # degil) - bu yuzden "is not None" kontrolu kalkti, ama var olup
    # olmadigi / tenant'a ait olup olmadigi kontrolu AYNEN korundu.
    sube = await db.get(Sube, veri.sube_id)
    if sube is None or sube.tenant_id != kullanici.tenant_id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Sube bulunamadi (id={veri.sube_id})",
        )

    # 8 Ekim 2026 (platform yonetimi): firmaya tanimli azami aktif kullanici sayisi (lisans siniri).
    tenant = await db.get(Tenant, kullanici.tenant_id)
    if tenant is not None and tenant.maks_kullanici is not None:
        aktif_sayi = await db.scalar(
            select(func.count())
            .select_from(User)
            .where(User.tenant_id == kullanici.tenant_id, User.aktif_mi.is_(True))
        )
        if aktif_sayi >= tenant.maks_kullanici:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=(
                    f"Lisansinizdaki azami kullanici sayisina ulasildi ({tenant.maks_kullanici})."
                    " Daha fazla kullanici icin platform yoneticisiyle iletisime gecin."
                ),
            )

    yeni = User(
        tenant_id=kullanici.tenant_id,
        email=veri.email,
        hashed_password=sifre_hashle(veri.sifre),
        ad_soyad=veri.ad_soyad,
        rol=veri.rol,
        yetki_grubu_id=veri.yetki_grubu_id,
        sube_id=veri.sube_id,
    )
    db.add(yeni)
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"'{veri.email}' e-postasiyla zaten bir kullanici var",
        )
    await db.refresh(yeni)
    return yeni


@router.get("", response_model=list[KullaniciYaniti])
async def kullanicilari_listele(
    kullanici: User = Depends(rol_gerekli("sahip")),
    db: AsyncSession = Depends(get_db),
):
    """2 Ekim 2026 (Ege, Yonetim > Kullanicilar ekraninin Oasis'teki gibi
    yeniden tasarimi istegi): KullaniciYaniti.son_giris_tarihi artik burada
    dolduruluyor - her kullanici icin GirisDenemesi tablosundaki en son
    basarili (basarili_mi=True) denemenin tarihi, grup-bazli tek bir ek
    sorguyla (raporlar.py::sefer_ozeti_raporu'daki bilet_ozetleri deseniyle
    AYNI yaklasim: ana listeyi N+1 sorguya bogmadan, tek bir GROUP BY ile
    {user_id: son_giris} sozlugu cikarip Python tarafinda esleniyor)."""
    kullanicilar = (
        (
            await db.execute(
                select(User).where(User.tenant_id == kullanici.tenant_id).order_by(User.ad_soyad)
            )
        )
        .scalars()
        .all()
    )

    son_giris_sonuc = await db.execute(
        select(GirisDenemesi.user_id, func.max(GirisDenemesi.tarih))
        .where(
            GirisDenemesi.tenant_id == kullanici.tenant_id,
            GirisDenemesi.basarili_mi.is_(True),
        )
        .group_by(GirisDenemesi.user_id)
    )
    son_giris_haritasi = {user_id: tarih for user_id, tarih in son_giris_sonuc.all()}

    return [
        KullaniciYaniti(
            id=k.id,
            tenant_id=k.tenant_id,
            email=k.email,
            ad_soyad=k.ad_soyad,
            rol=k.rol,
            aktif_mi=k.aktif_mi,
            yetki_grubu_id=k.yetki_grubu_id,
            sube_id=k.sube_id,
            son_giris_tarihi=son_giris_haritasi.get(k.id),
        )
        for k in kullanicilar
    ]


@router.get("/{kullanici_id}", response_model=KullaniciYaniti)
async def kullanici_getir(
    kullanici_id: int,
    kullanici: User = Depends(rol_gerekli("sahip")),
    db: AsyncSession = Depends(get_db),
):
    return await _kullaniciyi_getir(db, kullanici_id, kullanici.tenant_id)


@router.patch("/{kullanici_id}", response_model=KullaniciYaniti)
async def kullanici_guncelle(
    kullanici_id: int,
    veri: KullaniciGuncelle,
    kullanici: User = Depends(rol_gerekli("sahip")),
    db: AsyncSession = Depends(get_db),
):
    hedef = await _kullaniciyi_getir(db, kullanici_id, kullanici.tenant_id)

    # 8 Ekim 2026 (guvenlik incelemesi): POST /kullanicilar rolu dogruluyordu, PATCH dogrulamiyordu.
    if veri.rol is not None and veri.rol not in GECERLI_ROLLER:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="rol sadece 'sahip', 'gise', 'operasyon' veya 'muhasebe' olabilir",
        )
    # Firmanin sahipsiz (kimsenin yonetemedigi) kalmasini engelle: son aktif sahip ne pasife
    # alinabilir ne de baska bir role cekilebilir.
    sahiplikten_dusuyor = (
        hedef.rol == "sahip"
        and hedef.aktif_mi
        and ((veri.rol is not None and veri.rol != "sahip") or veri.aktif_mi is False)
    )
    if sahiplikten_dusuyor:
        diger_sahip_sayisi = await db.scalar(
            select(func.count())
            .select_from(User)
            .where(
                User.tenant_id == kullanici.tenant_id,
                User.rol == "sahip",
                User.aktif_mi.is_(True),
                User.id != hedef.id,
            )
        )
        if not diger_sahip_sayisi:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Firmada en az bir aktif sahip kalmali; once baska bir sahip tanimlayin.",
            )

    if veri.yetki_grubu_id is not None:
        grup = await db.get(YetkiGrubu, veri.yetki_grubu_id)
        if grup is None or grup.tenant_id != kullanici.tenant_id:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Yetki grubu bulunamadi (id={veri.yetki_grubu_id})",
            )
    if veri.sube_id is not None:
        sube = await db.get(Sube, veri.sube_id)
        if sube is None or sube.tenant_id != kullanici.tenant_id:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Sube bulunamadi (id={veri.sube_id})",
            )

    for alan, deger in veri.model_dump(exclude_unset=True).items():
        setattr(hedef, alan, deger)
    await db.commit()
    await db.refresh(hedef)
    return hedef


@router.post("/{kullanici_id}/oturum-sonlandir", response_model=KullaniciYaniti)
async def oturumu_sonlandir(
    kullanici_id: int,
    kullanici: User = Depends(rol_gerekli("sahip")),
    db: AsyncSession = Depends(get_db),
):
    """16 Eylul 2026 (Oasis sentezi): Oasis'teki 'Oturum Sonlandir' butonu.
    Su anki JWT mimarimiz STATELESS (token'in kendisi iptal edilemez) - ama
    app/deps.py::get_current_user HER istekte kullanici.aktif_mi'yi kontrol
    ettigi icin aktif_mi'yi False yapmak, o kullanicinin elindeki token
    gecerliligini korusa bile BIR SONRAKI istegi aninda 401 ile reddeder.
    Pratikte bu, 'oturumu sonlandirmakla' AYNI etkiyi yaratir - tek fark,
    kullanici tekrar giris de yapamaz (bkz. KullaniciGuncelle ile aktif_mi=
    True yaparak geri acilabilir). Gercek, coklu-oturum bazli bir session
    store (orn. her giriste bir session_id uretip ayri ayri iptal edebilmek)
    su an icin ASIRI muhendislik olurdu - tek "aktif hesap" kavramimiz zaten
    var, ona binmek en basit dogru cozum."""
    hedef = await _kullaniciyi_getir(db, kullanici_id, kullanici.tenant_id)
    if hedef.id == kullanici.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Kendi oturumunuzu bu uctan sonlandiramazsiniz.",
        )
    hedef.aktif_mi = False
    await db.commit()
    await db.refresh(hedef)
    return hedef
