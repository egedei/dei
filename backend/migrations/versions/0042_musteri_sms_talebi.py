"""musteri_sms_talepleri tablosu (Ege, "Musteri modulu" istegi, madde 3 -
"SMS Gonder" butonu icin: gercek bir SMS saglayicisi yok, bu yuzden bu tablo
sadece yoneticinin talebini kaydediyor - bkz. app/models/musteri_sms_talebi.py
docstring'i).

Revision ID: 0042
Revises: 0041
Create Date: 2026-09-28
"""

import sqlalchemy as sa
from alembic import op

revision = "0042"
down_revision = "0041"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "musteri_sms_talepleri",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("tenant_id", sa.Integer(), sa.ForeignKey("tenants.id"), nullable=False),
        sa.Column("tc_kimlik_no", sa.String(11), nullable=False),
        sa.Column("yolcu_ad_soyad", sa.String(255), nullable=True),
        sa.Column(
            "talep_eden_kullanici_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=False
        ),
        sa.Column("olusturulma_tarihi", sa.DateTime(timezone=True), server_default=sa.func.now()),
    )
    op.create_index("ix_musteri_sms_talepleri_tenant_id", "musteri_sms_talepleri", ["tenant_id"])
    op.create_index(
        "ix_musteri_sms_talepleri_tc_kimlik_no", "musteri_sms_talepleri", ["tc_kimlik_no"]
    )


def downgrade() -> None:
    op.drop_index("ix_musteri_sms_talepleri_tc_kimlik_no", table_name="musteri_sms_talepleri")
    op.drop_index("ix_musteri_sms_talepleri_tenant_id", table_name="musteri_sms_talepleri")
    op.drop_table("musteri_sms_talepleri")
