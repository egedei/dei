"""Faz 3, Hafta 18: U-ETDS bildirimlerini GERCEKTEN gonderen orkestrasyon katmani.

TASARIM KURALI (en onemli kural bu dosyada): asagidaki hicbir fonksiyon
exception yukseltmez - hepsi kendi try/except'iyle calisir (asil SOAP cagrisi
zaten app/uetds_client.py icinde try/except'li; burada ayrica DB/mantik
hatalarina karsi da sariliyor). Cagiran taraf (routers/operasyon.py'deki
sefere_atama_yap, routers/bilet.py'deki bilet_kes) bu fonksiyonlari "ates et
unut" gibi kullanabilir - bakanlik sunucusunun o an ayakta olmamasi ya da
bizim gonderdigimiz bir alanin yanlis olmasi ASLA gercek is akisini (sefere
personel atamayi, gercek bir yolcuya bilet satmayi) engellemez/geri almaz.
Her deneme (basarili ya da basarisiz) uetds_bildirimler tablosuna kalici
olarak islenir - sonradan gozden gecirilebilir/incelenebilir.

Sirali bagimlilik: personel ve yolcu bildirimleri, o seferin ONCE basariyla
bildirilmis olmasini (Sefer.uetds_sefer_referans_no dolu olmasini) gerektirir
- bakanligin kendi kurali bu (personelEkle/yolcuBiletEkle, seferEkle'nin
dondurdugu referans numarasini istiyor). Sefer henuz bildirilmemisse (hat kodu/
sure eksikse ya da onceki deneme basarisiz olduysa) personel/yolcu bildirimi de
sessizce atlanir - bir sonraki firsatta (yeni bir atama/satis islemi) tekrar
denenir."""

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app import uetds_client
from app.models import Bilet, Durak, Personel, Sefer, UetdsBildirim


def _gorev_tur_kodu(gorev: str) -> int:
    """gorev ('sofor'|'muavin') -> U-ETDS turKodu. TAHMIN (bkz. uetds_client.py
    modul docstring'i - bakanligin resmi dokumanindan, WSDL'den degil): 0=Kaptan/
    Sofor, 4=Diger (muavin icin daha spesifik bir kod bulunamadi - ilk gercek
    denemede zeep/bakanlik hata verirse burasi duzeltilecek)."""
    return {"sofor": 0, "muavin": 4}.get(gorev, 4)


async def sefer_bildirimini_dene(db: AsyncSession, sefer: Sefer) -> None:
    """Sefer zaten basariyla bildirilmisse ya da gerekli veri (hat kodu, tahmini
    sure, atanmis arac) eksikse sessizce hicbir sey yapmaz. Eksik veri bir hata
    degil - Ege'nin henuz doldurmadigi anlamina gelir, PATCH /hatlar/{id} ile
    doldurulunca bir sonraki atama isleminde otomatik denenir."""
    if sefer.uetds_sefer_referans_no:
        return
    hat = sefer.hat
    arac = sefer.arac
    if hat is None or arac is None:
        return
    if not hat.unet_guzergah_kodu or hat.tahmini_sure_saat is None:
        return

    try:
        basarili, mesaj, referans_no = uetds_client.sefer_bildir(
            unet_guzergah_kodu=hat.unet_guzergah_kodu,
            arac_plaka=arac.plaka,
            hareket_tarihi=sefer.kalkis_zamani,
            hareket_saati=sefer.kalkis_zamani.strftime("%H:%M"),
            seyahat_suresi_saat=str(hat.tahmini_sure_saat),
            kalkis_uetds_kodu=hat.kalkis_uetds_kodu,
            varis_uetds_kodu=hat.varis_uetds_kodu,
        )
    except Exception as hata:  # beklenmeyen bir hata bile is akisini durdurmasin
        basarili, mesaj, referans_no = False, f"Beklenmeyen hata: {hata}", None

    db.add(
        UetdsBildirim(
            tenant_id=sefer.tenant_id,
            tur="sefer",
            sefer_id=sefer.id,
            durum="basarili" if basarili else "hata",
            uetds_referans_no=referans_no,
            hata_mesaji=None if basarili else mesaj,
        )
    )
    if basarili and referans_no:
        sefer.uetds_sefer_referans_no = referans_no
    await db.commit()


