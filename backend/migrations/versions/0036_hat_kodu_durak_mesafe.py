"""add hatlar.kodu, duraklar.mesafe_km, duraklar.sure_dk (Ege, "Hat Yonetimi'ni
gercek yap" - HatYonetimi.jsx ekrani artik gercek backend'e bagli: hattin kendi
kodu ve her duragin bir onceki duraktan mesafe/suresi gercek sutunlar oldu)

Revision ID: 0036
Revises: 0035
Create Date: 2026-09-25
"""

import sqlalchemy as sa
from alembic import op

revision = "0036"
down_revision = "0035"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("hatlar", sa.Column("kodu", sa.String(length=20), nullable=True))
    op.add_column(
        "duraklar",
        sa.Column("mesafe_km", sa.Integer(), nullable=False, server_default="0"),
    )
    op.add_column(
        "duraklar",
        sa.Column("sure_dk", sa.Integer(), nullable=False, server_default="0"),
    )


def downgrade() -> None:
    op.drop_column("duraklar", "sure_dk")
    op.drop_column("duraklar", "mesafe_km")
    op.drop_column("hatlar", "kodu")
