"""16 Eylul 2026 (Oasis sentezi): Rezervasyon (sureli opsiyon/tutma) modulu -
obus'teki 'ucretsiz telefon tutmasi' / Oasis'teki 'Rezervasyon' ekraninin
karsiligi. app/kilit.py'deki 3 dakikalik Redis kilidinden KASITLI olarak
ayri - bkz. app/models/rezervasyon.py modul docstring'i.

Satisa donusturme (satisa_donustur) BILE ISTE bilet_kes'in kodunu COPY-PASTE
etmiyor, bilet_kes'in DE kullandigi ayni 'dene' entegrasyon kancalarini
(kasa_entegrasyon, uetds_bildirim, efatura_bildirim) tekrar kullaniyor - bu
sayede bilet_kes'in kendisine HIC dokunulmadi (mevcut ~30 bilet testi risk
altinda degil), ama iki yerde ayri ayri mantik da yok.

1 Ekim 2026 (Ege, "Satisa Donustur ekraninda fiyat bos kaliyor + durak
cifti/kanal icin ucret bulunamadi hatasi" - kritik hata raporu): bu uc
28 Eylul'de bilet_kes'te (app/routers/bilet.py) DUZELTILEN eski Ucret-tablosu
hatasina HALA sahipti - `_ucreti_bul()` artik BURADA da KULLANILMIYOR, fiyat
bilet_kes ile TAM AYNI sekilde dogrudan frontend'den zorunlu olarak geliyor
(bkz. asagidaki rezervasyon_satisa_donustur)."""

from datetime import UTC, datetime, timedelta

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
    yetkiler,
)
from app.canli_yayin import guncelleme_yayinla
from app.db import get_db
from app.deps import get_current_user, yetki_gerekli
from app.models import Bilet, GelirGider, Hat, Rezervasyon, Sefer, User
from app.routers.operasyon import _sefer_ve_koltugu_dogrula, _tenant_kaydini_getir
from app.schemas import (
    BiletYaniti,
    RezervasyonOlustur,
    RezervasyonSatisaDonustur,
    RezervasyonYaniti,
)
from app.tenant_dogrulama import duraklari_dogrula

router = APIRouter(tags=["Rezervasyon"])

VARSAYILAN_REZERVASYON_SURESI_SAAT = 4


async def _rezervasyonu_getir(db: AsyncSession, rezervasyon_id: int, tenant_id: int) -> Rezervasyon:
    rezervasyon = await db.get(Rezervasyon, rezervasyon_id)
    if rezervasyon is None or rezervasyon.tenant_id != tenant_id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Rezervasyon bulunamadi (id={rezervasyon_id})",
        )
    return rezervasyon


async def _suresi_gecmisse_guncelle(db: AsyncSession, rezervasyon: Rezervasyon) -> Rezervasyon:
    """LAZY expiry - ayri bir zamanlanmis is/cron YOK (bkz. modul docstring'i).
    Her okuma/karar noktasinda cagrilir, gerekirse durumu 'suresi_doldu' yapip
    kaydeder."""
    if rezervasyon.durum == "acik" and rezervasyon.sure_bitis < datetime.now(UTC):
        rezervasyon.durum = "suresi_doldu"
        await db.commit()
        await db.refresh(rezervasyon)
    return rezervasyon


@router.post(
    "/seferler/{sefer_id}/koltuklar/{koltuk_no}/rezervasyon-olustur",
    response_model=RezervasyonYaniti,
    status_code=status.HTTP_201_CREATED,
)
async def rezervasyon_olustur(
    sefer_id: int,
    koltuk_no: int,
    veri: RezervasyonOlustur,
    kullanici: User = Depends(yetki_gerekli(yetkiler.REZERVASYON_YONET)),
    db: AsyncSession = Depends(get_db),
):
    sefer = await _sefer_ve_koltugu_dogrula(db, sefer_id, koltuk_no, kullanici.tenant_id)
    if sefer.durum == "iptal":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Bu sefer iptal edildi, rezervasyon olusturulamaz.",
        )

    sonuc = await db.execute(
        select(Bilet).where(
            Bilet.sefer_id == sefer_id, Bilet.koltuk_no == koltuk_no, Bilet.durum == "aktif"
        )
    )
    if sonuc.scalar_one_or_none() is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT, detail="Bu koltuk zaten satilmis."
        )

    gecerlilik_saat = (
        veri.gecerlilik_saat
        if veri.gecerlilik_saat is not None
        else VARSAYILAN_REZERVASYON_SURESI_SAAT
    )
    if gecerlilik_saat <= 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail="gecerlilik_saat pozitif olmali"
        )

    rezervasyon = Rezervasyon(
        tenant_id=kullanici.tenant_id,
        sefer_id=sefer_id,
        koltuk_no=koltuk_no,
        yolcu_ad_soyad=veri.yolcu_ad_soyad,
        yolcu_telefon=veri.yolcu_telefon,
        # 4 Ekim 2026 (Ege istegi, bkz. schemas.py::RezervasyonOlustur
        # docstring'i): TC/cinsiyet artik rezervasyon ASAMASINDA toplaniyor.
        yolcu_tc_kimlik_no=veri.yolcu_tc_kimlik_no,
        cinsiyet=veri.cinsiyet,
        olusturan_kullanici_id=kullanici.id,
        sure_bitis=datetime.now(UTC) + timedelta(hours=gecerlilik_saat),
    )
    db.add(rezervasyon)
    try:
        await db.commit()
    except IntegrityError as hata:
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Bu koltuk icin zaten acik bir rezervasyon var.",
        ) from hata
    await db.refresh(rezervasyon)

    await guncelleme_yayinla(sefer_id, koltuk_no, "rezerve")
    return rezervasyon


