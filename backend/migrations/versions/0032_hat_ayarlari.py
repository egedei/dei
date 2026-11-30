"""add hat_kurallari, hat_kesintileri, tenant_kesinti_varsayilanlari,
hat_yetkili_subeler (Oasis sentezi: Sefer Detayi ekranindaki Kurallar/
Kesintiler/Sube sekmelerinin karsiligi - hat seviyesinde konfigurasyon
tablolari, henuz satis akisina baglanmiyor)

Revision ID: 0032
Revises: 0031
Create Date: 2026-09-17
"""

import sqlalchemy as sa
from alembic import op

revision = "0032"
down_revision = "0031"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "hat_kurallari",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column(
            "hat_id",
            sa.Integer(),
            sa.ForeignKey("hatlar.id"),
            nullable=False,
            unique=True,
            index=True,
        ),
        sa.Column(
            "internetten_satisa_acik", sa.Boolean(), nullable=False, server_default=sa.true()
        ),
        sa.Column(
            "ara_duraklara_satis_acik", sa.Boolean(), nullable=False, server_default=sa.true()
        ),
        sa.Column("indirim_uygulanabilir", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("rezervasyon_acik", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column(
            "e_bilet_otomatik_gonder", sa.Boolean(), nullable=False, server_default=sa.true()
        ),
        sa.Column("koltuk_secimi_zorunlu", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("tc_kimlik_zorunlu", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("bay_bayan_ayrimi_var", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column(
            "bilet_degisikligi_acik", sa.Boolean(), nullable=False, server_default=sa.false()
        ),
        sa.Column(
            "acik_bilet_sure_birimi", sa.String(length=10), nullable=False, server_default="gun"
        ),
        sa.Column("acik_bilet_sure_miktari", sa.Integer(), nullable=True),
        sa.Column("guncellenme_tarihi", sa.DateTime(timezone=True), server_default=sa.func.now()),
    )

    op.create_table(
        "hat_kesintileri",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column(
            "hat_id",
            sa.Integer(),
            sa.ForeignKey("hatlar.id"),
            nullable=False,
            unique=True,
            index=True,
        ),
        sa.Column("kendi_duragi_komisyon_yuzdesi", sa.Numeric(5, 2), nullable=True),
        sa.Column("kendi_duragi_komisyon_yuzdesi_firma_araci", sa.Numeric(5, 2), nullable=True),
        sa.Column("diger_duraklardan_komisyon_yuzdesi", sa.Numeric(5, 2), nullable=True),
        sa.Column("sigorta_primi_tutari", sa.Numeric(10, 2), nullable=True),
        sa.Column("iscilik_kesintisi_tutari", sa.Numeric(10, 2), nullable=True),
        sa.Column("guncellenme_tarihi", sa.DateTime(timezone=True), server_default=sa.func.now()),
    )

    op.create_table(
        "tenant_kesinti_varsayilanlari",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column(
            "tenant_id",
            sa.Integer(),
            sa.ForeignKey("tenants.id"),
            nullable=False,
            unique=True,
            index=True,
        ),
        sa.Column(
            "kendi_duragi_komisyon_yuzdesi", sa.Numeric(5, 2), nullable=False, server_default="0"
        ),
        sa.Column(
            "kendi_duragi_komisyon_yuzdesi_firma_araci",
            sa.Numeric(5, 2),
            nullable=False,
            server_default="0",
        ),
        sa.Column(
            "diger_duraklardan_komisyon_yuzdesi",
            sa.Numeric(5, 2),
            nullable=False,
            server_default="0",
        ),
        sa.Column("sigorta_primi_tutari", sa.Numeric(10, 2), nullable=False, server_default="0"),
        sa.Column(
            "iscilik_kesintisi_tutari", sa.Numeric(10, 2), nullable=False, server_default="0"
        ),
        sa.Column("guncellenme_tarihi", sa.DateTime(timezone=True), server_default=sa.func.now()),
    )

    op.create_table(
        "hat_yetkili_subeler",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("hat_id", sa.Integer(), sa.ForeignKey("hatlar.id"), nullable=False, index=True),
        sa.Column("sube_id", sa.Integer(), sa.ForeignKey("subeler.id"), nullable=False, index=True),
        sa.UniqueConstraint("hat_id", "sube_id", name="uq_hat_yetkili_sube"),
    )


def downgrade() -> None:
    op.drop_table("hat_yetkili_subeler")
    op.drop_table("tenant_kesinti_varsayilanlari")
    op.drop_table("hat_kesintileri")
    op.drop_table("hat_kurallari")
