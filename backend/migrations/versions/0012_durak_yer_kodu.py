"""Duraklara U-ETDS yer kodu ekle (Faz 3 - Hafta 18)

Revision ID: 0012
Revises: 0011
Create Date: 2026-09-14
"""

import sqlalchemy as sa
from alembic import op

revision = "0012"
down_revision = "0011"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # U-ETDS yolcuBiletEkle cagrisinda binisYerKodu/inisYerKodu ZORUNLU (gercek
    # test sunucusuna karsi dogrulandi - bkz. app/uetds_client.py). Bu, Hat'in
    # kendi kalkis/varis_uetds_kodu'ndan AYRI: her durak icin kendi kodu olmasi
    # lazim, cunku bir yolcu hattin baslangic/bitis noktasindan degil ara bir
    # duraktan binip/inebilir. Nullable - Ege her durak icin tek tek dolduracak.
    op.add_column("duraklar", sa.Column("uetds_yer_kodu", sa.String(length=20), nullable=True))


def downgrade() -> None:
    op.drop_column("duraklar", "uetds_yer_kodu")
