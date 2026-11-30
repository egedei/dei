"""create giris_denemeleri table (Oasis sentezi: login audit, veri-minimize)

Revision ID: 0027
Revises: 0026
Create Date: 2026-09-16
"""

import sqlalchemy as sa
from alembic import op

revision = "0027"
down_revision = "0026"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "giris_denemeleri",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("tenant_id", sa.Integer(), sa.ForeignKey("tenants.id"), nullable=True),
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=True),
        sa.Column("denenen_email", sa.String(length=255), nullable=False),
        sa.Column("basarili_mi", sa.Boolean(), nullable=False),
        sa.Column("olay_tipi", sa.String(length=20), nullable=False),
        sa.Column(
            "tarih", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
    )
    op.create_index("ix_giris_denemeleri_tenant_id", "giris_denemeleri", ["tenant_id"])


def downgrade() -> None:
    op.drop_index("ix_giris_denemeleri_tenant_id", table_name="giris_denemeleri")
    op.drop_table("giris_denemeleri")
