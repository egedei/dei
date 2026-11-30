"""15 Eylul 2026 (Oasis sentezi): Kasa modulu - Oasis'teki 'Kasam' / 'Kullanici
Kasalari' / 'Devir Talepleri' / 'Tahsilat Talepleri' ekranlarina karsilik gelir.

Mevcut GelirGider (app/models/gelir_gider.py) tenant genelinde DUZ bir defter -
gise satisi olunca otomatik, dis kanal/gider elle ekleniyor. Bu modul ONA EK,
KISI+DONEM bazli ayri bir katman: her kullanicinin kendi kasasi var, zaman
icinde ac/kapa donemlere bolunuyor, kullanicilar arasi nakit "devir" ve
"tahsilat" talep/onay akisiyla yonetiliyor.

BILINCLI KAPSAM DISI (ileride ayrica ele alinacak): gise'de bilet satisi
yapildiginda (bkz. app/routers/bilet.py::bilet_kes) su an SADECE GelirGider'e
yaziliyor, buradaki KasaHareket'e otomatik yansimiyor - bu, bilet.py'nin iyi
test edilmis akisina dokunmadan, ayri ve dikkatli bir entegrasyon adimi olarak
birakildi."""

from datetime import UTC, datetime
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app import yetkiler
from app.db import get_db
from app.deps import get_current_user, yetki_gerekli
from app.models import (
    Arac,
    Bilet,
    Hat,
    KasaDevirTalebi,
    KasaDonem,
    KasaHareket,
    KasaKategori,
    KasaTahsilatTalebi,
    Sefer,
    User,
)
from app.schemas import (
    KasaDevirTalebiOlustur,
    KasaDevirTalebiYaniti,
    KasaDonemYaniti,
    KasaGelirGiderEkle,
    KasaHareketYaniti,
    KasaHedefKullaniciYaniti,
    KasaKategoriGuncelle,
    KasaKategoriOlustur,
    KasaKategoriYaniti,
    KasamYaniti,
    KasaTahsilatTalebiOlustur,
    KasaTahsilatTalebiYaniti,
    KasaTalepKarar,
    KullaniciKasaOzetiYaniti,
)
from app.tenant_dogrulama import kayit_dogrula

router = APIRouter(prefix="/kasa", tags=["Kasa"])

GIREN_TURLER = {"gelir", "devir_giren", "tahsilat_giren"}
CIKAN_TURLER = {"gider", "devir_cikan", "tahsilat_cikan"}


def _bakiye_hesapla(hareketler: list[KasaHareket]) -> Decimal:
    bakiye = Decimal("0")
    for hareket in hareketler:
        if hareket.tur in GIREN_TURLER:
            bakiye += hareket.tutar
        elif hareket.tur in CIKAN_TURLER:
            bakiye -= hareket.tutar
    return bakiye


async def _acik_donemi_getir(db: AsyncSession, user_id: int) -> KasaDonem | None:
    sonuc = await db.execute(
        select(KasaDonem).where(KasaDonem.user_id == user_id, KasaDonem.durum == "acik")
    )
    return sonuc.scalar_one_or_none()


async def _donemin_hareketlerini_getir(db: AsyncSession, donem_id: int) -> list[KasaHareket]:
    sonuc = await db.execute(
        select(KasaHareket)
        .where(KasaHareket.donem_id == donem_id)
        .order_by(KasaHareket.olusturulma_tarihi)
    )
    return list(sonuc.scalars().all())


async def _kullaniciyi_getir(db: AsyncSession, user_id: int, tenant_id: int) -> User:
    kullanici = await db.get(User, user_id)
    if kullanici is None or kullanici.tenant_id != tenant_id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Kullanici bulunamadi (id={user_id})",
        )
    return kullanici


# ---- Kasa Kategorileri --------------------------------------------------


@router.post("/kategoriler", response_model=KasaKategoriYaniti, status_code=status.HTTP_201_CREATED)
async def kategori_olustur(
    veri: KasaKategoriOlustur,
    kullanici: User = Depends(yetki_gerekli(yetkiler.KASA_KATEGORI_YONET)),
    db: AsyncSession = Depends(get_db),
):
    if veri.tur not in ("gelir", "gider"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="tur sadece 'gelir' veya 'gider' olabilir",
        )
    kategori = KasaKategori(tenant_id=kullanici.tenant_id, ad=veri.ad, tur=veri.tur)
    db.add(kategori)
    await db.commit()
    await db.refresh(kategori)
    return kategori


