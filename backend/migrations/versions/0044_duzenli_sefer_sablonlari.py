"""duzenli_sefer_sablonlari tablosu + seferler.duzenli_sefer_sablonu_id
(Ege, "Sefer Ekle" ekraninda duzenli/tekrarlayan sefer ekleme istegi):
belirli bir hatta haftanin belirli gunlerinde sabit saatte tekrarlanan
seferler icin bir "kalip" tablosu - bkz. app/models/operasyon.py::
DuzenliSeferSablonu docstring'i. Uretilen her gercek Sefer bu kalibi
duzenli_sefer_sablonu_id ile referans alir ama tamamen bagimsiz kalir.

Revision ID: 0044
Revises: 0043
Create Date: 2026-10-01
"""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0044"
down_revision = "0043"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "duzenli_sefer_sablonlari",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("tenant_id", sa.Integer(), sa.ForeignKey("tenants.id"), nullable=False),
        sa.Column("hat_id", sa.Integer(), sa.ForeignKey("hatlar.id"), nullable=False),
        sa.Column("arac_id", sa.Integer(), sa.ForeignKey("araclar.id"), nullable=True),
        sa.Column("sofor_id", sa.Integer(), sa.ForeignKey("personeller.id"), nullable=True),
        sa.Column("muavin_id", sa.Integer(), sa.ForeignKey("personeller.id"), nullable=True),
        sa.Column("haftanin_gunleri", postgresql.ARRAY(sa.Integer()), nullable=False),
        sa.Column("kalkis_saat", sa.Integer(), nullable=False),
        sa.Column("kalkis_dakika", sa.Integer(), nullable=False),
        sa.Column("taban_fiyat", sa.Float(), nullable=True),
        sa.Column("aktif_mi", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("son_uretilen_tarih", sa.Date(), nullable=True),
        sa.Column("olusturulma_tarihi", sa.DateTime(timezone=True), server_default=sa.func.now()),
    )
    op.create_index(
        "ix_duzenli_sefer_sablonlari_tenant_id", "duzenli_sefer_sablonlari", ["tenant_id"]
    )
    op.add_column(
        "seferler",
        sa.Column(
            "duzenli_sefer_sablonu_id",
            sa.Integer(),
            sa.ForeignKey("duzenli_sefer_sablonlari.id"),
            nullable=True,
        ),
    )


def downgrade() -> None:
    op.drop_column("seferler", "duzenli_sefer_sablonu_id")
    op.drop_index("ix_duzenli_sefer_sablonlari_tenant_id", table_name="duzenli_sefer_sablonlari")
    op.drop_table("duzenli_sefer_sablonlari")
