from datetime import UTC, datetime, timedelta
from decimal import Decimal

from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app import yetkiler
from app.db import get_db
from app.deps import rol_gerekli, yetki_gerekli
from app.models import Arac, Bilet, Kargo, Sefer, Sube, User
from app.rapor_katalogu import RAPOR_KATALOGU
from app.schemas import BiletYaniti, RaporKatalogGirisiYaniti, SeferOzetYaniti, SubeOzetYaniti

# Faz 2 - Hafta 13: doluluk orani + sefer bazli temel rapor/analiz. Sadece
# yonetim/analiz rolleri gorebilir (sahip/operasyon/muhasebe) - gise gunluk satis
# yapiyor, bu ekrana ihtiyaci yok. (mevcut sefer-ozeti ucu BILINCLI olarak
# rol_gerekli()'de birakildi, degistirilmedi.)
#
# 16 Eylul 2026 (Oasis sentezi): Rapor Katalogu + somut ilk raporlari
# (Ileri Tarihli Satislar, Son Dakika Biletleri, Aboneye Satislar, Iadeler) -
# bu YENI uclar yetki_gerekli(RAPOR_GORUNTULE) kullaniyor (Kasa/Rezervasyon/
# Abone/Sube desenindeki gibi - RAPOR_GORUNTULE zaten seed.py'de operasyon/
# muhasebe gruplarina atanmis durumda).
router = APIRouter(tags=["Raporlar"])

# Gecici sabit - PUAN_BASINA_TUTAR (app/sadakat_entegrasyon.py) ile ayni
# felsefe: ileride Ayarlar merkezinde tenant bazinda yapilandirilabilir hale
# getirilecek, simdilik Ege'yle netlesmemis bir is kurali.
SON_DAKIKA_ESIK_SAAT = 2.0


@router.get("/raporlar/sefer-ozeti", response_model=list[SeferOzetYaniti])
async def sefer_ozeti_raporu(
    baslangic: datetime | None = None,
    bitis: datetime | None = None,
    kullanici: User = Depends(rol_gerekli("sahip", "operasyon", "muhasebe")),
    db: AsyncSession = Depends(get_db),
):
    """Her sefer icin: kac koltuk satildi, doluluk orani (%) ne, toplam gelir ne -
    "sefer bazli ozet" (Hafta 13). Opsiyonel baslangic/bitis ile kalkis_zamani'na
    gore filtrelenebilir (orn. sadece bu haftaki seferler). Arac atanmamis bir
    sefer icin koltuk_sayisi None, doluluk_orani 0.0 doner (henuz olculecek bir
    koltuk sayisi yok)."""
    sefer_sorgusu = select(Sefer).where(Sefer.tenant_id == kullanici.tenant_id)
    if baslangic is not None:
        sefer_sorgusu = sefer_sorgusu.where(Sefer.kalkis_zamani >= baslangic)
    if bitis is not None:
        sefer_sorgusu = sefer_sorgusu.where(Sefer.kalkis_zamani <= bitis)
    seferler = (await db.execute(sefer_sorgusu.order_by(Sefer.kalkis_zamani))).scalars().all()

    arac_sonuc = await db.execute(
        select(Arac.id, Arac.koltuk_sayisi).where(Arac.tenant_id == kullanici.tenant_id)
    )
    koltuk_sayilari = {arac_id: koltuk_sayisi for arac_id, koltuk_sayisi in arac_sonuc.all()}

    bilet_sonuc = await db.execute(
        select(Bilet.sefer_id, func.count(Bilet.id), func.sum(Bilet.fiyat))
        .where(Bilet.tenant_id == kullanici.tenant_id)
        .group_by(Bilet.sefer_id)
    )
    bilet_ozetleri = {sefer_id: (adet, toplam) for sefer_id, adet, toplam in bilet_sonuc.all()}

    sonuc = []
    for sefer in seferler:
        koltuk_sayisi = koltuk_sayilari.get(sefer.arac_id) if sefer.arac_id else None
        satilan, toplam_gelir = bilet_ozetleri.get(sefer.id, (0, None))
        doluluk_orani = round((satilan / koltuk_sayisi) * 100, 1) if koltuk_sayisi else 0.0
        sonuc.append(
            SeferOzetYaniti(
                sefer_id=sefer.id,
                hat_id=sefer.hat_id,
                kalkis_zamani=sefer.kalkis_zamani,
                arac_id=sefer.arac_id,
                koltuk_sayisi=koltuk_sayisi,
                satilan_koltuk_sayisi=satilan,
                doluluk_orani=doluluk_orani,
                toplam_gelir=toplam_gelir if toplam_gelir is not None else Decimal("0.00"),
            )
        )
    return sonuc


