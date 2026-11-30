"""Faz 3, Hafta 17: U-ETDS baglanti/kesif uclari (servis-metodlari,
baglanti-testi). Hafta 18: gercek sefer/personel/yolcu bildirimleri artik
otomatik gonderiliyor (bkz. app/uetds_bildirim.py, routers/operasyon.py +
routers/bilet.py'ye entegre edildi) - buradaki GET /uetds/bildirimler ucu,
o otomatik gonderimlerin SONUCLARINI (basarili/hata) incelemek icin.

21 Eylul 2026 (Oasis sentezi, Yonetim/UETDS genislemesi): asagiya UETDS
Hatlari/Duraklari/Fiyat Tarifeleri referans ucleri eklendi (bkz.
app/models/uetds_referans.py'nin modul docstring'i - "senkronize et"
kendi Hat/Durak/Ucret verimizden otomatik uretim, gercek bakanlik cagrisi
degil).

4 Ekim 2026 (Ege, "hat kodu otomatik cekilsin" istegi): asagidaki /hat-kodu-
tahmini ucu farkli - yukaridaki "senkronize et" uclerinin aksine bu GERCEK
bir bakanlik cagrisi dener (uetds_client.hat_izinleri_sorgula() /
guzergah_yer_listesi()) - sadece sonucun alan adlari/kapsami henuz
kalibre/dogrulanmadigi icin cok temkinli/genel (duck-typing) bir esleme
mantigiyla yazildi, bkz. o fonksiyonlarin docstring'leri.

Rol: sahip-only - bu operasyonel/teknik bir arac, gise/operasyon/muhasebe
gunluk isinde kullanmiyor. ISTISNA: /hat-kodu-tahmini, Hat Ekle akisinin
(POST /hatlar, rol_gerekli("sahip","operasyon")) bir parcasi oldugu icin
operasyon rolune de acik."""

from datetime import UTC, datetime

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from app import uetds_client
from app.db import get_db
from app.deps import rol_gerekli
from app.models import (
    Durak,
    Hat,
    Ucret,
    UetdsBildirim,
    UetdsDurak,
    UetdsFiyatTarifesi,
    UetdsHat,
    User,
)
from app.schemas import (
    UetdsBaglantiTestYaniti,
    UetdsBildirimYaniti,
    UetdsDurakYaniti,
    UetdsFiyatTarifesiOlustur,
    UetdsFiyatTarifesiYaniti,
    UetdsHatKoduTahminiYaniti,
    UetdsHatYaniti,
    UetdsSecilebilirUcretYaniti,
)

router = APIRouter(prefix="/uetds", tags=["U-ETDS"])


@router.get("/servis-metodlari", response_model=list[str])
async def servis_metodlarini_listele(
    kullanici: User = Depends(rol_gerekli("sahip")),
):
    """WSDL'i indirir ve tanimli SOAP metodlarinin adlarini doner. Hicbir is
    parametresi icermedigi icin en dusuk riskli ilk test - basarisiz olursa
    sorun agda/DNS'te ya da WSDL adresinde demektir, parametrelerde degil."""
    try:
        return uetds_client.servis_metodlarini_getir()
    except Exception as hata:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"U-ETDS WSDL'ine erisilemedi: {hata}",
        ) from hata


@router.get("/baglanti-testi", response_model=UetdsBaglantiTestYaniti)
async def baglanti_testi(
    kullanici: User = Depends(rol_gerekli("sahip")),
):
    """Test hesabiyla gercek bir is metodu (ipListele) cagirir. basarili=True
    donerse: hem kimlik dogrulama dogru hem de test ortami bizim IP'mizi
    sorgulamadan cagriyi kabul etmis demektir."""
    try:
        ipler = uetds_client.ip_listele()
        return UetdsBaglantiTestYaniti(basarili=True, mesaj="Baglanti basarili.", ipler=ipler)
    except Exception as hata:
        return UetdsBaglantiTestYaniti(basarili=False, mesaj=str(hata), ipler=None)


