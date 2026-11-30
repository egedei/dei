from datetime import UTC, date, datetime, time

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app import (
    efatura_bildirim,
    fiyat_kontrol,
    kara_liste_kontrolu,
    kasa_entegrasyon,
    sadakat_entegrasyon,
    uetds_bildirim,
)
from app.canli_yayin import guncelleme_yayinla
from app.db import get_db
from app.deps import get_current_user, rol_gerekli
from app.kilit import kilidi_ac
from app.models import Abone, Bilet, GelirGider, Hat, Koltuk, Musteri, Sefer, Sube, Ucret, User

# _sefer_ve_koltugu_dogrula ve _tenant_kaydini_getir zaten operasyon.py'de tanimli -
# ayni dogrulama mantigini burada tekrar yazmak yerine dogrudan onlari kullaniyoruz.
from app.routers.operasyon import _sefer_ve_koltugu_dogrula, _tenant_kaydini_getir
from app.schemas import (
    BiletAramaYaniti,
    BiletIptal,
    BiletIptalTakipGuncelle,
    BiletKes,
    BiletSeferDegistir,
    BiletYaniti,
    IptalBekleyenBiletYaniti,
    YolcuGelmedi,
)
from app.tenant_dogrulama import duraklari_dogrula, kayit_dogrula

# Faz 1 - Hafta 10: gisenin ucdan uca bilet kesebilmesi - sistemin kalbi.
# Bilet kesmek icin once (Hafta 9'da oldugu gibi) koltugun kilitli olmasi sart -
# kilit_id dogru degilse/suresi dolmussa bilet kesilemez. Boylece "once tut, sonra
# sat" akisi zorunlu kilinmis oluyor.
router = APIRouter(tags=["Bilet Satisi"])