async def personel_bildirimini_dene(db: AsyncSession, sefer: Sefer, personel: Personel) -> None:
    """personel_bildirimini_dene, sefer_bildirimini_dene BASARILI OLDUKTAN SONRA
    cagrilmali (uetds_sefer_referans_no dolu olmali) - degilse sessizce atlanir.
    Ayni personel/sefer icin daha once basarili bir bildirim varsa tekrar
    gonderilmez (idempotentlik) - cagiran taraf bunu kontrol eder ya da bu
    fonksiyon her atamada cagrilip burada da (basarili olan icin) tekrar
    gondermez.

    NOT: kimlik/cinsiyet eksikse (eski personel kaydi, Hafta 18 oncesi
    olusturulmus) bildirim sessizce atlanir - zorlamak yerine Ege'nin o personel
    kaydini guncellemesini bekleriz."""
    if not sefer.uetds_sefer_referans_no:
        return
    if not personel.tc_kimlik_no or not personel.cinsiyet:
        return

    # Idempotentlik: bu sefer+personel icin daha once basarili bir bildirim
    # varsa tekrar gonderme (orn. ayni sofor birden fazla kez "atanirsa").
    mevcut = await db.execute(
        select(UetdsBildirim).where(
            UetdsBildirim.tur == "personel",
            UetdsBildirim.sefer_id == sefer.id,
            UetdsBildirim.personel_id == personel.id,
            UetdsBildirim.durum == "basarili",
        )
    )
    if mevcut.scalar_one_or_none() is not None:
        return

    ad_soyad_parcalari = personel.ad_soyad.strip().split(" ", 1)
    ad = ad_soyad_parcalari[0]
    soyad = ad_soyad_parcalari[1] if len(ad_soyad_parcalari) > 1 else ad_soyad_parcalari[0]

    try:
        basarili, mesaj = uetds_client.personel_bildir(
            uetds_sefer_referans_no=sefer.uetds_sefer_referans_no,
            tur_kodu=_gorev_tur_kodu(personel.gorev),
            tc_kimlik_no=personel.tc_kimlik_no,
            cinsiyet=personel.cinsiyet,
            ad=ad,
            soyad=soyad,
            telefon=personel.telefon,
            uyruk_ulke=personel.uyruk_ulke,
        )
    except Exception as hata:
        basarili, mesaj = False, f"Beklenmeyen hata: {hata}"

    db.add(
        UetdsBildirim(
            tenant_id=sefer.tenant_id,
            tur="personel",
            sefer_id=sefer.id,
            personel_id=personel.id,
            durum="basarili" if basarili else "hata",
            hata_mesaji=None if basarili else mesaj,
        )
    )
    await db.commit()


# U-ETDS'nin biletDuzenlemeYeri kod listesi (resmi dokuman, sayfa 18):
# 0-Acente 1-Internet 2-Diger. Bizim Bilet.kanal alanimiz sadece "gise"|"online"
# ayrimi yapiyor - "online" acikca Internet(1); "gise" bizim durumumuzda firmanin
# KENDI gise satisi (ucuncu taraf bir acente degil), o yuzden Acente(0) yerine
# Diger(2) olarak esliyoruz. Bu bir yorum/varsayim - gercek sunucu farkli
# dusunuyorsa bir sonraki denemede hata mesaji netlestirecek.
_KANAL_BILET_DUZENLEME_YERI = {"online": 1, "gise": 2}