@router.get("/kategoriler", response_model=list[KasaKategoriYaniti])
async def kategorileri_listele(
    tur: str | None = None,
    kullanici: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    sorgu = select(KasaKategori).where(KasaKategori.tenant_id == kullanici.tenant_id)
    if tur is not None:
        sorgu = sorgu.where(KasaKategori.tur == tur)
    sonuc = await db.execute(sorgu.order_by(KasaKategori.ad))
    return sonuc.scalars().all()


@router.patch("/kategoriler/{kategori_id}", response_model=KasaKategoriYaniti)
async def kategori_guncelle(
    kategori_id: int,
    veri: KasaKategoriGuncelle,
    kullanici: User = Depends(yetki_gerekli(yetkiler.KASA_KATEGORI_YONET)),
    db: AsyncSession = Depends(get_db),
):
    kategori = await db.get(KasaKategori, kategori_id)
    if kategori is None or kategori.tenant_id != kullanici.tenant_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Kategori bulunamadi")
    for alan, deger in veri.model_dump(exclude_unset=True).items():
        setattr(kategori, alan, deger)
    await db.commit()
    await db.refresh(kategori)
    return kategori


@router.delete("/kategoriler/{kategori_id}", status_code=status.HTTP_204_NO_CONTENT)
async def kategori_sil(
    kategori_id: int,
    kullanici: User = Depends(yetki_gerekli(yetkiler.KASA_KATEGORI_YONET)),
    db: AsyncSession = Depends(get_db),
):
    """28 Eylul 2026 (Ege, "Enterprise son dokunuşlar" istegi, madde 3 - Kasa
    Kategorileri sayfasina satir basina Sil butonu): GERCEK bir hard-delete,
    ama GUVENLI - bu kategoriye bagli EN AZ BIR KasaHareket varsa (gecmis
    islemler referans veriyor, silinirse rapor/tablo satirlari kirilir)
    silme 409 ile REDDEDILIR; kullaniciya zaten var olan "Aktif" checkbox'i
    (PATCH ucu) ile kategoriyi PASIFE ALMASI onerilir. Hicbir hareket
    kullanmiyorsa (orn. yanlislikla olusturulmus/hic kullanilmamis bir
    kategori) guvenle DB'den kaldirilir."""
    kategori = await db.get(KasaKategori, kategori_id)
    if kategori is None or kategori.tenant_id != kullanici.tenant_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Kategori bulunamadi")
    kullanimda = await db.execute(
        select(KasaHareket.id).where(KasaHareket.kategori_id == kategori_id).limit(1)
    )
    if kullanimda.scalar_one_or_none() is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Bu kategoriye bağlı geçmiş kasa hareketleri var, silinemez - bunun yerine kategoriyi pasife alın.",
        )
    await db.delete(kategori)
    await db.commit()


# ---- Kasam (kendi kasan) -------------------------------------------------


@router.post("/donem-ac", response_model=KasaDonemYaniti, status_code=status.HTTP_201_CREATED)
async def donem_ac(
    kullanici: User = Depends(yetki_gerekli(yetkiler.KASA_KENDI_YONET)),
    db: AsyncSession = Depends(get_db),
):
    if await _acik_donemi_getir(db, kullanici.id) is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT, detail="Zaten acik bir kasa doneminiz var"
        )
    donem = KasaDonem(tenant_id=kullanici.tenant_id, user_id=kullanici.id)
    db.add(donem)
    await db.commit()
    await db.refresh(donem)
    return donem


