"""Kullanici 2FA (6 Ekim 2026, altyapi/guvenlik turu): users tablosuna TOTP alanlari +
kurtarma_kodlari tablosu. Mevcut kullanicilarda 2FA KAPALI baslar (iki_adim_aktif=false),
giris akisi onlar icin degismez.

Revision ID: 0051
Revises: 0050
Create Date: 2026-10-06
"""

import sqlalchemy as sa
from alembic import op

revision = "0051"
down_revision = "0050"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("users", sa.Column("iki_adim_gizli", sa.Text(), nullable=True))
    op.add_column(
        "users",
        sa.Column("iki_adim_aktif", sa.Boolean(), nullable=False, server_default="false"),
    )
    op.add_column("users", sa.Column("iki_adim_son_adim", sa.BigInteger(), nullable=True))
    op.create_table(
        "kurtarma_kodlari",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column(
            "user_id",
            sa.Integer(),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("kod_ozeti", sa.String(64), nullable=False),
        sa.Column("kullanildi_tarihi", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "olusturulma_tarihi",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
        ),
    )
    op.create_index("ix_kurtarma_kodlari_user_id", "kurtarma_kodlari", ["user_id"])


def downgrade() -> None:
    op.drop_index("ix_kurtarma_kodlari_user_id", table_name="kurtarma_kodlari")
    op.drop_table("kurtarma_kodlari")
    op.drop_column("users", "iki_adim_son_adim")
    op.drop_column("users", "iki_adim_aktif")
    op.drop_column("users", "iki_adim_gizli")
