from datetime import UTC, datetime, timedelta

from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app import yetkiler
from app.db import get_db
from app.deps import yetki_gerekli
from app.models import Bilet, MusteriSmsTalebi, Sefer, User
from app.schemas import AboneAnalizYaniti, MusteriSmsTalebiOlustur, MusteriSmsTalebiYaniti

# 28 Eylul 2026 (Ege, "Musteri modulu" istegi - 5 adimlik spec'in 2. maddesi,
# AskUserQuestion sonrasi netlesen mimari): Ege'nin "Aboneler" tarifi ("TC
# kimlik numarasina gore biletler state'indeki verileri analiz et, en az 3
# kez bilet almis VE 30+ gundur seyahat etmemis olanlari 'Riskli (Kayip)'
# olarak isaretle") GERCEKTE var olan Abone modelinden (elle uyelik defteri)
# TAMAMEN AYRI bir kavram - bu yuzden Ege'ye soruldu, "eski Abonelik
# sistemini tamamen kaldir, yerine yenisini koy" secildi. Frontend'de
# AbonelikSekmesi (MusteriProgramlari.jsx) KALDIRILDI, Aboneler.jsx bu ucu
# kullaniyor. Abone modeli/tablosu backend'de BILEREK SILINMEDI (Bilet.
# abone_id FK + rapor_katalogu.py "aboneye-satislar" raporu ona bagli -
# gercek/geriye donuk veriyi ve baska bir raporu bozmadan kaldirmanin yolu
# yok, ayrica bu "tamamen kaldir" istegi acikca frontend'deki ESKI YONETIM
# EKRANINA yonelikti).
#
# ONEMLI: frontend'de "biletler" diye merkezi bir state/liste YOK (VeriContext
# kontrol edildi) - bu yuzden churn hesabi burada, backend'de, Bilet tablosu
# uzerinde GERCEK bir SQL agregasyonu olarak yapiliyor (client-side sahte bir
# hesap YERINE).
router = APIRouter(tags=["Musteri Analiz"])

RISKLI_MIN_BINIS = 3
RISKLI_SESSIZLIK_GUN = 30


@router.get("/musteri/aboneler", response_model=list[AboneAnalizYaniti])
async def aboneler_analizi(
    kullanici: User = Depends(yetki_gerekli(yetkiler.ABONE_GORUNTULE)),
    db: AsyncSession = Depends(get_db),
):
    """Her TC kimlik numarasi icin: toplam GECERLI (durum="aktif", iptal
    edilenler haric) bilet sayisi + en son SEFER KALKIS ZAMANI (bilet KESIM
    tarihi degil - bir yolcu bugun 2 ay sonrasi icin bilet kesmis olabilir,
    o zaman "sessiz" degildir, bkz. Ege'nin "son seyahat" tarifi). Ayrica en
    son ne zaman bir yonetici bu musteri icin SMS talebinde bulundugu
    (varsa) - musteri_sms_talepleri'ne sol join ile."""
    sms_alt_sorgu = (
        select(
            MusteriSmsTalebi.tc_kimlik_no.label("tc"),
            func.max(MusteriSmsTalebi.olusturulma_tarihi).label("son_talep"),
        )
        .where(MusteriSmsTalebi.tenant_id == kullanici.tenant_id)
        .group_by(MusteriSmsTalebi.tc_kimlik_no)
        .subquery()
    )

    sorgu = (
        select(
            Bilet.yolcu_tc_kimlik_no,
            func.max(Bilet.yolcu_ad_soyad),
            func.count(Bilet.id),
            func.max(Sefer.kalkis_zamani),
            sms_alt_sorgu.c.son_talep,
        )
        .join(Sefer, Sefer.id == Bilet.sefer_id)
        .outerjoin(sms_alt_sorgu, sms_alt_sorgu.c.tc == Bilet.yolcu_tc_kimlik_no)
        .where(
            Bilet.tenant_id == kullanici.tenant_id,
            Bilet.durum == "aktif",
            Bilet.yolcu_tc_kimlik_no.is_not(None),
            Bilet.yolcu_tc_kimlik_no != "",
        )
        .group_by(Bilet.yolcu_tc_kimlik_no, sms_alt_sorgu.c.son_talep)
        .order_by(func.max(Sefer.kalkis_zamani).desc())
    )
    sonuc = await db.execute(sorgu)
    sinir = datetime.now(UTC) - timedelta(days=RISKLI_SESSIZLIK_GUN)

    kayitlar = []
    for tc, ad_soyad, toplam_binis, son_seyahat, son_sms_talebi in sonuc.all():
        riskli = toplam_binis >= RISKLI_MIN_BINIS and son_seyahat < sinir
        kayitlar.append(
            AboneAnalizYaniti(
                tc_kimlik_no=tc,
                yolcu_ad_soyad=ad_soyad,
                toplam_binis=toplam_binis,
                son_seyahat_tarihi=son_seyahat,
                durum="riskli" if riskli else "aktif",
                son_sms_talebi_tarihi=son_sms_talebi,
            )
        )
    return kayitlar


@router.post(
    "/musteri/aboneler/sms-talebi",
    response_model=MusteriSmsTalebiYaniti,
    status_code=201,
)
async def sms_talebi_olustur(
    veri: MusteriSmsTalebiOlustur,
    kullanici: User = Depends(yetki_gerekli(yetkiler.ABONE_YONET)),
    db: AsyncSession = Depends(get_db),
):
    """ "SMS Gonder" butonunun GERCEK karsiligi: sistemde SMS gonderecek
    hicbir saglayici entegrasyonu olmadigi icin (bkz. modul docstring'i) bu
    uc SMS GONDERMEZ - sadece yoneticinin talebini kalici olarak kaydeder.
    ASLA otomatik cagrilmaz, sadece Aboneler.jsx'teki manuel onay (ConfirmDialog)
    sonrasi tetiklenir."""
    talep = MusteriSmsTalebi(
        tenant_id=kullanici.tenant_id,
        tc_kimlik_no=veri.tc_kimlik_no,
        yolcu_ad_soyad=veri.yolcu_ad_soyad,
        talep_eden_kullanici_id=kullanici.id,
    )
    db.add(talep)
    await db.commit()
    await db.refresh(talep)
    return talep
