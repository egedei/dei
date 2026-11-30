"""add uetds_hatlari, uetds_duraklari, uetds_fiyat_tarifeleri (Oasis sentezi:
Yonetim sidebar'inin UETDS Hatlari/Duraklari/Fiyat Tarifeleri ekranlari -
tenant'in kendi Hat/Durak/Ucret satirlarindan hangilerinin bakanliga
"senkronize edildigini" izleyen referans tablolari, bkz. app/models/
uetds_referans.py modul docstring'i)

Revision ID: 0033
Revises: 0032
Create Date: 2026-09-21
"""

import sqlalchemy as sa
from alembic import op

revision = "0033"
down_revision = "0032"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "uetds_hatlari",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column(
            "tenant_id", sa.Integer(), sa.ForeignKey("tenants.id"), nullable=False, index=True
        ),
        sa.Column("hat_id", sa.Integer(), sa.ForeignKey("hatlar.id"), nullable=False, unique=True),
        sa.Column("durum", sa.String(length=20), nullable=False, server_default="beklemede"),
        sa.Column("son_senkron_tarihi", sa.DateTime(timezone=True), nullable=True),
        sa.Column("olusturulma_tarihi", sa.DateTime(timezone=True), server_default=sa.func.now()),
    )

    op.create_table(
        "uetds_duraklari",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column(
            "tenant_id", sa.Integer(), sa.ForeignKey("tenants.id"), nullable=False, index=True
        ),
        sa.Column(
            "durak_id", sa.Integer(), sa.ForeignKey("duraklar.id"), nullable=False, unique=True
        ),
        sa.Column("durum", sa.String(length=20), nullable=False, server_default="beklemede"),
        sa.Column("son_senkron_tarihi", sa.DateTime(timezone=True), nullable=True),
        sa.Column("olusturulma_tarihi", sa.DateTime(timezone=True), server_default=sa.func.now()),
    )

    op.create_table(
        "uetds_fiyat_tarifeleri",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column(
            "tenant_id", sa.Integer(), sa.ForeignKey("tenants.id"), nullable=False, index=True
        ),
        sa.Column(
            "ucret_id", sa.Integer(), sa.ForeignKey("ucretler.id"), nullable=False, unique=True
        ),
        sa.Column("durum", sa.String(length=20), nullable=False, server_default="beklemede"),
        sa.Column("son_senkron_tarihi", sa.DateTime(timezone=True), nullable=True),
        sa.Column("olusturulma_tarihi", sa.DateTime(timezone=True), server_default=sa.func.now()),
    )


def downgrade() -> None:
    op.drop_table("uetds_fiyat_tarifeleri")
    op.drop_table("uetds_duraklari")
    op.drop_table("uetds_hatlari")
