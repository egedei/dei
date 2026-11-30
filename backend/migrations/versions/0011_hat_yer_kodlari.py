"""Hatlara kalkis/varis U-ETDS yer kodu ekle (Faz 3 - Hafta 18)

Revision ID: 0011
Revises: 0010
Create Date: 2026-09-14
"""

import sqlalchemy as sa
from alembic import op

revision = "0011"
down_revision = "0010"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # U-ETDS seferEkleYerKodlu cagrisinda, birden fazla duragi olan hatlar icin
    # kalkisUetdsKodu/varisUetdsKodu ZORUNLU hale geliyor (gercek test sunucusundan
    # alinan hata: "Kalkış ve varış uetds kodları boş olamaz"). Bu kodlar
    # guzergahYerListesi(guzergahNo=...) cagrisindan alinan yer kodlari (orn.
    # "TR65001") - unet_guzergah_kodu'ndan AYRI, ekstra bir bilgi. Nullable -
    # tek duraklı hatlarda gerekmeyebilir, Ege PATCH /hatlar/{id} ile dolduracak.
    op.add_column("hatlar", sa.Column("kalkis_uetds_kodu", sa.String(length=20), nullable=True))
    op.add_column("hatlar", sa.Column("varis_uetds_kodu", sa.String(length=20), nullable=True))


def downgrade() -> None:
    op.drop_column("hatlar", "varis_uetds_kodu")
    op.drop_column("hatlar", "kalkis_uetds_kodu")