async def _ucreti_bul(
    db: AsyncSession, hat_id: int, binis_durak_id: int, inis_durak_id: int, kanal: str
) -> Ucret:
    sonuc = await db.execute(
        select(Ucret).where(
            Ucret.hat_id == hat_id,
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


async def _bileti_iptal_et(
    db: AsyncSession,
    tenant_id: int,
    sefer: Sefer,
    bilet: Bilet,
    iptal_aciklamasi: str | None,
    sefer_iptali_yuzunden: bool = False,
) -> None:
    """Faz 3, Hafta 20/21: TEK bir aktif bileti iptal etme mantigi - hem
    POST .../bilet-iptal ucu hem de Hafta 21'deki POST /seferler/{id}/iptal
    (sefer TAMAMEN iptal edilince icindeki TUM aktif biletler) tarafindan
    kullaniliyor, kod tekrarlanmiyor. Cagiran taraf `bilet.durum == "aktif"`
    oldugunu ONCEDEN dogrulamis olmali - burada tekrar kontrol edilmiyor.

    `sefer_iptali_yuzunden=True` (SADECE sefer iptali cagrisindan geliyor) bu
    bileti "aranmasi gereken yolcular" listesine (iptal_takip_durumu="bekliyor")
    ekler - yolcunun KENDI istegiyle iptal ettirdigi (Ege'nin ayirdigina gore
    takip gerektirmeyen) tekil iptallerde bu alan hep None kalir, bkz. migration
    0017/GET /biletler/iptal-bekleyenler."""
    bilet.durum = "iptal"
    bilet.iptal_aciklamasi = iptal_aciklamasi
    bilet.iptal_tarihi = datetime.now(UTC)
    if sefer_iptali_yuzunden:
        bilet.iptal_takip_durumu = "bekliyor"
    await db.commit()
    await db.refresh(bilet)

    # Faz 3, Hafta 20: orijinal "gise satisi" gelir kaydinin tersi - ayni tutar,
    # tur="gider". Orijinal kayit SILINMIYOR (denetim izi), boylece gelir-gider
    # defterinde hem satis hem iade gorunuyor, net etki sifir oluyor.
    iade_kaydi = GelirGider(
        tenant_id=tenant_id,
        tur="gider",
        kaynak="gise",
        tutar=bilet.fiyat,
        aciklama=(
            f"Bilet iptali/iade - {bilet.bilet_no}"
            + (f" ({iptal_aciklamasi})" if iptal_aciklamasi else "")
        ),
        tarih=bilet.iptal_tarihi,
        bilet_id=bilet.id,
    )
    db.add(iade_kaydi)
    await db.commit()

    # 15 Eylul 2026 (Oasis sentezi): SATANIN kasasi acik ise, iadeyi de oraya
    # isle - bkz. app/kasa_entegrasyon.py modul docstring'i (iptali baskasi
    # yapsa bile).
    await kasa_entegrasyon.bilet_iptalini_kasaya_isle(db, bilet)

    # 16 Eylul 2026 (Oasis sentezi): bu biletten kazanilmis sadakat puani
    # varsa geri al - bkz. app/sadakat_entegrasyon.py.
    await sadakat_entegrasyon.bilet_iptalini_sadakate_isle(db, bilet)

    await uetds_bildirim.bilet_iptalini_dene(db, sefer, bilet)
    await guncelleme_yayinla(sefer.id, bilet.koltuk_no, "bos")


@router.post(
    "/seferler/{sefer_id}/koltuklar/{koltuk_no}/bilet-kes",
    response_model=BiletYaniti,
    status_code=status.HTTP_201_CREATED,
)
async def bilet_kes(
    sefer_id: int,
    koltuk_no: int,
    veri: BiletKes,
    kullanici: User = Depends(rol_gerekli("sahip", "gise", "operasyon")),
    db: AsyncSession = Depends(get_db),
):
    """Uctan uca bilet kesme: (1) koltugun GERCEKTEN bu istegi yapan kisiye kilitli
    oldugunu dogrular (kilit_id eslesmezse/suresi dolmussa 409), (2) fiyati
    musteriden degil Ucret tablosundan okur, (3) (sefer_id, koltuk_no) unique
    constraint'i sayesinde ayni koltugu iki kez satmak veritabani seviyesinde
    imkansiz."""
    if veri.kanal not in ("gise", "online"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="kanal sadece 'gise' veya 'online' olabilir",
        )
    if veri.odeme_yontemi not in ("nakit", "pos"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="odeme_yontemi sadece 'nakit' veya 'pos' olabilir",
        )

    sefer = await _sefer_ve_koltugu_dogrula(db, sefer_id, koltuk_no, kullanici.tenant_id)
    # Faz 3, Hafta 21: sefer TAMAMEN iptal edilmisse (bkz. POST /seferler/{id}/iptal)
    # artik yeni bilet kesilemez - iptal edilmis bir sefere satis yapmak mantiksiz.
    if sefer.durum == "iptal":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Bu sefer iptal edildi, yeni bilet kesilemez.",
        )

    # 8 Ekim 2026 (guvenlik incelemesi): istekle gelen durak/abone/musteri id'leri baska bir
    # firmaya ait olamaz (bkz. app/tenant_dogrulama.py) - kilit tuketilmeden ONCE kontrol edilir.
    await duraklari_dogrula(db, [veri.binis_durak_id, veri.inis_durak_id], kullanici.tenant_id)
    await kayit_dogrula(db, Abone, veri.abone_id, kullanici.tenant_id)
    await kayit_dogrula(db, Musteri, veri.musteri_id, kullanici.tenant_id)

    # 16 Eylul 2026 (Oasis sentezi): kara liste kontrolu - gercek bir engelleme,
    # eslesme varsa asagisi hic calismadan 403 doner (bkz.
    # app/kara_liste_kontrolu.py).
    await kara_liste_kontrolu.kontrol_et(
        db,
        tenant_id=kullanici.tenant_id,
        kullanici_id=kullanici.id,
        sefer_id=sefer_id,
        koltuk_no=koltuk_no,
        tc_kimlik_no=veri.yolcu_tc_kimlik_no,
        telefon=veri.yolcu_telefon,
    )

    acildi = await kilidi_ac(sefer_id, koltuk_no, veri.kilit_id)
    if not acildi:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=(
                "Bu koltuk icin gecerli bir kilidiniz yok (suresi dolmus olabilir) - "
                "once koltugu tekrar kilitleyin."
            ),
        )

    # 28 Eylul 2026 (Ege, "Bilet Kesme Ekrani (Varsayilan Fiyat ve Hata
    # Cozumu)" - kritik hata raporu): eskiden burada HER ZAMAN (veri.fiyat
    # zaten doluyken bile) _ucreti_bul() ile Ucret tablosundan bir eslesme
    # ARANIYORDU - o durak cifti+kanal icin tanimli bir Ucret satiri yoksa
    # (Ucret tablosu sadece seed.py/dogrudan veritabaniyla doldurulabiliyor,
    # coğu hatta hic satiri yok) sonucu KULLANILMAYACAK olsa bile fonksiyon
    # "Bu durak cifti ve kanal icin tanimli bir ucret bulunamadi" 404'u
    # firlatip satisi TAMAMEN engelliyordu - gercek hata buydu.
    #
    # Artik fiyat TAMAMEN gise formundan (frontend) geliyor - Ucret tablosuna
    # hic bakilmiyor. Form acilirken fiyat alani zaten Hat.standart_fiyat
    # (ya da Sefer.taban_fiyat tanimliysa o) ile varsayilan olarak doluyor,
    # gise dilerse degistirir - bkz. SeferOperasyonMerkezi.jsx::biletFormunuAc.
    if veri.fiyat is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Fiyat gonderilmedi - bilet kesmek icin bir fiyat girilmelidir.",
        )
    if veri.fiyat <= 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="fiyat sifirdan buyuk olmali",
        )
    uygulanan_fiyat = veri.fiyat

    # 4 Ekim 2026 (Ege, "tavan fiyat / %30 taban fiyat" istegi): Ege'nin
    # orijinal isteginin "satış yapılırken gişede" ayagi - hattin (varsa)
    # tavan_fiyat'ina gore %30 taban kontrolu (bkz. app/fiyat_kontrol.py).
    hat = await _tenant_kaydini_getir(db, Hat, sefer.hat_id, kullanici.tenant_id)
    fiyat_kontrol.tavan_fiyat_kontrol_et(hat, uygulanan_fiyat)

    bilet = Bilet(
        tenant_id=kullanici.tenant_id,
        sefer_id=sefer_id,
        koltuk_no=koltuk_no,
        binis_durak_id=veri.binis_durak_id,
        inis_durak_id=veri.inis_durak_id,
        kanal=veri.kanal,
        fiyat=uygulanan_fiyat,
        odeme_yontemi=veri.odeme_yontemi,
        yolcu_ad_soyad=veri.yolcu_ad_soyad,
        yolcu_telefon=veri.yolcu_telefon,
        yolcu_tc_kimlik_no=veri.yolcu_tc_kimlik_no,
        cinsiyet=veri.cinsiyet,
        uyruk_ulke=veri.uyruk_ulke,
        satan_kullanici_id=kullanici.id,
        abone_id=veri.abone_id,
        musteri_id=veri.musteri_id,
    )
    db.add(bilet)
    try:
        await db.flush()  # bilet.id'yi bilet_no uretmek icin almamiz lazim
    except IntegrityError as hata:
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Bu koltuk bu sefer icin zaten satilmis.",
        ) from hata

    bilet.bilet_no = f"BLT-{bilet.id:06d}"
    await db.commit()
    await db.refresh(bilet)

    # Faz 2 - Hafta 14: her gise satisi otomatik olarak gelir-gider defterine de
    # yaziliyor (kaynak="gise") - boylece muhasebe/raporlar tum kanallardaki
    # geliri tek yerden gorebiliyor, gise satisini elle girmesi gerekmiyor.
    gelir_kaydi = GelirGider(
        tenant_id=kullanici.tenant_id,
        tur="gelir",
        kaynak="gise",
        tutar=bilet.fiyat,
        aciklama=f"Gise bilet satisi - {bilet.bilet_no}",
        tarih=bilet.olusturulma_tarihi,
        bilet_id=bilet.id,
    )
    db.add(gelir_kaydi)
    await db.commit()

    # 15 Eylul 2026 (Oasis sentezi): satan kullanicinin kasasi acik ise, satisi
    # da oraya isle - bkz. app/kasa_entegrasyon.py (kasasi acik olmayan
    # kullanicilar icin sessizce atlanir, satisi hicbir sekilde etkilemez).
    await kasa_entegrasyon.bilet_satisini_kasaya_isle(db, bilet)

    # 16 Eylul 2026 (Oasis sentezi): bilet bilinen bir Musteri'yle iliskiliyse
    # sadakat puanini isle - bkz. app/sadakat_entegrasyon.py.
    await sadakat_entegrasyon.bilet_satisini_sadakate_isle(db, bilet)

    # Faz 3, Hafta 18: bilet kesildikten SONRA U-ETDS'ye bildirmeyi dene - satis
    # ZATEN tamamlandi (yukarida commit edildi), bu adim ASLA satisi geri almaz/
    # basarisiz kilmaz. Sefer henuz U-ETDS'ye bildirilmemisse (hat kodu/sure
    # eksikse) fonksiyon sessizce hicbir sey yapmaz.
    await uetds_bildirim.bilet_bildirimini_dene(db, sefer, bilet)

    # Faz 3, Hafta 19: U-ETDS ile ayni prensip - bilet kesildikten SONRA
    # e-Fatura/e-Arsiv kesmeyi dene, bu adim ASLA satisi geri almaz/basarisiz
    # kilmaz. Entegrator henuz secilmedigi icin (bkz. app/efatura_client.py)
    # bu deneme simdilik hep "hata" ile sonuclanacak - GET /efatura/faturalar
    # ile izlenebilir.
    await efatura_bildirim.fatura_kesmeyi_dene(db, sefer, bilet)

    await guncelleme_yayinla(sefer_id, koltuk_no, "satildi")
    return bilet


