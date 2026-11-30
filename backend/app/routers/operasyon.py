from datetime import UTC, datetime, timedelta
from datetime import date as date_type
from datetime import time as time_type
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app import fiyat_kontrol, uetds_bildirim
from app.canli_yayin import guncelleme_yayinla
from app.db import get_db
from app.deps import get_current_user, rol_gerekli
from app.kilit import (
    KILIT_SURESI_SANIYE,
    kilidi_ac,
    koltugu_kilitle,
    sefer_kilitli_koltuklari_getir,
)
from app.models import (
    Arac,
    Bilet,
    DuzenliSeferSablonu,
    Hat,
    Koltuk,
    Personel,
    Rezervasyon,
    Sefer,
    User,
)
from app.models.operasyon import koltuk_haritasi_uret
from app.schemas import (
    AracGuncelle,
    AracOlustur,
    AracYaniti,
    DuzenliSeferSablonuGuncelle,
    DuzenliSeferSablonuOlustur,
    DuzenliSeferSablonuYaniti,
    DuzenliSeferUretimYaniti,
    KilitYaniti,
    KoltukYaniti,
    MesajYaniti,
    PersonelGuncelle,
    PersonelOlustur,
    PersonelYaniti,
    SeferAtama,
    SeferIptal,
    SeferIptalYaniti,
    SeferListeYaniti,
    SeferOlustur,
    SeferTabanFiyatGuncelle,
    SeferYaniti,
)

# 1 Ekim 2026 (Ege, duzenli/tekrarlayan sefer istegi): tum kalip saatleri
# Turkiye yerel saati olarak yorumlanir (sunucu/DB UTC tutuyor olsa bile) -
# bu alan ticari olarak hep Turkiye operasyonu, tarayici saat dilimine
# guvenmek (tek seferlik Sefer Ekle formunda oldugu gibi) burada mumkun
# degil, cunku uretim sunucu tarafinda (arka planda/otomatik) calisiyor.
TURKIYE_SAAT_DILIMI = ZoneInfo("Europe/Istanbul")
# "Kayan N haftalik pencere" - bkz. POST /seferler/duzenli/uret-tumunu.
DUZENLI_SEFER_PENCERE_HAFTA = 8

# Faz 1 - Hafta 7: filo (arac), personel (sofor/muavin) ve sefer yonetimi.
# Faz 1 - Hafta 8: arac olusturulunca otomatik koltuk haritasi uretimi + sefere gore
# koltuk haritasi goruntuleme.
# Faz 1 - Hafta 9: Redis ile 3 dakikalik koltuk kilitleme (odeme adimina gecerken).
# Okuma (GET) herkese acik (gise de sefer bilgisine erisebilmeli), yazma (POST/PATCH)
# sadece sahip/operasyon (filo/personel/sefer planlamasi), kilitleme sahip/gise/operasyon
# (bilet satisina yakin roller - muhasebe koltuk kilitlemez).
router = APIRouter(tags=["Filo, Personel ve Sefer"])


@router.post("/araclar", response_model=AracYaniti, status_code=status.HTTP_201_CREATED)
async def arac_ekle(
    veri: AracOlustur,
    kullanici: User = Depends(rol_gerekli("sahip", "operasyon")),
    db: AsyncSession = Depends(get_db),
):
    await _murettebati_dogrula(db, veri.model_dump(), kullanici.tenant_id)
    arac = Arac(tenant_id=kullanici.tenant_id, **veri.model_dump())
    db.add(arac)
    await db.flush()  # arac.id'yi koltuklari olustururken kullanmak icin

    for koltuk_verisi in koltuk_haritasi_uret(arac.koltuk_duzeni, arac.koltuk_sayisi):
        db.add(Koltuk(arac_id=arac.id, **koltuk_verisi))

    await db.commit()
    await db.refresh(arac)
    return arac


