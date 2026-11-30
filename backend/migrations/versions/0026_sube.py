"""create subeler table + users.sube_id (Oasis sentezi: sube hiyerarsisi +
satis modu)

Revision ID: 0026
Revises: 0025
Create Date: 2026-09-16
"""

import sqlalchemy as sa
from alembic import op

revision = "0026"
down_revision = "0025"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "subeler",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("tenant_id", sa.Integer(), sa.ForeignKey("tenants.id"), nullable=False),
        sa.Column("ad", sa.String(length=255), nullable=False),
        sa.Column("ust_sube_id", sa.Integer(), sa.ForeignKey("subeler.id"), nullable=True),
        sa.Column("satis_modu", sa.String(length=20), nullable=False, server_default="karma"),
        sa.Column("adres", sa.Text(), nullable=True),
        sa.Column("telefon", sa.String(length=20), nullable=True),
        sa.Column("aktif_mi", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column(
            "olusturulma_tarihi",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
    )
    op.create_index("ix_subeler_tenant_id", "subeler", ["tenant_id"])

    op.add_column(
        "users",
        sa.Column("sube_id", sa.Integer(), sa.ForeignKey("subeler.id"), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("users", "sube_id")
    op.drop_index("ix_subeler_tenant_id", table_name="subeler")
    op.drop_table("subeler")