async def bilet_bildirimini_dene(db: AsyncSession, sefer: Sefer, bilet: Bilet) -> None:
    """bilet_bildirimini_dene de sefer_bildirimini_dene BASARILI OLDUKTAN SONRA
    anlamli - degilse sessizce atlanir (bir sonraki satista sefer bildirimi
    tekrar denenecek, o basarili olunca bu bilet manuel/tekrar gonderim
    gerektirebilir - Hafta 18 kapsami disi, ileride bir 'tekrar gonder' ucu
    eklenebilir).

    14 Eylul 2026, Hafta 18 - yolcuBiletEkle'nin GERCEK WSDL'den dogrulanan
    zorunlu alanlari (binisYerKodu/inisYerKodu) icin biletin binis/inis
    duraklarinin KENDI uetds_yer_kodu'na ihtiyacimiz var (bkz. Durak modeli,
    Hat.kalkis_uetds_kodu'ndan farkli - durak bazli). Ikisi de doluymus olmadan
    (Ege PATCH /hatlar/{hat_id}/duraklar/{durak_id} ile dolduracak) bildirim
    sessizce atlanir - digerleri gibi bir hata degil, eksik veri."""
    if not sefer.uetds_sefer_referans_no:
        return
    if not bilet.yolcu_tc_kimlik_no or not bilet.cinsiyet:
        return

    binis_durak = await db.get(Durak, bilet.binis_durak_id)
    inis_durak = await db.get(Durak, bilet.inis_durak_id)
    if (
        binis_durak is None
        or inis_durak is None
        or not binis_durak.uetds_yer_kodu
        or not inis_durak.uetds_yer_kodu
    ):
        return

    ad_soyad_parcalari = bilet.yolcu_ad_soyad.strip().split(" ", 1)
    ad = ad_soyad_parcalari[0]
    soyad = ad_soyad_parcalari[1] if len(ad_soyad_parcalari) > 1 else ad_soyad_parcalari[0]

    try:
        basarili, mesaj, referans_no = uetds_client.yolcu_bilet_bildir(
            uetds_sefer_referans_no=sefer.uetds_sefer_referans_no,
            tc_kimlik_no=bilet.yolcu_tc_kimlik_no,
            cinsiyet=bilet.cinsiyet,
            ad=ad,
            soyad=soyad,
            koltuk_no=bilet.koltuk_no,
            bilet_no=bilet.bilet_no or f"BLT-{bilet.id:06d}",
            tutar=str(bilet.fiyat),
            bilet_duzenleme_tarihi=bilet.olusturulma_tarihi,
            binis_yer_kodu=binis_durak.uetds_yer_kodu,
            inis_yer_kodu=inis_durak.uetds_yer_kodu,
            bilet_duzenleme_yeri=_KANAL_BILET_DUZENLEME_YERI.get(bilet.kanal, 2),
            uyruk_ulke=bilet.uyruk_ulke,
        )
    except Exception as hata:
        basarili, mesaj, referans_no = False, f"Beklenmeyen hata: {hata}", None

    db.add(
        UetdsBildirim(
            tenant_id=sefer.tenant_id,
            tur="bilet",
            sefer_id=sefer.id,
            bilet_id=bilet.id,
            durum="basarili" if basarili else "hata",
            uetds_referans_no=referans_no,
            hata_mesaji=None if basarili else mesaj,
        )
    )
    await db.commit()


async def bilet_iptalini_dene(db: AsyncSession, sefer: Sefer, bilet: Bilet) -> None:
    """Faz 3, Hafta 20: iptal edilen bir bileti U-ETDS'ye bildirmeyi dener
    (yolcuBiletIptalUetdsBiletRefNoIle). Digerleriyle ayni kural: exception
    yukseltmez, gercek iptal islemini (routers/bilet.py'de zaten commit
    edilmis) asla etkilemez - sadece UetdsBildirim tablosuna (tur='bilet_iptal')
    kaydeder.

    Guard clause: bu bilet daha once BASARIYLA bildirilmemisse (yani
    bakanlikta hic kaydi yoksa) iptal bildirmeye çalismanin bir anlami yok -
    sessizce atlanir. Basarili bir 'bilet' turu UetdsBildirim satirindaki
    uetds_referans_no, iptal cagrisinin ihtiyac duydugu
    uetdsBiletReferansNo'dur."""
    if not sefer.uetds_sefer_referans_no:
        return

    mevcut = await db.execute(
        select(UetdsBildirim)
        .where(
            UetdsBildirim.tur == "bilet",
            UetdsBildirim.bilet_id == bilet.id,
            UetdsBildirim.durum == "basarili",
        )
        .order_by(UetdsBildirim.olusturulma_tarihi.desc())
    )
    onceki_bildirim = mevcut.scalars().first()
    if onceki_bildirim is None or not onceki_bildirim.uetds_referans_no:
        return

    try:
        basarili, mesaj = uetds_client.yolcu_bilet_iptal_bildir(
            uetds_sefer_referans_no=sefer.uetds_sefer_referans_no,
            uetds_bilet_referans_no=onceki_bildirim.uetds_referans_no,
        )
    except Exception as hata:
        basarili, mesaj = False, f"Beklenmeyen hata: {hata}"

    db.add(
        UetdsBildirim(
            tenant_id=sefer.tenant_id,
            tur="bilet_iptal",
            sefer_id=sefer.id,
            bilet_id=bilet.id,
            durum="basarili" if basarili else "hata",
            hata_mesaji=None if basarili else mesaj,
        )
    )
    await db.commit()