@router.get("/raporlar/sube-ozeti", response_model=list[SubeOzetYaniti])
async def sube_ozeti_raporu(
    baslangic: datetime | None = None,
    bitis: datetime | None = None,
    kullanici: User = Depends(rol_gerekli("sahip", "operasyon", "muhasebe")),
    db: AsyncSession = Depends(get_db),
):
    """4 Ekim 2026 (Ege, "firma sahibi subelere gore satis analizlerini de
    gormek istiyor" istegi): sube bazinda satis ozeti - Bilet.satan_kullanici_id
    ve Kargo.olusturan_kullanici_id, User.sube_id'ye OUTER JOIN edilerek her
    satisin hangi subeye ait oldugu TURETILIYOR (Bilet/Kargo'nun kendisinde
    sube_id yok, bilet.py::biletleri_ara'daki "Satis Yeri" turetmesiyle AYNI
    desen). sefer-ozeti ucunun aksine (orada durum filtrelenmiyor), burada
    SADECE durum="aktif" biletler sayiliyor - bu rapor "satis analizi" oldugu
    icin iptal edilmis biletlerin geliri gercek gelire dahil edilmemeli
    (bilincli bir fark, eski raporda duzeltilmedi). Tarih filtresi (opsiyonel)
    sefer kalkis zamanina degil, satisin/kaydin KENDI olusturulma_tarihi'ne
    gore - bu "hangi sube ne zaman sattı" sorusuna cevap, "hangi sefer ne
    zaman kalkti" sorusuna degil."""
    bilet_sorgu = (
        select(User.sube_id, func.count(Bilet.id), func.sum(Bilet.fiyat))
        .select_from(Bilet)
        .outerjoin(User, User.id == Bilet.satan_kullanici_id)
        .where(Bilet.tenant_id == kullanici.tenant_id, Bilet.durum == "aktif")
    )
    if baslangic is not None:
        bilet_sorgu = bilet_sorgu.where(Bilet.olusturulma_tarihi >= baslangic)
    if bitis is not None:
        bilet_sorgu = bilet_sorgu.where(Bilet.olusturulma_tarihi <= bitis)
    bilet_satirlari = (await db.execute(bilet_sorgu.group_by(User.sube_id))).all()

    kargo_sorgu = (
        select(User.sube_id, func.count(Kargo.id), func.sum(Kargo.ucret))
        .select_from(Kargo)
        .outerjoin(User, User.id == Kargo.olusturan_kullanici_id)
        .where(Kargo.tenant_id == kullanici.tenant_id)
    )
    if baslangic is not None:
        kargo_sorgu = kargo_sorgu.where(Kargo.olusturulma_tarihi >= baslangic)
    if bitis is not None:
        kargo_sorgu = kargo_sorgu.where(Kargo.olusturulma_tarihi <= bitis)
    kargo_satirlari = (await db.execute(kargo_sorgu.group_by(User.sube_id))).all()

    subeler = (
        (await db.execute(select(Sube).where(Sube.tenant_id == kullanici.tenant_id)))
        .scalars()
        .all()
    )
    sube_adlari = {s.id: s.ad for s in subeler}

    kullanici_sayilari_sonuc = await db.execute(
        select(User.sube_id, func.count(User.id))
        .where(User.tenant_id == kullanici.tenant_id, User.aktif_mi.is_(True))
        .group_by(User.sube_id)
    )
    kullanici_sayilari = {sube_id: sayi for sube_id, sayi in kullanici_sayilari_sonuc.all()}

    bilet_harita = {
        sube_id: (adet or 0, toplam if toplam is not None else Decimal("0.00"))
        for sube_id, adet, toplam in bilet_satirlari
    }
    kargo_harita = {
        sube_id: (adet or 0, toplam if toplam is not None else Decimal("0.00"))
        for sube_id, adet, toplam in kargo_satirlari
    }

    tum_sube_idler = (
        set(bilet_harita) | set(kargo_harita) | set(kullanici_sayilari) | set(sube_adlari)
    )

    sonuc = []
    for sube_id in tum_sube_idler:
        bilet_sayisi, bilet_geliri = bilet_harita.get(sube_id, (0, Decimal("0.00")))
        kargo_sayisi, kargo_geliri = kargo_harita.get(sube_id, (0, Decimal("0.00")))
        sonuc.append(
            SubeOzetYaniti(
                sube_id=sube_id,
                sube_adi=(
                    sube_adlari.get(sube_id, "Atanmamış") if sube_id is not None else "Atanmamış"
                ),
                kullanici_sayisi=kullanici_sayilari.get(sube_id, 0),
                bilet_sayisi=bilet_sayisi,
                bilet_geliri=bilet_geliri,
                kargo_sayisi=kargo_sayisi,
                kargo_geliri=kargo_geliri,
                toplam_gelir=bilet_geliri + kargo_geliri,
            )
        )
    sonuc.sort(key=lambda s: s.toplam_gelir, reverse=True)
    return sonuc


