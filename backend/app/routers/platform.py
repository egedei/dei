"""8 Ekim 2026 (platform yonetimi): platform yoneticisinin (sistemi isleten taraf) paneli.

Bu uclarin HEPSI platform_gerekli() ile korunur: platform_yoneticisi hesabi + zorunlu 2FA
(+ opsiyonel IP izin listesi, bkz. app/deps.py). Platform yoneticisi firmalarin YOLCU/BILET
verisini GORMEZ: yalnizca sayilar, firma ayarlari ve kullanici hesap bilgileri (ad, e-posta,
rol, 2FA durumu) bu uclardan gecer. Yaptigi her degistirici islem platform_islemleri
tablosuna kaydedilir (bkz. _kaydet)."""

from datetime import UTC, date, datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app import giris_korumasi, moduller, sistem_durumu, yetkiler
from app.davet import DAVET_GECERLILIK_GUN, token_ozeti, token_uret
from app.db import get_db
from app.deps import platform_gerekli
from app.entegrasyonlar import PLATFORMLAR
from app.models import (
    Arac,
    Bilet,
    Davet,
    Duyuru,
    Entegrasyon,
    EntegrasyonKaydi,
    GirisDenemesi,
    Hat,
    PlatformIslemi,
    Sefer,
    Sube,
    Tenant,
    User,
    YetkiGrubu,
)
from app.schemas_platform import (
    AskiyaAl,
    DavetOlustur,
    DuyuruGonder,
    FirmaGuncelle,
    FirmaOlustur,
    KullaniciDurumu,
    ModulGuncelle,
)

router = APIRouter(prefix="/platform", tags=["Platform Yonetimi"])

# Turkiye'de yaz saati uygulamasi yok (2016'dan beri sabit UTC+3): "bugun/bu ay" sinirlari.
_TR = timezone(timedelta(hours=3))
LISANS_UYARI_GUN = 30


# ---------------------------------------------------------------- yardimcilar


def _simdi() -> datetime:
    return datetime.now(UTC)


def _bugun_baslangici() -> datetime:
    return datetime.now(_TR).replace(hour=0, minute=0, second=0, microsecond=0)


def _ay_baslangici() -> datetime:
    return _bugun_baslangici().replace(day=1)


def _ip(request: Request) -> str | None:
    return request.client.host if request.client else None


def _kaydet(
    db: AsyncSession,
    yonetici: User,
    request: Request,
    islem: str,
    tenant_id: int | None = None,
    detay: dict | None = None,
) -> None:
    """Denetim satiri ekler (commit'i cagiran yapar). detay'a SIFRE/token/yolcu verisi konmaz."""
    db.add(
        PlatformIslemi(
            user_id=yonetici.id,
            tenant_id=tenant_id,
            islem=islem,
            detay=detay or {},
            ip=_ip(request),
        )
    )


def _lisans_durumu(lisans_bitis: date | None) -> str:
    if lisans_bitis is None:
        return "tanimsiz"
    kalan = (lisans_bitis - datetime.now(_TR).date()).days
    if kalan < 0:
        return "bitti"
    if kalan <= LISANS_UYARI_GUN:
        return "yakinda"
    return "gecerli"


async def _firma_getir(db: AsyncSession, firma_id: int) -> Tenant:
    tenant = await db.get(Tenant, firma_id)
    if tenant is None or tenant.tip != "firma":
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="Firma bulunamadi")
    return tenant


async def _firma_kullanicisi_getir(db: AsyncSession, kullanici_id: int) -> User:
    hedef = await db.get(User, kullanici_id)
    if hedef is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="Kullanici bulunamadi")
    tenant = await db.get(Tenant, hedef.tenant_id)
    if tenant is None or tenant.tip != "firma":
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="Kullanici bulunamadi")
    return hedef


def _moduller_dogrula(liste: list[str]) -> list[str]:
    bilinmeyen = [m for m in liste if m not in moduller.MODULLER]
    if bilinmeyen:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST, detail=f"Bilinmeyen modul: {', '.join(bilinmeyen)}"
        )
    return moduller.gecerli_moduller(liste)


