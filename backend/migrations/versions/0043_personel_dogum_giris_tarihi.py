"""add personeller.dogum_tarihi + personeller.ise_baslama_tarihi (Ege,
"Personeller" istegi: kayitta dogum tarihi zorunlu olsun, tiklaninca yas/
sirkete giris tarihi de gosterilsin)

Revision ID: 0043
Revises: 0042
Create Date: 2026-10-01
"""

import sqlalchemy as sa
from alembic import op

revision = "0043"
down_revision = "0042"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("personeller", sa.Column("dogum_tarihi", sa.Date(), nullable=True))
    op.add_column("personeller", sa.Column("ise_baslama_tarihi", sa.Date(), nullable=True))


def downgrade() -> None:
    op.drop_column("personeller", "ise_baslama_tarihi")
    op.drop_column("personeller", "dogum_tarihi")
