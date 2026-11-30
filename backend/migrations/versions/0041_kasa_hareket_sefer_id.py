"""kasa_hareketleri tablosuna sefer_id kolonu eklendi (Ege, "Kasa (Finans)
modulu" istegi - Gelir/Gider Kaydet Modalindeki "Ilgili Sefer" dropdown'u
icin; mevcut hat_id/plaka_id'ye ek, ONLARIN YERINE DEGIL).

Revision ID: 0041
Revises: 0040
Create Date: 2026-09-28
"""

import sqlalchemy as sa
from alembic import op

revision = "0041"
down_revision = "0040"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "kasa_hareketleri",
        sa.Column("sefer_id", sa.Integer(), sa.ForeignKey("seferler.id"), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("kasa_hareketleri", "sefer_id")
