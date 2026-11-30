"""create koltuklar table (Faz 1 - Hafta 8: koltuk haritasi veri modeli)

Revision ID: 0004
Revises: 0003
Create Date: 2026-09-12
"""

import sqlalchemy as sa
from alembic import op

revision = "0004"
down_revision = "0003"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "koltuklar",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column(
            "arac_id",
            sa.Integer(),
            sa.ForeignKey("araclar.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("koltuk_no", sa.Integer(), nullable=False),
        sa.Column("sira", sa.Integer(), nullable=False),
        sa.Column("blok", sa.String(length=5), nullable=False),
        sa.Column("blok_pozisyon", sa.Integer(), nullable=False),
        sa.UniqueConstraint("arac_id", "koltuk_no", name="uq_koltuk_arac_no"),
    )
    op.create_index("ix_koltuklar_arac_id", "koltuklar", ["arac_id"])


def downgrade() -> None:
    op.drop_index("ix_koltuklar_arac_id", table_name="koltuklar")
    op.drop_table("koltuklar")
