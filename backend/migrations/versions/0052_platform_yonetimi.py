"""Platform yonetimi (8 Ekim 2026): tenants'a iletisim/lisans/modul/askiya alanlari, users'a
platform_yoneticisi, davetler ve platform_islemleri tablolari.
Mevcut firmalar "firma" tipinde kalir ve TUM hazir moduller (online_kanal haric) acik baslar,
yani mevcut davranis degismez.

Revision ID: 0052
Revises: 0051
Create Date: 2026-10-08
"""

import json

import sqlalchemy as sa
from alembic import op

revision = "0052"
down_revision = "0051"
branch_labels = None
depends_on = None

_VARSAYILAN_MODULLER = [
    "kargo",
    "abone",
    "kara_liste",
    "sadakat",
    "rezervasyon",
    "kasa",
    "uetds",
    "efatura",
]


def upgrade() -> None:
    op.add_column(
        "tenants", sa.Column("tip", sa.String(20), nullable=False, server_default="firma")
    )
    op.add_column("tenants", sa.Column("iletisim_adi", sa.String(255), nullable=True))
    op.add_column("tenants", sa.Column("iletisim_telefon", sa.String(50), nullable=True))
    op.add_column("tenants", sa.Column("iletisim_email", sa.String(255), nullable=True))
    op.add_column("tenants", sa.Column("notlar", sa.Text(), nullable=True))
    op.add_column(
        "tenants",
        sa.Column("moduller", sa.JSON(), nullable=False, server_default=json.dumps([])),
    )
    op.add_column("tenants", sa.Column("sozlesme_tarihi", sa.Date(), nullable=True))
    op.add_column("tenants", sa.Column("lisans_bitis", sa.Date(), nullable=True))
    op.add_column("tenants", sa.Column("aylik_ucret", sa.Numeric(12, 2), nullable=True))
    op.add_column("tenants", sa.Column("maks_kullanici", sa.Integer(), nullable=True))
    op.add_column(
        "tenants", sa.Column("askiya_alinma_tarihi", sa.DateTime(timezone=True), nullable=True)
    )
    op.add_column("tenants", sa.Column("askiya_neden", sa.Text(), nullable=True))
    # Mevcut firmalarda hazir moduller acik baslasin (davranis degismesin).
    op.execute(
        sa.text("UPDATE tenants SET moduller = CAST(:m AS JSON)").bindparams(
            m=json.dumps(_VARSAYILAN_MODULLER)
        )
    )

    op.add_column(
        "users",
        sa.Column("platform_yoneticisi", sa.Boolean(), nullable=False, server_default="false"),
    )

    op.create_table(
        "davetler",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("tenant_id", sa.Integer(), sa.ForeignKey("tenants.id"), nullable=False),
        sa.Column("tip", sa.String(20), nullable=False),
        sa.Column("email", sa.String(255), nullable=False),
        sa.Column("ad_soyad", sa.String(255), nullable=False),
        sa.Column("kullanici_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=True),
        sa.Column("iki_adim_sifirla", sa.Boolean(), nullable=False, server_default="false"),
        sa.Column("token_ozeti", sa.String(64), nullable=False, unique=True),
        sa.Column("son_gecerlilik", sa.DateTime(timezone=True), nullable=False),
        sa.Column("kullanildi_tarihi", sa.DateTime(timezone=True), nullable=True),
        sa.Column("iptal_edildi", sa.Boolean(), nullable=False, server_default="false"),
        sa.Column("olusturan_user_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("olusturulma_tarihi", sa.DateTime(timezone=True), server_default=sa.func.now()),
    )
    op.create_index("ix_davetler_tenant_id", "davetler", ["tenant_id"])

    op.create_table(
        "platform_islemleri",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("tenant_id", sa.Integer(), sa.ForeignKey("tenants.id"), nullable=True),
        sa.Column("islem", sa.String(60), nullable=False),
        sa.Column("detay", sa.JSON(), nullable=False),
        sa.Column("ip", sa.String(64), nullable=True),
        sa.Column("tarih", sa.DateTime(timezone=True), server_default=sa.func.now()),
    )
    op.create_index("ix_platform_islemleri_tarih", "platform_islemleri", ["tarih"])


def downgrade() -> None:
    op.drop_index("ix_platform_islemleri_tarih", table_name="platform_islemleri")
    op.drop_table("platform_islemleri")
    op.drop_index("ix_davetler_tenant_id", table_name="davetler")
    op.drop_table("davetler")
    op.drop_column("users", "platform_yoneticisi")
    for kolon in (
        "askiya_neden",
        "askiya_alinma_tarihi",
        "maks_kullanici",
        "aylik_ucret",
        "lisans_bitis",
        "sozlesme_tarihi",
        "moduller",
        "notlar",
        "iletisim_email",
        "iletisim_telefon",
        "iletisim_adi",
        "tip",
    ):
        op.drop_column("tenants", kolon)