@router.get("/hat-kodu-tahmini", response_model=UetdsHatKoduTahminiYaniti)
async def hat_kodu_tahmini_getir(
    nereden: str,
    nereye: str,
    kullanici: User = Depends(rol_gerekli("sahip", "operasyon")),
):
    """4 Ekim 2026 (Ege, "hat kodu otomatik cekilsin" istegi - derin arastirma
    sonucu, bkz. notlar/): HatYonetimi.jsx Yeni Hat modalinda nereden/nereye
    girildigi anda cagrilir - bulursa unet_guzergah_kodu/kalkis_uetds_kodu/
    varis_uetds_kodu'nu otomatik doldurur, bulamazsa (bulundu=False) frontend
    sessizce eski (elle doldurma, PATCH /hatlar/{id}) akisina doner, Hat
    olusturmayi HICBIR SEKILDE engellemez. rol_gerekli("sahip", "operasyon"):
    hat_ekle (POST /hatlar) ile AYNI yetki seviyesi, cunku bu ucun tek amaci o
    akisa veri saglamak.

    bulundu=False, bir HATA degil - en olasi sebep, test hesabinin (Unet No
    999999) Pilotfirma'e ozel degil, bakanligin PAYLASIMLI/genel test hesabi
    olmasi (bkz. uetds_client.hat_izinleri_sorgula() docstring'i) - gercek
    eslesme icin canli/production hesaba gecmek gerekebilir."""
    tahmin = uetds_client.hat_kodu_tahmini_bul(nereden, nereye)
    if tahmin is None:
        return UetdsHatKoduTahminiYaniti(bulundu=False)
    return UetdsHatKoduTahminiYaniti(
        bulundu=True,
        unet_guzergah_kodu=tahmin.get("unet_guzergah_kodu"),
        kalkis_uetds_kodu=tahmin.get("kalkis_uetds_kodu"),
        varis_uetds_kodu=tahmin.get("varis_uetds_kodu"),
    )


@router.get("/bildirimler", response_model=list[UetdsBildirimYaniti])
async def bildirimleri_listele(
    durum: str | None = None,
    sefer_id: int | None = None,
    tur: str | None = None,
    baslangic: datetime | None = None,
    bitis: datetime | None = None,
    kullanici: User = Depends(rol_gerekli("sahip")),
    db: AsyncSession = Depends(get_db),
):
    """Faz 3, Hafta 18: otomatik sefer/personel/bilet bildirimlerinin gecmisini
    doner (en yeni once) - basarisiz olanlari gorup nedenini anlamak icin.
    Opsiyonel durum filtresi: 'basarili' | 'hata'. 17 Eylul 2026: opsiyonel
    sefer_id filtresi eklendi (Sefer Operasyon Merkezi'nin sefer'e ozel
    U-ETDS Gecmisi sekmesi icin) - Kargo/Rezervasyon uclarindaki ayni desen.
    21 Eylul 2026: opsiyonel tur filtresi eklendi (Yonetim > UETDS >
    Sorgulamalar ekranindaki 'Sefer bildirimleri / Personel / Yolcu' alt
    sekmeleri icin - Arac sekmesi 'plaka_degisikligi' turune eslesir, ayri
    bir Arac bildirim turu YOK).
    2 Ekim 2026 (Ege, "BI panosu" istegi - Raporlar > Finansal Ozet'teki
    Resmi Bildirim Durumu karti ana tarih filtresiyle senkron olmali):
    opsiyonel baslangic/bitis eklendi, olusturulma_tarihi'ne gore filtreler -
    raporlar.py::sefer_ozetini_getir'deki AYNI opsiyonel baslangic/bitis
    deseni."""
    sorgu = select(UetdsBildirim).where(UetdsBildirim.tenant_id == kullanici.tenant_id)
    if durum is not None:
        sorgu = sorgu.where(UetdsBildirim.durum == durum)
    if sefer_id is not None:
        sorgu = sorgu.where(UetdsBildirim.sefer_id == sefer_id)
    if tur is not None:
        sorgu = sorgu.where(UetdsBildirim.tur == tur)
    if baslangic is not None:
        sorgu = sorgu.where(UetdsBildirim.olusturulma_tarihi >= baslangic)
    if bitis is not None:
        sorgu = sorgu.where(UetdsBildirim.olusturulma_tarihi <= bitis)
    sorgu = sorgu.order_by(UetdsBildirim.olusturulma_tarihi.desc())
    sonuc = await db.execute(sorgu)
    return sonuc.scalars().all()


