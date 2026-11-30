"""15 Eylul 2026 (Oasis sentezi): gise bilet satisi/iptalinin, SATAN kullanicinin
KISISEL Kasa'sina (app/models/kasa.py) otomatik islenmesini saglayan koprü.

TASARIM KURALI (uetds_bildirim.py / efatura_bildirim.py ile AYNI ilke): asagidaki
hicbir fonksiyon exception yukseltmez, gercek bilet satisini/iptalini ASLA
engellemez/geri almaz. U-ETDS'DEN FARKLI olarak burada "her zaman bir kayit
birak" kurali da YOK - satan kullanicinin o an ACIK bir Kasa donemi yoksa (ya da
bilet eski/satan_kullanici_id bos ise, ya da beklenen varsayilan kategori henuz
olusturulmamissa) islem sessizce atlanir. Bunun sebebi: Kasa, GelirGider'in
aksine ISTEGE BAGLI bir katman - bir kullanici kasasini hic acmadan calismayi
surdurebilir (bugunku ~30 endpoint'in cogu gibi), bu durumda "hata" sayan bir
kayit tutmanin bir anlami yok - GelirGider zaten tum satislarin tek dogru,
her zaman dolu defteri olmaya devam ediyor.

BILINCLI KARAR: iptal/iade HER ZAMAN satan_kullanici_id'nin kasasina yazilir/
o kasadan geri alinir - iptali BASKA bir kullanici (orn. sahip, sefer iptali
yuzunden) yapsa bile. Cunku nakit gercekte SATANIN kasasindaydi; iadeyi
iptali yapan kisinin kasasina yazmak yanlis olurdu.

17 Eylul 2026 (gece): Kargo icin de ayni koprü genisletildi (Ege'nin "kargo
eklendi ama parasi kasaya dusmedi" geri bildirimi uzerine) - _hareketi_isle artik
Bilet'e ozel degil, herhangi bir kaynaktan (bilet/kargo/ileride baskalari)
genel parametrelerle cagrilabiliyor. Kargo.olusturan_kullanici_id (migration
0031) Bilet.satan_kullanici_id ile birebir ayni rolde - nakit kimin elindeyse
onun kasasina yazilir. Kargo'da henuz bir iptal/iade akisi olmadigi icin
(bkz. app/models/kargo.py docstring'i) sadece gelir tarafi var, gider/iade
fonksiyonu yok - kargo iptali eklendiginde ayni desenle tamamlanabilir."""

from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Bilet, Kargo, KasaDonem, KasaHareket, KasaKategori

BILET_SATISI_KATEGORI_ADI = "Bilet Satisi"
BILET_IPTAL_KATEGORI_ADI = "Bilet Iptali/Iade"
KARGO_GELIRI_KATEGORI_ADI = "Kargo Geliri"


async def _acik_donemi_getir(db: AsyncSession, user_id: int) -> KasaDonem | None:
    sonuc = await db.execute(
        select(KasaDonem).where(KasaDonem.user_id == user_id, KasaDonem.durum == "acik")
    )
    return sonuc.scalar_one_or_none()


async def _kategoriyi_getir(db: AsyncSession, tenant_id: int, ad: str) -> KasaKategori | None:
    sonuc = await db.execute(
        select(KasaKategori).where(KasaKategori.tenant_id == tenant_id, KasaKategori.ad == ad)
    )
    return sonuc.scalar_one_or_none()


async def _hareketi_isle(
    db: AsyncSession,
    *,
    tenant_id: int,
    kullanici_id: int | None,
    tur: str,
    kategori_adi: str,
    tutar: Decimal,
    belge_no: str | None,
    aciklama: str,
) -> None:
    try:
        if kullanici_id is None:
            return  # bu tarihten once olusturulmus eski kayit - kimin kasasi bilinmiyor
        donem = await _acik_donemi_getir(db, kullanici_id)
        if donem is None:
            return  # kullanicinin acik bir kasa donemi yok - kasa kullanmiyor
        kategori = await _kategoriyi_getir(db, tenant_id, kategori_adi)
        if kategori is None:
            return  # varsayilan kategori (seed.py) henuz olusturulmamis

        db.add(
            KasaHareket(
                donem_id=donem.id,
                tur=tur,
                kategori_id=kategori.id,
                tutar=tutar,
                belge_no=belge_no,
                aciklama=aciklama,
            )
        )
        await db.commit()
    except Exception:
        await db.rollback()


async def bilet_satisini_kasaya_isle(db: AsyncSession, bilet: Bilet) -> None:
    """Her basarili bilet-kes'ten sonra cagrilir (bkz. routers/bilet.py::bilet_kes)."""
    await _hareketi_isle(
        db,
        tenant_id=bilet.tenant_id,
        kullanici_id=bilet.satan_kullanici_id,
        tur="gelir",
        kategori_adi=BILET_SATISI_KATEGORI_ADI,
        tutar=bilet.fiyat,
        belge_no=bilet.bilet_no,
        aciklama=f"Gise bilet satisi - {bilet.bilet_no}",
    )


async def bilet_iptalini_kasaya_isle(db: AsyncSession, bilet: Bilet) -> None:
    """Her bilet iptalinden sonra cagrilir (bkz. routers/bilet.py::_bileti_iptal_et) -
    tekil iptalde de, sefer TAMAMEN iptal edilip icindeki biletler otomatik iptal
    olurken de. Kimin iptal ETTIGI onemli degil - nakit SATANIN kasasindaydi."""
    await _hareketi_isle(
        db,
        tenant_id=bilet.tenant_id,
        kullanici_id=bilet.satan_kullanici_id,
        tur="gider",
        kategori_adi=BILET_IPTAL_KATEGORI_ADI,
        tutar=bilet.fiyat,
        belge_no=bilet.bilet_no,
        aciklama=f"Bilet iptali/iade - {bilet.bilet_no}",
    )


async def kargo_gelirini_kasaya_isle(db: AsyncSession, kargo: Kargo) -> None:
    """Her basarili kargo kaydindan sonra cagrilir (bkz. routers/kargo.py::kargo_olustur)."""
    await _hareketi_isle(
        db,
        tenant_id=kargo.tenant_id,
        kullanici_id=kargo.olusturan_kullanici_id,
        tur="gelir",
        kategori_adi=KARGO_GELIRI_KATEGORI_ADI,
        tutar=kargo.ucret,
        belge_no=kargo.kargo_no,
        aciklama=f"Kargo ucreti - {kargo.kargo_no}",
    )
