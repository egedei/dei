"""16 Eylul 2026 (Oasis sentezi): Genel Bakis (Yonetici) Dashboard - Oasis'te
goruldu, roadmap'teki 7. adim.

Oasis'in tek "Genel Bakis" ekranini, Rapor Katalogu ile AYNI felsefeyle
(bkz. app/rapor_katalogu.py), tek bir dev endpoint yerine BAGIMSIZ
YUKLENEBILIR kart uclarina boldu - frontend her karti kendi hizinda/
sirasinda cekebilir, biri yavas/hata verirse digerlerini engellemez.

Uc parcaya ayrilir (roadmap'teki siniflandirmayla birebir):
1. KPI/Trend/Isi Haritasi/Performans - TAMAMEN bagimsiz, asagida tam kodlandi.
2. Kritik Aksiyonlar - bagimsiz, UETDS/e-Bilet'e bagli olmayan alt-maddeler
   (arac/personel eksigi, rezervasyon suresi, kasa talepleri, surucu belgesi)
   tam kodlandi.
3. Entegrasyon Durumu (Resmi Bildirim Uyumu, e-Bilet, Canli Filo) - UETDS
   karti GERCEK veriden hesaplaniyor (UetdsBildirim tablosu test ortaminda
   zaten doluyor), e-Bilet ve Canli Filo HARICI bagimli oldugu icin
   ("efatura_client.py hala KASITLI STUB", Trio Mobil'den yanit bekleniyor)
   placeholder donuyor - bkz. app/schemas.py::EntegrasyonDurumuYaniti."""

from datetime import UTC, datetime, timedelta
from decimal import Decimal

from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app import yetkiler
from app.db import get_db
from app.deps import yetki_gerekli
from app.models import (
    Arac,
    Bilet,
    Hat,
    KasaDevirTalebi,
    KasaTahsilatTalebi,
    Personel,
    Rezervasyon,
    Sefer,
    UetdsBildirim,
    User,
)
from app.schemas import (
    DashboardKpiYaniti,
    DolulukIsiHaritasiSatiriYaniti,
    EntegrasyonDurumuYaniti,
    KritikAksiyonYaniti,
    PerformansSiralamasiSatiriYaniti,
    SatisTrendiGunuYaniti,
)

router = APIRouter(prefix="/dashboard", tags=["Genel Bakis Dashboard"])

# "Yakin gecmis" pencere - KPI/Isi Haritasi/Performans siralamasi hep bu
# kadar geriye bakar (gecici sabit, ileride Ayarlar merkezinde
# yapilandirilabilir hale gelecek - PUAN_BASINA_TUTAR ile ayni felsefe).
DASHBOARD_PENCERE_GUN = 30
# Rezervasyon suresi "yaklasiyor" sayilmasi icin esik.
REZERVASYON_YAKLASIYOR_ESIK_SAAT = 1.0
# Surucu belgesi "yaklasiyor" sayilmasi icin esik.
BELGE_YAKLASIYOR_ESIK_GUN = 30


async def _sefer_doluluklarini_hesapla(
    db: AsyncSession, tenant_id: int, baslangic: datetime, bitis: datetime
) -> list[tuple[int, float]]:
    """(hat_id, doluluk_orani) ciftlerinin duz listesini doner - hem KPI'daki
    genel ortalama, hem de hat-bazli Isi Haritasi ayni bu veriden turetiliyor."""
    seferler = (
        await db.execute(
            select(Sefer.id, Sefer.hat_id, Sefer.arac_id).where(
                Sefer.tenant_id == tenant_id,
                Sefer.kalkis_zamani >= baslangic,
                Sefer.kalkis_zamani <= bitis,
                Sefer.arac_id.isnot(None),
            )
        )
    ).all()
    if not seferler:
        return []

    arac_sonuc = await db.execute(
        select(Arac.id, Arac.koltuk_sayisi).where(Arac.tenant_id == tenant_id)
    )
    koltuk_sayilari = {arac_id: koltuk_sayisi for arac_id, koltuk_sayisi in arac_sonuc.all()}

    sefer_idleri = [s.id for s in seferler]
    bilet_sonuc = await db.execute(
        select(Bilet.sefer_id, func.count(Bilet.id))
        .where(Bilet.sefer_id.in_(sefer_idleri), Bilet.durum == "aktif")
        .group_by(Bilet.sefer_id)
    )
    satis_sayilari = dict(bilet_sonuc.all())

    sonuc = []
    for sefer in seferler:
        koltuk_sayisi = koltuk_sayilari.get(sefer.arac_id)
        if not koltuk_sayisi:
            continue
        satilan = satis_sayilari.get(sefer.id, 0)
        sonuc.append((sefer.hat_id, (satilan / koltuk_sayisi) * 100))
    return sonuc


