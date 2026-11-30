"""yetki_gruplari.guncelleme_tarihi (Ege, Oasis "Yetki Gruplari" ekran
goruntusu referansiyla liste sayfasini yeniden tasarlama istegi): mevcut
olusturulma_tarihi hic degismiyordu, "Guncelleme" sutunu icin gercek, PATCH'te
otomatik tazelenen bir alan gerekiyordu (bkz. app/models/ayar.py / hat_ayarlari.py
/ kara_liste.py'deki ayni onupdate=func.now() deseni).

Revision ID: 0048
Revises: 0047
Create Date: 2026-10-04
"""

import sqlalchemy as sa
from alembic import op

revision = "0048"
down_revision = "0047"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "yetki_gruplari",
        sa.Column(
            "guncelleme_tarihi",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
    )


def downgrade() -> None:
    op.drop_column("yetki_gruplari", "guncelleme_tarihi")
