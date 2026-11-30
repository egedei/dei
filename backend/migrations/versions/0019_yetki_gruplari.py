"""create yetki_gruplari table + users.yetki_grubu_id (Oasis sentezi: atomik/ince
taneli RBAC, mevcut rol_gerekli()'ye ek paralel katman)

Revision ID: 0019
Revises: 0018
Create Date: 2026-09-15
"""

import sqlalchemy as sa
from alembic import op

revision = "0019"
down_revision = "0018"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "yetki_gruplari",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("tenant_id", sa.Integer(), sa.ForeignKey("tenants.id"), nullable=False),
        sa.Column("ad", sa.String(length=100), nullable=False),
        sa.Column("aciklama", sa.Text(), nullable=True),
        sa.Column("yetkiler", sa.JSON(), nullable=False, server_default="[]"),
        sa.Column("aktif_mi", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column(
            "olusturulma_tarihi",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.UniqueConstraint("tenant_id", "ad", name="uq_yetki_grubu_tenant_ad"),
    )
    op.create_index("ix_yetki_gruplari_tenant_id", "yetki_gruplari", ["tenant_id"])

    op.add_column("users", sa.Column("yetki_grubu_id", sa.Integer(), nullable=True))
    op.create_foreign_key(
        "fk_users_yetki_grubu_id", "users", "yetki_gruplari", ["yetki_grubu_id"], ["id"]
    )


def downgrade() -> None:
    op.drop_constraint("fk_users_yetki_grubu_id", "users", type_="foreignkey")
    op.drop_column("users", "yetki_grubu_id")
    op.drop_index("ix_yetki_gruplari_tenant_id", table_name="yetki_gruplari")
    op.drop_table("yetki_gruplari")
