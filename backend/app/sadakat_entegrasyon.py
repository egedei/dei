"""16 Eylul 2026 (Oasis sentezi): gise bilet satisi/iptalinin, biletle iliskili
Musteri (CRM) kaydinin Sadakat puan bakiyesine otomatik islenmesini saglayan
koprü.

TASARIM KURALI (app/kasa_entegrasyon.py ile AYNI ilke - "dene" deseni): asagidaki
hicbir fonksiyon exception yukseltmez, gercek bilet satisini/iptalini ASLA
engellemez/geri almaz. bilet.musteri_id bos ise (cogunluk - hicbir musteri
iliskilendirilmeden satilan biletler) islem sessizce atlanir - Sadakat, Kasa
gibi ISTEGE BAGLI bir katman.

PUAN_BASINA_TUTAR: 16 Eylul 2026'da Ayarlar merkezi (roadmap adim 8)
eklenince GERCEK bir tenant-bazli ayara baglandi - "sadakat_abonelik" ayar
modulunun ayar_json'unda "puan_basina_tutar" anahtari varsa o kullanilir,
yoksa VARSAYILAN_PUAN_BASINA_TUTAR'a (eski sabit deger, 50 TL) duser. Bu,
Ayarlar merkezinin GERCEK bir entegrasyon ornegi - diger "gecici sabit"ler
(SON_DAKIKA_ESIK_SAAT, DASHBOARD_PENCERE_GUN, vb.) ayni desenle ileride
birer birer buraya tasinabilir."""

from decimal import Decimal, InvalidOperation

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.ayarlar_katalogu import AYAR_MODULU_KATALOGU
from app.models import Bilet, SadakatPuanHareketi, TenantAyarModulu

VARSAYILAN_PUAN_BASINA_TUTAR = Decimal("50")
SADAKAT_AYAR_ANAHTARI = "sadakat_abonelik"
assert SADAKAT_AYAR_ANAHTARI in {g.anahtar for g in AYAR_MODULU_KATALOGU}


async def _puan_basina_tutari_getir(db: AsyncSession, tenant_id: int) -> Decimal:
    """'dene' deseni: Ayarlar satiri yok/ayar_json'da anahtar yok/deger
    Decimal'e cevrilemiyor - hicbiri hata firlatmaz, sessizce varsayilana
    duser (bilet satisini/puanlamayi ASLA engellememeli)."""
    try:
        sonuc = await db.execute(
            select(TenantAyarModulu).where(
                TenantAyarModulu.tenant_id == tenant_id,
                TenantAyarModulu.modul_anahtari == SADAKAT_AYAR_ANAHTARI,
            )
        )
        satir = sonuc.scalar_one_or_none()
        if satir is None:
            return VARSAYILAN_PUAN_BASINA_TUTAR
        deger = satir.ayar_json.get("puan_basina_tutar")
        if deger is None:
            return VARSAYILAN_PUAN_BASINA_TUTAR
        return Decimal(str(deger))
    except (InvalidOperation, TypeError, ValueError):
        return VARSAYILAN_PUAN_BASINA_TUTAR


async def _puan_hesapla(db: AsyncSession, tenant_id: int, fiyat: Decimal) -> int:
    puan_basina_tutar = await _puan_basina_tutari_getir(db, tenant_id)
    if puan_basina_tutar <= 0:
        return 0  # 0/negatif yapilandirilmissa boluye girme, puan verme
    return int(fiyat // puan_basina_tutar)


async def bilet_satisini_sadakate_isle(db: AsyncSession, bilet: Bilet) -> None:
    """Her basarili bilet-kes'ten sonra cagrilir (bkz. routers/bilet.py::bilet_kes)."""
    try:
        if bilet.musteri_id is None:
            return  # bu satis bilinen bir musteriyle iliskilendirilmemis
        puan = await _puan_hesapla(db, bilet.tenant_id, bilet.fiyat)
        if puan <= 0:
            return  # fiyat esik tutarin altinda - puan verilmiyor

        db.add(
            SadakatPuanHareketi(
                tenant_id=bilet.tenant_id,
                musteri_id=bilet.musteri_id,
                puan=puan,
                tur="kazanim",
                bilet_id=bilet.id,
                aciklama=f"Bilet satisi - {bilet.bilet_no}",
            )
        )
        await db.commit()
    except Exception:
        await db.rollback()


async def bilet_iptalini_sadakate_isle(db: AsyncSession, bilet: Bilet) -> None:
    """Her bilet iptalinden sonra cagrilir (bkz. routers/bilet.py::_bileti_iptal_et) -
    bu biletten daha once kazanilmis puan varsa (tur='kazanim'), ayni miktarda
    'kullanim' (negatif) hareketiyle geri alinir. Boylece iptal edilen bir bilet
    yuzunden musterinin puan bakiyesi hakli olmayan sekilde sismis kalmaz."""
    try:
        if bilet.musteri_id is None:
            return

        sonuc = await db.execute(
            select(SadakatPuanHareketi).where(
                SadakatPuanHareketi.bilet_id == bilet.id,
                SadakatPuanHareketi.tur == "kazanim",
            )
        )
        kazanilan_toplam = sum(h.puan for h in sonuc.scalars().all())
        if kazanilan_toplam <= 0:
            return  # bu bilet icin hic puan kazanilmamisti (esik altinda ya da musteri_id sonradan eklendi)

        db.add(
            SadakatPuanHareketi(
                tenant_id=bilet.tenant_id,
                musteri_id=bilet.musteri_id,
                puan=-kazanilan_toplam,
                tur="kullanim",
                bilet_id=bilet.id,
                aciklama=f"Bilet iptali nedeniyle puan geri alindi - {bilet.bilet_no}",
            )
        )
        await db.commit()
    except Exception:
        await db.rollback()
