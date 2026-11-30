"""add kargolar.olusturan_kullanici_id (Oasis sentezi: Kasa modulunun kargo
gelirini de - bilet satisiyla ayni desende - olusturan kullanicinin kisisel
kasasina isleyebilmesi icin)

Revision ID: 0031
Revises: 0030
Create Date: 2026-09-17
"""

import sqlalchemy as sa
from alembic import op

revision = "0031"
down_revision = "0030"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("kargolar", sa.Column("olusturan_kullanici_id", sa.Integer(), nullable=True))
    op.create_foreign_key(
        "fk_kargolar_olusturan_kullanici_id",
        "kargolar",
        "users",
        ["olusturan_kullanici_id"],
        ["id"],
    )


def downgrade() -> None:
    op.drop_constraint("fk_kargolar_olusturan_kullanici_id", "kargolar", type_="foreignkey")
    op.drop_column("kargolar", "olusturan_kullanici_id")
