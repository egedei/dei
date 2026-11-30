from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import get_db
from app.deps import rol_gerekli
from app.models import IslemKaydi, User
from app.schemas import IslemKaydiYaniti

router = APIRouter(prefix="/islem-kayitlari", tags=["Denetim Kaydi"])


@router.get("", response_model=list[IslemKaydiYaniti])
async def islem_kayitlarini_listele(
    limit: int = Query(200, ge=1, le=1000),
    kullanici: User = Depends(rol_gerekli("sahip")),
    db: AsyncSession = Depends(get_db),
):
    """Sahip, kendi firmasindaki degistirici islemleri (kim, ne zaman, hangi yol) gorur."""
    sonuc = await db.execute(
        select(IslemKaydi)
        .where(IslemKaydi.tenant_id == kullanici.tenant_id)
        .order_by(IslemKaydi.id.desc())
        .limit(limit)
    )
    return sonuc.scalars().all()