@router.post("/donem-kapat", response_model=KasaDonemYaniti)
async def donem_kapat(
    kullanici: User = Depends(yetki_gerekli(yetkiler.KASA_KENDI_YONET)),
    db: AsyncSession = Depends(get_db),
):
    """Oasis'teki 'Sifirla' - acik donemi kapatir, bir sonraki Gelir/Gider Ekle
    yeni bir donem gerektirir (donem_ac tekrar cagrilmali)."""
    donem = await _acik_donemi_getir(db, kullanici.id)
    if donem is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Acik bir kasa doneminiz yok"
        )
    donem.durum = "kapali"
    donem.kapanis_zamani = datetime.now(UTC)
    await db.commit()
    await db.refresh(donem)
    return donem


@router.get("/kasam", response_model=KasamYaniti)
async def kasami_getir(
    kullanici: User = Depends(yetki_gerekli(yetkiler.KASA_KENDI_YONET)),
    db: AsyncSession = Depends(get_db),
):
    donem = await _acik_donemi_getir(db, kullanici.id)
    if donem is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Acik bir kasa doneminiz yok - once /kasa/donem-ac ile bir donem acin",
        )
    hareketler = await _donemin_hareketlerini_getir(db, donem.id)

    # 28 Eylul 2026 (Ege, "Kasam Tablosu Detay Cekmecesi" istegi - bilet
    # hareketlerinde "Yolcu Adi" gosterilsin): KasaHareket'te yolcu bilgisi
    # YOK, ama bilet satisi/iptali hareketlerinde belge_no = Bilet.bilet_no
    # (bkz. kasa_entegrasyon.py). Tek sorguyla belge_no -> yolcu_ad_soyad
    # haritasi cikarip her yanita ekliyoruz - baska hicbir hareket turunde
    # (manuel/devir/tahsilat/kargo) eslesme olmaz, yolcu_adi None kalir.
    belge_numaralari = {h.belge_no for h in hareketler if h.belge_no}
    yolcu_haritasi: dict[str, str] = {}
    if belge_numaralari:
        sonuc = await db.execute(
            select(Bilet.bilet_no, Bilet.yolcu_ad_soyad).where(
                Bilet.tenant_id == kullanici.tenant_id, Bilet.bilet_no.in_(belge_numaralari)
            )
        )
        yolcu_haritasi = {bilet_no: yolcu_adi for bilet_no, yolcu_adi in sonuc.all()}

    hareket_yanitlari = []
    for h in hareketler:
        yanit = KasaHareketYaniti.model_validate(h)
        if h.belge_no and h.belge_no in yolcu_haritasi:
            yanit.yolcu_adi = yolcu_haritasi[h.belge_no]
        hareket_yanitlari.append(yanit)

    return KasamYaniti(
        donem=KasaDonemYaniti.model_validate(donem),
        bakiye=_bakiye_hesapla(hareketler),
        hareketler=hareket_yanitlari,
    )


async def _gelir_gider_ekle(
    veri: KasaGelirGiderEkle, tur: str, kullanici: User, db: AsyncSession
) -> KasaHareket:
    if veri.tutar <= 0:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="tutar pozitif olmali")

    donem = await _acik_donemi_getir(db, kullanici.id)
    if donem is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Acik bir kasa doneminiz yok - once /kasa/donem-ac ile bir donem acin",
        )

    kategori = await db.get(KasaKategori, veri.kategori_id)
    if kategori is None or kategori.tenant_id != kullanici.tenant_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Kategori bulunamadi")
    if not kategori.aktif_mi:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Kategori pasif")
    if kategori.tur != tur:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Bu kategori '{kategori.tur}' turunde, '{tur}' hareketi icin kullanilamaz",
        )

    # 8 Ekim 2026 (guvenlik incelemesi): hat/arac/sefer id'leri baska firmaya ait olamaz.
    await kayit_dogrula(db, Hat, veri.hat_id, kullanici.tenant_id)
    await kayit_dogrula(db, Arac, veri.plaka_id, kullanici.tenant_id)
    await kayit_dogrula(db, Sefer, veri.sefer_id, kullanici.tenant_id)

    hareket = KasaHareket(
        donem_id=donem.id,
        tur=tur,
        kategori_id=kategori.id,
        tutar=veri.tutar,
        belge_no=veri.belge_no,
        aciklama=veri.aciklama,
        hat_id=veri.hat_id,
        plaka_id=veri.plaka_id,
        sefer_id=veri.sefer_id,
    )
    db.add(hareket)
    await db.commit()
    await db.refresh(hareket)
    return hareket