async def arac_degisikligini_bildir(db: AsyncSession, sefer: Sefer) -> None:
    """Faz 3, Hafta 21: bir sefere atanan arac (plaka) DEGISTIGINDE (ariza,
    yedek arac vb.) U-ETDS'ye bildirmeyi dener (seferPlakaDegistir). Digerleriyle
    ayni kural: exception yukseltmez, gercek atama islemini (routers/operasyon.py'de
    zaten commit edilmis) asla etkilemez - sadece UetdsBildirim tablosuna
    (tur='plaka_degisikligi') kaydeder.

    Guard clause: sefer daha once basariyla bildirilmemisse (referans no yoksa)
    bildirecek bir sey yok - sessizce atlanir. `sefer.arac` iliskisinin ONCEDEN
    (selectinload ile) yuklenmis olmasi gerekiyor - cagiran taraf (operasyon.py)
    zaten bunu yapiyor."""
    if not sefer.uetds_sefer_referans_no:
        return
    arac = sefer.arac
    if arac is None:
        return

    try:
        basarili, mesaj = uetds_client.sefer_plaka_degistir(
            uetds_sefer_referans_no=sefer.uetds_sefer_referans_no,
            arac_plaka=arac.plaka,
        )
    except Exception as hata:
        basarili, mesaj = False, f"Beklenmeyen hata: {hata}"

    db.add(
        UetdsBildirim(
            tenant_id=sefer.tenant_id,
            tur="plaka_degisikligi",
            sefer_id=sefer.id,
            durum="basarili" if basarili else "hata",
            hata_mesaji=None if basarili else mesaj,
        )
    )
    await db.commit()


async def personel_degisikligini_bildir(
    db: AsyncSession, sefer: Sefer, eski_personel: Personel
) -> None:
    """Faz 3, Hafta 21 (2): bir sefere atanan sofor/muavin DEGISTIGINDE, eski
    personelin U-ETDS bildirimini iptal etmeyi dener (personelIptal). Digerleriyle
    ayni kural: exception yukseltmez, gercek atama islemini asla etkilemez -
    sadece UetdsBildirim tablosuna (tur='personel_iptal') kaydeder.

    Guard clause'lar: sefer daha once basariyla bildirilmemisse (referans no
    yoksa) bildirecek bir sey yok. ESKI personel icin daha once BASARILI bir
    'personel' bildirimi hic yapilmamissa (orn. o zaman tc_kimlik_no eksikti,
    guard clause'a takilip hic gonderilmemisti) iptal etmenin bir anlami yok -
    bakanlikta zaten kaydi olmayan birini iptal etmeye calismiyoruz."""
    if not sefer.uetds_sefer_referans_no:
        return

    mevcut = await db.execute(
        select(UetdsBildirim).where(
            UetdsBildirim.tur == "personel",
            UetdsBildirim.sefer_id == sefer.id,
            UetdsBildirim.personel_id == eski_personel.id,
            UetdsBildirim.durum == "basarili",
        )
    )
    if mevcut.scalar_one_or_none() is None:
        return
    if not eski_personel.tc_kimlik_no:
        return

    try:
        basarili, mesaj = uetds_client.personel_iptal_bildir(
            uetds_sefer_referans_no=sefer.uetds_sefer_referans_no,
            personel_tc_kimlik_no=eski_personel.tc_kimlik_no,
        )
    except Exception as hata:
        basarili, mesaj = False, f"Beklenmeyen hata: {hata}"

    db.add(
        UetdsBildirim(
            tenant_id=sefer.tenant_id,
            tur="personel_iptal",
            sefer_id=sefer.id,
            personel_id=eski_personel.id,
            durum="basarili" if basarili else "hata",
            hata_mesaji=None if basarili else mesaj,
        )
    )
    await db.commit()


