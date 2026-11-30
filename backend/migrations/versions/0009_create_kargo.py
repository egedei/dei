"""create kargolar table (Faz 2 - Hafta 16: kargo modulu, Faz 2 milestone)

Revision ID: 0009
Revises: 0008
Create Date: 2026-09-13
"""

import sqlalchemy as sa
from alembic import op

revision = "0009"
down_revision = "0008"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "kargolar",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("tenant_id", sa.Integer(), sa.ForeignKey("tenants.id"), nullable=False),
        sa.Column("sefer_id", sa.Integer(), sa.ForeignKey("seferler.id"), nullable=False),
        sa.Column("kargo_no", sa.String(length=20), nullable=True, unique=True),
        sa.Column("gonderen_ad_soyad", sa.String(length=255), nullable=False),
        sa.Column("gonderen_telefon", sa.String(length=20), nullable=False),
        sa.Column("alici_ad_soyad", sa.String(length=255), nullable=False),
        sa.Column("alici_telefon", sa.String(length=20), nullable=False),
        sa.Column("icerik_aciklamasi", sa.String(length=255), nullable=False),
        sa.Column("ucret", sa.Numeric(10, 2), nullable=False),
        sa.Column("durum", sa.String(length=20), nullable=False, server_default="beklemede"),
        sa.Column(
            "olusturulma_tarihi",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.Column("teslim_tarihi", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_index("ix_kargolar_tenant_id", "kargolar", ["tenant_id"])
    op.create_index("ix_kargolar_sefer_id", "kargolar", ["sefer_id"])


def downgrade() -> None:
    op.drop_index("ix_kargolar_sefer_id", table_name="kargolar")
    op.drop_index("ix_kargolar_tenant_id", table_name="kargolar")
    op.drop_table("kargolar")
