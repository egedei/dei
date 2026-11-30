"""Bilet iptali: durum/iptal alanlari + kismi (partial) unique index (Faz 3 - Hafta 20)

Revision ID: 0014
Revises: 0013
Create Date: 2026-09-15
"""

import sqlalchemy as sa
from alembic import op

revision = "0014"
down_revision = "0013"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Bir bilet iptal edildiginde SATIRI SILMIYORUZ (denetim izi + U-ETDS iptal
    # bildirimi icin referans numarasi hala lazim) - onun yerine durum="iptal"
    # olarak isaretliyoruz. Ama eski UniqueConstraint(sefer_id, koltuk_no) artik
    # yanlis: iptal edilmis bir bilet varken AYNI koltuk icin YENI bir aktif
    # bilet kesilebilmeli (koltuk tekrar satisa aciliyor). Cozum: TAM constraint
    # yerine SADECE durum='aktif' olan satirlar icin gecerli KISMI (partial) bir
    # unique index - Postgres'in "WHERE" kosullu index ozelligi. Boylece ayni
    # (sefer_id, koltuk_no) icin en fazla BIR aktif bilet olabilir kuralı veritabani
    # seviyesinde korunmaya devam ediyor, sadece iptal edilenler bu kurala dahil
    # degil.
    op.add_column(
        "biletler",
        sa.Column("durum", sa.String(length=20), nullable=False, server_default="aktif"),
    )
    op.add_column("biletler", sa.Column("iptal_aciklamasi", sa.Text(), nullable=True))
    op.add_column("biletler", sa.Column("iptal_tarihi", sa.DateTime(timezone=True), nullable=True))

    op.drop_constraint("uq_bilet_sefer_koltuk", "biletler", type_="unique")
    op.create_index(
        "uq_bilet_sefer_koltuk_aktif",
        "biletler",
        ["sefer_id", "koltuk_no"],
        unique=True,
        postgresql_where=sa.text("durum = 'aktif'"),
    )


def downgrade() -> None:
    op.drop_index("uq_bilet_sefer_koltuk_aktif", table_name="biletler")
    op.create_unique_constraint("uq_bilet_sefer_koltuk", "biletler", ["sefer_id", "koltuk_no"])
    op.drop_column("biletler", "iptal_tarihi")
    op.drop_column("biletler", "iptal_aciklamasi")
    op.drop_column("biletler", "durum")
