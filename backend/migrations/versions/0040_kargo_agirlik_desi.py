"""kargolar tablosuna agirlik_desi kolonu eklendi (Ege, "Satış modülü -
Biletler & Kargolar" istegi - Kargolar sayfasindaki "Ağırlık/Desi" sutunu
icin).

Revision ID: 0040
Revises: 0039
Create Date: 2026-09-28
"""

import sqlalchemy as sa
from alembic import op

revision = "0040"
down_revision = "0039"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("kargolar", sa.Column("agirlik_desi", sa.Numeric(10, 2), nullable=True))


def downgrade() -> None:
    op.drop_column("kargolar", "agirlik_desi")
