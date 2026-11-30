"""create arac, personel, sefer tables (Faz 1 - Hafta 7: sefer, filo, sofor/muavin atama)

Revision ID: 0003
Revises: 0002
Create Date: 2026-09-13
"""

import sqlalchemy as sa
from alembic import op

revision = "0003"
down_revision = "0002"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "araclar",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("tenant_id", sa.Integer(), sa.ForeignKey("tenants.id"), nullable=False),
        sa.Column("plaka", sa.String(length=20), nullable=False),
        sa.Column("koltuk_duzeni", sa.String(length=10), nullable=False, server_default="2+1"),
        sa.Column("koltuk_sayisi", sa.Integer(), nullable=False),
        sa.Column("aktif_mi", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column(
            "olusturulma_tarihi",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
    )
    op.create_index("ix_araclar_tenant_id", "araclar", ["tenant_id"])

    op.create_table(
        "personeller",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("tenant_id", sa.Integer(), sa.ForeignKey("tenants.id"), nullable=False),
        sa.Column("ad_soyad", sa.String(length=255), nullable=False),
        sa.Column("telefon", sa.String(length=20), nullable=False),
        sa.Column("gorev", sa.String(length=20), nullable=False),
        sa.Column("aktif_mi", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column(
            "olusturulma_tarihi",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
    )
    op.create_index("ix_personeller_tenant_id", "personeller", ["tenant_id"])

    op.create_table(
        "seferler",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("tenant_id", sa.Integer(), sa.ForeignKey("tenants.id"), nullable=False),
        sa.Column("hat_id", sa.Integer(), sa.ForeignKey("hatlar.id"), nullable=False),
        sa.Column("arac_id", sa.Integer(), sa.ForeignKey("araclar.id"), nullable=True),
        sa.Column("sofor_id", sa.Integer(), sa.ForeignKey("personeller.id"), nullable=True),
        sa.Column("muavin_id", sa.Integer(), sa.ForeignKey("personeller.id"), nullable=True),
        sa.Column("kalkis_zamani", sa.DateTime(timezone=True), nullable=False),
        sa.Column("durum", sa.String(length=20), nullable=False, server_default="planlandi"),
        sa.Column(
            "olusturulma_tarihi",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
    )
    op.create_index("ix_seferler_tenant_id", "seferler", ["tenant_id"])
    op.create_index("ix_seferler_hat_id", "seferler", ["hat_id"])


def downgrade() -> None:
    op.drop_index("ix_seferler_hat_id", table_name="seferler")
    op.drop_index("ix_seferler_tenant_id", table_name="seferler")
    op.drop_table("seferler")
    op.drop_index("ix_personeller_tenant_id", table_name="personeller")
    op.drop_table("personeller")
    op.drop_index("ix_araclar_tenant_id", table_name="araclar")
    op.drop_table("araclar")
