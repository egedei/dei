from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.db import get_db
from app.deps import get_current_user, rol_gerekli
from app.models import (
    Durak,
    Hat,
    HatKesinti,
    HatKural,
    HatYetkiliSube,
    Sube,
    TenantKesintiVarsayilani,
    Ucret,
    User,
)
from app.schemas import (
    DurakEkle,
    DurakGuncelle,
    DurakYaniti,
    HatGuncelle,
    HatKesintiGuncelle,
    HatKesintiYaniti,
    HatKuralGuncelle,
    HatKuralYaniti,
    HatOlustur,
    HatYaniti,
    HatYetkiliSubelerGuncelle,
    HatYetkiliSubeYaniti,
    TenantKesintiVarsayilaniGuncelle,
    TenantKesintiVarsayilaniYaniti,
    UcretYaniti,
)

# Bu router, Faz 1 - Hafta 6 kapsaminda: guzergah (hat/durak) ve fiyatlandirmayi
# (durak bazli + kanal bazli) veri olarak tanimlayip okuyabilmeyi saglar. Herhangi bir
# giris yapmis kullanici (rolu ne olursa olsun) kendi tenant'inin hatlarini gorebilir -
# gise personelinin bilet satarken guzergah/fiyat bilgisine erismesi gerekiyor.
router = APIRouter(prefix="/hatlar", tags=["Guzergah ve Fiyatlandirma"])


