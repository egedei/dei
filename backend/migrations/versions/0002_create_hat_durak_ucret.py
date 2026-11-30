"""create hat, durak, ucret tables (Faz 1 - Hafta 6: guzergah ve fiyatlandirma)

Revision ID: 0002
Revises: 0001
Create Date: 2026-09-13
"""

import sqlalchemy as sa
from alembic import op

revision = "0002"
down_revision = "0001"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "hatlar",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("tenant_id", sa.Integer(), sa.ForeignKey("tenants.id"), nullable=False),
        sa.Column("ad", sa.String(length=255), nullable=False),
        sa.Column("aktif_mi", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column(
            "olusturulma_tarihi",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
    )
    op.create_index("ix_hatlar_tenant_id", "hatlar", ["tenant_id"])

    op.create_table(
        "duraklar",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("hat_id", sa.Integer(), sa.ForeignKey("hatlar.id"), nullable=False),
        sa.Column("ad", sa.String(length=255), nullable=False),
        sa.Column("sira", sa.Integer(), nullable=False),
    )
    op.create_index("ix_duraklar_hat_id", "duraklar", ["hat_id"])

    op.create_table(
        "ucretler",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("hat_id", sa.Integer(), sa.ForeignKey("hatlar.id"), nullable=False),
        sa.Column("binis_durak_id", sa.Integer(), sa.ForeignKey("duraklar.id"), nullable=False),
        sa.Column("inis_durak_id", sa.Integer(), sa.ForeignKey("duraklar.id"), nullable=False),
        sa.Column("kanal", sa.String(length=20), nullable=False),
        sa.Column("fiyat", sa.Numeric(10, 2), nullable=False),
    )
    op.create_index("ix_ucretler_hat_id", "ucretler", ["hat_id"])


def downgrade() -> None:
    op.drop_index("ix_ucretler_hat_id", table_name="ucretler")
    op.drop_table("ucretler")
    op.drop_index("ix_duraklar_hat_id", table_name="duraklar")
    op.drop_table("duraklar")
    op.drop_index("ix_hatlar_tenant_id", table_name="hatlar")
    op.drop_table("hatlar")
