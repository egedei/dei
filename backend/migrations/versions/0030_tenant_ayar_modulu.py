"""create tenant_ayar_modulleri table (Oasis sentezi: Ayarlar merkezi,
roadmap adim 8)

Revision ID: 0030
Revises: 0029
Create Date: 2026-09-16
"""

import sqlalchemy as sa
from alembic import op

revision = "0030"
down_revision = "0029"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "tenant_ayar_modulleri",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("tenant_id", sa.Integer(), sa.ForeignKey("tenants.id"), nullable=False),
        sa.Column("modul_anahtari", sa.String(length=50), nullable=False),
        sa.Column("yapilandirildi_mi", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("ayar_json", sa.JSON(), nullable=False, server_default="{}"),
        sa.Column(
            "guncelleme_tarihi",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
    )
    op.create_index("ix_tenant_ayar_modulleri_tenant_id", "tenant_ayar_modulleri", ["tenant_id"])
    op.create_unique_constraint(
        "uq_tenant_ayar_modulu", "tenant_ayar_modulleri", ["tenant_id", "modul_anahtari"]
    )


def downgrade() -> None:
    op.drop_constraint("uq_tenant_ayar_modulu", "tenant_ayar_modulleri", type_="unique")
    op.drop_index("ix_tenant_ayar_modulleri_tenant_id", table_name="tenant_ayar_modulleri")
    op.drop_table("tenant_ayar_modulleri")
