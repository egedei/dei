"""users.token_surumu (6 Ekim 2026, altyapi/guvenlik turu): JWT'ler stateless oldugu icin
sifre degisince calinmis/eski token 8 saat daha gecerli kaliyordu. Her token artik
uretildigi andaki surumu ("sv") tasiyor; sifre degisince bu sayi artar ve eski tokenlar
get_current_user'da aninda reddedilir. Mevcut kullanicilar 0'da baslar, "sv" claim'i
olmayan eski tokenlar da 0 sayilir (geriye uyumlu).

Revision ID: 0049
Revises: 0048
Create Date: 2026-10-06
"""

import sqlalchemy as sa
from alembic import op

revision = "0049"
down_revision = "0048"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "users",
        sa.Column("token_surumu", sa.Integer(), nullable=False, server_default="0"),
    )


def downgrade() -> None:
    op.drop_column("users", "token_surumu")