async def sefer_iptalini_dene(db: AsyncSession, sefer: Sefer, iptal_aciklamasi: str) -> None:
    """Faz 3, Hafta 21: bir sefer TAMAMEN iptal edildiginde U-ETDS'ye bildirmeyi
    dener (seferIptal). Digerleriyle ayni kural: exception yukseltmez, gercek
    iptal islemini (routers/operasyon.py'de zaten commit edilmis) asla
    etkilemez - sadece UetdsBildirim tablosuna (tur='sefer_iptal') kaydeder.

    Guard clause: sefer daha once basariyla bildirilmemisse (referans no
    yoksa) bildirecek bir sey yok - bakanlikta zaten hic kaydi olmayan bir
    seferi iptal etmeye calismiyoruz."""
    if not sefer.uetds_sefer_referans_no:
        return

    try:
        basarili, mesaj = uetds_client.sefer_iptal_bildir(
            uetds_sefer_referans_no=sefer.uetds_sefer_referans_no,
            iptal_aciklama=iptal_aciklamasi,
        )
    except Exception as hata:
        basarili, mesaj = False, f"Beklenmeyen hata: {hata}"

    db.add(
        UetdsBildirim(
            tenant_id=sefer.tenant_id,
            tur="sefer_iptal",
            sefer_id=sefer.id,
            durum="basarili" if basarili else "hata",
            hata_mesaji=None if basarili else mesaj,
        )
    )
    await db.commit()


async def yolcu_gelmedi_bildirimini_dene(
    db: AsyncSession, sefer: Sefer, bilet: Bilet, aciklama: str | None
) -> None:
    """Faz 3, Hafta 21: bir yolcu sefere binmediginde (no-show) U-ETDS'ye
    bildirmeyi dener (yolcuBiletGelmeyenBildir). Digerleriyle ayni kural:
    exception yukseltmez, gercek isaretleme islemini (routers/bilet.py'de
    zaten commit edilmis) asla etkilemez - sadece UetdsBildirim tablosuna
    (tur='yolcu_gelmedi') kaydeder.

    Guard clause'lar: sefer daha once basariyla bildirilmemisse (referans no
    yoksa) bildirecek bir sey yok. Bu bilet daha once BASARIYLA
    bildirilmemisse de (bakanlikta bu yolcunun hic kaydi yoksa) "gelmedi"
    bildiriminin bir anlami yok - bilet_iptalini_dene'deki ayni guard clause."""
    if not sefer.uetds_sefer_referans_no:
        return
    if not bilet.yolcu_tc_kimlik_no:
        return

    mevcut = await db.execute(
        select(UetdsBildirim).where(
            UetdsBildirim.tur == "bilet",
            UetdsBildirim.bilet_id == bilet.id,
            UetdsBildirim.durum == "basarili",
        )
    )
    if mevcut.scalar_one_or_none() is None:
        return

    try:
        basarili, mesaj = uetds_client.yolcu_gelmedi_bildir(
            uetds_sefer_referans_no=sefer.uetds_sefer_referans_no,
            koltuk_no=bilet.koltuk_no,
            yolcu_tc_kimlik_no=bilet.yolcu_tc_kimlik_no,
            bilet_no=bilet.bilet_no,
            aciklama=aciklama,
        )
    except Exception as hata:
        basarili, mesaj = False, f"Beklenmeyen hata: {hata}"

    db.add(
        UetdsBildirim(
            tenant_id=sefer.tenant_id,
            tur="yolcu_gelmedi",
            sefer_id=sefer.id,
            bilet_id=bilet.id,
            durum="basarili" if basarili else "hata",
            hata_mesaji=None if basarili else mesaj,
        )
    )
    await db.commit()