async def _istatistikler(db: AsyncSession) -> dict[str, dict[int, object]]:
    """Firma basina toplu sayilar (tek seferde, N+1 sorgu yok)."""
    bugun, ay = _bugun_baslangici(), _ay_baslangici()

    kullanici_satirlari = (
        await db.execute(
            select(
                User.tenant_id,
                func.count(),
                func.count().filter(User.aktif_mi.is_(True)),
                func.count().filter(User.aktif_mi.is_(True), User.iki_adim_aktif.is_(True)),
                func.count().filter(
                    User.aktif_mi.is_(True), User.rol == "sahip", User.iki_adim_aktif.is_(True)
                ),
            ).group_by(User.tenant_id)
        )
    ).all()
    kullanici = {
        t: {"toplam": top, "aktif": akt, "iki_adim": ik, "sahip_iki_adim": sik}
        for t, top, akt, ik, sik in kullanici_satirlari
    }

    bilet_satirlari = (
        await db.execute(
            select(
                Bilet.tenant_id,
                func.count().filter(Bilet.olusturulma_tarihi >= bugun),
                func.count(),
                func.count().filter(Bilet.kanal == "online"),
            )
            .where(Bilet.durum == "aktif", Bilet.olusturulma_tarihi >= ay)
            .group_by(Bilet.tenant_id)
        )
    ).all()
    bilet = {t: {"bugun": b, "ay": a, "online_ay": o} for t, b, a, o in bilet_satirlari}

    son_giris = dict(
        (
            await db.execute(
                select(GirisDenemesi.tenant_id, func.max(GirisDenemesi.tarih))
                .where(GirisDenemesi.basarili_mi.is_(True), GirisDenemesi.tenant_id.is_not(None))
                .group_by(GirisDenemesi.tenant_id)
            )
        ).all()
    )

    bekleyen_davet = dict(
        (
            await db.execute(
                select(Davet.tenant_id, func.count())
                .where(
                    Davet.kullanildi_tarihi.is_(None),
                    Davet.iptal_edildi.is_(False),
                    Davet.son_gecerlilik > _simdi(),
                )
                .group_by(Davet.tenant_id)
            )
        ).all()
    )
    return {
        "kullanici": kullanici,
        "bilet": bilet,
        "son_giris": son_giris,
        "bekleyen_davet": bekleyen_davet,
    }


def _firma_ozeti(tenant: Tenant, ist: dict) -> dict:
    k = ist["kullanici"].get(tenant.id, {})
    b = ist["bilet"].get(tenant.id, {})
    return {
        "id": tenant.id,
        "firma_adi": tenant.firma_adi,
        "plan": tenant.plan,
        "aktif_mi": tenant.aktif_mi,
        "askiya_alinma_tarihi": tenant.askiya_alinma_tarihi,
        "askiya_neden": tenant.askiya_neden,
        "olusturulma_tarihi": tenant.olusturulma_tarihi,
        "lisans_bitis": tenant.lisans_bitis,
        "lisans_durumu": _lisans_durumu(tenant.lisans_bitis),
        "aylik_ucret": tenant.aylik_ucret,
        "maks_kullanici": tenant.maks_kullanici,
        "moduller": tenant.moduller or [],
        "kullanici_sayisi": k.get("toplam", 0),
        "aktif_kullanici": k.get("aktif", 0),
        "iki_adimli_kullanici": k.get("iki_adim", 0),
        "sahip_iki_adim_var": k.get("sahip_iki_adim", 0) > 0,
        "son_giris": ist["son_giris"].get(tenant.id),
        "bugun_bilet": b.get("bugun", 0),
        "ay_bilet": b.get("ay", 0),
        "ay_online_bilet": b.get("online_ay", 0),
        "bekleyen_davet": ist["bekleyen_davet"].get(tenant.id, 0),
    }


def _davet_bilgisi(davet: Davet) -> dict:
    if davet.kullanildi_tarihi is not None:
        durum = "kullanildi"
    elif davet.iptal_edildi:
        durum = "iptal"
    elif davet.son_gecerlilik <= _simdi():
        durum = "suresi_doldu"
    else:
        durum = "bekliyor"
    return {
        "id": davet.id,
        "tip": davet.tip,
        "email": davet.email,
        "ad_soyad": davet.ad_soyad,
        "kullanici_id": davet.kullanici_id,
        "iki_adim_sifirla": davet.iki_adim_sifirla,
        "durum": durum,
        "son_gecerlilik": davet.son_gecerlilik,
        "olusturulma_tarihi": davet.olusturulma_tarihi,
    }


async def _davet_olustur(
    db: AsyncSession,
    yonetici: User,
    tenant: Tenant,
    *,
    tip: str,
    email: str,
    ad_soyad: str,
    kullanici_id: int | None = None,
    iki_adim_sifirla: bool = False,
) -> tuple[Davet, str]:
    """Ayni kisi icin bekleyen eski davetleri iptal eder, yenisini uretir.
    Ham token SADECE burada doner; veritabaninda ozeti vardir."""
    eskiler = await db.execute(
        select(Davet).where(
            Davet.tenant_id == tenant.id,
            Davet.email == email,
            Davet.kullanildi_tarihi.is_(None),
            Davet.iptal_edildi.is_(False),
        )
    )
    for eski in eskiler.scalars():
        eski.iptal_edildi = True
    token = token_uret()
    davet = Davet(
        tenant_id=tenant.id,
        tip=tip,
        email=email,
        ad_soyad=ad_soyad,
        kullanici_id=kullanici_id,
        iki_adim_sifirla=iki_adim_sifirla,
        token_ozeti=token_ozeti(token),
        son_gecerlilik=_simdi() + timedelta(days=DAVET_GECERLILIK_GUN),
        olusturan_user_id=yonetici.id,
    )
    db.add(davet)
    await db.flush()
    return davet, token


# ---------------------------------------------------------------- katalog / ozet