@router.get("/kpi", response_model=DashboardKpiYaniti)
async def kpi_kartlarini_getir(
    kullanici: User = Depends(yetki_gerekli(yetkiler.DASHBOARD_GORUNTULE)),
    db: AsyncSession = Depends(get_db),
):
    simdi = datetime.now(UTC)
    bugun_baslangic = simdi.replace(hour=0, minute=0, second=0, microsecond=0)
    ay_baslangic = simdi.replace(day=1, hour=0, minute=0, second=0, microsecond=0)

    async def _satis_ozeti(baslangic: datetime) -> tuple[int, Decimal]:
        sonuc = await db.execute(
            select(func.count(Bilet.id), func.coalesce(func.sum(Bilet.fiyat), 0)).where(
                Bilet.tenant_id == kullanici.tenant_id,
                Bilet.durum == "aktif",
                Bilet.olusturulma_tarihi >= baslangic,
            )
        )
        adet, toplam = sonuc.one()
        return adet, Decimal(toplam)

    bugun_adet, bugun_gelir = await _satis_ozeti(bugun_baslangic)
    ay_adet, ay_gelir = await _satis_ozeti(ay_baslangic)

    doluluklar = await _sefer_doluluklarini_hesapla(
        db, kullanici.tenant_id, simdi - timedelta(days=DASHBOARD_PENCERE_GUN), simdi
    )
    ortalama_doluluk = (
        round(sum(oran for _, oran in doluluklar) / len(doluluklar), 1) if doluluklar else 0.0
    )

    aktif_rezervasyon_sayisi = (
        await db.execute(
            select(func.count(Rezervasyon.id)).where(
                Rezervasyon.tenant_id == kullanici.tenant_id,
                Rezervasyon.durum == "acik",
                Rezervasyon.sure_bitis > simdi,
            )
        )
    ).scalar_one()

    bekleyen_iptal_takip_sayisi = (
        await db.execute(
            select(func.count(Bilet.id)).where(
                Bilet.tenant_id == kullanici.tenant_id,
                Bilet.iptal_takip_durumu == "bekliyor",
            )
        )
    ).scalar_one()

    return DashboardKpiYaniti(
        bugun_satilan_bilet_sayisi=bugun_adet,
        bugun_gelir=bugun_gelir,
        bu_ay_satilan_bilet_sayisi=ay_adet,
        bu_ay_gelir=ay_gelir,
        ortalama_doluluk_orani=ortalama_doluluk,
        aktif_rezervasyon_sayisi=aktif_rezervasyon_sayisi,
        bekleyen_iptal_takip_sayisi=bekleyen_iptal_takip_sayisi,
    )


