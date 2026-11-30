"""biletler.yolcu_tc_kimlik_no: String(11) -> String(20) (Ege, "yabanciya
bilet kesiliyorsa TC Kimlik No alani pasaport no'yu da kabul etmeli"
istegi): bu sutun Hafta 1'den beri var (migration 0005) - pasaport
numaralari (orn. Turk pasaportu "U12345678") 11 haneyi asabiliyor/harf
icerebiliyor, eski 11 karakterlik sinir yabanci yolcularin pasaport
numarasini tam girmesine engel oluyordu. Sadece uzunluk artiyor, mevcut
veri etkilenmiyor (guvenli/geriye donuk uyumlu bir ALTER).

Revision ID: 0046
Revises: 0045
Create Date: 2026-10-04
"""

import sqlalchemy as sa
from alembic import op

revision = "0046"
down_revision = "0045"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.alter_column(
        "biletler",
        "yolcu_tc_kimlik_no",
        existing_type=sa.String(length=11),
        type_=sa.String(length=20),
        existing_nullable=True,
    )


def downgrade() -> None:
    op.alter_column(
        "biletler",
        "yolcu_tc_kimlik_no",
        existing_type=sa.String(length=20),
        type_=sa.String(length=11),
        existing_nullable=True,
    )
