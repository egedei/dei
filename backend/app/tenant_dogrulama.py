"""Istekle gelen id'lerin GERCEKTEN istegi yapan firmaya ait oldugunu dogrulayan ortak yardimcilar.

Neden gerekli: bir istek govdesindeki `*_id` alani (orn. musteri_id, abone_id, sofor_id) baska bir
firmanin kaydini gosterebilir. Kayit okunmasa bile (yalnizca foreign key olarak yazilsa) sonradan
baska yerlerde (sadakat puani, U-ETDS bildirimi, raporlar) o yabanci kayit kullanilabilir. Bu
yuzden bu alanlar her zaman yazmadan once burada dogrulanir. Eksik/yabanci kayit 404 doner;
baska firmanin bir kaydinin var olup olmadigi bu sekilde belli edilmez.
"""

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Durak, Hat


async def kayit_dogrula(db: AsyncSession, model, kayit_id: int | None, tenant_id: int):
    """kayit_id None ise None doner (alan opsiyonel). Doluysa kaydin bu firmaya ait oldugunu
    dogrular, aksi halde 404 verir."""
    if kayit_id is None:
        return None
    kayit = await db.get(model, kayit_id)
    if kayit is None or kayit.tenant_id != tenant_id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"{model.__name__} bulunamadi (id={kayit_id})",
        )
    return kayit


async def duraklari_dogrula(
    db: AsyncSession, durak_idleri: list[int | None], tenant_id: int
) -> None:
    """Verilen durak id'lerinin hepsi bu firmanin bir hattina ait olmali (Durak'in kendi
    tenant_id'si yok, hat uzerinden baglanir). None degerler yok sayilir."""
    istenen = {d for d in durak_idleri if d is not None}
    if not istenen:
        return
    sonuc = await db.execute(
        select(Durak.id)
        .join(Hat, Hat.id == Durak.hat_id)
        .where(Durak.id.in_(istenen), Hat.tenant_id == tenant_id)
    )
    bulunan = set(sonuc.scalars().all())
    eksik = istenen - bulunan
    if eksik:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Durak bulunamadi (id={min(eksik)})",
        )