@router.get("/modul-katalogu")
async def modul_katalogu(_: User = Depends(platform_gerekli)):
    return {
        "moduller": [
            {"anahtar": k, "ad": v["ad"], "aciklama": v["aciklama"]}
            for k, v in moduller.MODULLER.items()
        ],
        "planlar": moduller.PLANLAR,
        "varsayilan_moduller": moduller.VARSAYILAN_MODULLER,
    }


@router.get("/ozet")
async def ozet(_: User = Depends(platform_gerekli), db: AsyncSession = Depends(get_db)):
    firmalar = (await db.execute(select(Tenant).where(Tenant.tip == "firma"))).scalars().all()
    ist = await _istatistikler(db)
    firma_idleri = {f.id for f in firmalar}

    aktif_firma = [f for f in firmalar if f.aktif_mi]
    lisans_uyari = [
        {
            "id": f.id,
            "firma_adi": f.firma_adi,
            "lisans_bitis": f.lisans_bitis,
            "durum": _lisans_durumu(f.lisans_bitis),
        }
        for f in aktif_firma
        if _lisans_durumu(f.lisans_bitis) in ("yakinda", "bitti")
    ]
    lisans_uyari.sort(key=lambda x: x["lisans_bitis"])

    kullanici = [v for t, v in ist["kullanici"].items() if t in firma_idleri]
    aktif_kullanici = sum(v["aktif"] for v in kullanici)
    iki_adimli = sum(v["iki_adim"] for v in kullanici)
    sahipsiz_2fa = [
        f.firma_adi for f in aktif_firma if not _firma_ozeti(f, ist)["sahip_iki_adim_var"]
    ]

    bilet = [v for t, v in ist["bilet"].items() if t in firma_idleri]

    gunluk_sinir = _simdi() - timedelta(hours=24)
    giris = (
        await db.execute(
            select(
                func.count().filter(GirisDenemesi.basarili_mi.is_(False)),
                func.count().filter(GirisDenemesi.olay_tipi == "hesap_kilitli"),
            )
            .select_from(GirisDenemesi)
            .where(
                GirisDenemesi.tarih >= gunluk_sinir,
                GirisDenemesi.olay_tipi != "ikinci_adim_bekl",
            )
        )
    ).one()

    son_islemler = (
        (await db.execute(select(PlatformIslemi).order_by(PlatformIslemi.id.desc()).limit(8)))
        .scalars()
        .all()
    )

    return {
        "firma": {
            "toplam": len(firmalar),
            "aktif": len(aktif_firma),
            "askida": len(firmalar) - len(aktif_firma),
            "deneme": sum(1 for f in aktif_firma if f.plan == "trial"),
        },
        "kullanici": {
            "aktif": aktif_kullanici,
            "iki_adimli": iki_adimli,
            "iki_adim_orani": round(iki_adimli / aktif_kullanici, 2) if aktif_kullanici else 0,
        },
        "bilet": {
            "bugun": sum(v["bugun"] for v in bilet),
            "bu_ay": sum(v["ay"] for v in bilet),
            "bu_ay_online": sum(v["online_ay"] for v in bilet),
        },
        "bekleyen_davet": sum(v for t, v in ist["bekleyen_davet"].items() if t in firma_idleri),
        "lisans_uyarilari": lisans_uyari,
        "sahibi_2fa_olmayan_firmalar": sahipsiz_2fa,
        "son_24_saat": {"basarisiz_giris": giris[0], "kilitlenen_hesap": giris[1]},
        "yerel_yedek": sistem_durumu.yerel_yedek_durumu(),
        "dis_yedek": sistem_durumu.dis_yedek_durumu(),
        "son_islemler": [_islem_bilgisi(i) for i in son_islemler],
    }


def _islem_bilgisi(i: PlatformIslemi, firma_adlari: dict[int, str] | None = None) -> dict:
    return {
        "id": i.id,
        "user_id": i.user_id,
        "tenant_id": i.tenant_id,
        "firma_adi": (firma_adlari or {}).get(i.tenant_id) if i.tenant_id else None,
        "islem": i.islem,
        "detay": i.detay,
        "ip": i.ip,
        "tarih": i.tarih,
    }


# ---------------------------------------------------------------- firmalar


@router.get("/firmalar")
async def firmalari_listele(
    arama: str | None = None,
    durum: str = "hepsi",
    _: User = Depends(platform_gerekli),
    db: AsyncSession = Depends(get_db),
):
    sorgu = select(Tenant).where(Tenant.tip == "firma").order_by(Tenant.firma_adi)
    if arama:
        sorgu = sorgu.where(Tenant.firma_adi.ilike(f"%{arama.strip()}%"))
    if durum == "aktif":
        sorgu = sorgu.where(Tenant.aktif_mi.is_(True))
    elif durum == "askida":
        sorgu = sorgu.where(Tenant.aktif_mi.is_(False))
    firmalar = (await db.execute(sorgu)).scalars().all()
    ist = await _istatistikler(db)
    return [_firma_ozeti(f, ist) for f in firmalar]


