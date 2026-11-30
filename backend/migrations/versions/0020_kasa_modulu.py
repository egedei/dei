"""create kasa_kategorileri, kasa_donemleri, kasa_hareketleri, kasa_devir_talepleri,
kasa_tahsilat_talepleri tables (Oasis sentezi: kisi+donem bazli kasa modulu)

Revision ID: 0020
Revises: 0019
Create Date: 2026-09-15
"""

import sqlalchemy as sa
from alembic import op

revision = "0020"
down_revision = "0019"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "kasa_kategorileri",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("tenant_id", sa.Integer(), sa.ForeignKey("tenants.id"), nullable=False),
        sa.Column("ad", sa.String(length=100), nullable=False),
        sa.Column("tur", sa.String(length=10), nullable=False),
        sa.Column("aktif_mi", sa.Boolean(), nullable=False, server_default=sa.true()),
    )
    op.create_index("ix_kasa_kategorileri_tenant_id", "kasa_kategorileri", ["tenant_id"])

    op.create_table(
        "kasa_donemleri",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("tenant_id", sa.Integer(), sa.ForeignKey("tenants.id"), nullable=False),
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column(
            "acilis_zamani",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.Column("kapanis_zamani", sa.DateTime(timezone=True), nullable=True),
        sa.Column("durum", sa.String(length=10), nullable=False, server_default="acik"),
    )
    op.create_index("ix_kasa_donemleri_tenant_id", "kasa_donemleri", ["tenant_id"])
    op.create_index("ix_kasa_donemleri_user_id", "kasa_donemleri", ["user_id"])

    op.create_table(
        "kasa_hareketleri",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("donem_id", sa.Integer(), sa.ForeignKey("kasa_donemleri.id"), nullable=False),
        sa.Column("tur", sa.String(length=20), nullable=False),
        sa.Column(
            "kategori_id", sa.Integer(), sa.ForeignKey("kasa_kategorileri.id"), nullable=True
        ),
        sa.Column("tutar", sa.Numeric(10, 2), nullable=False),
        sa.Column("belge_no", sa.String(length=50), nullable=True),
        sa.Column("aciklama", sa.String(length=255), nullable=True),
        sa.Column("hat_id", sa.Integer(), sa.ForeignKey("hatlar.id"), nullable=True),
        sa.Column("plaka_id", sa.Integer(), sa.ForeignKey("araclar.id"), nullable=True),
        sa.Column(
            "olusturulma_tarihi",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
    )
    op.create_index("ix_kasa_hareketleri_donem_id", "kasa_hareketleri", ["donem_id"])

    op.create_table(
        "kasa_devir_talepleri",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("tenant_id", sa.Integer(), sa.ForeignKey("tenants.id"), nullable=False),
        sa.Column("gonderen_user_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("alici_user_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("tutar", sa.Numeric(10, 2), nullable=False),
        sa.Column("aciklama", sa.String(length=255), nullable=True),
        sa.Column("durum", sa.String(length=15), nullable=False, server_default="bekliyor"),
        sa.Column(
            "olusturulma_tarihi",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.Column("karar_tarihi", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_index("ix_kasa_devir_talepleri_tenant_id", "kasa_devir_talepleri", ["tenant_id"])

    op.create_table(
        "kasa_tahsilat_talepleri",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("tenant_id", sa.Integer(), sa.ForeignKey("tenants.id"), nullable=False),
        sa.Column("talep_eden_user_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("hedef_user_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("tutar", sa.Numeric(10, 2), nullable=False),
        sa.Column("aciklama", sa.String(length=255), nullable=True),
        sa.Column("durum", sa.String(length=15), nullable=False, server_default="bekliyor"),
        sa.Column(
            "olusturulma_tarihi",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.Column("karar_tarihi", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_index(
        "ix_kasa_tahsilat_talepleri_tenant_id", "kasa_tahsilat_talepleri", ["tenant_id"]
    )


def downgrade() -> None:
    op.drop_index("ix_kasa_tahsilat_talepleri_tenant_id", table_name="kasa_tahsilat_talepleri")
    op.drop_table("kasa_tahsilat_talepleri")
    op.drop_index("ix_kasa_devir_talepleri_tenant_id", table_name="kasa_devir_talepleri")
    op.drop_table("kasa_devir_talepleri")
    op.drop_index("ix_kasa_hareketleri_donem_id", table_name="kasa_hareketleri")
    op.drop_table("kasa_hareketleri")
    op.drop_index("ix_kasa_donemleri_user_id", table_name="kasa_donemleri")
    op.drop_index("ix_kasa_donemleri_tenant_id", table_name="kasa_donemleri")
    op.drop_table("kasa_donemleri")
    op.drop_index("ix_kasa_kategorileri_tenant_id", table_name="kasa_kategorileri")
    op.drop_table("kasa_kategorileri")