@router.post(
    "/seferler/{sefer_id}/koltuklar/{koltuk_no}/bilet-iptal",
    response_model=BiletYaniti,
)
async def bilet_iptal_et(
    sefer_id: int,
    koltuk_no: int,
    veri: BiletIptal,
    kullanici: User = Depends(rol_gerekli("sahip", "gise", "operasyon")),
    db: AsyncSession = Depends(get_db),
):
    """Faz 3, Hafta 20: kesilmis bir bileti iptal eder - satir SILINMIYOR
    (durum='iptal' olarak isaretleniyor, bkz. app/models/bilet.py), koltuk
    kismi unique index sayesinde ayni sefer/koltuk icin YENI bir aktif bilet
    kesilebilir hale geliyor (bkz. GET /seferler/{id}/koltuklar - artik sadece
    aktif biletleri 'satildi' sayiyor).

    Otomatik olusan gise gelir kaydinin TERSİ (gider, ayni tutar) ekleniyor -
    orijinal gelir kaydi SILINMIYOR/DEGISTIRILMIYOR (denetim izi icin), sadece
    bir iade/ters kayit ekleniyor - gercek muhasebe pratiginde oldugu gibi.

    Sefer daha once basariyla U-ETDS'ye bildirilmisse, iptal de otomatik
    olarak bildirilmeye calisilir (bkz. uetds_bildirim.bilet_iptalini_dene) -
    bu adim ASLA iptal islemini geri almaz/basarisiz kilmaz."""
    sefer = await _tenant_kaydini_getir(db, Sefer, sefer_id, kullanici.tenant_id)

    sonuc = await db.execute(
        select(Bilet).where(
            Bilet.sefer_id == sefer_id,
            Bilet.koltuk_no == koltuk_no,
            Bilet.durum == "aktif",
        )
    )
    bilet = sonuc.scalar_one_or_none()
    if bilet is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Bu koltukta aktif bir bilet bulunamadi (hic satilmamis ya da zaten iptal edilmis olabilir).",
        )

    await _bileti_iptal_et(db, kullanici.tenant_id, sefer, bilet, veri.iptal_aciklamasi)
    return bilet


