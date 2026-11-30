"""create rezervasyonlar table (Oasis sentezi: sureli opsiyon/tutma - obus'teki
"ucretsiz telefon tutmasi")

Revision ID: 0022
Revises: 0021
Create Date: 2026-09-16
"""

import sqlalchemy as sa
from alembic import op

revision = "0022"
down_revision = "0021"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "rezervasyonlar",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("tenant_id", sa.Integer(), sa.ForeignKey("tenants.id"), nullable=False),
        sa.Column("sefer_id", sa.Integer(), sa.ForeignKey("seferler.id"), nullable=False),
        sa.Column("koltuk_no", sa.Integer(), nullable=False),
        sa.Column("yolcu_ad_soyad", sa.String(length=255), nullable=False),
        sa.Column("yolcu_telefon", sa.String(length=20), nullable=True),
        sa.Column(
            "olusturan_kullanici_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=False
        ),
        sa.Column(
            "olusturulma_tarihi",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.Column("sure_bitis", sa.DateTime(timezone=True), nullable=False),
        sa.Column("durum", sa.String(length=20), nullable=False, server_default="acik"),
        sa.Column("bilet_id", sa.Integer(), sa.ForeignKey("biletler.id"), nullable=True),
        sa.Column("iptal_tarihi", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_index("ix_rezervasyonlar_tenant_id", "rezervasyonlar", ["tenant_id"])
    op.create_index("ix_rezervasyonlar_sefer_id", "rezervasyonlar", ["sefer_id"])
    op.create_index(
        "uq_rezervasyon_sefer_koltuk_acik",
        "rezervasyonlar",
        ["sefer_id", "koltuk_no"],
        unique=True,
        postgresql_where=sa.text("durum = 'acik'"),
    )


def downgrade() -> None:
    op.drop_index("uq_rezervasyon_sefer_koltuk_acik", table_name="rezervasyonlar")
    op.drop_index("ix_rezervasyonlar_sefer_id", table_name="rezervasyonlar")
    op.drop_index("ix_rezervasyonlar_tenant_id", table_name="rezervasyonlar")
    op.drop_table("rezervasyonlar")