async def _eposta_kullanimda(db: AsyncSession, email: str) -> bool:
    """E-posta bir kullanicida VAR ya da bekleyen (kullanilmamis, iptal edilmemis, suresi
    dolmamis) bir yeni_kullanici davetinde geciyorsa True."""
    if await db.scalar(select(User.id).where(User.email == email)) is not None:
        return True
    bekleyen = await db.scalar(
        select(Davet.id).where(
            Davet.tip == "yeni_kullanici",
            Davet.email == email,
            Davet.kullanildi_tarihi.is_(None),
            Davet.iptal_edildi.is_(False),
            Davet.son_gecerlilik > datetime.now(UTC),
        )
    )
    return bekleyen is not None


@router.post("/firmalar", status_code=status.HTTP_201_CREATED)
async def firma_olustur(
    veri: FirmaOlustur,
    request: Request,
    yonetici: User = Depends(platform_gerekli),
    db: AsyncSession = Depends(get_db),
):
    """Yeni firma + ilk sahip icin DAVET baglantisi uretir. Sahip sifresini ve 2FA'sini kendisi
    kurar; platform yoneticisi hicbir sifre bilmez. Ham token yalnizca bu yanitta gorunur."""
    firma_adi = veri.firma_adi.strip()
    mevcut = await db.scalar(
        select(Tenant.id).where(func.lower(Tenant.firma_adi) == firma_adi.lower())
    )
    if mevcut is not None:
        raise HTTPException(status.HTTP_409_CONFLICT, detail="Bu adla bir firma zaten var")
    if await _eposta_kullanimda(db, veri.sahip_email):
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            detail="Bu e-posta adresiyle bir kullanici ya da bekleyen bir davet zaten var",
        )
    secilen = moduller.VARSAYILAN_MODULLER if veri.moduller is None else veri.moduller
    tenant = Tenant(
        firma_adi=firma_adi,
        plan=veri.plan,
        tip="firma",
        iletisim_adi=veri.iletisim_adi,
        iletisim_telefon=veri.iletisim_telefon,
        iletisim_email=veri.iletisim_email,
        vergi_no=veri.vergi_no,
        vergi_dairesi=veri.vergi_dairesi,
        adres=veri.adres,
        notlar=veri.notlar,
        sozlesme_tarihi=veri.sozlesme_tarihi,
        lisans_bitis=veri.lisans_bitis,
        aylik_ucret=veri.aylik_ucret,
        maks_kullanici=veri.maks_kullanici,
        moduller=_moduller_dogrula(secilen),
    )
    db.add(tenant)
    await db.flush()
    db.add(
        YetkiGrubu(
            tenant_id=tenant.id,
            ad="Sahip / Yonetici",
            aciklama="Tum sistem yetkileri.",
            yetkiler=yetkiler.TUM_YETKILER,
        )
    )
    davet, token = await _davet_olustur(
        db,
        yonetici,
        tenant,
        tip="yeni_kullanici",
        email=veri.sahip_email,
        ad_soyad=veri.sahip_ad_soyad.strip(),
    )
    _kaydet(
        db,
        yonetici,
        request,
        "firma_olustur",
        tenant.id,
        {"firma_adi": firma_adi, "plan": veri.plan, "sahip_email": veri.sahip_email},
    )
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, detail="Firma olusturulamadi (cakisma)")
    # Sunucu tarafli varsayilanlar (olusturulma_tarihi) commit'ten sonra yuklensin.
    await db.refresh(tenant)
    await db.refresh(davet)
    ist = await _istatistikler(db)
    return {
        "firma": _firma_ozeti(tenant, ist),
        "davet": {
            **_davet_bilgisi(davet),
            "token": token,
        },
    }