@router.get("/hatlar", response_model=list[UetdsHatYaniti])
async def uetds_hatlarini_listele(
    kullanici: User = Depends(rol_gerekli("sahip")),
    db: AsyncSession = Depends(get_db),
):
    """21 Eylul 2026: Oasis'teki ayri 'UETDS Hatlari' ekraninin karsiligi."""
    sorgu = (
        select(UetdsHat, Hat)
        .join(Hat, Hat.id == UetdsHat.hat_id)
        .where(UetdsHat.tenant_id == kullanici.tenant_id)
        .order_by(Hat.ad)
    )
    sonuc = await db.execute(sorgu)
    return [
        UetdsHatYaniti(
            id=uetds_hat.id,
            hat_id=hat.id,
            hat_adi=hat.ad,
            unet_guzergah_kodu=hat.unet_guzergah_kodu,
            durum=uetds_hat.durum,
            son_senkron_tarihi=uetds_hat.son_senkron_tarihi,
            olusturulma_tarihi=uetds_hat.olusturulma_tarihi,
        )
        for uetds_hat, hat in sonuc.all()
    ]


@router.post("/hatlar/senkronize-et", response_model=list[UetdsHatYaniti])
async def uetds_hatlarini_senkronize_et(
    kullanici: User = Depends(rol_gerekli("sahip")),
    db: AsyncSession = Depends(get_db),
):
    """Tenant'in henuz bir UetdsHat kaydi olmayan Hat satirlari icin
    otomatik 'beklemede' durumunda bir UetdsHat olusturur - Oasis'teki
    'Senkronize et' butonunun karsiligi. Idempotent: zaten senkronize
    edilmis bir hat tekrar cagrilinca kopyalanmaz. Gercek bakanlik cagrisi
    YOK (bkz. modul docstring'i)."""
    mevcut_hat_idleri = (
        (await db.execute(select(UetdsHat.hat_id).where(UetdsHat.tenant_id == kullanici.tenant_id)))
        .scalars()
        .all()
    )
    sorgu = select(Hat).where(Hat.tenant_id == kullanici.tenant_id)
    if mevcut_hat_idleri:
        sorgu = sorgu.where(Hat.id.notin_(mevcut_hat_idleri))
    eksik_hatlar = (await db.execute(sorgu)).scalars().all()
    simdi = datetime.now(UTC)
    for hat in eksik_hatlar:
        db.add(UetdsHat(tenant_id=kullanici.tenant_id, hat_id=hat.id, son_senkron_tarihi=simdi))
    await db.commit()
    return await uetds_hatlarini_listele(kullanici=kullanici, db=db)


@router.get("/duraklar", response_model=list[UetdsDurakYaniti])
async def uetds_duraklarini_listele(
    kullanici: User = Depends(rol_gerekli("sahip")),
    db: AsyncSession = Depends(get_db),
):
    """21 Eylul 2026: Oasis'teki ayri 'UETDS Duraklari' ekraninin karsiligi.
    KASITLI KAPSAM FARKI: Oasis burada bakanligin TUM ulke/durak referans
    kataloğunu gosteriyor (100+ satir, yurt disi duraklar dahil) - bizde
    gercek bir bakanlik entegrasyonu olmadigi icin bu SADECE tenant'in
    kendi Hat'larindaki duraklari listeler."""
    sorgu = (
        select(UetdsDurak, Durak, Hat)
        .join(Durak, Durak.id == UetdsDurak.durak_id)
        .join(Hat, Hat.id == Durak.hat_id)
        .where(UetdsDurak.tenant_id == kullanici.tenant_id)
        .order_by(Hat.ad, Durak.sira)
    )
    sonuc = await db.execute(sorgu)
    return [
        UetdsDurakYaniti(
            id=uetds_durak.id,
            durak_id=durak.id,
            durak_adi=durak.ad,
            hat_adi=hat.ad,
            uetds_yer_kodu=durak.uetds_yer_kodu,
            durum=uetds_durak.durum,
            son_senkron_tarihi=uetds_durak.son_senkron_tarihi,
            olusturulma_tarihi=uetds_durak.olusturulma_tarihi,
        )
        for uetds_durak, durak, hat in sonuc.all()
    ]


