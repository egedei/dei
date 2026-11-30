"""add seferler.taban_fiyat (Ege, pazarlik ozelligi: gise'nin bu sefer icin
elle bir fiyat girebilmesi/onerilen taban fiyati degistirebilmesi icin -
bkz. app/models/operasyon.py Sefer.taban_fiyat docstring'i)

Revision ID: 0034
Revises: 0033
Create Date: 2026-09-22
"""

import sqlalchemy as sa
from alembic import op

revision = "0034"
down_revision = "0033"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("seferler", sa.Column("taban_fiyat", sa.Float(), nullable=True))


def downgrade() -> None:
    op.drop_column("seferler", "taban_fiyat")