@router.get("/raporlar/katalog", response_model=list[RaporKatalogGirisiYaniti])
async def rapor_katalogunu_getir(
    kullanici: User = Depends(yetki_gerekli(yetkiler.RAPOR_GORUNTULE)),
):
    """Rapor Kataloğu'nun metadata listesi - bkz. app/rapor_katalogu.py modul
    docstring'i. Gerçek rapor sonuçları için her girişin altındaki ayrı
    endpoint'ler çağrılmalı (örn. GET /raporlar/ileri-tarihli-satislar)."""
    return RAPOR_KATALOGU


@router.get("/raporlar/ileri-tarihli-satislar", response_model=list[BiletYaniti])
async def ileri_tarihli_satislar_raporu(
    kullanici: User = Depends(yetki_gerekli(yetkiler.RAPOR_GORUNTULE)),
    db: AsyncSession = Depends(get_db),
):
    """Kalkis tarihi henuz GELMEMIS seferler icin yapilmis AKTIF (iptal
    edilmemis) satislar - "ileri tarihli" burada bilet kesim tarihini degil,
    seferin kendisinin gelecekte olmasini ifade ediyor."""
    simdi = datetime.now(UTC)
    sonuc = await db.execute(
        select(Bilet)
        .join(Sefer, Bilet.sefer_id == Sefer.id)
        .where(
            Bilet.tenant_id == kullanici.tenant_id,
            Bilet.durum == "aktif",
            Sefer.kalkis_zamani > simdi,
        )
        .order_by(Sefer.kalkis_zamani)
    )
    return sonuc.scalars().all()


@router.get("/raporlar/son-dakika-biletleri", response_model=list[BiletYaniti])
async def son_dakika_biletleri_raporu(
    esik_saat: float = SON_DAKIKA_ESIK_SAAT,
    kullanici: User = Depends(yetki_gerekli(yetkiler.RAPOR_GORUNTULE)),
    db: AsyncSession = Depends(get_db),
):
    """'Son dakika' = bilet, seferin kalkisina esik_saat ya da daha az kala
    kesilmis (bilet.olusturulma_tarihi ile sefer.kalkis_zamani arasindaki
    fark). Iki tarih farkini esikle karsilastirmak SQL tarafinda veritabani-
    spesifik interval sozdizimi gerektirdigi icin - Duyurular'daki JSON
    hedef_sube_idleri filtrelemesiyle AYNI gerekceyle - bu hesaplama Python
    tarafinda yapiliyor; bir firmanin toplam aktif bilet sayisi bu olcekte
    performans sorunu yaratmaz."""
    sonuc = await db.execute(
        select(Bilet, Sefer.kalkis_zamani)
        .join(Sefer, Bilet.sefer_id == Sefer.id)
        .where(Bilet.tenant_id == kullanici.tenant_id, Bilet.durum == "aktif")
    )
    esik = timedelta(hours=esik_saat)
    return [
        bilet
        for bilet, kalkis_zamani in sonuc.all()
        if timedelta(0) <= (kalkis_zamani - bilet.olusturulma_tarihi) <= esik
    ]


@router.get("/raporlar/aboneye-satislar", response_model=list[BiletYaniti])
async def aboneye_satislar_raporu(
    kullanici: User = Depends(yetki_gerekli(yetkiler.RAPOR_GORUNTULE)),
    db: AsyncSession = Depends(get_db),
):
    sonuc = await db.execute(
        select(Bilet)
        .where(Bilet.tenant_id == kullanici.tenant_id, Bilet.abone_id.isnot(None))
        .order_by(Bilet.olusturulma_tarihi.desc())
    )
    return sonuc.scalars().all()


@router.get("/raporlar/iadeler", response_model=list[BiletYaniti])
async def iadeler_raporu(
    baslangic: datetime | None = None,
    bitis: datetime | None = None,
    kullanici: User = Depends(yetki_gerekli(yetkiler.RAPOR_GORUNTULE)),
    db: AsyncSession = Depends(get_db),
):
    """Opsiyonel baslangic/bitis, iptal_tarihi'ne gore filtreler (orn.
    sadece bu ayki iadeler)."""
    sorgu = select(Bilet).where(Bilet.tenant_id == kullanici.tenant_id, Bilet.durum == "iptal")
    if baslangic is not None:
        sorgu = sorgu.where(Bilet.iptal_tarihi >= baslangic)
    if bitis is not None:
        sorgu = sorgu.where(Bilet.iptal_tarihi <= bitis)
    sonuc = await db.execute(sorgu.order_by(Bilet.iptal_tarihi.desc()))
    return sonuc.scalars().all()