@router.get("/rezervasyonlar", response_model=list[RezervasyonYaniti])
async def rezervasyonlari_listele(
    sefer_id: int | None = None,
    durum: str | None = None,
    kullanici: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    sorgu = select(Rezervasyon).where(Rezervasyon.tenant_id == kullanici.tenant_id)
    if sefer_id is not None:
        sorgu = sorgu.where(Rezervasyon.sefer_id == sefer_id)
    sonuc = await db.execute(sorgu.order_by(Rezervasyon.olusturulma_tarihi.desc()))
    rezervasyonlar = sonuc.scalars().all()

    guncel = [await _suresi_gecmisse_guncelle(db, r) for r in rezervasyonlar]
    if durum is not None:
        guncel = [r for r in guncel if r.durum == durum]
    return guncel


@router.post("/rezervasyonlar/{rezervasyon_id}/iptal-et", response_model=RezervasyonYaniti)
async def rezervasyon_iptal_et(
    rezervasyon_id: int,
    kullanici: User = Depends(yetki_gerekli(yetkiler.REZERVASYON_YONET)),
    db: AsyncSession = Depends(get_db),
):
    rezervasyon = await _rezervasyonu_getir(db, rezervasyon_id, kullanici.tenant_id)
    rezervasyon = await _suresi_gecmisse_guncelle(db, rezervasyon)
    if rezervasyon.durum != "acik":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Bu rezervasyon artik acik degil (durum={rezervasyon.durum})",
        )
    rezervasyon.durum = "iptal_edildi"
    rezervasyon.iptal_tarihi = datetime.now(UTC)
    await db.commit()
    await db.refresh(rezervasyon)

    await guncelleme_yayinla(rezervasyon.sefer_id, rezervasyon.koltuk_no, "bos")
    return rezervasyon