@router.get("/firmalar/{firma_id}")
async def firma_detayi(
    firma_id: int,
    _: User = Depends(platform_gerekli),
    db: AsyncSession = Depends(get_db),
):
    tenant = await _firma_getir(db, firma_id)
    ist = await _istatistikler(db)

    kullanicilar = (
        (await db.execute(select(User).where(User.tenant_id == firma_id).order_by(User.ad_soyad)))
        .scalars()
        .all()
    )
    son_giris = dict(
        (
            await db.execute(
                select(GirisDenemesi.user_id, func.max(GirisDenemesi.tarih))
                .where(GirisDenemesi.tenant_id == firma_id, GirisDenemesi.basarili_mi.is_(True))
                .group_by(GirisDenemesi.user_id)
            )
        ).all()
    )
    davetler = (
        (
            await db.execute(
                select(Davet).where(Davet.tenant_id == firma_id).order_by(Davet.id.desc()).limit(20)
            )
        )
        .scalars()
        .all()
    )
    islemler = (
        (
            await db.execute(
                select(PlatformIslemi)
                .where(PlatformIslemi.tenant_id == firma_id)
                .order_by(PlatformIslemi.id.desc())
                .limit(30)
            )
        )
        .scalars()
        .all()
    )

    async def say(model):
        return await db.scalar(
            select(func.count()).select_from(model).where(model.tenant_id == firma_id)
        )

    yedi_gun = _simdi() - timedelta(days=7)
    giris = (
        await db.execute(
            select(
                func.count().filter(GirisDenemesi.basarili_mi.is_(True)),
                func.count().filter(
                    GirisDenemesi.basarili_mi.is_(False),
                    GirisDenemesi.olay_tipi != "ikinci_adim_bekl",
                ),
            )
            .select_from(GirisDenemesi)
            .where(GirisDenemesi.tenant_id == firma_id, GirisDenemesi.tarih >= yedi_gun)
        )
    ).one()

    return {
        **_firma_ozeti(tenant, ist),
        "iletisim_adi": tenant.iletisim_adi,
        "iletisim_telefon": tenant.iletisim_telefon,
        "iletisim_email": tenant.iletisim_email,
        "vergi_no": tenant.vergi_no,
        "vergi_dairesi": tenant.vergi_dairesi,
        "adres": tenant.adres,
        "notlar": tenant.notlar,
        "sozlesme_tarihi": tenant.sozlesme_tarihi,
        "kayit_sayilari": {
            "sube": await say(Sube),
            "hat": await say(Hat),
            "arac": await say(Arac),
            "sefer": await say(Sefer),
        },
        "son_7_gun_giris": {"basarili": giris[0], "basarisiz": giris[1]},
        "kullanicilar": [
            {
                "id": k.id,
                "ad_soyad": k.ad_soyad,
                "email": k.email,
                "rol": k.rol,
                "aktif_mi": k.aktif_mi,
                "iki_adim_aktif": k.iki_adim_aktif,
                "son_giris": son_giris.get(k.id),
            }
            for k in kullanicilar
        ],
        "davetler": [_davet_bilgisi(d) for d in davetler],
        "son_islemler": [_islem_bilgisi(i) for i in islemler],
    }


@router.patch("/firmalar/{firma_id}")
async def firma_guncelle(
    firma_id: int,
    veri: FirmaGuncelle,
    request: Request,
    yonetici: User = Depends(platform_gerekli),
    db: AsyncSession = Depends(get_db),
):
    tenant = await _firma_getir(db, firma_id)
    degisen = veri.model_dump(exclude_unset=True)
    if "firma_adi" in degisen:
        yeni_ad = (degisen["firma_adi"] or "").strip()
        if not yeni_ad:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, detail="Firma adi bos olamaz")
        cakisan = await db.scalar(
            select(Tenant.id).where(
                func.lower(Tenant.firma_adi) == yeni_ad.lower(), Tenant.id != firma_id
            )
        )
        if cakisan is not None:
            raise HTTPException(status.HTTP_409_CONFLICT, detail="Bu adla bir firma zaten var")
        degisen["firma_adi"] = yeni_ad
    for alan, deger in degisen.items():
        if alan == "plan" and deger is None:
            continue
        setattr(tenant, alan, deger)
    # notlar/iletisim gibi serbest metinler denetim kaydina KONMAZ, yalnizca alan adlari.
    _kaydet(db, yonetici, request, "firma_guncelle", firma_id, {"alanlar": sorted(degisen)})
    await db.commit()
    ist = await _istatistikler(db)
    return _firma_ozeti(tenant, ist)


@router.post("/firmalar/{firma_id}/askiya-al")
async def firmayi_askiya_al(
    firma_id: int,
    veri: AskiyaAl,
    request: Request,
    yonetici: User = Depends(platform_gerekli),
    db: AsyncSession = Depends(get_db),
):
    """Firmanin TUM kullanicilari aninda calisamaz (acik oturumlar dahil, bkz. get_current_user)
    ve giris yapamaz. Veri silinmez; 'ac' ile eski haline doner."""
    tenant = await _firma_getir(db, firma_id)
    tenant.aktif_mi = False
    tenant.askiya_alinma_tarihi = _simdi()
    tenant.askiya_neden = veri.neden.strip()
    _kaydet(db, yonetici, request, "firma_askiya_al", firma_id, {"neden": tenant.askiya_neden})
    await db.commit()
    ist = await _istatistikler(db)
    return _firma_ozeti(tenant, ist)


@router.post("/firmalar/{firma_id}/ac")
async def firmayi_ac(
    firma_id: int,
    request: Request,
    yonetici: User = Depends(platform_gerekli),
    db: AsyncSession = Depends(get_db),
):
    tenant = await _firma_getir(db, firma_id)
    tenant.aktif_mi = True
    tenant.askiya_alinma_tarihi = None
    tenant.askiya_neden = None
    _kaydet(db, yonetici, request, "firma_ac", firma_id)
    await db.commit()
    ist = await _istatistikler(db)
    return _firma_ozeti(tenant, ist)


