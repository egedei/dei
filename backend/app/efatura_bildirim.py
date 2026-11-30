"""Faz 3, Hafta 19: e-Fatura/e-Arsiv kesim denemelerini GERCEKTEN tetikleyen
orkestrasyon katmani - app/uetds_bildirim.py ile AYNI temel tasarim kuralini
izler (bkz. o dosyanin docstring'i): asagidaki fonksiyon exception yukseltmez,
kendi try/except'iyle calisir, gercek bilet satisini ASLA engellemez/geri
almaz.

U-ETDS'DEN BILEREK FARKLI bir tasarim karari: orada "gerekli veri eksikse
sessizce atla" guard clause'lari var (sefer_bildirimini_dene, vb.) - burada
YOK. Her bilet kesiminde MUTLAKA bir Fatura satiri olusturulur (saglayici
henuz secilmedigi icin hepsi baslangicta "hata" durumunda kalacak, hata_mesaji
alaninda acikca neden belirtilecek). Bunun iki somut sebebi var:
  1. GET /efatura/faturalar her zaman GERCEK durumu gostersin (kac bilet
     fatura bekliyor) - "veri eksik oldugu icin hic denenmedi" ile "denendi
     ama saglayici yok" birbirine karismasin.
  2. Saglayici secilip app/efatura_client.py gercek kodla degistirildiginde bu
     dosyada hicbir degisiklik gerekmesin - sadece client'in ic mantigi
     degisecek, orkestrasyon zaten her seferinde deniyor olacak."""

import uuid

from sqlalchemy.ext.asyncio import AsyncSession

from app import efatura_client
from app.models import Bilet, Fatura, Sefer, Tenant


async def fatura_kesmeyi_dene(db: AsyncSession, sefer: Sefer, bilet: Bilet) -> None:
    """Her bilet kesiminden sonra cagrilir (bkz. routers/bilet.py). Sefer
    U-ETDS'ye bildirilmis olsun ya da olmasin, HER ZAMAN bir deneme yapar ve
    HER ZAMAN bir Fatura satiri yazar - bkz. modul docstring'indeki tasarim
    karari.

    ubl_uuid burada, entegratorden bagimsiz olarak BIZIM tarafimizda uretilir
    (uuid.uuid4()) - bu, UBL-TR standardinin kendi ic kimligi, entegratorun
    donecegi fatura_no'dan farkli ve gercek API cagrisindan ONCE de bilinmesi
    gerekebilir (bazi entegrator API'leri istekte UUID bekleyebilir)."""
    tenant = await db.get(Tenant, sefer.tenant_id)
    ubl_uuid = str(uuid.uuid4())

    try:
        if tenant is None or not tenant.vergi_no:
            raise RuntimeError(
                "Tenant'in vergi bilgileri (vergi_no/vergi_dairesi/adres) "
                "henuz girilmemis - fatura kesilemez."
            )
        # NOT: satici_unvan icin simdilik tenant.firma_adi kullaniliyor - bu
        # alan bizim sistemde bir GORUNEN ISIM (orn. "Pilotfirma (test)"),
        # ticaret sicilindeki TAM RESMI UNVAN degil. Gercek entegrator
        # secilince, API'nin tam resmi unvan mi yoksa kisa unvan mi bekledigi
        # dogrulanip gerekirse Tenant'a ayri bir alan eklenecek - bilinen
        # sinirlama, simdilik tahmin uzerine ekstra alan eklenmedi.
        basarili, mesaj, fatura_no = efatura_client.fatura_kes(
            satici_unvan=tenant.firma_adi,
            satici_vergi_no=tenant.vergi_no,
            satici_vergi_dairesi=tenant.vergi_dairesi,
            satici_adres=tenant.adres,
            alici_ad_soyad=bilet.yolcu_ad_soyad,
            alici_tc_kimlik_no=bilet.yolcu_tc_kimlik_no,
            bilet_no=bilet.bilet_no or f"BLT-{bilet.id:06d}",
            tutar=str(bilet.fiyat),
            tarih=bilet.olusturulma_tarihi,
            ubl_uuid=ubl_uuid,
        )
    except Exception as hata:  # beklenmeyen bir hata bile is akisini durdurmasin
        basarili, mesaj, fatura_no = False, str(hata), None

    db.add(
        Fatura(
            tenant_id=sefer.tenant_id,
            bilet_id=bilet.id,
            belge_turu="e-bilet",  # 15 Eylul duzeltmesi, bkz. models/fatura.py
            ubl_uuid=ubl_uuid,
            fatura_no=fatura_no,
            durum="basarili" if basarili else "hata",
            hata_mesaji=None if basarili else mesaj,
        )
    )
    await db.commit()