@router.get("/araclar", response_model=list[AracYaniti])
async def araclari_listele(
    kullanici: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    sonuc = await db.execute(
        select(Arac).where(Arac.tenant_id == kullanici.tenant_id, Arac.aktif_mi.is_(True))
    )
    return sonuc.scalars().all()


@router.patch("/araclar/{arac_id}", response_model=AracYaniti)
async def arac_guncelle(
    arac_id: int,
    veri: AracGuncelle,
    kullanici: User = Depends(rol_gerekli("sahip", "operasyon")),
    db: AsyncSession = Depends(get_db),
):
    """Hafta 12: filo yonetimi ekrani - plaka, bakim notlari ve aktif/pasif durumu
    guncellenebilir. Koltuk duzeni/sayisi kasitli olarak degistirilemez (bkz.
    AracGuncelle docstring'i).

    27 Eylul 2026 (Filo Mimari Entegrasyonu): eskiden her alan icin ayri
    `if veri.X is not None` satiri vardi - bu, Murettebat Atamalari
    panelindeki "Secilmedi" (kaptan_id/ikinci_sofor_id/host_muavin_id'yi
    GERCEKTEN null'a cekme) akisini KIRARDI, cunku None hem "gonderilmedi"
    hem "bilerek null yapildi" anlamina gelirdi. personel_guncelle'deki
    (asagida) AYNI `exclude_unset=True` deseni buraya da tasindi."""
    arac = await _tenant_kaydini_getir(db, Arac, arac_id, kullanici.tenant_id)
    guncellemeler = veri.model_dump(exclude_unset=True)
    await _murettebati_dogrula(db, guncellemeler, kullanici.tenant_id)
    for alan, deger in guncellemeler.items():
        setattr(arac, alan, deger)

    await db.commit()
    await db.refresh(arac)
    return arac


@router.post("/araclar/{arac_id}/koltuk-haritasi-olustur", response_model=MesajYaniti)
async def arac_koltuk_haritasi_olustur(
    arac_id: int,
    kullanici: User = Depends(rol_gerekli("sahip", "operasyon")),
    db: AsyncSession = Depends(get_db),
):
    """14 Eylul 2026, Hafta 18 - gercek bir veri butunlugu sorunu bulundu:
    normalde SADECE POST /araclar bir aracin fiziksel koltuk haritasini
    (Koltuk satirlari) otomatik uretir (bkz. koltuk_haritasi_uret()). Ama
    toplu/manuel arac ekleme yollariyla (orn. filoya toplu ic/disa aktarim,
    dogrudan SQL) olusturulan araclarin koltuk_duzeni/koltuk_sayisi alanlari
    dolu olsa bile HIC koltuk satiri olmayabilir - test ortamimizda 305
    aractan birinin (arac_id=2, koltuk_sayisi=45) tam olarak bu durumda
    oldugu tespit edildi (0 gercek koltuk satiri), bu da o aracin atandigi
    seferlerde koltuk kilitleme/bilet kesmeyi imkansiz kiliyordu.

    Bu endpoint, VAR OLAN bir aracin koltuk haritasini SONRADAN uretmek icin
    var - ayni koltuk_haritasi_uret() algoritmasini kullanir, POST /araclar
    ile birebir ayni sonucu verir. KASITLI OLARAK idempotent DEGIL: aracin
    zaten koltugu varsa 409 doner ve HICBIR SEYE dokunmaz - var olan
    koltuk/kilit/bilet verisinin uzerine asla yazilmaz."""
    arac = await _tenant_kaydini_getir(db, Arac, arac_id, kullanici.tenant_id)

    mevcut_sayisi = (
        await db.execute(select(func.count()).select_from(Koltuk).where(Koltuk.arac_id == arac_id))
    ).scalar()
    if mevcut_sayisi:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Bu aracin zaten {mevcut_sayisi} koltugu var - uzerine yazilmadi",
        )

    for koltuk_verisi in koltuk_haritasi_uret(arac.koltuk_duzeni, arac.koltuk_sayisi):
        db.add(Koltuk(arac_id=arac.id, **koltuk_verisi))
    await db.commit()

    return MesajYaniti(mesaj=f"{arac.koltuk_sayisi} koltukluk harita uretildi")


@router.post("/personel", response_model=PersonelYaniti, status_code=status.HTTP_201_CREATED)
async def personel_ekle(
    veri: PersonelOlustur,
    kullanici: User = Depends(rol_gerekli("sahip", "operasyon")),
    db: AsyncSession = Depends(get_db),
):
    if veri.gorev not in ("sofor", "muavin"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="gorev sadece 'sofor' veya 'muavin' olabilir",
        )
    personel = Personel(tenant_id=kullanici.tenant_id, **veri.model_dump())
    db.add(personel)
    await db.commit()
    await db.refresh(personel)
    return personel


@router.get("/personel", response_model=list[PersonelYaniti])
async def personeli_listele(
    kullanici: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    sonuc = await db.execute(
        select(Personel).where(
            Personel.tenant_id == kullanici.tenant_id, Personel.aktif_mi.is_(True)
        )
    )
    return sonuc.scalars().all()


@router.patch("/personel/{personel_id}", response_model=PersonelYaniti)
async def personel_guncelle(
    personel_id: int,
    veri: PersonelGuncelle,
    kullanici: User = Depends(rol_gerekli("sahip", "operasyon")),
    db: AsyncSession = Depends(get_db),
):
    """16 Eylul 2026 (Oasis sentezi): daha once HIC PATCH ucu yoktu - en cok
    belge_gecerlilik_tarihi'ni girip/yenileyebilmek icin eklendi (bkz.
    app/routers/dashboard.py::kritik_aksiyonlari_getir)."""
    personel = await _tenant_kaydini_getir(db, Personel, personel_id, kullanici.tenant_id)
    for alan, deger in veri.model_dump(exclude_unset=True).items():
        setattr(personel, alan, deger)
    await db.commit()
    await db.refresh(personel)
    return personel


async def _tenant_kaydini_getir(db: AsyncSession, model, kayit_id: int, tenant_id: int):
    """Verilen id'nin GERCEKTEN bu tenant'a ait oldugunu dogrular - baska bir firmanin
    aracini/personelini/hattini sefere atamayi engellemek icin (tenant izolasyonu)."""
    kayit = await db.get(model, kayit_id)
    if kayit is None or kayit.tenant_id != tenant_id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"{model.__name__} bulunamadi (id={kayit_id})",
        )
    return kayit


