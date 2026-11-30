"""create sadakat_puan_hareketleri table (Oasis sentezi: sadakat/puan
programi - Musteri kaydina baglanir, Abone'ye degil)

Revision ID: 0025
Revises: 0024
Create Date: 2026-09-16
"""

import sqlalchemy as sa
from alembic import op

revision = "0025"
down_revision = "0024"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "sadakat_puan_hareketleri",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("tenant_id", sa.Integer(), sa.ForeignKey("tenants.id"), nullable=False),
        sa.Column("musteri_id", sa.Integer(), sa.ForeignKey("musteriler.id"), nullable=False),
        sa.Column("puan", sa.Integer(), nullable=False),
        sa.Column("tur", sa.String(length=10), nullable=False),
        sa.Column("bilet_id", sa.Integer(), sa.ForeignKey("biletler.id"), nullable=True),
        sa.Column("aciklama", sa.Text(), nullable=True),
        sa.Column(
            "olusturulma_tarihi",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
    )
    op.create_index(
        "ix_sadakat_puan_hareketleri_tenant_id", "sadakat_puan_hareketleri", ["tenant_id"]
    )
    op.create_index(
        "ix_sadakat_puan_hareketleri_musteri_id", "sadakat_puan_hareketleri", ["musteri_id"]
    )


def downgrade() -> None:
    op.drop_index("ix_sadakat_puan_hareketleri_musteri_id", table_name="sadakat_puan_hareketleri")
    op.drop_index("ix_sadakat_puan_hareketleri_tenant_id", table_name="sadakat_puan_hareketleri")
    op.drop_table("sadakat_puan_hareketleri")
