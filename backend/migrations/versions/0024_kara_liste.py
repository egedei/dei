"""create kara_liste_kayitlari + kara_liste_denemeleri tables (Oasis sentezi:
riskli kimlik engelleme + engellenen denemelerin audit izi)

Revision ID: 0024
Revises: 0023
Create Date: 2026-09-16
"""

import sqlalchemy as sa
from alembic import op

revision = "0024"
down_revision = "0023"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "kara_liste_kayitlari",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("tenant_id", sa.Integer(), sa.ForeignKey("tenants.id"), nullable=False),
        sa.Column("tip", sa.String(length=10), nullable=False),
        sa.Column("kimlik", sa.String(length=50), nullable=False),
        sa.Column("neden", sa.Text(), nullable=False),
        sa.Column("ekleyen_kullanici_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("durum", sa.String(length=20), nullable=False, server_default="aktif"),
        sa.Column(
            "olusturulma_tarihi",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.Column("guncelleme_tarihi", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_index("ix_kara_liste_kayitlari_tenant_id", "kara_liste_kayitlari", ["tenant_id"])
    op.create_index("ix_kara_liste_kayitlari_kimlik", "kara_liste_kayitlari", ["kimlik"])
    op.create_index(
        "uq_kara_liste_tenant_tip_kimlik_aktif",
        "kara_liste_kayitlari",
        ["tenant_id", "tip", "kimlik"],
        unique=True,
        postgresql_where=sa.text("durum = 'aktif'"),
    )

    op.create_table(
        "kara_liste_denemeleri",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("tenant_id", sa.Integer(), sa.ForeignKey("tenants.id"), nullable=False),
        sa.Column(
            "kara_liste_kaydi_id",
            sa.Integer(),
            sa.ForeignKey("kara_liste_kayitlari.id"),
            nullable=False,
        ),
        sa.Column("kullanici_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("sefer_id", sa.Integer(), sa.ForeignKey("seferler.id"), nullable=True),
        sa.Column("koltuk_no", sa.Integer(), nullable=True),
        sa.Column("detay", sa.Text(), nullable=True),
        sa.Column(
            "olusturulma_tarihi",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
    )
    op.create_index("ix_kara_liste_denemeleri_tenant_id", "kara_liste_denemeleri", ["tenant_id"])
    op.create_index(
        "ix_kara_liste_denemeleri_kara_liste_kaydi_id",
        "kara_liste_denemeleri",
        ["kara_liste_kaydi_id"],
    )


def downgrade() -> None:
    op.drop_index(
        "ix_kara_liste_denemeleri_kara_liste_kaydi_id", table_name="kara_liste_denemeleri"
    )
    op.drop_index("ix_kara_liste_denemeleri_tenant_id", table_name="kara_liste_denemeleri")
    op.drop_table("kara_liste_denemeleri")

    op.drop_index("uq_kara_liste_tenant_tip_kimlik_aktif", table_name="kara_liste_kayitlari")
    op.drop_index("ix_kara_liste_kayitlari_kimlik", table_name="kara_liste_kayitlari")
    op.drop_index("ix_kara_liste_kayitlari_tenant_id", table_name="kara_liste_kayitlari")
    op.drop_table("kara_liste_kayitlari")