# Murettebat (personel) referansi tasiyan alanlar: Arac.kaptan_id/ikinci_sofor_id/host_muavin_id ve
# DuzenliSeferSablonu.sofor_id/muavin_id. Istekten gelen bu id'lerin baska firmanin personeline
# isaret etmesi engellenir (yoksa sefer uretilince yabanci personel U-ETDS'ye bu firma adina
# bildirilebilirdi).
_MURETTEBAT_ALANLARI = ("kaptan_id", "ikinci_sofor_id", "host_muavin_id", "sofor_id", "muavin_id")


async def _murettebati_dogrula(db: AsyncSession, alanlar: dict, tenant_id: int) -> None:
    for ad in _MURETTEBAT_ALANLARI:
        if alanlar.get(ad) is not None:
            await _tenant_kaydini_getir(db, Personel, alanlar[ad], tenant_id)


def _duzenli_sablondan_sefer_uret(
    sablon: DuzenliSeferSablonu, hedef_tarih: date_type
) -> list[Sefer]:
    """1 Ekim 2026: bir DuzenliSeferSablonu'nun son_uretilen_tarih'inden
    (ya da hic uretim yapilmadiysa bugunden) hedef_tarih'e kadar, kalibin
    haftanin_gunleri'ne denk gelen her gun icin BAGIMSIZ bir Sefer nesnesi
    uretir (henuz DB'ye eklenmez/commit edilmez - cagiran fonksiyon
    db.add_all() + commit yapar). Idempotent: sablon.son_uretilen_tarih
    yer imini de GUNCELLER (ayni cagri ile ayni araligi IKINCI KEZ
    calistirmak sifir yeni sefer uretir). Kalipta SONRADAN yapilan bir
    degisiklik (gun/saat/arac) sadece bu fonksiyonun bir SONRAKI cagrisinda
    uretilecek yeni tarihlere yansir - zaten uretilmis Sefer satirlari asla
    geriye donuk guncellenmez."""
    baslangic = (
        (sablon.son_uretilen_tarih + timedelta(days=1))
        if sablon.son_uretilen_tarih
        else date_type.today()
    )
    if baslangic > hedef_tarih:
        return []

    yeni_seferler: list[Sefer] = []
    gun = baslangic
    while gun <= hedef_tarih:
        if gun.weekday() in sablon.haftanin_gunleri:
            yerel_kalkis = datetime.combine(
                gun, time_type(sablon.kalkis_saat, sablon.kalkis_dakika), tzinfo=TURKIYE_SAAT_DILIMI
            )
            yeni_seferler.append(
                Sefer(
                    tenant_id=sablon.tenant_id,
                    hat_id=sablon.hat_id,
                    arac_id=sablon.arac_id,
                    sofor_id=sablon.sofor_id,
                    muavin_id=sablon.muavin_id,
                    kalkis_zamani=yerel_kalkis.astimezone(UTC),
                    taban_fiyat=sablon.taban_fiyat,
                    duzenli_sefer_sablonu_id=sablon.id,
                )
            )
        gun += timedelta(days=1)

    sablon.son_uretilen_tarih = hedef_tarih
    return yeni_seferler


def _haftanin_gunlerini_dogrula(gunler: list[int]) -> None:
    if not gunler:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail="En az bir gun secilmelidir."
        )
    if any(g < 0 or g > 6 for g in gunler):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Gecersiz gun degeri - 0 (Pazartesi) ile 6 (Pazar) arasinda olmalidir.",
        )


@router.post(
    "/seferler/duzenli",
    response_model=DuzenliSeferSablonuYaniti,
    status_code=status.HTTP_201_CREATED,
)
async def duzenli_sefer_sablonu_olustur(
    veri: DuzenliSeferSablonuOlustur,
    kullanici: User = Depends(rol_gerekli("sahip", "operasyon")),
    db: AsyncSession = Depends(get_db),
):
    """Yeni bir duzenli sefer kalibi olusturur VE hemen ardindan ilk
    DUZENLI_SEFER_PENCERE_HAFTA haftalik pencereyi (bugunden itibaren)
    gercek Sefer satirlariyla doldurur - Ege kalibi kaydettigi anda
    Seferler listesinde gercek kayitlari gormeye baslar, ayrica bir
    "uret" adimina gerek yok."""
    _haftanin_gunlerini_dogrula(veri.haftanin_gunleri)
    await _tenant_kaydini_getir(db, Hat, veri.hat_id, kullanici.tenant_id)
    if veri.arac_id is not None:
        await _tenant_kaydini_getir(db, Arac, veri.arac_id, kullanici.tenant_id)
    await _murettebati_dogrula(db, veri.model_dump(), kullanici.tenant_id)

    sablon = DuzenliSeferSablonu(tenant_id=kullanici.tenant_id, **veri.model_dump())
    db.add(sablon)
    await db.flush()

    hedef_tarih = date_type.today() + timedelta(weeks=DUZENLI_SEFER_PENCERE_HAFTA)
    db.add_all(_duzenli_sablondan_sefer_uret(sablon, hedef_tarih))

    await db.commit()
    await db.refresh(sablon)
    return sablon


