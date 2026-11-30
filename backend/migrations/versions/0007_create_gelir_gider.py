"""create gelir_giderler table (Faz 2 - Hafta 14: cok kanalli gelir-gider)

Revision ID: 0007
Revises: 0006
Create Date: 2026-09-13
"""

import sqlalchemy as sa
from alembic import op

revision = "0007"
down_revision = "0006"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "gelir_giderler",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("tenant_id", sa.Integer(), sa.ForeignKey("tenants.id"), nullable=False),
        sa.Column("tur", sa.String(length=10), nullable=False),
        sa.Column("kaynak", sa.String(length=20), nullable=False),
        sa.Column("tutar", sa.Numeric(10, 2), nullable=False),
        sa.Column("aciklama", sa.String(length=255), nullable=False),
        sa.Column("tarih", sa.DateTime(timezone=True), nullable=False),
        sa.Column("bilet_id", sa.Integer(), sa.ForeignKey("biletler.id"), nullable=True),
        sa.Column(
            "olusturulma_tarihi",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
    )
    op.create_index("ix_gelir_giderler_tenant_id", "gelir_giderler", ["tenant_id"])


def downgrade() -> None:
    op.drop_index("ix_gelir_giderler_tenant_id", table_name="gelir_giderler")
    op.drop_table("gelir_giderler")
