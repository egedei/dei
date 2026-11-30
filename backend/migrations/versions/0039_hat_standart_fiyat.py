"""hatlar tablosuna standart_fiyat kolonu eklendi (Ege, "Fiyatlandirma
mantigini statikten dinamige gecir" istegi - bilet kesme artik bu degeri
gise formuna varsayilan olarak dolduruyor, zorunlu bir Ucret-tablosu
eslesmesi aramiyor - bkz. app/routers/bilet.py::bilet_kes).

Revision ID: 0039
Revises: 0038
Create Date: 2026-09-28
"""

import sqlalchemy as sa
from alembic import op

revision = "0039"
down_revision = "0038"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("hatlar", sa.Column("standart_fiyat", sa.Numeric(10, 2), nullable=True))


def downgrade() -> None:
    op.drop_column("hatlar", "standart_fiyat")
