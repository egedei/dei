"""add personeller.belge_gecerlilik_tarihi (Oasis sentezi: Genel Bakis
Dashboard'daki Kritik Aksiyonlar - surucu belge suresi takibi)

Revision ID: 0029
Revises: 0028
Create Date: 2026-09-16
"""

import sqlalchemy as sa
from alembic import op

revision = "0029"
down_revision = "0028"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "personeller",
        sa.Column("belge_gecerlilik_tarihi", sa.DateTime(timezone=True), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("personeller", "belge_gecerlilik_tarihi")