@router.get("/seferler/duzenli", response_model=list[DuzenliSeferSablonuYaniti])
async def duzenli_sefer_sablonlarini_listele(
    kullanici: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    sonuc = await db.execute(
        select(DuzenliSeferSablonu)
        .where(DuzenliSeferSablonu.tenant_id == kullanici.tenant_id)
        .order_by(DuzenliSeferSablonu.olusturulma_tarihi.desc())
    )
    return sonuc.scalars().all()


@router.patch("/seferler/duzenli/{sablon_id}", response_model=DuzenliSeferSablonuYaniti)
async def duzenli_sefer_sablonu_guncelle(
    sablon_id: int,
    veri: DuzenliSeferSablonuGuncelle,
    kullanici: User = Depends(rol_gerekli("sahip", "operasyon")),
    db: AsyncSession = Depends(get_db),
):
    """Kalibi gunceller (gun/saat/arac/sofor/muavin/aktif_mi - ornegin
    aktif_mi=False yeni uretimi durdurur). Onemli: bu uc daha once
    uretilmis HICBIR Sefer satirina DOKUNMAZ - sadece bundan sonraki
    uret-tumunu cagrilarinda kullanilacak kalibi degistirir (Ege'nin
    acik tercihi, bkz. DuzenliSeferSablonu docstring'i)."""
    sablon = await _tenant_kaydini_getir(db, DuzenliSeferSablonu, sablon_id, kullanici.tenant_id)
    guncellemeler = veri.model_dump(exclude_unset=True)

    if "haftanin_gunleri" in guncellemeler:
        _haftanin_gunlerini_dogrula(guncellemeler["haftanin_gunleri"])
    if guncellemeler.get("hat_id") is not None:
        await _tenant_kaydini_getir(db, Hat, guncellemeler["hat_id"], kullanici.tenant_id)
    if guncellemeler.get("arac_id") is not None:
        await _tenant_kaydini_getir(db, Arac, guncellemeler["arac_id"], kullanici.tenant_id)
    await _murettebati_dogrula(db, guncellemeler, kullanici.tenant_id)

    for alan, deger in guncellemeler.items():
        setattr(sablon, alan, deger)
    await db.commit()
    await db.refresh(sablon)
    return sablon


@router.post("/seferler/duzenli/uret-tumunu", response_model=DuzenliSeferUretimYaniti)
async def duzenli_seferleri_hepsini_uret(
    kullanici: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """1 Ekim 2026: 'kayan 8 haftalik pencere' - bu projede gercek bir
    arkaplan zamanlayici (cron/Celery) yok, bu yuzden pencere Ege
    uygulamayi HER ACTIGINDA sessizce tazeleniyor (bkz. VeriContext.jsx
    ilk yukleme) - idempotent: zaten uretilmis tarihler (son_uretilen_
    tarih yer imi sayesinde) TEKRAR uretilmez, bu yuzden sik cagrilmasi
    (orn. her sayfa yuklemesinde) zararsiz ve ucuzdur. Herhangi bir
    GIRIS YAPMIS kullanici tetikleyebilir (GET /seferler ile ayni
    yetki seviyesi) - zaten SADECE sahip/operasyon'un onayladigi/
    olusturdugu kaliplari gercek seferlere donusturuyor, yeni bir
    yetkilendirme kararı almiyor."""
    sonuc = await db.execute(
        select(DuzenliSeferSablonu).where(
            DuzenliSeferSablonu.tenant_id == kullanici.tenant_id,
            DuzenliSeferSablonu.aktif_mi.is_(True),
        )
    )
    sablonlar = sonuc.scalars().all()

    hedef_tarih = date_type.today() + timedelta(weeks=DUZENLI_SEFER_PENCERE_HAFTA)
    toplam = 0
    for sablon in sablonlar:
        yeni_seferler = _duzenli_sablondan_sefer_uret(sablon, hedef_tarih)
        db.add_all(yeni_seferler)
        toplam += len(yeni_seferler)

    await db.commit()
    return DuzenliSeferUretimYaniti(uretilen_sefer_sayisi=toplam)


@router.post("/seferler", response_model=SeferYaniti, status_code=status.HTTP_201_CREATED)
async def sefer_olustur(
    veri: SeferOlustur,
    kullanici: User = Depends(rol_gerekli("sahip", "operasyon")),
    db: AsyncSession = Depends(get_db),
):
    await _tenant_kaydini_getir(db, Hat, veri.hat_id, kullanici.tenant_id)
    if veri.arac_id is not None:
        await _tenant_kaydini_getir(db, Arac, veri.arac_id, kullanici.tenant_id)

    sefer = Sefer(tenant_id=kullanici.tenant_id, **veri.model_dump())
    db.add(sefer)
    await db.commit()
    await db.refresh(sefer)
    return sefer


@router.get("/seferler", response_model=list[SeferListeYaniti])
async def seferleri_listele(
    kullanici: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """23 Eylul 2026 (Ege, sol paneldeki sefer kartlarina "Doluluk Oranı"
    rozeti eklenmesi istegi): yanit artik SeferListeYaniti - SeferYaniti'ne
    `satilan_koltuk_sayisi` eklenmis hali. Aracin koltuk kapasitesi burada
    donmuyor (frontend zaten ayri /araclar cagrisindan biliyor), o yuzden
    burada TEK bir ek sorgu yeterli: her sefer_id icin aktif bilet sayisi,
    tek bir GROUP BY ile (N+1 sorgudan kacinmak icin - bkz. ayni desen
    app/routers/raporlar.py::sefer_ozeti_raporu, ama o TUM biletleri sayiyor,
    burasi bilerek SADECE aktif olanlari sayiyor - gercek zamanli doluluk
    icin iptal edilmis bir bilet koltugu tekrar bosaltmis sayilmali)."""
    sonuc = await db.execute(select(Sefer).where(Sefer.tenant_id == kullanici.tenant_id))
    seferler = sonuc.scalars().all()

    bilet_sonuc = await db.execute(
        select(Bilet.sefer_id, func.count(Bilet.id))
        .where(Bilet.tenant_id == kullanici.tenant_id, Bilet.durum == "aktif")
        .group_by(Bilet.sefer_id)
    )
    satilan_sayilari = dict(bilet_sonuc.all())

    return [
        SeferListeYaniti(
            **SeferYaniti.model_validate(sefer).model_dump(),
            satilan_koltuk_sayisi=satilan_sayilari.get(sefer.id, 0),
        )
        for sefer in seferler
    ]


@router.patch("/seferler/{sefer_id}/atama", response_model=SeferYaniti)
async def sefere_atama_yap(
    sefer_id: int,
    veri: SeferAtama,
    kullanici: User = Depends(rol_gerekli("sahip", "operasyon")),
    db: AsyncSession = Depends(get_db),
):
    """Bir sefere arac/sofor/muavin atar (ya da degistirir) - alanlardan sadece
    doldurulanlar guncellenir, bos birakilanlar oldugu gibi kalir."""
    sefer = await _tenant_kaydini_getir(db, Sefer, sefer_id, kullanici.tenant_id)
    # Faz 3, Hafta 21: sefer TAMAMEN iptal edilmisse (bkz. POST /seferler/{id}/iptal)
    # artik atama degistirilemez - iptal edilmis bir sefere arac/personel atamak
    # mantiksiz.
    if sefer.durum == "iptal":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Bu sefer iptal edildi, atama degistirilemez.",
        )

    # Faz 3, Hafta 21: U-ETDS'ye plaka degisikligi bildirebilmek icin, aracin
    # GERCEKTEN degisip degismedigini VE sefer'in bu degisiklikten ONCE zaten
    # bildirilmis olup olmadigini asagida guncellemeden ONCE not ediyoruz.
    eski_arac_id = sefer.arac_id
    sefer_daha_once_bildirilmisti = sefer.uetds_sefer_referans_no is not None
    arac_degisti = (
        veri.arac_id is not None and eski_arac_id is not None and veri.arac_id != eski_arac_id
    )
    # Faz 3, Hafta 21 (2): personelIptal icin de AYNI mantik - sofor/muavin
    # GERCEKTEN degisip degismedigini guncellemeden ONCE not ediyoruz.
    eski_sofor_id = sefer.sofor_id
    eski_muavin_id = sefer.muavin_id
    sofor_degisti = (
        veri.sofor_id is not None and eski_sofor_id is not None and veri.sofor_id != eski_sofor_id
    )
    muavin_degisti = (
        veri.muavin_id is not None
        and eski_muavin_id is not None
        and veri.muavin_id != eski_muavin_id
    )

    if veri.arac_id is not None:
        await _tenant_kaydini_getir(db, Arac, veri.arac_id, kullanici.tenant_id)
        sefer.arac_id = veri.arac_id
    if veri.sofor_id is not None:
        await _tenant_kaydini_getir(db, Personel, veri.sofor_id, kullanici.tenant_id)
        sefer.sofor_id = veri.sofor_id
    if veri.muavin_id is not None:
        await _tenant_kaydini_getir(db, Personel, veri.muavin_id, kullanici.tenant_id)
        sefer.muavin_id = veri.muavin_id

    await db.commit()
    await db.refresh(sefer)

    # Faz 3, Hafta 18: her atama sonrasi, hazir olan (hat kodu + tahmini sure +
    # arac dolu) seferler icin U-ETDS bildirimini otomatik dene. Bu ASLA atama
    # islemini basarisiz kilmaz - uetds_bildirim.py icindeki fonksiyonlar hicbir
    # exception yukseltmez, sadece uetds_bildirimler tablosuna sonucu yazar.
    sonuc = await db.execute(
        select(Sefer)
        .where(Sefer.id == sefer.id)
        .options(selectinload(Sefer.hat), selectinload(Sefer.arac))
    )
    sefer_tam = sonuc.scalar_one()
    await uetds_bildirim.sefer_bildirimini_dene(db, sefer_tam)

    # Faz 3, Hafta 21: arac GERCEKTEN degistiyse (ilk atama degil, DEGISIKLIK)
    # ve sefer bu degisiklikten once zaten bildirilmisti - bakanliga plaka
    # degisikligini ayrica bildir (seferPlakaDegistir). Ilk atamada buna gerek
    # yok - dogru plaka zaten seferEkleYerKodlu ile gonderiliyor.
    if arac_degisti and sefer_daha_once_bildirilmisti:
        await uetds_bildirim.arac_degisikligini_bildir(db, sefer_tam)

    # Faz 3, Hafta 21 (2): sofor/muavin GERCEKTEN degistiyse (ilk atama degil),
    # eski personelin bildirimini iptal etmeyi dene - asagidaki yeni-personel
    # bildirim dongusunden ONCE, boylece bakanlik tarafinda eski/yeni personel
    # ayni anda "atanmis" gorunmesin (kisa bir sure cakisabilir ama sira boyle
    # daha dogru).
    if sofor_degisti and eski_sofor_id is not None:
        eski_sofor = await db.get(Personel, eski_sofor_id)
        if eski_sofor is not None:
            await uetds_bildirim.personel_degisikligini_bildir(db, sefer_tam, eski_sofor)
    if muavin_degisti and eski_muavin_id is not None:
        eski_muavin = await db.get(Personel, eski_muavin_id)
        if eski_muavin is not None:
            await uetds_bildirim.personel_degisikligini_bildir(db, sefer_tam, eski_muavin)

    for personel_id in (sefer_tam.sofor_id, sefer_tam.muavin_id):
        if personel_id is not None:
            personel = await db.get(Personel, personel_id)
            if personel is not None:
                await uetds_bildirim.personel_bildirimini_dene(db, sefer_tam, personel)

    await db.refresh(sefer)
    return sefer


@router.patch("/seferler/{sefer_id}/taban-fiyat", response_model=SeferYaniti)
async def sefer_taban_fiyati_guncelle(
    sefer_id: int,
    veri: SeferTabanFiyatGuncelle,
    kullanici: User = Depends(rol_gerekli("sahip", "operasyon")),
    db: AsyncSession = Depends(get_db),
):
    """22 Eylul 2026 (Ege, pazarlik ozelligi): HatGuncelle (PATCH /hatlar/{id})
    ile AYNI kucuk-tek-alan desen - sefer olusturulduktan SONRA da taban
    fiyat degistirilebilsin/kaldirilsin diye (None gonderilirse taban fiyat
    temizlenir, satis formu tekrar Ucret tablosuna doner).

    4 Ekim 2026 (Ege, "tavan fiyat / %30 taban fiyat" istegi): veri.taban_fiyat
    DOLU gonderilirse (temizleme DEGIL), hattin tavan_fiyat'ina gore %30
    taban kontrolu yapilir (bkz. app/fiyat_kontrol.py) - Ege'nin orijinal
    isteginin "ne seferler kısmından" ayagi burasi."""
    sefer = await _tenant_kaydini_getir(db, Sefer, sefer_id, kullanici.tenant_id)
    if veri.taban_fiyat is not None:
        hat = await _tenant_kaydini_getir(db, Hat, sefer.hat_id, kullanici.tenant_id)
        fiyat_kontrol.tavan_fiyat_kontrol_et(hat, veri.taban_fiyat)
    sefer.taban_fiyat = veri.taban_fiyat
    await db.commit()
    await db.refresh(sefer)
    return sefer


@router.patch("/seferler/{sefer_id}/hesap-kesildi", response_model=SeferYaniti)
async def sefer_hesap_kesildi_isaretle(
    sefer_id: int,
    kullanici: User = Depends(rol_gerekli("sahip", "gise", "operasyon")),
    db: AsyncSession = Depends(get_db),
):
    """23 Eylul 2026 (Ege, akilli otomatik sefer secimi istegi): "Hesap Kes"
    ekranindaki yeni "Hesap Kesildi Olarak İşaretle" butonunun ucu - bkz.
    models/operasyon.py::Sefer.hesap_kesildi_mi dokstring'i. bilet-kes ile
    AYNI rol seti (sahip/gise/operasyon) - gise personeli gunluk kasasini
    kapatirken kullanacak, sadece sahip/operasyon'a kisitlamak yanlis
    olurdu. Geri alma ucu KASITLI OLARAK yok (yanlislikla isaretlenirse
    sahip/operasyon veritabanindan elle duzeltir - MVP kapsaminda bu kadar
    yeterli, "hesap kesme" geri alinabilir bir islem degil is akisinda)."""
    sefer = await _tenant_kaydini_getir(db, Sefer, sefer_id, kullanici.tenant_id)
    sefer.hesap_kesildi_mi = True
    sefer.hesap_kesildi_tarihi = datetime.now(UTC)
    await db.commit()
    await db.refresh(sefer)
    return sefer


@router.post("/seferler/{sefer_id}/iptal", response_model=SeferIptalYaniti)
async def sefer_iptal_et(
    sefer_id: int,
    veri: SeferIptal,
    kullanici: User = Depends(rol_gerekli("sahip", "operasyon")),
    db: AsyncSession = Depends(get_db),
):
    """Faz 3, Hafta 21: bir seferin TAMAMINI iptal eder (hava durumu, arac
    arizasi + yedek arac yok, vb.) - Hafta 20'deki tekil bilet iptaliyle AYNI
    kanitlanmis desen, ama kapsamli: sefer.durum="iptal" yapilir VE o seferin
    TUM aktif biletleri de tek tek iptal edilir (bilet.py::_bileti_iptal_et ile
    - kod tekrarlanmiyor, ayni fonksiyon POST .../bilet-iptal tarafindan da
    kullaniliyor), sofor/muavin atanmissa onlarin U-ETDS bildirimi de iptal
    edilmeye calisilir (personel_degisikligini_bildir - "degisiklik" ile
    "kaldirma" burada ayni islem: personel artik bu (iptal edilmis) seferde
    degil). En son, sefer bildirilmisse seferIptal cagrilir - bakanliga
    seferin TAMAMEN iptal edildigi bildirilir. Hicbir U-ETDS adimi, zaten
    commit edilmis gercek iptal islemini asla geri almaz/basarisiz kilmaz -
    diger tum U-ETDS orkestrasyonuyla ayni kural.

    22 Eylul 2026 (Ege, iptal edilen biletlerin yolcularina haber verme
    ihtiyaci): yanit artik SeferIptalYaniti - SeferYaniti'ne
    `etkilenen_bilet_sayisi` eklenmis hali (o an "aranmasi gereken
    yolcular" listesine giren aktif bilet sayisi) - frontend bunu okuyup
    ANINDA bir bildirim gosterebiliyor (bkz. SeferOperasyonMerkezi.jsx::
    seferiIptalEt), ayrica GET /dashboard/kritik-aksiyonlar'a da ayni veri
    kalici olarak eklendi (Bildirimler'de onaylanana kadar kalir)."""
    # Local import: operasyon.py <-> bilet.py arasinda dongusel import'u
    # onlemek icin (bilet.py zaten operasyon.py'den _tenant_kaydini_getir
    # importluyor) - fonksiyon cagrilirken cozuluyor, modul yuklenirken degil.
    from app.routers.bilet import _bileti_iptal_et

    sefer = await _tenant_kaydini_getir(db, Sefer, sefer_id, kullanici.tenant_id)
    if sefer.durum == "iptal":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Bu sefer zaten iptal edilmis.",
        )

    sefer.durum = "iptal"
    sefer.iptal_aciklamasi = veri.iptal_aciklamasi
    sefer.iptal_tarihi = datetime.now(UTC)
    await db.commit()
    await db.refresh(sefer)

    aktif_biletler = (
        (await db.execute(select(Bilet).where(Bilet.sefer_id == sefer_id, Bilet.durum == "aktif")))
        .scalars()
        .all()
    )
    for bilet in aktif_biletler:
        await _bileti_iptal_et(
            db, kullanici.tenant_id, sefer, bilet, veri.iptal_aciklamasi, sefer_iptali_yuzunden=True
        )

    for personel_id in (sefer.sofor_id, sefer.muavin_id):
        if personel_id is not None:
            personel = await db.get(Personel, personel_id)
            if personel is not None:
                await uetds_bildirim.personel_degisikligini_bildir(db, sefer, personel)

    await uetds_bildirim.sefer_iptalini_dene(db, sefer, veri.iptal_aciklamasi)

    await db.refresh(sefer)
    return SeferIptalYaniti(
        **SeferYaniti.model_validate(sefer).model_dump(),
        etkilenen_bilet_sayisi=len(aktif_biletler),
    )


@router.get("/seferler/{sefer_id}/koltuklar", response_model=list[KoltukYaniti])
async def sefer_koltuk_haritasi(
    sefer_id: int,
    kullanici: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Bir seferin atanmis aracina gore koltuk haritasini doner. 'durum': 'bos',
    'kilitli' (Hafta 9, Redis'te aktif bir kilit var) ya da 'satildi' (Hafta 10,
    Bilet tablosunda gercek bir kayit var - kalici, Redis'e bakmaya gerek yok)."""
    sefer = await _tenant_kaydini_getir(db, Sefer, sefer_id, kullanici.tenant_id)

    if sefer.arac_id is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Bu sefere henuz arac atanmadi, koltuk haritasi gosterilemiyor.",
        )

    sonuc = await db.execute(
        select(Koltuk).where(Koltuk.arac_id == sefer.arac_id).order_by(Koltuk.koltuk_no)
    )
    koltuklar = sonuc.scalars().all()

    # Faz 3, Hafta 20: sadece AKTIF biletler koltugu "satildi" gosterir - iptal
    # edilmis bir bilet varsa koltuk tekrar "bos" sayilir (bkz. Bilet.durum).
    sonuc_bilet = await db.execute(
        select(Bilet.koltuk_no).where(Bilet.sefer_id == sefer_id, Bilet.durum == "aktif")
    )
    satili_nolar = set(sonuc_bilet.scalars().all())

    # 16 Eylul 2026 (Oasis sentezi): acik VE suresi henuz dolmamis bir
    # rezervasyonu olan koltuklar "rezerve" gosterilir - bkz.
    # app/models/rezervasyon.py. Suresi dolmus ("acik" ama sure_bitis gecmis)
    # rezervasyonlar burada CANLI olarak (yazmadan) yoksayiliyor; kalici
    # 'suresi_doldu' isaretlemesi app/routers/rezervasyon.py'nin kendi
    # okuma/karar noktalarinda (lazy) yapiliyor.
    sonuc_rezervasyon = await db.execute(
        select(Rezervasyon.koltuk_no).where(
            Rezervasyon.sefer_id == sefer_id,
            Rezervasyon.durum == "acik",
            Rezervasyon.sure_bitis > datetime.now(UTC),
        )
    )
    rezerve_nolar = set(sonuc_rezervasyon.scalars().all()) - satili_nolar

    # satilmis bir koltuk artik "kalici" olarak dolu - Redis kilidine bakmaya bile
    # gerek yok, o yuzden kilitli kontrolunu sadece satilmamis/rezerve olmayan
    # koltuklar icin yapiyoruz.
    kilitlenebilecek_nolar = [
        k.koltuk_no
        for k in koltuklar
        if k.koltuk_no not in satili_nolar and k.koltuk_no not in rezerve_nolar
    ]
    kilitli_nolar = await sefer_kilitli_koltuklari_getir(sefer_id, kilitlenebilecek_nolar)

    def _durum(koltuk_no: int) -> str:
        if koltuk_no in satili_nolar:
            return "satildi"
        if koltuk_no in rezerve_nolar:
            return "rezerve"
        if koltuk_no in kilitli_nolar:
            return "kilitli"
        return "bos"

    return [
        KoltukYaniti(
            koltuk_no=k.koltuk_no,
            sira=k.sira,
            blok=k.blok,
            blok_pozisyon=k.blok_pozisyon,
            durum=_durum(k.koltuk_no),
        )
        for k in koltuklar
    ]


async def _sefer_ve_koltugu_dogrula(
    db: AsyncSession, sefer_id: int, koltuk_no: int, tenant_id: int
) -> Sefer:
    """Sefer bu tenant'a mi ait, aracina bir arac atanmis mi, ve bu koltuk_no
    gercekten o aracin koltuk haritasinda var mi - hepsini dogrular."""
    sefer = await _tenant_kaydini_getir(db, Sefer, sefer_id, tenant_id)
    if sefer.arac_id is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Bu sefere henuz arac atanmadi.",
        )
    sonuc = await db.execute(
        select(Koltuk).where(Koltuk.arac_id == sefer.arac_id, Koltuk.koltuk_no == koltuk_no)
    )
    if sonuc.scalar_one_or_none() is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Koltuk bulunamadi (koltuk_no={koltuk_no})",
        )
    return sefer


