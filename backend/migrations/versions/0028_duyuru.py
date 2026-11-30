"""create duyurular + duyuru_okundu tables (Oasis sentezi: firma ici
iletisim + okundu teyidi)

Revision ID: 0028
Revises: 0027
Create Date: 2026-09-16
"""

import sqlalchemy as sa
from alembic import op

revision = "0028"
down_revision = "0027"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "duyurular",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("tenant_id", sa.Integer(), sa.ForeignKey("tenants.id"), nullable=False),
        sa.Column("baslik", sa.String(length=255), nullable=False),
        sa.Column("icerik", sa.Text(), nullable=False),
        sa.Column("hedef_sube_idleri", sa.JSON(), nullable=False, server_default="[]"),
        sa.Column(
            "yayin_tarihi",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.Column(
            "olusturan_kullanici_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=False
        ),
        sa.Column(
            "olusturulma_tarihi",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
    )
    op.create_index("ix_duyurular_tenant_id", "duyurular", ["tenant_id"])

    op.create_table(
        "duyuru_okundu",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("duyuru_id", sa.Integer(), sa.ForeignKey("duyurular.id"), nullable=False),
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column(
            "okuma_tarihi",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
    )
    op.create_index("ix_duyuru_okundu_duyuru_id", "duyuru_okundu", ["duyuru_id"])
    op.create_index("ix_duyuru_okundu_user_id", "duyuru_okundu", ["user_id"])
    op.create_unique_constraint(
        "uq_duyuru_okundu_kullanici", "duyuru_okundu", ["duyuru_id", "user_id"]
    )


def downgrade() -> None:
    op.drop_constraint("uq_duyuru_okundu_kullanici", "duyuru_okundu", type_="unique")
    op.drop_index("ix_duyuru_okundu_user_id", table_name="duyuru_okundu")
    op.drop_index("ix_duyuru_okundu_duyuru_id", table_name="duyuru_okundu")
    op.drop_table("duyuru_okundu")

    op.drop_index("ix_duyurular_tenant_id", table_name="duyurular")
    op.drop_table("duyurular")