@router.post("/gelir-ekle", response_model=KasaHareketYaniti, status_code=status.HTTP_201_CREATED)
async def gelir_ekle(
    veri: KasaGelirGiderEkle,
    kullanici: User = Depends(yetki_gerekli(yetkiler.KASA_KENDI_YONET)),
    db: AsyncSession = Depends(get_db),
):
    return await _gelir_gider_ekle(veri, "gelir", kullanici, db)


@router.post("/gider-ekle", response_model=KasaHareketYaniti, status_code=status.HTTP_201_CREATED)
async def gider_ekle(
    veri: KasaGelirGiderEkle,
    kullanici: User = Depends(yetki_gerekli(yetkiler.KASA_KENDI_YONET)),
    db: AsyncSession = Depends(get_db),
):
    return await _gelir_gider_ekle(veri, "gider", kullanici, db)


# ---- Devir/Tahsilat hedefi secmek icin minimal kullanici listesi ---------


@router.get("/hedef-kullanicilar", response_model=list[KasaHedefKullaniciYaniti])
async def hedef_kullanicilari_listele(
    kullanici: User = Depends(yetki_gerekli(yetkiler.KASA_KENDI_YONET)),
    db: AsyncSession = Depends(get_db),
):
    """Devir/Tahsilat Talebi formlarinda 'kime' secebilmek icin - GET
    /kullanicilar sahip-only oldugu icin (bkz. app/routers/kullanici.py),
    KASA_KENDI_YONET sahibi herkesin (gise/operasyon dahil) erisebilecegi,
    kasitli olarak minimal (id/ad_soyad/email disinda hicbir alan yok) bir
    liste. Kendi kaydin da listede - frontend'de kendini secmeyi engellemek
    frontend'in isi (backend zaten "kendinize talep olusturamazsiniz" diye
    ayrica reddediyor)."""
    sonuc = await db.execute(
        select(User).where(User.tenant_id == kullanici.tenant_id).order_by(User.ad_soyad)
    )
    return sonuc.scalars().all()


# ---- Kullanici Kasalari (yonetici gorunumu) ------------------------------


@router.get("/kullanici-kasalari", response_model=list[KullaniciKasaOzetiYaniti])
async def kullanici_kasalarini_listele(
    kullanici: User = Depends(yetki_gerekli(yetkiler.KASA_TUM_GORUNTULE)),
    db: AsyncSession = Depends(get_db),
):
    sonuc = await db.execute(
        select(User).where(User.tenant_id == kullanici.tenant_id).order_by(User.ad_soyad)
    )
    ozetler = []
    for kul in sonuc.scalars().all():
        donem = await _acik_donemi_getir(db, kul.id)
        if donem is None:
            ozetler.append(
                KullaniciKasaOzetiYaniti(
                    user_id=kul.id,
                    ad_soyad=kul.ad_soyad,
                    email=kul.email,
                    aktif_donem=None,
                    bakiye=Decimal("0"),
                )
            )
        else:
            hareketler = await _donemin_hareketlerini_getir(db, donem.id)
            ozetler.append(
                KullaniciKasaOzetiYaniti(
                    user_id=kul.id,
                    ad_soyad=kul.ad_soyad,
                    email=kul.email,
                    aktif_donem=KasaDonemYaniti.model_validate(donem),
                    bakiye=_bakiye_hesapla(hareketler),
                )
            )
    return ozetler


# ---- Devir Talepleri ------------------------------------------------------


