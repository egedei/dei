"""16 Eylul 2026 (Oasis sentezi): kara liste engelleme kontrolu.

app/kasa_entegrasyon.py, app/uetds_bildirim.py ve app/efatura_bildirim.py'deki
"dene" (best-effort, asla exception yukseltmeyen) desenin TAM TERSI - burada
amac gercek bir GUVENLIK ENGELIDIR: kontrol_et() bir eslesme bulursa bilet
kesme islemini GERCEKTEN durdurur (HTTPException 403 yukseltir), sessizce
gecmez. Rezervasyon modulunun /kilitle ucuna ekledigi guard clause'la ayni
felsefe (bkz. app/routers/operasyon.py::koltugu_kilitle_ucu).

Her engelleme HER ZAMAN bir KaraListeDenemesi satiri olarak da kaydedilir -
audit izi hicbir zaman atlanmaz (Oasis'teki "Kara Liste Denemesi" ekraninin
temeli)."""

from fastapi import HTTPException, status
from sqlalchemy import and_, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import KaraListeDenemesi, KaraListeKaydi


async def kontrol_et(
    db: AsyncSession,
    tenant_id: int,
    kullanici_id: int,
    sefer_id: int | None,
    koltuk_no: int | None,
    tc_kimlik_no: str | None,
    telefon: str | None,
) -> None:
    """tc_kimlik_no ya da telefon aktif bir kara liste kaydiyla eslesirse
    once bir KaraListeDenemesi kaydi olusturup commit eder, sonra 403
    yukseltir. Eslesme yoksa hicbir sey yapmadan doner."""
    kosullar = []
    if tc_kimlik_no:
        kosullar.append(and_(KaraListeKaydi.tip == "tc", KaraListeKaydi.kimlik == tc_kimlik_no))
    if telefon:
        kosullar.append(and_(KaraListeKaydi.tip == "telefon", KaraListeKaydi.kimlik == telefon))
    if not kosullar:
        return

    sonuc = await db.execute(
        select(KaraListeKaydi).where(
            KaraListeKaydi.tenant_id == tenant_id,
            KaraListeKaydi.durum == "aktif",
            or_(*kosullar),
        )
    )
    kayit = sonuc.scalars().first()
    if kayit is None:
        return

    denemesi = KaraListeDenemesi(
        tenant_id=tenant_id,
        kara_liste_kaydi_id=kayit.id,
        kullanici_id=kullanici_id,
        sefer_id=sefer_id,
        koltuk_no=koltuk_no,
        detay=f"Eslesen alan: {kayit.tip}",
    )
    db.add(denemesi)
    await db.commit()

    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="Bu yolcu icin bilet kesilemez (kara liste kaydi mevcut).",
    )
