"""add biletler.satan_kullanici_id (Oasis sentezi: Kasa modulunun gise satisini
dogru kullanicinin kasasina isleyebilmesi icin - kim sattiysa o kasaya yazilir/
o kasadan geri alinir, iptali baskasi yapsa bile)

Revision ID: 0021
Revises: 0020
Create Date: 2026-09-15
"""

import sqlalchemy as sa
from alembic import op

revision = "0021"
down_revision = "0020"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("biletler", sa.Column("satan_kullanici_id", sa.Integer(), nullable=True))
    op.create_foreign_key(
        "fk_biletler_satan_kullanici_id", "biletler", "users", ["satan_kullanici_id"], ["id"]
    )


def downgrade() -> None:
    op.drop_constraint("fk_biletler_satan_kullanici_id", "biletler", type_="foreignkey")
    op.drop_column("biletler", "satan_kullanici_id")