@router.put("/firmalar/{firma_id}/moduller")
async def modulleri_guncelle(
    firma_id: int,
    veri: ModulGuncelle,
    request: Request,
    yonetici: User = Depends(platform_gerekli),
    db: AsyncSession = Depends(get_db),
):
    tenant = await _firma_getir(db, firma_id)
    onceki = set(tenant.moduller or [])
    yeni = _moduller_dogrula(veri.moduller)
    tenant.moduller = yeni
    _kaydet(
        db,
        yonetici,
        request,
        "modul_guncelle",
        firma_id,
        {"acilan": sorted(set(yeni) - onceki), "kapanan": sorted(onceki - set(yeni))},
    )
    await db.commit()
    ist = await _istatistikler(db)
    return _firma_ozeti(tenant, ist)


# ---------------------------------------------------------------- davet / kullanici


@router.get("/firmalar/{firma_id}/entegrasyonlar")
async def firma_entegrasyonlari(
    firma_id: int,
    yonetici: User = Depends(platform_gerekli),
    db: AsyncSession = Depends(get_db),
):
    """Firmanin online satis platformu baglantilarinin DURUMU ve son olaylari. Anahtarlar/kodlar
    burada ASLA gosterilmez: onlari yalnizca firmanin kendisi girer ve gorur (maskeli)."""
    tenant = await _firma_getir(db, firma_id)
    kayitlar = (
        (await db.execute(select(Entegrasyon).where(Entegrasyon.tenant_id == firma_id)))
        .scalars()
        .all()
    )
    adlar = {k.id: k.platform for k in kayitlar}
    olaylar = []
    if kayitlar:
        olaylar = (
            (
                await db.execute(
                    select(EntegrasyonKaydi)
                    .where(EntegrasyonKaydi.tenant_id == firma_id)
                    .order_by(EntegrasyonKaydi.tarih.desc(), EntegrasyonKaydi.id.desc())
                    .limit(20)
                )
            )
            .scalars()
            .all()
        )
    return {
        "modul_acik": "online_kanal" in (tenant.moduller or []),
        "kayitli_platform_sayisi": len(PLATFORMLAR),
        "platformlar": [
            {
                "platform": k.platform,
                "ad": PLATFORMLAR[k.platform].ad if k.platform in PLATFORMLAR else k.platform,
                "aktif_mi": k.aktif_mi,
                "durum": k.durum,
                "son_deneme_tarihi": k.son_deneme_tarihi,
                "son_basari_tarihi": k.son_basari_tarihi,
                "son_hata": k.son_hata,
            }
            for k in kayitlar
        ],
        "son_olaylar": [
            {
                "platform": adlar.get(o.entegrasyon_id, "?"),
                "olay": o.olay,
                "basarili_mi": o.basarili_mi,
                "mesaj": o.mesaj,
                "tarih": o.tarih,
            }
            for o in olaylar
        ],
    }


@router.post("/firmalar/{firma_id}/entegrasyonlar/{platform}/kapat", status_code=204)
async def firma_entegrasyonunu_kapat(
    firma_id: int,
    platform: str,
    request: Request,
    yonetici: User = Depends(platform_gerekli),
    db: AsyncSession = Depends(get_db),
):
    """Acil durum dugmesi: firmanin bir platform baglantisini (ayarlari silmeden) kapatir."""
    await _firma_getir(db, firma_id)
    kayit = (
        await db.execute(
            select(Entegrasyon).where(
                Entegrasyon.tenant_id == firma_id, Entegrasyon.platform == platform
            )
        )
    ).scalar_one_or_none()
    if kayit is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="Entegrasyon bulunamadi")
    if kayit.aktif_mi:
        kayit.aktif_mi = False
        db.add(
            EntegrasyonKaydi(
                tenant_id=firma_id,
                entegrasyon_id=kayit.id,
                olay="platform_kapatti",
                basarili_mi=True,
                mesaj="Platform yoneticisi tarafindan kapatildi",
            )
        )
    _kaydet(db, yonetici, request, "entegrasyon_kapat", firma_id, {"platform": platform})
    await db.commit()


