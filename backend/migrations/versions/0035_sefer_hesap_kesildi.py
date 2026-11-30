"""add seferler.hesap_kesildi_mi + hesap_kesildi_tarihi (Ege, akilli
otomatik sefer secimi istegi: gecmis bir seferin hesabi kesilmeden bir
sonraki sefere otomatik gecilmemesi icin - bkz. app/models/operasyon.py
Sefer.hesap_kesildi_mi docstring'i)

Revision ID: 0035
Revises: 0034
Create Date: 2026-09-23
"""

import sqlalchemy as sa
from alembic import op

revision = "0035"
down_revision = "0034"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "seferler",
        sa.Column("hesap_kesildi_mi", sa.Boolean(), nullable=False, server_default=sa.false()),
    )
    op.add_column(
        "seferler", sa.Column("hesap_kesildi_tarihi", sa.DateTime(timezone=True), nullable=True)
    )


def downgrade() -> None:
    op.drop_column("seferler", "hesap_kesildi_tarihi")
    op.drop_column("seferler", "hesap_kesildi_mi")
