"""create musteriler table (Faz 2 - Hafta 15: basit musteri defteri / CRM)

Revision ID: 0008
Revises: 0007
Create Date: 2026-09-13
"""

import sqlalchemy as sa
from alembic import op

revision = "0008"
down_revision = "0007"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "musteriler",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("tenant_id", sa.Integer(), sa.ForeignKey("tenants.id"), nullable=False),
        sa.Column("ad_soyad", sa.String(length=255), nullable=False),
        sa.Column("telefon", sa.String(length=20), nullable=True),
        sa.Column("email", sa.String(length=255), nullable=True),
        sa.Column("tc_kimlik_no", sa.String(length=11), nullable=True),
        sa.Column("notlar", sa.Text(), nullable=True),
        sa.Column(
            "olusturulma_tarihi",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
    )
    op.create_index("ix_musteriler_tenant_id", "musteriler", ["tenant_id"])


def downgrade() -> None:
    op.drop_index("ix_musteriler_tenant_id", table_name="musteriler")
    op.drop_table("musteriler")