@router.post("/firmalar/{firma_id}/davetler", status_code=status.HTTP_201_CREATED)
async def davet_olustur(
    firma_id: int,
    veri: DavetOlustur,
    request: Request,
    yonetici: User = Depends(platform_gerekli),
    db: AsyncSession = Depends(get_db),
):
    """yeni_kullanici: firmaya yeni bir SAHIP hesabi acan davet. sifre_sifirla: mevcut
    kullanicinin sifresini (istenirse 2FA'sini da) kendi belirledigi yenisiyle degistiren davet.
    Ham token yalnizca bu yanitta gorunur; baglantiyi kisiye guvenli bir kanaldan iletin."""
    tenant = await _firma_getir(db, firma_id)
    if veri.tip == "yeni_kullanici":
        if not veri.email or not veri.ad_soyad:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, detail="E-posta ve ad soyad gerekli")
        if await _eposta_kullanimda(db, veri.email):
            raise HTTPException(
                status.HTTP_409_CONFLICT,
                detail="Bu e-posta adresiyle bir kullanici ya da bekleyen bir davet zaten var",
            )
        davet, token = await _davet_olustur(
            db, yonetici, tenant, tip="yeni_kullanici", email=veri.email, ad_soyad=veri.ad_soyad
        )
        _kaydet(db, yonetici, request, "davet_yeni_sahip", firma_id, {"email": veri.email})
    else:
        if veri.kullanici_id is None:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, detail="kullanici_id gerekli")
        hedef = await _firma_kullanicisi_getir(db, veri.kullanici_id)
        if hedef.tenant_id != firma_id:
            raise HTTPException(status.HTTP_404_NOT_FOUND, detail="Kullanici bulunamadi")
        davet, token = await _davet_olustur(
            db,
            yonetici,
            tenant,
            tip="sifre_sifirla",
            email=hedef.email,
            ad_soyad=hedef.ad_soyad,
            kullanici_id=hedef.id,
            iki_adim_sifirla=veri.iki_adim_sifirla,
        )
        _kaydet(
            db,
            yonetici,
            request,
            "davet_sifre_sifirla",
            firma_id,
            {
                "kullanici_id": hedef.id,
                "email": hedef.email,
                "iki_adim_sifirla": veri.iki_adim_sifirla,
            },
        )
    await db.commit()
    await db.refresh(davet)
    return {**_davet_bilgisi(davet), "token": token}


@router.delete("/davetler/{davet_id}", status_code=status.HTTP_204_NO_CONTENT)
async def davet_iptal(
    davet_id: int,
    request: Request,
    yonetici: User = Depends(platform_gerekli),
    db: AsyncSession = Depends(get_db),
):
    davet = await db.get(Davet, davet_id)
    if davet is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="Davet bulunamadi")
    if davet.kullanildi_tarihi is None:
        davet.iptal_edildi = True
        _kaydet(db, yonetici, request, "davet_iptal", davet.tenant_id, {"email": davet.email})
        await db.commit()


@router.patch("/kullanicilar/{kullanici_id}")
async def kullanici_durumunu_degistir(
    kullanici_id: int,
    veri: KullaniciDurumu,
    request: Request,
    yonetici: User = Depends(platform_gerekli),
    db: AsyncSession = Depends(get_db),
):
    hedef = await _firma_kullanicisi_getir(db, kullanici_id)
    hedef.aktif_mi = veri.aktif_mi
    _kaydet(
        db,
        yonetici,
        request,
        "kullanici_aktif" if veri.aktif_mi else "kullanici_pasif",
        hedef.tenant_id,
        {"kullanici_id": hedef.id, "email": hedef.email},
    )
    await db.commit()
    return {"id": hedef.id, "aktif_mi": hedef.aktif_mi}


@router.post("/kullanicilar/{kullanici_id}/oturumlari-kapat", status_code=204)
async def oturumlari_kapat(
    kullanici_id: int,
    request: Request,
    yonetici: User = Depends(platform_gerekli),
    db: AsyncSession = Depends(get_db),
):
    """token_surumu artar: kullanicinin TUM cihazlardaki oturumlari aninda duser."""
    hedef = await _firma_kullanicisi_getir(db, kullanici_id)
    hedef.token_surumu += 1
    _kaydet(
        db,
        yonetici,
        request,
        "oturumlari_kapat",
        hedef.tenant_id,
        {"kullanici_id": hedef.id, "email": hedef.email},
    )
    await db.commit()


@router.post("/kullanicilar/{kullanici_id}/kilidi-ac")
async def giris_kilidini_ac(
    kullanici_id: int,
    request: Request,
    yonetici: User = Depends(platform_gerekli),
    db: AsyncSession = Depends(get_db),
):
    """5 hatali giristen sonra kilitlenen hesabin (15 dk) kilidini bekletmeden acar."""
    hedef = await _firma_kullanicisi_getir(db, kullanici_id)
    acildi = await giris_korumasi.eposta_kilidini_ac(hedef.email)
    _kaydet(
        db,
        yonetici,
        request,
        "giris_kilidi_ac",
        hedef.tenant_id,
        {"kullanici_id": hedef.id, "email": hedef.email},
    )
    await db.commit()
    return {"acildi": acildi}


# ---------------------------------------------------------------- sistem / denetim / giris


@router.get("/sistem")
async def sistem(_: User = Depends(platform_gerekli), db: AsyncSession = Depends(get_db)):
    return await sistem_durumu.tum_durum(db)


@router.get("/yoneticiler")
async def yoneticiler(_: User = Depends(platform_gerekli), db: AsyncSession = Depends(get_db)):
    liste = (
        (
            await db.execute(
                select(User).where(User.platform_yoneticisi.is_(True)).order_by(User.ad_soyad)
            )
        )
        .scalars()
        .all()
    )
    son_giris = dict(
        (
            await db.execute(
                select(GirisDenemesi.user_id, func.max(GirisDenemesi.tarih))
                .where(GirisDenemesi.basarili_mi.is_(True))
                .group_by(GirisDenemesi.user_id)
            )
        ).all()
    )
    return [
        {
            "id": u.id,
            "ad_soyad": u.ad_soyad,
            "email": u.email,
            "aktif_mi": u.aktif_mi,
            "iki_adim_aktif": u.iki_adim_aktif,
            "son_giris": son_giris.get(u.id),
        }
        for u in liste
    ]