@router.get("/satis-trendi", response_model=list[SatisTrendiGunuYaniti])
async def satis_trendini_getir(
    periyot: str = "gunluk",  # "gunluk" | "aylik"
    gun_sayisi: int = DASHBOARD_PENCERE_GUN,
    ay_sayisi: int = 12,
    kullanici: User = Depends(yetki_gerekli(yetkiler.DASHBOARD_GORUNTULE)),
    db: AsyncSession = Depends(get_db),
):
    """Son gun_sayisi gunun GUNLUK ya da son ay_sayisi ayin AYLIK aktif satis
    adedi/geliri - tarih bazinda gruplama veritabani-spesifik fonksiyon
    gerektirmesin diye Python tarafinda yapiliyor (Duyurular/Rapor
    Katalogu'ndaki ayni gerekceyle). 21 Eylul 2026 (Ege, dashboard grafiklerini
    dikey/aylik-gunluk secilebilir istedi): periyot="aylik" oldugunda ayni
    endpoint, ayni SatisTrendiGunuYaniti semasiyla ay basina kirilim doner
    (tarih alani her ayin 1'i) - frontend'e yeni bir sema eklemek yerine
    mevcut sema tekrar kullanildi."""
    simdi = datetime.now(UTC)
    if periyot == "aylik":
        ay_baslangici = simdi.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
        baslangic = ay_baslangici
        for _ in range(ay_sayisi - 1):
            baslangic = (baslangic - timedelta(days=1)).replace(day=1)
    else:
        baslangic = (simdi - timedelta(days=gun_sayisi)).replace(
            hour=0, minute=0, second=0, microsecond=0
        )

    biletler = (
        await db.execute(
            select(Bilet.olusturulma_tarihi, Bilet.fiyat).where(
                Bilet.tenant_id == kullanici.tenant_id,
                Bilet.durum == "aktif",
                Bilet.olusturulma_tarihi >= baslangic,
            )
        )
    ).all()

    gruplu: dict[str, list] = {}
    for olusturulma_tarihi, fiyat in biletler:
        if periyot == "aylik":
            anahtar = olusturulma_tarihi.date().replace(day=1).isoformat()
        else:
            anahtar = olusturulma_tarihi.date().isoformat()
        gruplu.setdefault(anahtar, [0, Decimal("0")])
        gruplu[anahtar][0] += 1
        gruplu[anahtar][1] += fiyat

    return [
        SatisTrendiGunuYaniti(tarih=tarih, bilet_sayisi=adet, gelir=gelir)
        for tarih, (adet, gelir) in sorted(gruplu.items())
    ]


@router.get("/doluluk-isi-haritasi", response_model=list[DolulukIsiHaritasiSatiriYaniti])
async def doluluk_isi_haritasini_getir(
    kullanici: User = Depends(yetki_gerekli(yetkiler.DASHBOARD_GORUNTULE)),
    db: AsyncSession = Depends(get_db),
):
    simdi = datetime.now(UTC)
    doluluklar = await _sefer_doluluklarini_hesapla(
        db, kullanici.tenant_id, simdi - timedelta(days=DASHBOARD_PENCERE_GUN), simdi
    )
    if not doluluklar:
        return []

    hat_gruplari: dict[int, list[float]] = {}
    for hat_id, oran in doluluklar:
        hat_gruplari.setdefault(hat_id, []).append(oran)

    hat_sonuc = await db.execute(select(Hat.id, Hat.ad).where(Hat.tenant_id == kullanici.tenant_id))
    hat_adlari = dict(hat_sonuc.all())

    return [
        DolulukIsiHaritasiSatiriYaniti(
            hat_id=hat_id,
            hat_adi=hat_adlari.get(hat_id, f"Hat #{hat_id}"),
            sefer_sayisi=len(oranlar),
            ortalama_doluluk_orani=round(sum(oranlar) / len(oranlar), 1),
        )
        for hat_id, oranlar in hat_gruplari.items()
    ]


@router.get("/performans-siralamasi", response_model=list[PerformansSiralamasiSatiriYaniti])
async def performans_siralamasini_getir(
    kullanici: User = Depends(yetki_gerekli(yetkiler.DASHBOARD_GORUNTULE)),
    db: AsyncSession = Depends(get_db),
):
    """Gise personelinin satan_kullanici_id bazinda satis siralamasi (bkz.
    Bilet.satan_kullanici_id - 15 Eylul 2026'da Kasa entegrasyonu icin
    eklenmisti, burada yeniden kullaniliyor)."""
    simdi = datetime.now(UTC)
    baslangic = simdi - timedelta(days=DASHBOARD_PENCERE_GUN)
    sonuc = await db.execute(
        select(
            Bilet.satan_kullanici_id,
            User.ad_soyad,
            func.count(Bilet.id),
            func.coalesce(func.sum(Bilet.fiyat), 0),
        )
        .join(User, User.id == Bilet.satan_kullanici_id)
        .where(
            Bilet.tenant_id == kullanici.tenant_id,
            Bilet.durum == "aktif",
            Bilet.olusturulma_tarihi >= baslangic,
            Bilet.satan_kullanici_id.isnot(None),
        )
        .group_by(Bilet.satan_kullanici_id, User.ad_soyad)
        .order_by(func.count(Bilet.id).desc())
    )
    return [
        PerformansSiralamasiSatiriYaniti(
            kullanici_id=kullanici_id,
            ad_soyad=ad_soyad,
            satilan_bilet_sayisi=adet,
            toplam_gelir=Decimal(toplam),
        )
        for kullanici_id, ad_soyad, adet, toplam in sonuc.all()
    ]


