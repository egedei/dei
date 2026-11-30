"""add araclar.gelecek_bakim_tarihi (Ege, "Sidebar Dinamik Bildirim
Rozetleri" istegi: bakimBekleyenAracSayisi rozeti gercek bir tarih
alanindan hesaplanacak)

Revision ID: 0037
Revises: 0036
Create Date: 2026-09-25
"""

import sqlalchemy as sa
from alembic import op

revision = "0037"
down_revision = "0036"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("araclar", sa.Column("gelecek_bakim_tarihi", sa.Date(), nullable=True))


def downgrade() -> None:
    op.drop_column("araclar", "gelecek_bakim_tarihi")