@router.post("/seferler/{sefer_id}/koltuklar/{koltuk_no}/kilitle", response_model=KilitYaniti)
async def koltugu_kilitle_ucu(
    sefer_id: int,
    koltuk_no: int,
    kullanici: User = Depends(rol_gerekli("sahip", "gise", "operasyon")),
    db: AsyncSession = Depends(get_db),
):
    """Bir koltugu KILIT_SURESI_SANIYE (3 dakika) boyunca kilitler - odeme adimina
    gecerken baska kimsenin ayni koltugu secmemesi icin. Sure dolunca Redis'in TTL
    ozelligi sayesinde kilit KENDILIGINDEN aciliyor, ayrica bir islem gerekmiyor."""
    await _sefer_ve_koltugu_dogrula(db, sefer_id, koltuk_no, kullanici.tenant_id)

    # 16 Eylul 2026 (Oasis sentezi): acik/suresi dolmamis bir rezervasyonu olan
    # koltuk normal yoldan kilitlenemez - bu koltugu satisa cevirmek icin
    # POST /rezervasyonlar/{id}/satisa-donustur kullanilmali (bkz. o modulun
    # docstring'i). Boylece telefonda "tutuldu" denen bir koltugu baska bir
    # musteri/gise arada kapamis olmuyor.
    sonuc_rezervasyon = await db.execute(
        select(Rezervasyon).where(
            Rezervasyon.sefer_id == sefer_id,
            Rezervasyon.koltuk_no == koltuk_no,
            Rezervasyon.durum == "acik",
            Rezervasyon.sure_bitis > datetime.now(UTC),
        )
    )
    if sonuc_rezervasyon.scalar_one_or_none() is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=(
                "Bu koltuk icin acik bir rezervasyon var - "
                "POST /rezervasyonlar/{id}/satisa-donustur kullanin."
            ),
        )

    kilit_id = await koltugu_kilitle(sefer_id, koltuk_no, kullanici.id)
    if kilit_id is None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Bu koltuk su anda baska biri tarafindan kilitli.",
        )
    await guncelleme_yayinla(sefer_id, koltuk_no, "kilitli")
    return KilitYaniti(kilit_id=kilit_id, sure_saniye=KILIT_SURESI_SANIYE)


@router.delete("/seferler/{sefer_id}/koltuklar/{koltuk_no}/kilit", response_model=MesajYaniti)
async def kilidi_ac_ucu(
    sefer_id: int,
    koltuk_no: int,
    kilit_id: str,
    kullanici: User = Depends(rol_gerekli("sahip", "gise", "operasyon")),
    db: AsyncSession = Depends(get_db),
):
    """Bir kilidi erken acar (orn. musteri vazgecti) - SADECE dogru kilit_id verilirse
    calisir, boylece baskasinin kilidini yanlislikla acmak mumkun degil."""
    await _sefer_ve_koltugu_dogrula(db, sefer_id, koltuk_no, kullanici.tenant_id)

    acildi = await kilidi_ac(sefer_id, koltuk_no, kilit_id)
    if not acildi:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Kilit bulunamadi (suresi dolmus olabilir) ya da kilit_id yanlis.",
        )
    await guncelleme_yayinla(sefer_id, koltuk_no, "bos")
    return MesajYaniti(mesaj="Kilit acildi")