@router.get("/kritik-aksiyonlar", response_model=list[KritikAksiyonYaniti])
async def kritik_aksiyonlari_getir(
    kullanici: User = Depends(yetki_gerekli(yetkiler.DASHBOARD_GORUNTULE)),
    db: AsyncSession = Depends(get_db),
):
    """Oasis'teki 'Kritik Aksiyonlar' to-do listesi - roadmap'te sayilan, HIC
    harici entegrasyona bagli OLMAYAN alt-maddelerin tumu burada:
    arac/personel eksigi, yaklasan rezervasyon suresi, bekleyen kasa
    devir/tahsilat talepleri, surucu belge suresi."""
    simdi = datetime.now(UTC)
    aksiyonlar: list[KritikAksiyonYaniti] = []

    # 2 Ekim 2026 (Ege, "Duzenli sefer olusturulunca bildirimler de cok
    # sisiyor, orayi da gunluk yapman daha saglikli olur" istegi - Komuta
    # Merkezi'ndeki "Acil Aksiyon Bekleyenler"e yapilan AYNI gunluk-kapsam
    # duzeltmesinin bu ucun karsiligi): asagidaki sorgu eskiden TUM
    # gelecekteki planli seferleri (kalkis_zamani > simdi, UST SINIRSIZ)
    # tariyordu - duzenli sefer sablonu haftanin her gunu icin ONCEDEN
    # uretilmis onlarca sefer instance'inin HER biri icin ayri "arac_eksik"/
    # "personel_eksik" bildirimi dogurup bu zili (Layout.jsx) sisiriyordu
    # (108 rozeti bunun sonucuydu). Artik sadece BUGUN (gunun geri kalaninda)
    # kalkacak seferler taraniyor - yarinki/sonraki gunlerin instance'lari
    # kendi gunleri geldiginde tek tek bildirim olarak cikacak.
    bugun_baslangic = simdi.replace(hour=0, minute=0, second=0, microsecond=0)
    yarin_baslangic = bugun_baslangic + timedelta(days=1)
    planli_gelecek_seferler = (
        await db.execute(
            select(Sefer, Hat.ad)
            .join(Hat, Hat.id == Sefer.hat_id)
            .where(
                Sefer.tenant_id == kullanici.tenant_id,
                Sefer.durum == "planlandi",
                Sefer.kalkis_zamani > simdi,
                Sefer.kalkis_zamani < yarin_baslangic,
            )
        )
    ).all()
    # 4 Ekim 2026 (Ege, bildirim zilindeki "Sefer #89 (2026-10-04T19:00:00+00:00)"
    # gibi "bilgisayar dili" metinleri insan-okunur hale getirme istegi):
    # hat_adi artik asagidaki iki turde (arac_eksik/personel_eksik)
    # yapilandirilmis alan olarak da tasiniyor - Layout.jsx bunu, iptal_takip_
    # bekliyor turunde zaten kanitlanmis AYNI desenle (hour12:false, frontend'de
    # formatlama), "<hat_adi> hattı - <saat> seferinde ..." seklinde gosteriyor.
    for sefer, hat_adi in planli_gelecek_seferler:
        if sefer.arac_id is None:
            aksiyonlar.append(
                KritikAksiyonYaniti(
                    tur="arac_eksik",
                    onem="yuksek",
                    baslik="Araç atanmamış sefer",
                    # aciklama artik sadece fallback - Layout.jsx bu tur icin
                    # hat_adi/sefer_kalkis_zamani'ndan insan-okunur metni
                    # kendisi kuruyor (bkz. yukaridaki dongu notu).
                    aciklama=f"{hat_adi} hattı, Sefer #{sefer.id} için araç atanmamış.",
                    ilgili_id=sefer.id,
                    hat_adi=hat_adi,
                    sefer_kalkis_zamani=sefer.kalkis_zamani,
                )
            )
        if sefer.sofor_id is None or sefer.muavin_id is None:
            aksiyonlar.append(
                KritikAksiyonYaniti(
                    tur="personel_eksik",
                    onem="orta",
                    baslik="Personel eksik sefer",
                    aciklama=f"{hat_adi} hattı, Sefer #{sefer.id} için şoför/muavin ataması eksik.",
                    ilgili_id=sefer.id,
                    hat_adi=hat_adi,
                    sefer_kalkis_zamani=sefer.kalkis_zamani,
                )
            )

    yaklasan_rezervasyonlar = (
        (
            await db.execute(
                select(Rezervasyon).where(
                    Rezervasyon.tenant_id == kullanici.tenant_id,
                    Rezervasyon.durum == "acik",
                    Rezervasyon.sure_bitis > simdi,
                    Rezervasyon.sure_bitis
                    <= simdi + timedelta(hours=REZERVASYON_YAKLASIYOR_ESIK_SAAT),
                )
            )
        )
        .scalars()
        .all()
    )
    for rez in yaklasan_rezervasyonlar:
        aksiyonlar.append(
            KritikAksiyonYaniti(
                tur="rezervasyon_suresi_yaklasiyor",
                onem="orta",
                baslik="Rezervasyon süresi doluyor",
                aciklama=f"Rezervasyon #{rez.id} ({rez.yolcu_ad_soyad}) süresi yakında doluyor.",
                ilgili_id=rez.id,
                tarih=rez.sure_bitis,
            )
        )

    bekleyen_devirler = (
        (
            await db.execute(
                select(KasaDevirTalebi).where(
                    KasaDevirTalebi.tenant_id == kullanici.tenant_id,
                    KasaDevirTalebi.durum == "bekliyor",
                )
            )
        )
        .scalars()
        .all()
    )
    for talep in bekleyen_devirler:
        aksiyonlar.append(
            KritikAksiyonYaniti(
                tur="kasa_devir_bekliyor",
                onem="orta",
                baslik="Bekleyen kasa devir talebi",
                aciklama=f"Devir talebi #{talep.id} (tutar {talep.tutar} TL) onay bekliyor.",
                ilgili_id=talep.id,
            )
        )

    bekleyen_tahsilatlar = (
        (
            await db.execute(
                select(KasaTahsilatTalebi).where(
                    KasaTahsilatTalebi.tenant_id == kullanici.tenant_id,
                    KasaTahsilatTalebi.durum == "bekliyor",
                )
            )
        )
        .scalars()
        .all()
    )
    for talep in bekleyen_tahsilatlar:
        aksiyonlar.append(
            KritikAksiyonYaniti(
                tur="kasa_tahsilat_bekliyor",
                onem="orta",
                baslik="Bekleyen kasa tahsilat talebi",
                aciklama=f"Tahsilat talebi #{talep.id} (tutar {talep.tutar} TL) onay bekliyor.",
                ilgili_id=talep.id,
            )
        )

    belge_esigi = simdi + timedelta(days=BELGE_YAKLASIYOR_ESIK_GUN)
    personeller_belgeli = (
        (
            await db.execute(
                select(Personel).where(
                    Personel.tenant_id == kullanici.tenant_id,
                    Personel.aktif_mi.is_(True),
                    Personel.belge_gecerlilik_tarihi.isnot(None),
                    Personel.belge_gecerlilik_tarihi <= belge_esigi,
                )
            )
        )
        .scalars()
        .all()
    )
    for personel in personeller_belgeli:
        gecmis_mi = personel.belge_gecerlilik_tarihi <= simdi
        aksiyonlar.append(
            KritikAksiyonYaniti(
                tur="surucu_belgesi_suresi",
                onem="yuksek" if gecmis_mi else "orta",
                baslik="Belge süresi geçmiş" if gecmis_mi else "Belge süresi yaklaşıyor",
                aciklama=f"{personel.ad_soyad} ({personel.gorev}) belgesinin geçerlilik süresi doluyor.",
                ilgili_id=personel.id,
                tarih=personel.belge_gecerlilik_tarihi,
            )
        )

    # 22 Eylul 2026 (Ege: "iptal ettiğimizde satılmış biletlerin sahipleriyle
    # iletişime geçmemiz gereken bir durum vardı, o iptal edilir edilmez
    # bildirim şeklinde çıksın, sonra da Bildirimler'de onaylanmadığı sürece
    # kalmaya devam etsin") - bu veri zaten vardi (Bilet.iptal_takip_durumu,
    # bkz. GET /biletler/iptal-bekleyenler + Seferler.jsx'teki "İptal
    # Bekleyenler" gorunumu), sadece Kritik Aksiyonlar'a hic baglanmamisti.
    # Diger turler gibi HER bekleyen bilet icin AYRI bir aksiyon - bir
    # personel yolcuyu arayip GET /biletler/{id}/iptal-takip ile
    # sonuclandirinca (iade_edildi/sefer_degistirildi) o an bu listeden
    # otomatik dusuyor, ayrica "cozuldu" isaretlemeye gerek yok.
    # 25 Eylul 2026 (Ege, "Acil Durum Bildirimi (Kriz Zekasi)" istegi):
    # onceden HER bekleyen bilet icin AYRI bir aksiyon vardi - Ege bunu tek
    # bir seferin TUM magdur yolcularini TOPLU gosteren, sefer bazli
    # GRUPLANMIS bir bildirime cevirmemizi istedi ("[Saat] [Hat Adi] seferi
    # iptal edildi. Aksiyon bekleyen [Yolcu Sayisi] magdur yolcu var!").
    # `aciklama` burada hala duz metin bir ozet (Raporlar > Genel Bakis'taki
    # ayni-formatli tabloyla tutarli) - emoji'li/saat-formatli GORUNUM
    # (Layout.jsx bildirim zili) asagidaki yapilandirilmis alanlardan
    # (sefer_id/hat_adi/sefer_kalkis_zamani/magdur_yolcu_sayisi) frontend'de
    # kuruluyor, boylece saat formatlamasi (hour12:false vb.) tum uygulamada
    # zaten kanitlanmis TEK bir yerde (frontend) kaliyor.
    iptal_takip_bekleyen_biletler = (
        await db.execute(
            select(Bilet, Sefer.kalkis_zamani, Hat.ad)
            .join(Sefer, Sefer.id == Bilet.sefer_id)
            .join(Hat, Hat.id == Sefer.hat_id)
            .where(
                Bilet.tenant_id == kullanici.tenant_id,
                Bilet.durum == "iptal",
                Bilet.iptal_takip_durumu == "bekliyor",
            )
        )
    ).all()
    sefer_gruplari: dict[int, dict] = {}
    for bilet, kalkis_zamani, hat_adi in iptal_takip_bekleyen_biletler:
        grup = sefer_gruplari.setdefault(
            bilet.sefer_id,
            {"hat_adi": hat_adi, "kalkis_zamani": kalkis_zamani, "sayi": 0},
        )
        grup["sayi"] += 1
    for sefer_id, grup in sefer_gruplari.items():
        aksiyonlar.append(
            KritikAksiyonYaniti(
                tur="iptal_takip_bekliyor",
                onem="yuksek",
                baslik="Sefer iptali - mağdur yolcular var",
                aciklama=(
                    f"{grup['hat_adi']} seferi iptal edildi. Aksiyon bekleyen "
                    f"{grup['sayi']} mağdur yolcu var."
                ),
                ilgili_id=sefer_id,
                sefer_id=sefer_id,
                hat_adi=grup["hat_adi"],
                sefer_kalkis_zamani=grup["kalkis_zamani"],
                magdur_yolcu_sayisi=grup["sayi"],
            )
        )

    return aksiyonlar


@router.get("/entegrasyon-durumu", response_model=EntegrasyonDurumuYaniti)
async def entegrasyon_durumunu_getir(
    kullanici: User = Depends(yetki_gerekli(yetkiler.DASHBOARD_GORUNTULE)),
    db: AsyncSession = Depends(get_db),
):
    simdi = datetime.now(UTC)
    baslangic = simdi - timedelta(days=DASHBOARD_PENCERE_GUN)
    sonuc = await db.execute(
        select(UetdsBildirim.durum, func.count(UetdsBildirim.id))
        .where(
            UetdsBildirim.tenant_id == kullanici.tenant_id,
            UetdsBildirim.olusturulma_tarihi >= baslangic,
        )
        .group_by(UetdsBildirim.durum)
    )
    sayaclar = dict(sonuc.all())
    toplam = sum(sayaclar.values())
    basarili = sayaclar.get("basarili", 0)
    uyum_orani = round((basarili / toplam) * 100, 1) if toplam else None

    return EntegrasyonDurumuYaniti(
        uetds_uyum_orani=uyum_orani,
        uetds_son_30_gun_deneme_sayisi=toplam,
        ebilet_durumu="yapilandirilmadi",
        canli_filo_durumu="yapilandirilmadi",
    )
