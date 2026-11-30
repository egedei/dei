"""Bilet iptal takibi: sefer iptali yuzunden iptal olan yolcularla iletisim takibi

Revision ID: 0017
Revises: 0016
Create Date: 2026-09-15
"""

import sqlalchemy as sa
from alembic import op

revision = "0017"
down_revision = "0016"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Faz 3, Hafta 21: Ege'nin gercek is ihtiyaci - bir sefer TAMAMEN iptal
    # edilince (bkz. migration 0016) o seferdeki yolcularin (baska bir online
    # platformdan alinmis olsa bile, biletteki iletisim bilgisiyle) aranip ya
    # iade ya da baska sefere yonlendirme yapilmasi gerekiyor. Bu SADECE sefer
    # iptali yuzunden iptal olan biletler icin anlamli - yolcunun KENDI istegiyle
    # (tek tek POST .../bilet-iptal) iptal ettirdigi biletlerde yolcu zaten
    # durumu biliyor, takibe gerek yok - bu yuzden iptal_takip_durumu cogu
    # bilette NULL kalacak (bkz. app/routers/bilet.py::_bileti_iptal_et).
    op.add_column("biletler", sa.Column("iptal_takip_durumu", sa.String(length=20), nullable=True))
    op.add_column("biletler", sa.Column("iptal_takip_aciklamasi", sa.Text(), nullable=True))
    op.add_column(
        "biletler",
        sa.Column("iptal_takip_guncelleme_tarihi", sa.DateTime(timezone=True), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("biletler", "iptal_takip_guncelleme_tarihi")
    op.drop_column("biletler", "iptal_takip_aciklamasi")
    op.drop_column("biletler", "iptal_takip_durumu")
