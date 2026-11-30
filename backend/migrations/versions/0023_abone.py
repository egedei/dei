"""create aboneler table + biletler.abone_id (Oasis+obus sentezi: duzenli
yolcu/indirim programi - obus'teki "Yeni Abonelik Tanimla")

Revision ID: 0023
Revises: 0022
Create Date: 2026-09-16
"""

import sqlalchemy as sa
from alembic import op

revision = "0023"
down_revision = "0022"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "aboneler",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("tenant_id", sa.Integer(), sa.ForeignKey("tenants.id"), nullable=False),
        sa.Column("abone_no", sa.String(length=20), nullable=True, unique=True),
        sa.Column("ad_soyad", sa.String(length=255), nullable=False),
        sa.Column("telefon", sa.String(length=20), nullable=True),
        sa.Column("tc_kimlik_no", sa.String(length=11), nullable=True),
        sa.Column("durum", sa.String(length=20), nullable=False, server_default="aktif"),
        sa.Column("kaynak", sa.String(length=20), nullable=False, server_default="elle"),
        sa.Column("notlar", sa.Text(), nullable=True),
        sa.Column(
            "olusturulma_tarihi",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
    )
    op.create_index("ix_aboneler_tenant_id", "aboneler", ["tenant_id"])

    op.add_column(
        "biletler",
        sa.Column("abone_id", sa.Integer(), sa.ForeignKey("aboneler.id"), nullable=True),
    )
    # musteriler tablosu zaten var (Faz 2, Hafta 15) - Sadakat programinin
    # dayanacagi "bu bilet bilinen bir musteriye mi satildi" baglantisi da
    # ayni migration'da ekleniyor (bkz. app/models/bilet.py docstring'i).
    op.add_column(
        "biletler",
        sa.Column("musteri_id", sa.Integer(), sa.ForeignKey("musteriler.id"), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("biletler", "musteri_id")
    op.drop_column("biletler", "abone_id")
    op.drop_index("ix_aboneler_tenant_id", table_name="aboneler")
    op.drop_table("aboneler")
