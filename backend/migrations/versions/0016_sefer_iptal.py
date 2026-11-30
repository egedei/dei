"""Sefer iptali: Sefer.iptal_aciklamasi + iptal_tarihi (Sefer.durum zaten Hafta 3'ten beri vardi)

Revision ID: 0016
Revises: 0015
Create Date: 2026-09-15
"""

import sqlalchemy as sa
from alembic import op

revision = "0016"
down_revision = "0015"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Faz 3, Hafta 21: `Sefer.durum` alani zaten Hafta 3'ten beri var (varsayilan
    # "planlandi") ama bugune kadar HICBIR uc onu "iptal" yapmiyordu - bu migration
    # sadece Bilet.iptal_aciklamasi/iptal_tarihi (migration 0014) ile AYNI desende
    # iki yeni alan ekliyor, durum kolonunun kendisine dokunmuyor.
    op.add_column("seferler", sa.Column("iptal_aciklamasi", sa.Text(), nullable=True))
    op.add_column("seferler", sa.Column("iptal_tarihi", sa.DateTime(timezone=True), nullable=True))


def downgrade() -> None:
    op.drop_column("seferler", "iptal_tarihi")
    op.drop_column("seferler", "iptal_aciklamasi")
