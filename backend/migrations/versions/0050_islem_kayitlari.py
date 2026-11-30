"""islem_kayitlari (6 Ekim 2026, altyapi/guvenlik turu): denetim (audit) kaydi tablosu -
bkz. app/models/islem_kaydi.py.

Revision ID: 0050
Revises: 0049
Create Date: 2026-10-06
"""

import sqlalchemy as sa
from alembic import op

revision = "0050"
down_revision = "0049"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "islem_kayitlari",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("tenant_id", sa.Integer(), sa.ForeignKey("tenants.id"), nullable=False),
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=True),
        sa.Column("yontem", sa.String(length=10), nullable=False),
        sa.Column("yol", sa.String(length=500), nullable=False),
        sa.Column("durum_kodu", sa.Integer(), nullable=False),
        sa.Column("tarih", sa.DateTime(timezone=True), server_default=sa.func.now()),
    )
    op.create_index("ix_islem_kayitlari_tenant_tarih", "islem_kayitlari", ["tenant_id", "tarih"])


def downgrade() -> None:
    op.drop_index("ix_islem_kayitlari_tenant_tarih", table_name="islem_kayitlari")
    op.drop_table("islem_kayitlari")