@router.post(
    "/devir-talepleri",
    response_model=KasaDevirTalebiYaniti,
    status_code=status.HTTP_201_CREATED,
)
async def devir_talebi_olustur(
    veri: KasaDevirTalebiOlustur,
    kullanici: User = Depends(yetki_gerekli(yetkiler.KASA_KENDI_YONET)),
    db: AsyncSession = Depends(get_db),
):
    if veri.tutar <= 0:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="tutar pozitif olmali")
    if veri.alici_user_id == kullanici.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Kendinize devir talebi olusturamazsiniz",
        )
    await _kullaniciyi_getir(db, veri.alici_user_id, kullanici.tenant_id)

    donem = await _acik_donemi_getir(db, kullanici.id)
    if donem is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Acik bir kasa doneminiz olmadan devir talebi olusturamazsiniz",
        )
    bakiye = _bakiye_hesapla(await _donemin_hareketlerini_getir(db, donem.id))
    if bakiye < veri.tutar:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Yetersiz kasa bakiyesi (bakiye={bakiye}, talep edilen={veri.tutar})",
        )

    talep = KasaDevirTalebi(
        tenant_id=kullanici.tenant_id,
        gonderen_user_id=kullanici.id,
        alici_user_id=veri.alici_user_id,
        tutar=veri.tutar,
        aciklama=veri.aciklama,
    )
    db.add(talep)
    await db.commit()
    await db.refresh(talep)
    return talep


@router.get("/devir-talepleri", response_model=list[KasaDevirTalebiYaniti])
async def devir_taleplerini_listele(
    kullanici: User = Depends(yetki_gerekli(yetkiler.KASA_KENDI_YONET)),
    db: AsyncSession = Depends(get_db),
):
    """'Gelen ve giden tum devir taleplerini tek listede' (Oasis) - sahip HARIC
    diger roller sadece kendi gonderdigi/aldigi talepleri gorur."""
    sorgu = select(KasaDevirTalebi).where(KasaDevirTalebi.tenant_id == kullanici.tenant_id)
    if kullanici.rol != "sahip":
        sorgu = sorgu.where(
            (KasaDevirTalebi.gonderen_user_id == kullanici.id)
            | (KasaDevirTalebi.alici_user_id == kullanici.id)
        )
    sonuc = await db.execute(sorgu.order_by(KasaDevirTalebi.olusturulma_tarihi.desc()))
    return sonuc.scalars().all()


@router.patch("/devir-talepleri/{talep_id}", response_model=KasaDevirTalebiYaniti)
async def devir_talebi_karar_ver(
    talep_id: int,
    karar: KasaTalepKarar,
    kullanici: User = Depends(yetki_gerekli(yetkiler.KASA_KENDI_YONET)),
    db: AsyncSession = Depends(get_db),
):
    talep = await db.get(KasaDevirTalebi, talep_id)
    if talep is None or talep.tenant_id != kullanici.tenant_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Devir talebi bulunamadi")
    if talep.durum != "bekliyor":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT, detail="Bu talep zaten karara baglanmis"
        )
    if kullanici.id != talep.alici_user_id and kullanici.rol != "sahip":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Sadece alici (ya da sahip) bu talebi karara baglayabilir",
        )
    if karar.durum not in ("onaylandi", "reddedildi"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="durum 'onaylandi' veya 'reddedildi' olmali",
        )

    if karar.durum == "onaylandi":
        gonderen_donem = await _acik_donemi_getir(db, talep.gonderen_user_id)
        if gonderen_donem is None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Gonderenin artik acik bir kasa donemi yok",
            )
        bakiye = _bakiye_hesapla(await _donemin_hareketlerini_getir(db, gonderen_donem.id))
        if bakiye < talep.tutar:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST, detail="Gonderenin bakiyesi artik yetersiz"
            )
        alici_donem = await _acik_donemi_getir(db, talep.alici_user_id)
        if alici_donem is None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Alicinin acik bir kasa donemi yok - once acmali",
            )

        db.add(
            KasaHareket(
                donem_id=gonderen_donem.id,
                tur="devir_cikan",
                tutar=talep.tutar,
                aciklama=f"Devir -> kullanici #{talep.alici_user_id}",
            )
        )
        db.add(
            KasaHareket(
                donem_id=alici_donem.id,
                tur="devir_giren",
                tutar=talep.tutar,
                aciklama=f"Devir <- kullanici #{talep.gonderen_user_id}",
            )
        )

    talep.durum = karar.durum
    talep.karar_tarihi = datetime.now(UTC)
    await db.commit()
    await db.refresh(talep)
    return talep


# ---- Tahsilat Talepleri ----------------------------------------------------


