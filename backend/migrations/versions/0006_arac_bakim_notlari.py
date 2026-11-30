"""add bakim_notlari to araclar (Faz 2 - Hafta 12: filo yonetimi)

Revision ID: 0006
Revises: 0005
Create Date: 2026-09-13
"""

import sqlalchemy as sa
from alembic import op

revision = "0006"
down_revision = "0005"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("araclar", sa.Column("bakim_notlari", sa.Text(), nullable=True))


def downgrade() -> None:
    op.drop_column("araclar", "bakim_notlari")