@router.post(
    "/seferler/{sefer_id}/koltuklar/{koltuk_no}/gelmedi",
    response_model=BiletYaniti,
)
async def yolcu_gelmedi_isaretle(
    sefer_id: int,
    koltuk_no: int,
    veri: YolcuGelmedi,
    kullanici: User = Depends(rol_gerekli("sahip", "gise", "operasyon")),
    db: AsyncSession = Depends(get_db),
):
    """Faz 3, Hafta 21: bu koltuktaki yolcu sefere BINMEDI (no-show) - bilet
    IPTAL EDILMIYOR (satis gecerli kaliyor, iade/koltuk acma yok, Bilet.durum
    'aktif' kalir), sadece bu bilgi kaydediliyor ve (sefer/bilet daha once
    basariyla bildirilmisse) U-ETDS'ye bildirilmeye calisiliyor
    (yolcu_gelmedi_bildirimini_dene) - bu adim ASLA isaretleme islemini geri
    almaz/basarisiz kilmaz."""
    sefer = await _tenant_kaydini_getir(db, Sefer, sefer_id, kullanici.tenant_id)

    sonuc = await db.execute(
        select(Bilet).where(
            Bilet.sefer_id == sefer_id,
            Bilet.koltuk_no == koltuk_no,
            Bilet.durum == "aktif",
        )
    )
    bilet = sonuc.scalar_one_or_none()
    if bilet is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Bu koltukta aktif bir bilet bulunamadi.",
        )
    if bilet.yolcu_gelmedi_mi:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Bu yolcu zaten 'gelmedi' olarak isaretlenmis.",
        )

    bilet.yolcu_gelmedi_mi = True
    bilet.yolcu_gelmedi_tarihi = datetime.now(UTC)
    bilet.yolcu_gelmedi_aciklamasi = veri.aciklama
    await db.commit()
    await db.refresh(bilet)

    await uetds_bildirim.yolcu_gelmedi_bildirimini_dene(db, sefer, bilet, veri.aciklama)

    return bilet


