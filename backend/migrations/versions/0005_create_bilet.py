"""create biletler table (Faz 1 - Hafta 10: bilet satisi)

Revision ID: 0005
Revises: 0004
Create Date: 2026-09-13
"""

import sqlalchemy as sa
from alembic import op

revision = "0005"
down_revision = "0004"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "biletler",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("tenant_id", sa.Integer(), sa.ForeignKey("tenants.id"), nullable=False),
        sa.Column("sefer_id", sa.Integer(), sa.ForeignKey("seferler.id"), nullable=False),
        sa.Column("koltuk_no", sa.Integer(), nullable=False),
        sa.Column("binis_durak_id", sa.Integer(), sa.ForeignKey("duraklar.id"), nullable=False),
        sa.Column("inis_durak_id", sa.Integer(), sa.ForeignKey("duraklar.id"), nullable=False),
        sa.Column("kanal", sa.String(length=20), nullable=False),
        sa.Column("fiyat", sa.Numeric(10, 2), nullable=False),
        sa.Column("odeme_yontemi", sa.String(length=10), nullable=False),
        sa.Column("yolcu_ad_soyad", sa.String(length=255), nullable=False),
        sa.Column("yolcu_telefon", sa.String(length=20), nullable=True),
        sa.Column("yolcu_tc_kimlik_no", sa.String(length=11), nullable=True),
        sa.Column("bilet_no", sa.String(length=20), nullable=True, unique=True),
        sa.Column(
            "olusturulma_tarihi",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.UniqueConstraint("sefer_id", "koltuk_no", name="uq_bilet_sefer_koltuk"),
    )
    op.create_index("ix_biletler_tenant_id", "biletler", ["tenant_id"])
    op.create_index("ix_biletler_sefer_id", "biletler", ["sefer_id"])


def downgrade() -> None:
    op.drop_index("ix_biletler_sefer_id", table_name="biletler")
    op.drop_index("ix_biletler_tenant_id", table_name="biletler")
    op.drop_table("biletler")