@router.post(
    "/tahsilat-talepleri",
    response_model=KasaTahsilatTalebiYaniti,
    status_code=status.HTTP_201_CREATED,
)
async def tahsilat_talebi_olustur(
    veri: KasaTahsilatTalebiOlustur,
    kullanici: User = Depends(yetki_gerekli(yetkiler.KASA_KENDI_YONET)),
    db: AsyncSession = Depends(get_db),
):
    if veri.tutar <= 0:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="tutar pozitif olmali")
    if veri.hedef_user_id == kullanici.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail="Kendinizden tahsilat talep edemezsiniz"
        )
    await _kullaniciyi_getir(db, veri.hedef_user_id, kullanici.tenant_id)

    talep = KasaTahsilatTalebi(
        tenant_id=kullanici.tenant_id,
        talep_eden_user_id=kullanici.id,
        hedef_user_id=veri.hedef_user_id,
        tutar=veri.tutar,
        aciklama=veri.aciklama,
    )
    db.add(talep)
    await db.commit()
    await db.refresh(talep)
    return talep


@router.get("/tahsilat-talepleri", response_model=list[KasaTahsilatTalebiYaniti])
async def tahsilat_taleplerini_listele(
    kullanici: User = Depends(yetki_gerekli(yetkiler.KASA_KENDI_YONET)),
    db: AsyncSession = Depends(get_db),
):
    sorgu = select(KasaTahsilatTalebi).where(KasaTahsilatTalebi.tenant_id == kullanici.tenant_id)
    if kullanici.rol != "sahip":
        sorgu = sorgu.where(
            (KasaTahsilatTalebi.talep_eden_user_id == kullanici.id)
            | (KasaTahsilatTalebi.hedef_user_id == kullanici.id)
        )
    sonuc = await db.execute(sorgu.order_by(KasaTahsilatTalebi.olusturulma_tarihi.desc()))
    return sonuc.scalars().all()


@router.patch("/tahsilat-talepleri/{talep_id}", response_model=KasaTahsilatTalebiYaniti)
async def tahsilat_talebi_karar_ver(
    talep_id: int,
    karar: KasaTalepKarar,
    kullanici: User = Depends(yetki_gerekli(yetkiler.KASA_KENDI_YONET)),
    db: AsyncSession = Depends(get_db),
):
    talep = await db.get(KasaTahsilatTalebi, talep_id)
    if talep is None or talep.tenant_id != kullanici.tenant_id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Tahsilat talebi bulunamadi"
        )
    if talep.durum != "bekliyor":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT, detail="Bu talep zaten karara baglanmis"
        )
    if kullanici.id != talep.hedef_user_id and kullanici.rol != "sahip":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Sadece hedef kullanici (ya da sahip) bu talebi karara baglayabilir",
        )
    if karar.durum not in ("onaylandi", "reddedildi"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="durum 'onaylandi' veya 'reddedildi' olmali",
        )

    if karar.durum == "onaylandi":
        hedef_donem = await _acik_donemi_getir(db, talep.hedef_user_id)
        if hedef_donem is None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Hedefin artik acik bir kasa donemi yok",
            )
        bakiye = _bakiye_hesapla(await _donemin_hareketlerini_getir(db, hedef_donem.id))
        if bakiye < talep.tutar:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST, detail="Hedefin bakiyesi artik yetersiz"
            )
        talep_eden_donem = await _acik_donemi_getir(db, talep.talep_eden_user_id)
        if talep_eden_donem is None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Talep edenin acik bir kasa donemi yok - once acmali",
            )

        db.add(
            KasaHareket(
                donem_id=hedef_donem.id,
                tur="tahsilat_cikan",
                tutar=talep.tutar,
                aciklama=f"Tahsilat -> kullanici #{talep.talep_eden_user_id}",
            )
        )
        db.add(
            KasaHareket(
                donem_id=talep_eden_donem.id,
                tur="tahsilat_giren",
                tutar=talep.tutar,
                aciklama=f"Tahsilat <- kullanici #{talep.hedef_user_id}",
            )
        )

    talep.durum = karar.durum
    talep.karar_tarihi = datetime.now(UTC)
    await db.commit()
    await db.refresh(talep)
    return talep