async def _firma_adlari(db: AsyncSession) -> dict[int, str]:
    return dict((await db.execute(select(Tenant.id, Tenant.firma_adi))).all())


@router.get("/denetim")
async def denetim_kaydi(
    firma_id: int | None = None,
    islem: str | None = None,
    limit: int = 200,
    _: User = Depends(platform_gerekli),
    db: AsyncSession = Depends(get_db),
):
    sorgu = select(PlatformIslemi).order_by(PlatformIslemi.id.desc()).limit(min(max(limit, 1), 500))
    if firma_id is not None:
        sorgu = sorgu.where(PlatformIslemi.tenant_id == firma_id)
    if islem:
        sorgu = sorgu.where(PlatformIslemi.islem == islem)
    satirlar = (await db.execute(sorgu)).scalars().all()
    adlar = await _firma_adlari(db)
    yonetici_adlari = dict(
        (
            await db.execute(
                select(User.id, User.ad_soyad).where(User.platform_yoneticisi.is_(True))
            )
        ).all()
    )
    return [
        {**_islem_bilgisi(s, adlar), "yonetici": yonetici_adlari.get(s.user_id)} for s in satirlar
    ]


@router.get("/giris-denemeleri")
async def giris_denemeleri(
    firma_id: int | None = None,
    sadece_basarisiz: bool = False,
    limit: int = 200,
    _: User = Depends(platform_gerekli),
    db: AsyncSession = Depends(get_db),
):
    """Tum firmalarin giris denemeleri (guvenlik izleme). IP tutulmaz (KVKK veri-minimize)."""
    sorgu = select(GirisDenemesi).order_by(GirisDenemesi.id.desc()).limit(min(max(limit, 1), 500))
    if firma_id is not None:
        sorgu = sorgu.where(GirisDenemesi.tenant_id == firma_id)
    if sadece_basarisiz:
        sorgu = sorgu.where(
            GirisDenemesi.basarili_mi.is_(False), GirisDenemesi.olay_tipi != "ikinci_adim_bekl"
        )
    satirlar = (await db.execute(sorgu)).scalars().all()
    adlar = await _firma_adlari(db)
    return [
        {
            "id": s.id,
            "tarih": s.tarih,
            "firma_adi": adlar.get(s.tenant_id) if s.tenant_id else None,
            "email": s.denenen_email,
            "basarili_mi": s.basarili_mi,
            "olay_tipi": s.olay_tipi,
        }
        for s in satirlar
    ]


# ---------------------------------------------------------------- duyuru


@router.post("/duyurular", status_code=status.HTTP_201_CREATED)
async def duyuru_gonder(
    veri: DuyuruGonder,
    request: Request,
    yonetici: User = Depends(platform_gerekli),
    db: AsyncSession = Depends(get_db),
):
    """Secilen (ya da tum aktif) firmalarin duyuru panosuna ayni duyuruyu birakir."""
    sorgu = select(Tenant).where(Tenant.tip == "firma", Tenant.aktif_mi.is_(True))
    if veri.firma_idleri:
        sorgu = sorgu.where(Tenant.id.in_(veri.firma_idleri))
    hedefler = (await db.execute(sorgu)).scalars().all()
    if not hedefler:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, detail="Hedef firma bulunamadi")
    for firma in hedefler:
        db.add(
            Duyuru(
                tenant_id=firma.id,
                baslik=veri.baslik.strip(),
                icerik=veri.icerik.strip(),
                hedef_sube_idleri=[],
                olusturan_kullanici_id=yonetici.id,
            )
        )
    _kaydet(
        db,
        yonetici,
        request,
        "duyuru_gonder",
        None,
        {"baslik": veri.baslik.strip(), "firma_sayisi": len(hedefler)},
    )
    await db.commit()
    return {"gonderilen_firma": len(hedefler)}


@router.get("/duyurular")
async def gonderilen_duyurular(
    _: User = Depends(platform_gerekli), db: AsyncSession = Depends(get_db)
):
    """Platform yoneticilerinin gonderdigi duyurular (ayni baslik+zaman tek satirda toplanir)."""
    zaman = func.date_trunc("minute", Duyuru.olusturulma_tarihi).label("zaman")
    satirlar = (
        await db.execute(
            select(Duyuru.baslik, Duyuru.icerik, zaman, func.count())
            .join(User, User.id == Duyuru.olusturan_kullanici_id)
            .where(User.platform_yoneticisi.is_(True))
            .group_by(Duyuru.baslik, Duyuru.icerik, zaman)
            .order_by(zaman.desc())
            .limit(50)
        )
    ).all()
    return [{"baslik": b, "icerik": i, "tarih": z, "firma_sayisi": n} for b, i, z, n in satirlar]