@router.post("/duraklar/senkronize-et", response_model=list[UetdsDurakYaniti])
async def uetds_duraklarini_senkronize_et(
    kullanici: User = Depends(rol_gerekli("sahip")),
    db: AsyncSession = Depends(get_db),
):
    """uetds_hatlarini_senkronize_et ile ayni desen - tenant'in kendi
    Hat'larina bagli, henuz UetdsDurak kaydi olmayan Durak satirlari icin
    otomatik 'beklemede' kayit olusturur."""
    mevcut_durak_idleri = (
        (
            await db.execute(
                select(UetdsDurak.durak_id).where(UetdsDurak.tenant_id == kullanici.tenant_id)
            )
        )
        .scalars()
        .all()
    )
    sorgu = (
        select(Durak).join(Hat, Hat.id == Durak.hat_id).where(Hat.tenant_id == kullanici.tenant_id)
    )
    if mevcut_durak_idleri:
        sorgu = sorgu.where(Durak.id.notin_(mevcut_durak_idleri))
    eksik_duraklar = (await db.execute(sorgu)).scalars().all()
    simdi = datetime.now(UTC)
    for durak in eksik_duraklar:
        db.add(
            UetdsDurak(tenant_id=kullanici.tenant_id, durak_id=durak.id, son_senkron_tarihi=simdi)
        )
    await db.commit()
    return await uetds_duraklarini_listele(kullanici=kullanici, db=db)


def _fiyat_tarifesi_sorgusu(tenant_id: int, BinisDurak, InisDurak):
    return (
        select(UetdsFiyatTarifesi, Ucret, Hat, BinisDurak, InisDurak)
        .join(Ucret, Ucret.id == UetdsFiyatTarifesi.ucret_id)
        .join(Hat, Hat.id == Ucret.hat_id)
        .join(BinisDurak, BinisDurak.id == Ucret.binis_durak_id)
        .join(InisDurak, InisDurak.id == Ucret.inis_durak_id)
        .where(UetdsFiyatTarifesi.tenant_id == tenant_id)
        .order_by(Hat.ad)
    )


@router.get("/fiyat-tarifeleri", response_model=list[UetdsFiyatTarifesiYaniti])
async def uetds_fiyat_tarifelerini_listele(
    kullanici: User = Depends(rol_gerekli("sahip")),
    db: AsyncSession = Depends(get_db),
):
    """21 Eylul 2026: Oasis'teki ayri 'Fiyat Tarifeleri' ekraninin karsiligi.
    Yeni bir fiyat TANIMLAMAZ - var olan Ucret satirlarindan hangilerinin
    bakanliga bildirilecek tarife olarak isaretlendigini gosterir (bkz.
    UetdsFiyatTarifesiOlustur docstring'i)."""
    BinisDurak, InisDurak = aliased(Durak), aliased(Durak)
    sorgu = _fiyat_tarifesi_sorgusu(kullanici.tenant_id, BinisDurak, InisDurak)
    sonuc = await db.execute(sorgu)
    return [
        UetdsFiyatTarifesiYaniti(
            id=tarife.id,
            ucret_id=ucret.id,
            hat_adi=hat.ad,
            binis_durak_adi=binis.ad,
            inis_durak_adi=inis.ad,
            kanal=ucret.kanal,
            fiyat=ucret.fiyat,
            durum=tarife.durum,
            son_senkron_tarihi=tarife.son_senkron_tarihi,
            olusturulma_tarihi=tarife.olusturulma_tarihi,
        )
        for tarife, ucret, hat, binis, inis in sonuc.all()
    ]


@router.get(
    "/fiyat-tarifeleri/secilebilir-ucretler", response_model=list[UetdsSecilebilirUcretYaniti]
)
async def secilebilir_ucretleri_listele(
    kullanici: User = Depends(rol_gerekli("sahip")),
    db: AsyncSession = Depends(get_db),
):
    """'+ Ekle' modalinin secicisi icin - tenant'in henuz bir
    UetdsFiyatTarifesi'ne baglanmamis Ucret satirlari."""
    mevcut_ucret_idleri = (
        (
            await db.execute(
                select(UetdsFiyatTarifesi.ucret_id).where(
                    UetdsFiyatTarifesi.tenant_id == kullanici.tenant_id
                )
            )
        )
        .scalars()
        .all()
    )
    BinisDurak, InisDurak = aliased(Durak), aliased(Durak)
    sorgu = (
        select(Ucret, Hat, BinisDurak, InisDurak)
        .join(Hat, Hat.id == Ucret.hat_id)
        .join(BinisDurak, BinisDurak.id == Ucret.binis_durak_id)
        .join(InisDurak, InisDurak.id == Ucret.inis_durak_id)
        .where(Hat.tenant_id == kullanici.tenant_id)
        .order_by(Hat.ad)
    )
    if mevcut_ucret_idleri:
        sorgu = sorgu.where(Ucret.id.notin_(mevcut_ucret_idleri))
    sonuc = await db.execute(sorgu)
    return [
        UetdsSecilebilirUcretYaniti(
            ucret_id=ucret.id,
            hat_adi=hat.ad,
            binis_durak_adi=binis.ad,
            inis_durak_adi=inis.ad,
            kanal=ucret.kanal,
            fiyat=ucret.fiyat,
        )
        for ucret, hat, binis, inis in sonuc.all()
    ]