@router.get("/seferler/{sefer_id}/biletler", response_model=list[BiletYaniti])
async def sefer_biletlerini_listele(
    sefer_id: int,
    kullanici: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Bir seferde kesilmis tum biletleri doner - gise ekraninin, satilmis bir
    koltuga tiklayinca bilet bilgisini gosterebilmesi icin."""
    await _tenant_kaydini_getir(db, Sefer, sefer_id, kullanici.tenant_id)
    sonuc = await db.execute(
        select(Bilet).where(Bilet.sefer_id == sefer_id).order_by(Bilet.koltuk_no)
    )
    return sonuc.scalars().all()


@router.get("/biletler/ara", response_model=list[BiletAramaYaniti])
async def biletleri_ara(
    bilet_no: str | None = None,
    yolcu_ad_soyad: str | None = None,
    # 28 Eylul 2026 (Ege, "Satış modülü - Biletler & Kargolar" istegi):
    # pages/Biletler.jsx'te Ad/Soyad AYRI iki kutu - ama Bilet.yolcu_ad_soyad
    # DB'de tek bir birlesik alan (ad/soyad DB'de hic ayrilmadi, bu ucun
    # KAPSAMI DEGIL). Bu yuzden ikisi de AYNI kolonda, AYRI AYRI ilike ile
    # (AND'lenerek) araniyor - "Ad=Ege, Soyad=Yılmaz" -> yolcu_ad_soyad hem
    # "%Ege%" hem "%Yılmaz%" iceriyor mu. yolcu_ad_soyad (yukarida, eski)
    # BiletBulModal'in TEK birlesik kutusu icin degismeden duruyor.
    ad: str | None = None,
    soyad: str | None = None,
    yolcu_telefon: str | None = None,
    yolcu_tc_kimlik_no: str | None = None,
    durum: str | None = None,
    odeme_yontemi: str | None = None,
    # 28 Eylul 2026: pages/Biletler.jsx'teki "Sefer No" filtresi icin -
    # projede ayri bir okunur "sefer no" alani yok (bkz. models/operasyon.py
    # Sefer), Sefer.id'nin kendisi kullaniliyor.
    sefer_id: int | None = None,
    baslangic_tarihi: date | None = None,
    bitis_tarihi: date | None = None,
    # 28 Eylul 2026: eski sabit 50 limiti artik parametrik - BiletBulModal
    # varsayilan 50'yi hic degistirmeden kullanmaya devam ediyor (davranisi
    # AYNEN korundu), pages/Biletler.jsx (tam sayfa liste) daha yuksek bir
    # deger gonderiyor. Ust sinir 500 - tek bir sorguda tum tenant gecmisini
    # cekmeye calisip veritabanini yormasin diye.
    limit: int = 50,
    kullanici: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """23 Eylul 2026 (Ege, rakip Oasis demosundaki "Bilet Bul" arama modaline
    karsilik - bkz. frontend/src/components/BiletBulModal.jsx): tum
    tenant'taki biletlerde serbest kriterlerle arama. Tum parametreler
    opsiyonel ve AND ile birlesiyor; metin alanlari kismi/buyuk-kucuk harf
    duyarsiz eslesir (ilike). Tarih araligi sefer.kalkis_zamani uzerinden
    filtreleniyor (iptal-bekleyenler ucundaki gibi Sefer'e JOIN edilip hat
    adi + kalkis zamani da donuyor, ayrica GET /seferler/{id} cagirmaya
    gerek kalmasin diye). Sonuc en yeni `limit` kayitla siniirli (varsayilan
    50, BiletBulModal'in eski davranisi) - frontend limit'e ulasilinca bir
    uyari gosterebilir.

    28 Eylul 2026 (Ege, "Satış modülü - Biletler & Kargolar" istegi -
    pages/Biletler.jsx bu ucu daha yuksek bir `limit` ile kullaniyor): ad/
    soyad/sefer_id/limit eklendi + "Satış Yeri" sutunu icin User/Sube'a
    OUTER JOIN yapiliyor (Bilet'in KENDISINE sube_id baglanmadi - bkz.
    BiletAramaYaniti.satis_yeri docstring'i)."""
    sorgu = (
        select(Bilet, Sefer.kalkis_zamani, Hat.ad, Sube.ad)
        .join(Sefer, Sefer.id == Bilet.sefer_id)
        .join(Hat, Hat.id == Sefer.hat_id)
        .outerjoin(User, User.id == Bilet.satan_kullanici_id)
        .outerjoin(Sube, Sube.id == User.sube_id)
        .where(Bilet.tenant_id == kullanici.tenant_id)
    )
    if bilet_no:
        sorgu = sorgu.where(Bilet.bilet_no.ilike(f"%{bilet_no}%"))
    if yolcu_ad_soyad:
        sorgu = sorgu.where(Bilet.yolcu_ad_soyad.ilike(f"%{yolcu_ad_soyad}%"))
    if ad:
        sorgu = sorgu.where(Bilet.yolcu_ad_soyad.ilike(f"%{ad}%"))
    if soyad:
        sorgu = sorgu.where(Bilet.yolcu_ad_soyad.ilike(f"%{soyad}%"))
    if yolcu_telefon:
        sorgu = sorgu.where(Bilet.yolcu_telefon.ilike(f"%{yolcu_telefon}%"))
    if yolcu_tc_kimlik_no:
        sorgu = sorgu.where(Bilet.yolcu_tc_kimlik_no.ilike(f"%{yolcu_tc_kimlik_no}%"))
    if durum:
        sorgu = sorgu.where(Bilet.durum == durum)
    if odeme_yontemi:
        sorgu = sorgu.where(Bilet.odeme_yontemi == odeme_yontemi)
    if sefer_id is not None:
        sorgu = sorgu.where(Bilet.sefer_id == sefer_id)
    if baslangic_tarihi:
        sorgu = sorgu.where(
            Sefer.kalkis_zamani >= datetime.combine(baslangic_tarihi, time.min, tzinfo=UTC)
        )
    if bitis_tarihi:
        sorgu = sorgu.where(
            Sefer.kalkis_zamani <= datetime.combine(bitis_tarihi, time.max, tzinfo=UTC)
        )

    sorgu = sorgu.order_by(Bilet.olusturulma_tarihi.desc()).limit(min(limit, 500))
    sonuc = await db.execute(sorgu)
    return [
        BiletAramaYaniti(
            id=bilet.id,
            bilet_no=bilet.bilet_no,
            sefer_id=bilet.sefer_id,
            koltuk_no=bilet.koltuk_no,
            kanal=bilet.kanal,
            fiyat=bilet.fiyat,
            odeme_yontemi=bilet.odeme_yontemi,
            yolcu_ad_soyad=bilet.yolcu_ad_soyad,
            yolcu_telefon=bilet.yolcu_telefon,
            yolcu_tc_kimlik_no=bilet.yolcu_tc_kimlik_no,
            durum=bilet.durum,
            olusturulma_tarihi=bilet.olusturulma_tarihi,
            hat_adi=hat_adi,
            sefer_kalkis_zamani=kalkis_zamani,
            satis_yeri=sube_adi,
        )
        for bilet, kalkis_zamani, hat_adi, sube_adi in sonuc.all()
    ]


@router.get("/biletler/iptal-bekleyenler", response_model=list[IptalBekleyenBiletYaniti])
async def iptal_bekleyen_biletleri_listele(
    kullanici: User = Depends(rol_gerekli("sahip", "gise", "operasyon")),
    db: AsyncSession = Depends(get_db),
):
    """Faz 3, Hafta 21: bir sefer TAMAMEN iptal edilince (bkz.
    routers/operasyon.py::sefer_iptal_et) iptal olan biletlerden hangi
    yolcularla HENUZ iletisime gecilmedigini (iade/baska sefere yonlendirme
    icin aranmasi gerekenleri) listeler - gise/operasyon'un gunluk "aranacaklar"
    listesi. Sefer bilgisi (hat adi + kalkis zamani) de birlikte donuyor,
    ayrica GET /seferler/{id} cagirmaya gerek kalmasin diye."""
    sonuc = await db.execute(
        select(Bilet, Sefer.kalkis_zamani, Hat.ad)
        .join(Sefer, Sefer.id == Bilet.sefer_id)
        .join(Hat, Hat.id == Sefer.hat_id)
        .where(
            Bilet.tenant_id == kullanici.tenant_id,
            Bilet.durum == "iptal",
            Bilet.iptal_takip_durumu == "bekliyor",
        )
        .order_by(Sefer.kalkis_zamani)
    )
    return [
        IptalBekleyenBiletYaniti(
            id=bilet.id,
            bilet_no=bilet.bilet_no,
            yolcu_ad_soyad=bilet.yolcu_ad_soyad,
            yolcu_telefon=bilet.yolcu_telefon,
            fiyat=bilet.fiyat,
            kanal=bilet.kanal,
            sefer_id=bilet.sefer_id,
            hat_adi=hat_adi,
            sefer_kalkis_zamani=kalkis_zamani,
            iptal_aciklamasi=bilet.iptal_aciklamasi,
            iptal_tarihi=bilet.iptal_tarihi,
        )
        for bilet, kalkis_zamani, hat_adi in sonuc.all()
    ]


@router.patch("/biletler/{bilet_id}/iptal-takip", response_model=BiletYaniti)
async def bilet_iptal_takibini_guncelle(
    bilet_id: int,
    veri: BiletIptalTakipGuncelle,
    kullanici: User = Depends(rol_gerekli("sahip", "gise", "operasyon")),
    db: AsyncSession = Depends(get_db),
):
    """Faz 3, Hafta 21: yolcu arandiktan/sonuclandiktan sonra GET
    /biletler/iptal-bekleyenler listesinden bu bileti "cikarmak" icin
    kullanilir - sonuc "iade_edildi" ya da "sefer_degistirildi" olabilir
    (Ege'nin tercihiyle: sefer degistirme burada sadece bir NOT/durum, YENI
    bilet gise tarafindan zaten var olan POST bilet-kes ile ayrica kesilir,
    otomatik transfer yok)."""
    if veri.sonuc not in ("iade_edildi", "sefer_degistirildi"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="sonuc sadece 'iade_edildi' veya 'sefer_degistirildi' olabilir",
        )
    bilet = await _tenant_kaydini_getir(db, Bilet, bilet_id, kullanici.tenant_id)
    if bilet.iptal_takip_durumu != "bekliyor":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Bu bilet icin bekleyen bir iletisim takibi yok.",
        )

    bilet.iptal_takip_durumu = veri.sonuc
    bilet.iptal_takip_aciklamasi = veri.aciklama
    bilet.iptal_takip_guncelleme_tarihi = datetime.now(UTC)
    await db.commit()
    await db.refresh(bilet)
    return bilet


@router.post(
    "/biletler/{bilet_id}/sefer-degistir",
    response_model=BiletYaniti,
    status_code=status.HTTP_201_CREATED,
)
async def bileti_sefere_aktar(
    bilet_id: int,
    veri: BiletSeferDegistir,
    kullanici: User = Depends(rol_gerekli("sahip", "gise", "operasyon")),
    db: AsyncSession = Depends(get_db),
):
    """25 Eylul 2026 (Ege, "İptal Bekleyenler Sayfası İş Mantığı" istegi -
    daha once /biletler/{id}/iptal-takip'in "sefer_degistirildi" sonucu
    SADECE bir NOT'tu, yeni bilet gise tarafindan ayrica AYNI EKRANDAN
    kesiliyordu - bkz. bir onceki fonksiyonun docstring'i. Ege bu turda
    BILINCLI olarak bunu TERSINE CEVIRDI: yolcunun biletinin GERCEKTEN,
    otomatik olarak yeni sefere aktarilmasini istedi):

    Iptal edilmis (ve hala iptal takibi "bekliyor" durumunda olan) bir
    bileti, AYNI hattaki (yeni_sefer_id) baska bir sefere aktarir - yolcu/
    fiyat/binis-inis duragi bilgilerini AYNEN koruyarak yeni bir Bilet
    olusturur (musteri ikinci kez para odemiyor - bkz. asagidaki muhasebe
    notu), eski bileti "sefer_degistirildi" olarak isaretler. Koltuk NUMARASI
    mumkunse ayni tutulur, degilse yeni seferde ilk bos koltuk secilir."""
    bilet = await _tenant_kaydini_getir(db, Bilet, bilet_id, kullanici.tenant_id)
    if bilet.iptal_takip_durumu != "bekliyor":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Bu bilet icin bekleyen bir iletisim takibi yok.",
        )

    eski_sefer = await _tenant_kaydini_getir(db, Sefer, bilet.sefer_id, kullanici.tenant_id)
    yeni_sefer = await _tenant_kaydini_getir(db, Sefer, veri.yeni_sefer_id, kullanici.tenant_id)

    if yeni_sefer.id == eski_sefer.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail="Yeni sefer, eski seferle ayni olamaz."
        )
    if yeni_sefer.hat_id != eski_sefer.hat_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Yeni sefer ayni guzergahta (hatta) olmali.",
        )
    if yeni_sefer.durum == "iptal":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Bu sefer iptal edilmis, yolcu aktarilamaz.",
        )
    if yeni_sefer.arac_id is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Yeni sefere henuz arac atanmadi, koltuk secilemiyor.",
        )

    koltuklar_sonuc = await db.execute(
        select(Koltuk.koltuk_no)
        .where(Koltuk.arac_id == yeni_sefer.arac_id)
        .order_by(Koltuk.koltuk_no)
    )
    tum_koltuk_nolari = koltuklar_sonuc.scalars().all()
    satili_sonuc = await db.execute(
        select(Bilet.koltuk_no).where(Bilet.sefer_id == yeni_sefer.id, Bilet.durum == "aktif")
    )
    satili_nolar = set(satili_sonuc.scalars().all())
    bos_koltuk_nolari = [no for no in tum_koltuk_nolari if no not in satili_nolar]
    if not bos_koltuk_nolari:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT, detail="Yeni seferde boş koltuk kalmadı."
        )
    if veri.yeni_koltuk_no is not None:
        # 25 Eylul 2026, 2. tur (Ege, "Yeni Sefer Seç Modalı Evrimi" istegi):
        # gorevli Koltuk Haritasi'ndan ELLE bir koltuk secti - o koltugun hala
        # bos oldugunu dogrula (baska biri arada satin almis olabilir) ve
        # onu kullan. Secim gelmezse (eski istemci/varsayilan) otomatik secime dus.
        if veri.yeni_koltuk_no not in bos_koltuk_nolari:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Bu koltuk artik bos degil, lutfen baska bir koltuk secin.",
            )
        secilen_koltuk_no = veri.yeni_koltuk_no
    else:
        secilen_koltuk_no = (
            bilet.koltuk_no if bilet.koltuk_no in bos_koltuk_nolari else bos_koltuk_nolari[0]
        )

    await kara_liste_kontrolu.kontrol_et(
        db,
        tenant_id=kullanici.tenant_id,
        kullanici_id=kullanici.id,
        sefer_id=yeni_sefer.id,
        koltuk_no=secilen_koltuk_no,
        tc_kimlik_no=bilet.yolcu_tc_kimlik_no,
        telefon=bilet.yolcu_telefon,
    )

    yeni_bilet = Bilet(
        tenant_id=kullanici.tenant_id,
        sefer_id=yeni_sefer.id,
        koltuk_no=secilen_koltuk_no,
        binis_durak_id=bilet.binis_durak_id,
        inis_durak_id=bilet.inis_durak_id,
        kanal=bilet.kanal,
        # Musteri ikinci kez odeme yapmiyor - ayni ucret aynen tasiniyor.
        # Orijinal satisin geliri zaten kasada durur, eski biletin iptali
        # bunu (bilet.fiyat kadar bir gider kaydiyla) ters cevirmisti - bu
        # yeni satis kaydi, net etkiyi doğru sekilde "tek seferlik ucret,
        # artik yeni seferde" haline getiriyor.
        fiyat=bilet.fiyat,
        odeme_yontemi=bilet.odeme_yontemi,
        yolcu_ad_soyad=bilet.yolcu_ad_soyad,
        yolcu_telefon=bilet.yolcu_telefon,
        yolcu_tc_kimlik_no=bilet.yolcu_tc_kimlik_no,
        cinsiyet=bilet.cinsiyet,
        uyruk_ulke=bilet.uyruk_ulke,
        satan_kullanici_id=kullanici.id,
        abone_id=bilet.abone_id,
        musteri_id=bilet.musteri_id,
    )
    db.add(yeni_bilet)
    try:
        await db.flush()
    except IntegrityError as hata:
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Bu koltuk bu sefer icin az once satilmis, tekrar deneyin.",
        ) from hata

    yeni_bilet.bilet_no = f"BLT-{yeni_bilet.id:06d}"
    await db.commit()
    await db.refresh(yeni_bilet)

    gelir_kaydi = GelirGider(
        tenant_id=kullanici.tenant_id,
        tur="gelir",
        kaynak="gise",
        tutar=yeni_bilet.fiyat,
        aciklama=f"Sefer değişikliği - {yeni_bilet.bilet_no} (eski bilet {bilet.bilet_no})",
        tarih=yeni_bilet.olusturulma_tarihi,
        bilet_id=yeni_bilet.id,
    )
    db.add(gelir_kaydi)
    await db.commit()

    await kasa_entegrasyon.bilet_satisini_kasaya_isle(db, yeni_bilet)
    # 16 Eylul 2026 (Oasis sentezi) deseniyle AYNI: yeni bilet de bilinen bir
    # Musteri'yle iliskiliyse sadakat puanini isle.
    await sadakat_entegrasyon.bilet_satisini_sadakate_isle(db, yeni_bilet)
    await uetds_bildirim.bilet_bildirimini_dene(db, yeni_sefer, yeni_bilet)
    await efatura_bildirim.fatura_kesmeyi_dene(db, yeni_sefer, yeni_bilet)
    await guncelleme_yayinla(yeni_sefer.id, secilen_koltuk_no, "satildi")

    bilet.iptal_takip_durumu = "sefer_degistirildi"
    bilet.iptal_takip_aciklamasi = f"Yeni bilet: {yeni_bilet.bilet_no} (Sefer #{yeni_sefer.id})"
    bilet.iptal_takip_guncelleme_tarihi = datetime.now(UTC)
    await db.commit()

    return yeni_bilet
