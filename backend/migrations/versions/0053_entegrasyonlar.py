"""Online satis platformu entegrasyon iskeleti (8 Ekim 2026): entegrasyonlar (firma basina
platform ayarlari, gizli degerler sifreli) ve entegrasyon_kayitlari (olay gunlugu) tablolari.

Revision ID: 0053
Revises: 0052
Create Date: 2026-10-08
"""

import sqlalchemy as sa
from alembic import op

revision = "0053"
down_revision = "0052"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "entegrasyonlar",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("tenant_id", sa.Integer(), sa.ForeignKey("tenants.id"), nullable=False),
        sa.Column("platform", sa.String(40), nullable=False),
        sa.Column("ayarlar", sa.JSON(), nullable=False),
        sa.Column("aktif_mi", sa.Boolean(), nullable=False, server_default="false"),
        sa.Column("durum", sa.String(20), nullable=False, server_default="kurulmadi"),
        sa.Column("son_deneme_tarihi", sa.DateTime(timezone=True), nullable=True),
        sa.Column("son_basari_tarihi", sa.DateTime(timezone=True), nullable=True),
        sa.Column("son_hata", sa.Text(), nullable=True),
        sa.Column("olusturulma_tarihi", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.Column("guncelleme_tarihi", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.UniqueConstraint("tenant_id", "platform", name="uq_entegrasyon_firma_platform"),
    )
    op.create_index("ix_entegrasyonlar_tenant_id", "entegrasyonlar", ["tenant_id"])

    op.create_table(
        "entegrasyon_kayitlari",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("tenant_id", sa.Integer(), sa.ForeignKey("tenants.id"), nullable=False),
        sa.Column(
            "entegrasyon_id", sa.Integer(), sa.ForeignKey("entegrasyonlar.id"), nullable=False
        ),
        sa.Column("olay", sa.String(40), nullable=False),
        sa.Column("basarili_mi", sa.Boolean(), nullable=False),
        sa.Column("mesaj", sa.String(500), nullable=True),
        sa.Column("tarih", sa.DateTime(timezone=True), server_default=sa.func.now()),
    )
    op.create_index("ix_entegrasyon_kayitlari_tenant_id", "entegrasyon_kayitlari", ["tenant_id"])
    op.create_index(
        "ix_entegrasyon_kayitlari_entegrasyon_tarih",
        "entegrasyon_kayitlari",
        ["entegrasyon_id", "tarih"],
    )


def downgrade() -> None:
    op.drop_index("ix_entegrasyon_kayitlari_entegrasyon_tarih", table_name="entegrasyon_kayitlari")
    op.drop_index("ix_entegrasyon_kayitlari_tenant_id", table_name="entegrasyon_kayitlari")
    op.drop_table("entegrasyon_kayitlari")
    op.drop_index("ix_entegrasyonlar_tenant_id", table_name="entegrasyonlar")
    op.drop_table("entegrasyonlar")