@router.post(
    "/fiyat-tarifeleri",
    response_model=UetdsFiyatTarifesiYaniti,
    status_code=status.HTTP_201_CREATED,
)
async def uetds_fiyat_tarifesi_ekle(
    veri: UetdsFiyatTarifesiOlustur,
    kullanici: User = Depends(rol_gerekli("sahip")),
    db: AsyncSession = Depends(get_db),
):
    ucret = await db.get(Ucret, veri.ucret_id)
    if ucret is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Ucret bulunamadi")
    hat = await db.get(Hat, ucret.hat_id)
    if hat is None or hat.tenant_id != kullanici.tenant_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Ucret bulunamadi")
    mevcut = await db.execute(
        select(UetdsFiyatTarifesi).where(UetdsFiyatTarifesi.ucret_id == veri.ucret_id)
    )
    if mevcut.scalar_one_or_none() is not None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Bu ucret icin zaten bir fiyat tarifesi kaydi var",
        )
    tarife = UetdsFiyatTarifesi(tenant_id=kullanici.tenant_id, ucret_id=veri.ucret_id)
    db.add(tarife)
    await db.commit()
    await db.refresh(tarife)
    BinisDurak, InisDurak = aliased(Durak), aliased(Durak)
    sorgu = _fiyat_tarifesi_sorgusu(kullanici.tenant_id, BinisDurak, InisDurak).where(
        UetdsFiyatTarifesi.id == tarife.id
    )
    sonuc = await db.execute(sorgu)
    tarife, ucret, hat, binis, inis = sonuc.one()
    return UetdsFiyatTarifesiYaniti(
        id=tarife.id,
        ucret_id=ucret.id,
        hat_adi=hat.ad,
        binis_durak_adi=binis.ad,
        inis_durak_adi=inis.ad,
        kanal=ucret.kanal,
        fiyat=ucret.fiyat,
        durum=tarife.durum,
        son_senkron_tarihi=tarife.son_senkron_tarihi,
        olusturulma_tarihi=tarife.olusturulma_tarihi,
    )


@router.post("/fiyat-tarifeleri/senkronize-et", response_model=list[UetdsFiyatTarifesiYaniti])
async def uetds_fiyat_tarifelerini_senkronize_et(
    kullanici: User = Depends(rol_gerekli("sahip")),
    db: AsyncSession = Depends(get_db),
):
    """uetds_hatlarini_senkronize_et ile ayni desen - tenant'in TUM
    Ucret satirlari icin (henuz baglanmamis olanlar) otomatik 'beklemede'
    kayit olusturur."""
    mevcut_ucret_idleri = (
        (
            await db.execute(
                select(UetdsFiyatTarifesi.ucret_id).where(
                    UetdsFiyatTarifesi.tenant_id == kullanici.tenant_id
                )
            )
        )
        .scalars()
        .all()
    )
    sorgu = (
        select(Ucret).join(Hat, Hat.id == Ucret.hat_id).where(Hat.tenant_id == kullanici.tenant_id)
    )
    if mevcut_ucret_idleri:
        sorgu = sorgu.where(Ucret.id.notin_(mevcut_ucret_idleri))
    eksik_ucretler = (await db.execute(sorgu)).scalars().all()
    simdi = datetime.now(UTC)
    for ucret in eksik_ucretler:
        db.add(
            UetdsFiyatTarifesi(
                tenant_id=kullanici.tenant_id, ucret_id=ucret.id, son_senkron_tarihi=simdi
            )
        )
    await db.commit()
    return await uetds_fiyat_tarifelerini_listele(kullanici=kullanici, db=db)