@router.post("/rezervasyonlar/{rezervasyon_id}/satisa-donustur", response_model=BiletYaniti)
async def rezervasyon_satisa_donustur(
    rezervasyon_id: int,
    veri: RezervasyonSatisaDonustur,
    kullanici: User = Depends(yetki_gerekli(yetkiler.REZERVASYON_YONET)),
    db: AsyncSession = Depends(get_db),
):
    rezervasyon = await _rezervasyonu_getir(db, rezervasyon_id, kullanici.tenant_id)
    rezervasyon = await _suresi_gecmisse_guncelle(db, rezervasyon)
    if rezervasyon.durum != "acik":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Bu rezervasyon artik acik degil (durum={rezervasyon.durum})",
        )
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

    await duraklari_dogrula(db, [veri.binis_durak_id, veri.inis_durak_id], kullanici.tenant_id)

    sefer = await db.get(Sefer, rezervasyon.sefer_id)
    if sefer.durum == "iptal":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT, detail="Bu sefer iptal edildi, bilet kesilemez."
        )

    # 16 Eylul 2026 (Oasis sentezi): bilet_kes ile AYNI kara liste kontrolu -
    # bir rezervasyonun gercek bilete donusturuldugu TEK an burasi (tc kimlik
    # no ilk defa burada verilir), bu yuzden engelleme burada yapilmali.
    await kara_liste_kontrolu.kontrol_et(
        db,
        tenant_id=kullanici.tenant_id,
        kullanici_id=kullanici.id,
        sefer_id=rezervasyon.sefer_id,
        koltuk_no=rezervasyon.koltuk_no,
        tc_kimlik_no=veri.yolcu_tc_kimlik_no,
        # 4 Ekim 2026: telefon artik rezervasyon.yolcu_telefon yerine
        # veri.yolcu_telefon - gise bu adimda duzenleyebiliyor (bkz.
        # schemas.py::RezervasyonSatisaDonustur), en guncel/dogru deger bu.
        telefon=veri.yolcu_telefon,
    )

    # 1 Ekim 2026 (Ege, kritik hata raporu): eskiden burada HER ZAMAN
    # _ucreti_bul() ile Ucret tablosundan bir eslesme ARANIYORDU - o durak
    # cifti+kanal icin tanimli bir Ucret satiri yoksa (cogu hatta yok)
    # veri.fiyat ZATEN DOLU olsa BILE "Bu durak cifti ve kanal icin tanimli
    # bir ucret bulunamadi" 404'u firlatip satisi TAMAMEN engelliyordu -
    # bilet_kes'teki (app/routers/bilet.py) 28 Eylul fix'iyle TAM AYNI kok
    # neden. Ayni cozum: Ucret tablosuna hic bakilmiyor, fiyat TAMAMEN
    # frontend'den geliyor (form acilirken zaten Hat.standart_fiyat/
    # Sefer.taban_fiyat ile varsayilan doluyor - bkz.
    # SeferOperasyonMerkezi.jsx::satisaDonusturFormunuAc).
    if veri.fiyat is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Fiyat gonderilmedi - satisa donusturmek icin bir fiyat girilmelidir.",
        )
    if veri.fiyat <= 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="fiyat sifirdan buyuk olmali",
        )
    uygulanan_fiyat = veri.fiyat

    # 4 Ekim 2026 (Ege, "tavan fiyat / %30 taban fiyat" istegi): bilet_kes
    # ile AYNI kontrol (bkz. app/fiyat_kontrol.py) - rezervasyonu satisa
    # donusturmek de gercek bir satis, ayni tavan/taban kuralina tabi.
    hat = await _tenant_kaydini_getir(db, Hat, sefer.hat_id, kullanici.tenant_id)
    fiyat_kontrol.tavan_fiyat_kontrol_et(hat, uygulanan_fiyat)

    bilet = Bilet(
        tenant_id=kullanici.tenant_id,
        sefer_id=rezervasyon.sefer_id,
        koltuk_no=rezervasyon.koltuk_no,
        binis_durak_id=veri.binis_durak_id,
        inis_durak_id=veri.inis_durak_id,
        kanal=veri.kanal,
        fiyat=uygulanan_fiyat,
        odeme_yontemi=veri.odeme_yontemi,
        # 4 Ekim 2026 (Ege istegi): eskiden BURADA rezervasyon.yolcu_ad_soyad/
        # yolcu_telefon sessizce aynen kopyalaniyordu, gise bunlari
        # degistiremiyordu. Artik veri.yolcu_ad_soyad/yolcu_telefon - frontend
        # formu rezervasyondan gelen degerle ONCEDEN DOLU aciyor (bkz.
        # SeferOperasyonMerkezi.jsx::satisaDonusturFormunuAc) ama gise isterse
        # duzeltebiliyor (orn. rezervasyon telefonsuz alinmissa burada
        # tamamlanabilir).
        yolcu_ad_soyad=veri.yolcu_ad_soyad,
        yolcu_telefon=veri.yolcu_telefon,
        yolcu_tc_kimlik_no=veri.yolcu_tc_kimlik_no,
        cinsiyet=veri.cinsiyet,
        uyruk_ulke=veri.uyruk_ulke,
        satan_kullanici_id=kullanici.id,
    )
    db.add(bilet)
    try:
        await db.flush()
    except IntegrityError as hata:
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Bu koltuk bu sefer icin zaten satilmis.",
        ) from hata

    bilet.bilet_no = f"BLT-{bilet.id:06d}"
    await db.commit()
    await db.refresh(bilet)

    # bilet_kes ile AYNI "gise satisi otomatik gelir-gider'e yazilir" kurali -
    # bkz. app/routers/bilet.py::bilet_kes.
    gelir_kaydi = GelirGider(
        tenant_id=kullanici.tenant_id,
        tur="gelir",
        kaynak="gise",
        tutar=bilet.fiyat,
        aciklama=f"Rezervasyon satisa donustu - {bilet.bilet_no}",
        tarih=bilet.olusturulma_tarihi,
        bilet_id=bilet.id,
    )
    db.add(gelir_kaydi)

    rezervasyon.durum = "satisa_donustu"
    rezervasyon.bilet_id = bilet.id
    await db.commit()

    # bilet_kes'teki AYNI "dene" kancalari - satis ZATEN tamamlandi (yukarida
    # commit edildi), bu adimlar ASLA satisi geri almaz/basarisiz kilmaz.
    await kasa_entegrasyon.bilet_satisini_kasaya_isle(db, bilet)
    await sadakat_entegrasyon.bilet_satisini_sadakate_isle(db, bilet)
    await uetds_bildirim.bilet_bildirimini_dene(db, sefer, bilet)
    await efatura_bildirim.fatura_kesmeyi_dene(db, sefer, bilet)

    await guncelleme_yayinla(rezervasyon.sefer_id, rezervasyon.koltuk_no, "satildi")
    return bilet