@router.get("", response_model=list[HatYaniti])
async def hatlari_listele(
    kullanici: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Kullanicinin kendi firmasina (tenant) ait, aktif hatlari duraklariyla birlikte doner."""
    sonuc = await db.execute(
        select(Hat)
        .where(Hat.tenant_id == kullanici.tenant_id, Hat.aktif_mi.is_(True))
        .options(selectinload(Hat.duraklar))
        .order_by(Hat.id)
    )
    return sonuc.scalars().all()


@router.post("", response_model=HatYaniti, status_code=status.HTTP_201_CREATED)
async def hat_ekle(
    veri: HatOlustur,
    kullanici: User = Depends(rol_gerekli("sahip", "operasyon")),
    db: AsyncSession = Depends(get_db),
):
    """Faz 3, Hafta 18: minimal hat olusturma icin eklendi (ucretler hala bu
    ucun kapsami disinda - seed.py/dogrudan veritabani ile ekleniyor).

    25 Eylul 2026 (Ege, "Hat Yonetimi'ni gercek yap" istegi): artik opsiyonel
    `duraklar` listesiyle, hatla birlikte TEK istekte gercek Durak kayitlari
    da olusturulabiliyor (HatYonetimi.jsx "Yeni Hat Oluştur" modali bunu
    kullaniyor - Kalkis + OSRM'den hesaplanan Varis)."""
    hat_alanlari = veri.model_dump(exclude={"duraklar"})
    hat = Hat(tenant_id=kullanici.tenant_id, **hat_alanlari)
    db.add(hat)
    await db.flush()
    if veri.duraklar:
        for sira, durak_verisi in enumerate(veri.duraklar):
            db.add(
                Durak(
                    hat_id=hat.id,
                    ad=durak_verisi.ad,
                    sira=sira,
                    mesafe_km=durak_verisi.mesafe_km,
                    sure_dk=durak_verisi.sure_dk,
                )
            )
    await db.commit()
    await db.refresh(hat, attribute_names=["duraklar"])
    return hat


@router.delete("/{hat_id}", status_code=status.HTTP_204_NO_CONTENT)
async def hat_sil(
    hat_id: int,
    kullanici: User = Depends(rol_gerekli("sahip", "operasyon")),
    db: AsyncSession = Depends(get_db),
):
    """25 Eylul 2026 (Ege, "Hat Yonetimi'ni gercek yap" istegi): HatYonetimi.jsx
    "Seçilenleri Sil" aksiyonu icin. BILINCLI TASARIM KARARI: gercek (hard)
    DELETE degil, SOFT DELETE (aktif_mi=False) - bu hatta bagli gecmis
    seferler/biletler/U-ETDS kayitlari olabilir, hard delete bunlari FK
    cascade ile geri donulemez sekilde yok ederdi. hatlari_listele zaten
    sadece aktif_mi=True olan hatlari dondugu icin bu hat listeden kaybolur,
    ama veri butunlugu ve gecmis kayitlar korunur."""
    hat = await _hatti_dogrula(hat_id, kullanici, db)
    hat.aktif_mi = False
    await db.commit()
    return None


@router.get("/kesinti-varsayilanlari", response_model=TenantKesintiVarsayilaniYaniti)
async def kesinti_varsayilanlarini_getir(
    kullanici: User = Depends(rol_gerekli("sahip", "operasyon")),
    db: AsyncSession = Depends(get_db),
):
    """17 Eylul 2026 (Oasis sentezi): firmanin TUM hatlar icin gecerli varsayilan
    komisyon/kesinti degerlerini doner - kayit yoksa (ilk kullanim) 0 degerleriyle
    otomatik olusturulur (upsert-on-read, TenantAyarModulu'yla ayni desen)."""
    sonuc = await db.execute(
        select(TenantKesintiVarsayilani).where(
            TenantKesintiVarsayilani.tenant_id == kullanici.tenant_id
        )
    )
    varsayilan = sonuc.scalar_one_or_none()
    if varsayilan is None:
        varsayilan = TenantKesintiVarsayilani(tenant_id=kullanici.tenant_id)
        db.add(varsayilan)
        await db.commit()
        await db.refresh(varsayilan)
    return varsayilan


@router.patch("/kesinti-varsayilanlari", response_model=TenantKesintiVarsayilaniYaniti)
async def kesinti_varsayilanlarini_guncelle(
    veri: TenantKesintiVarsayilaniGuncelle,
    kullanici: User = Depends(rol_gerekli("sahip", "operasyon")),
    db: AsyncSession = Depends(get_db),
):
    sonuc = await db.execute(
        select(TenantKesintiVarsayilani).where(
            TenantKesintiVarsayilani.tenant_id == kullanici.tenant_id
        )
    )
    varsayilan = sonuc.scalar_one_or_none()
    if varsayilan is None:
        varsayilan = TenantKesintiVarsayilani(tenant_id=kullanici.tenant_id)
        db.add(varsayilan)
        await db.flush()
    for alan, deger in veri.model_dump(exclude_unset=True).items():
        setattr(varsayilan, alan, deger)
    await db.commit()
    await db.refresh(varsayilan)
    return varsayilan


@router.patch("/{hat_id}", response_model=HatYaniti)
async def hat_guncelle(
    hat_id: int,
    veri: HatGuncelle,
    kullanici: User = Depends(rol_gerekli("sahip", "operasyon")),
    db: AsyncSession = Depends(get_db),
):
    """Faz 3, Hafta 18: su an sadece unet_guzergah_kodu'nu girmek/degistirmek icin -
    U-ETDS'ye otomatik sefer bildirimi gonderebilmemiz icin her hattin bu kodu
    dolu olmasi gerekiyor (obus sisteminden alinabiliyor, bkz. Hat modeli
    docstring'i). 21 Eylul 2026: `ad` (hattin gorunen adi) de eklendi - bkz.
    HatGuncelle docstring'i."""
    sonuc = await db.execute(
        select(Hat)
        .where(Hat.id == hat_id, Hat.tenant_id == kullanici.tenant_id)
        .options(selectinload(Hat.duraklar))
    )
    hat = sonuc.scalar_one_or_none()
    if hat is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Hat bulunamadi")
    if veri.ad is not None:
        hat.ad = veri.ad
    if veri.kodu is not None:
        hat.kodu = veri.kodu
    if veri.aktif_mi is not None:
        hat.aktif_mi = veri.aktif_mi
    if veri.unet_guzergah_kodu is not None:
        hat.unet_guzergah_kodu = veri.unet_guzergah_kodu
    if veri.tahmini_sure_saat is not None:
        hat.tahmini_sure_saat = veri.tahmini_sure_saat
    if veri.kalkis_uetds_kodu is not None:
        hat.kalkis_uetds_kodu = veri.kalkis_uetds_kodu
    if veri.varis_uetds_kodu is not None:
        hat.varis_uetds_kodu = veri.varis_uetds_kodu
    if veri.standart_fiyat is not None:
        hat.standart_fiyat = veri.standart_fiyat
    # 4 Ekim 2026 (Ege, "tavan fiyat / %30 taban fiyat" istegi): bkz. Hat
    # modeli / migration 0047 docstring'i.
    if veri.tavan_fiyat is not None:
        hat.tavan_fiyat = veri.tavan_fiyat
    await db.commit()
    await db.refresh(hat, attribute_names=["duraklar"])
    return hat


@router.patch("/{hat_id}/duraklar/{durak_id}", response_model=DurakYaniti)
async def durak_guncelle(
    hat_id: int,
    durak_id: int,
    veri: DurakGuncelle,
    kullanici: User = Depends(rol_gerekli("sahip", "operasyon")),
    db: AsyncSession = Depends(get_db),
):
    """Faz 3, Hafta 18: su an sadece uetds_yer_kodu'nu girmek/degistirmek icin -
    U-ETDS yolcuBiletEkle cagrisi (bir bileti bildirmek), bu duraktan binen/inen
    yolcular icin bu kodun dolu olmasini ZORUNLU tutuyor (bkz. Durak modeli
    docstring'i). hat_id URL'de tenant izolasyonunu netlestirmek icin var -
    durak'in GERCEKTEN bu hat'a VE bu hat'in bu tenant'a ait oldugu dogrulanir."""
    sonuc = await db.execute(
        select(Durak)
        .join(Hat)
        .where(Durak.id == durak_id, Durak.hat_id == hat_id, Hat.tenant_id == kullanici.tenant_id)
    )
    durak = sonuc.scalar_one_or_none()
    if durak is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Durak bulunamadi")
    if veri.uetds_yer_kodu is not None:
        durak.uetds_yer_kodu = veri.uetds_yer_kodu
    if veri.ad is not None:
        durak.ad = veri.ad
    if veri.mesafe_km is not None:
        durak.mesafe_km = veri.mesafe_km
    if veri.sure_dk is not None:
        durak.sure_dk = veri.sure_dk
    await db.commit()
    await db.refresh(durak)
    return durak


@router.post("/{hat_id}/duraklar", response_model=HatYaniti, status_code=status.HTTP_201_CREATED)
async def durak_ekle(
    hat_id: int,
    veri: DurakEkle,
    kullanici: User = Depends(rol_gerekli("sahip", "operasyon")),
    db: AsyncSession = Depends(get_db),
):
    """25 Eylul 2026 (Ege, "Hat Yonetimi'ni gercek yap" istegi): HatYonetimi.jsx
    "Ara Durak Ekle" akisi icin - daha once (PATCH /duraklar/{durak_id}) SADECE
    var olan bir duragi guncellemek mumkundu, yeni bir durak EKLEMENIN hicbir
    yolu yoktu. Yeni durak hattin o anki SON duragindan (Varis) hemen ONCE
    eklenir (sirali guzergah kurma deseni - Google Maps yon tarifi gibi); eski
    Varis duragi bir sira geri kayar ve kendi bacak (mesafe/sure) degerleri de
    guncellenir (artik bir onceki duragi bu yeni eklenen durak oluyor)."""
    sonuc = await db.execute(
        select(Hat)
        .where(Hat.id == hat_id, Hat.tenant_id == kullanici.tenant_id)
        .options(selectinload(Hat.duraklar))
    )
    hat = sonuc.scalar_one_or_none()
    if hat is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Hat bulunamadi")
    duraklar_sirali = sorted(hat.duraklar, key=lambda d: d.sira)
    if not duraklar_sirali:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Bu hatta henuz durak yok, ara durak eklenemez",
        )
    son_durak = duraklar_sirali[-1]
    yeni_sira = son_durak.sira
    son_durak.sira = yeni_sira + 1
    son_durak.mesafe_km = veri.varis_mesafe_km
    son_durak.sure_dk = veri.varis_sure_dk
    db.add(
        Durak(
            hat_id=hat.id,
            ad=veri.ad,
            sira=yeni_sira,
            mesafe_km=veri.mesafe_km,
            sure_dk=veri.sure_dk,
        )
    )
    await db.commit()
    await db.refresh(hat, attribute_names=["duraklar"])
    return hat


@router.get("/{hat_id}/ucret", response_model=UcretYaniti)
async def ucret_sorgula(
    hat_id: int,
    binis_durak_id: int,
    inis_durak_id: int,
    kanal: str,
    kullanici: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Bir hat uzerinde, belirtilen binis/inis duragi ve satis kanali (gise/online)
    icin tanimli fiyati doner - bilet satisi sirasinda gise ekraninin kullanacagi uc."""
    sonuc = await db.execute(
        select(Ucret)
        .join(Hat)
        .where(
            Ucret.hat_id == hat_id,
            Hat.tenant_id == kullanici.tenant_id,
            Ucret.binis_durak_id == binis_durak_id,
            Ucret.inis_durak_id == inis_durak_id,
            Ucret.kanal == kanal,
        )
    )
    ucret = sonuc.scalar_one_or_none()
    if ucret is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Bu durak cifti ve kanal icin tanimli bir ucret bulunamadi",
        )
    return ucret


async def _hatti_dogrula(hat_id: int, kullanici: User, db: AsyncSession) -> Hat:
    sonuc = await db.execute(
        select(Hat).where(Hat.id == hat_id, Hat.tenant_id == kullanici.tenant_id)
    )
    hat = sonuc.scalar_one_or_none()
    if hat is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Hat bulunamadi")
    return hat


@router.get("/{hat_id}/kurallar", response_model=HatKuralYaniti)
async def hat_kurallarini_getir(
    hat_id: int,
    kullanici: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Oasis'teki 'Kurallar' sekmesinin karsiligi. Kayit yoksa (ilk kullanim)
    modeldeki varsayilanlarla otomatik olusturulur (upsert-on-read)."""
    await _hatti_dogrula(hat_id, kullanici, db)
    sonuc = await db.execute(select(HatKural).where(HatKural.hat_id == hat_id))
    kural = sonuc.scalar_one_or_none()
    if kural is None:
        kural = HatKural(hat_id=hat_id)
        db.add(kural)
        await db.commit()
        await db.refresh(kural)
    return kural


@router.patch("/{hat_id}/kurallar", response_model=HatKuralYaniti)
async def hat_kurallarini_guncelle(
    hat_id: int,
    veri: HatKuralGuncelle,
    kullanici: User = Depends(rol_gerekli("sahip", "operasyon")),
    db: AsyncSession = Depends(get_db),
):
    await _hatti_dogrula(hat_id, kullanici, db)
    sonuc = await db.execute(select(HatKural).where(HatKural.hat_id == hat_id))
    kural = sonuc.scalar_one_or_none()
    if kural is None:
        kural = HatKural(hat_id=hat_id)
        db.add(kural)
        await db.flush()
    for alan, deger in veri.model_dump(exclude_unset=True).items():
        setattr(kural, alan, deger)
    await db.commit()
    await db.refresh(kural)
    return kural


@router.get("/{hat_id}/kesintiler", response_model=HatKesintiYaniti)
async def hat_kesintilerini_getir(
    hat_id: int,
    kullanici: User = Depends(rol_gerekli("sahip", "operasyon")),
    db: AsyncSession = Depends(get_db),
):
    """Oasis'teki 'Kesintiler' sekmesinin karsiligi. Bu, HAM override kaydidir -
    alanlar bos (None) donebilir, bu durumda /hatlar/kesinti-varsayilanlari
    (tenant capinda) gecerlidir. Kayit yoksa tum alanlari bos bir satirla
    otomatik olusturulur (upsert-on-read)."""
    await _hatti_dogrula(hat_id, kullanici, db)
    sonuc = await db.execute(select(HatKesinti).where(HatKesinti.hat_id == hat_id))
    kesinti = sonuc.scalar_one_or_none()
    if kesinti is None:
        kesinti = HatKesinti(hat_id=hat_id)
        db.add(kesinti)
        await db.commit()
        await db.refresh(kesinti)
    return kesinti


@router.patch("/{hat_id}/kesintiler", response_model=HatKesintiYaniti)
async def hat_kesintilerini_guncelle(
    hat_id: int,
    veri: HatKesintiGuncelle,
    kullanici: User = Depends(rol_gerekli("sahip", "operasyon")),
    db: AsyncSession = Depends(get_db),
):
    """Bir alani tekrar bos birakip tenant varsayilanina donmek icin o alana
    acikca null gonderilebilir (model_dump(exclude_unset=True) sayesinde
    gonderilmeyen alanlar hic dokunulmaz, gonderilen null alanlar bosaltilir)."""
    await _hatti_dogrula(hat_id, kullanici, db)
    sonuc = await db.execute(select(HatKesinti).where(HatKesinti.hat_id == hat_id))
    kesinti = sonuc.scalar_one_or_none()
    if kesinti is None:
        kesinti = HatKesinti(hat_id=hat_id)
        db.add(kesinti)
        await db.flush()
    for alan, deger in veri.model_dump(exclude_unset=True).items():
        setattr(kesinti, alan, deger)
    await db.commit()
    await db.refresh(kesinti)
    return kesinti


@router.get("/{hat_id}/yetkili-subeler", response_model=list[HatYetkiliSubeYaniti])
async def hat_yetkili_subelerini_getir(
    hat_id: int,
    kullanici: User = Depends(rol_gerekli("sahip", "operasyon")),
    db: AsyncSession = Depends(get_db),
):
    """Oasis'teki 'Sube' sekmesinin karsiligi. BILINCLI KAPSAM KARARI: bu liste
    sadece goruntuleme/yonetim amacli - gercek bilet satisi/kasa akisini
    KONTROL ETMIYOR (bkz. app/models/hat_ayarlari.py, Sube modeli docstring'i)."""
    await _hatti_dogrula(hat_id, kullanici, db)
    sonuc = await db.execute(
        select(HatYetkiliSube, Sube.ad)
        .join(Sube, Sube.id == HatYetkiliSube.sube_id)
        .where(HatYetkiliSube.hat_id == hat_id)
        .order_by(Sube.ad)
    )
    return [
        HatYetkiliSubeYaniti(id=satir.id, hat_id=satir.hat_id, sube_id=satir.sube_id, sube_adi=ad)
        for satir, ad in sonuc.all()
    ]


@router.put("/{hat_id}/yetkili-subeler", response_model=list[HatYetkiliSubeYaniti])
async def hat_yetkili_subelerini_guncelle(
    hat_id: int,
    veri: HatYetkiliSubelerGuncelle,
    kullanici: User = Depends(rol_gerekli("sahip", "operasyon")),
    db: AsyncSession = Depends(get_db),
):
    """Verilen sube_idler listesi, bu hattin yetkili sube listesinin TAMAMI
    olarak islenir (PUT semantigi) - listede olmayan mevcut kayitlar silinir."""
    await _hatti_dogrula(hat_id, kullanici, db)

    if veri.sube_idler:
        gecerli_sonuc = await db.execute(
            select(Sube.id).where(
                Sube.tenant_id == kullanici.tenant_id, Sube.id.in_(veri.sube_idler)
            )
        )
        gecerli_idler = set(gecerli_sonuc.scalars().all())
        if gecerli_idler != set(veri.sube_idler):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Gecersiz veya baska firmaya ait sube_id gonderildi",
            )

    mevcut_sonuc = await db.execute(select(HatYetkiliSube).where(HatYetkiliSube.hat_id == hat_id))
    mevcut = {kayit.sube_id: kayit for kayit in mevcut_sonuc.scalars().all()}

    istenen = set(veri.sube_idler)
    for sube_id, kayit in mevcut.items():
        if sube_id not in istenen:
            await db.delete(kayit)
    for sube_id in istenen:
        if sube_id not in mevcut:
            db.add(HatYetkiliSube(hat_id=hat_id, sube_id=sube_id))

    await db.commit()

    sonuc = await db.execute(
        select(HatYetkiliSube, Sube.ad)
        .join(Sube, Sube.id == HatYetkiliSube.sube_id)
        .where(HatYetkiliSube.hat_id == hat_id)
        .order_by(Sube.ad)
    )
    return [
        HatYetkiliSubeYaniti(id=satir.id, hat_id=satir.hat_id, sube_id=satir.sube_id, sube_adi=ad)
        for satir, ad in sonuc.all()
    ]
