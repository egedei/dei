"""Yolcu gelmedi (no-show) bildirimi: Bilet.yolcu_gelmedi_mi + tarihi + aciklamasi

Revision ID: 0018
Revises: 0017
Create Date: 2026-09-15
"""

import sqlalchemy as sa
from alembic import op

revision = "0018"
down_revision = "0017"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Faz 3, Hafta 21: bilet IPTAL edilmiyor (satis gecerli kaliyor, iade/geri
    # alma yok) - sadece "bu koltuktaki yolcu sefere binmedi" bilgisi kaydediliyor
    # ve bakanliga bildiriliyor (yolcuBiletGelmeyenBildir). Bu yuzden Bilet.durum
    # ile ILGISIZ, ayri bir alan seti (Bilet.durum='aktif' olarak kalir).
    op.add_column(
        "biletler",
        sa.Column("yolcu_gelmedi_mi", sa.Boolean(), nullable=False, server_default=sa.false()),
    )
    op.add_column(
        "biletler", sa.Column("yolcu_gelmedi_tarihi", sa.DateTime(timezone=True), nullable=True)
    )
    op.add_column("biletler", sa.Column("yolcu_gelmedi_aciklamasi", sa.Text(), nullable=True))


def downgrade() -> None:
    op.drop_column("biletler", "yolcu_gelmedi_aciklamasi")
    op.drop_column("biletler", "yolcu_gelmedi_tarihi")
    op.drop_column("biletler", "yolcu_gelmedi_mi")
