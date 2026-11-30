"""araclar tablosuna durum/model/mulkiyet/km/son_bakim_tarihi/donanimlar ve
murettebat atama alanlari eklendi (Ege, "Filo (Otobusler/Personeller/Arac
Takip) Mimari Entegrasyonu" istegi, madde 1+3+4 - AskUserQuestion'da "Gercek
Arac modeline tasi" secildi: onceki turun mock `otobusler` state'i, bir sonraki
gercek CRUD ile birlikte artik BU tabloya, gercek sutunlara tasiniyor - bkz.
app/models/operasyon.py::Arac).

Revision ID: 0038
Revises: 0037
Create Date: 2026-09-27
"""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0038"
down_revision = "0037"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "araclar", sa.Column("durum", sa.String(length=20), nullable=False, server_default="aktif")
    )
    op.add_column("araclar", sa.Column("model", sa.String(length=100), nullable=True))
    op.add_column("araclar", sa.Column("mulkiyet", sa.String(length=30), nullable=True))
    op.add_column("araclar", sa.Column("km", sa.Integer(), nullable=False, server_default="0"))
    op.add_column("araclar", sa.Column("son_bakim_tarihi", sa.Date(), nullable=True))
    op.add_column("araclar", sa.Column("donanimlar", postgresql.ARRAY(sa.String()), nullable=True))
    op.add_column("araclar", sa.Column("kaptan_id", sa.Integer(), nullable=True))
    op.add_column("araclar", sa.Column("ikinci_sofor_id", sa.Integer(), nullable=True))
    op.add_column("araclar", sa.Column("host_muavin_id", sa.Integer(), nullable=True))
    op.add_column(
        "araclar",
        sa.Column("kaptan_seferde_kullan", sa.Boolean(), nullable=False, server_default=sa.false()),
    )
    op.add_column(
        "araclar",
        sa.Column(
            "ikinci_sofor_seferde_kullan", sa.Boolean(), nullable=False, server_default=sa.false()
        ),
    )
    op.add_column(
        "araclar",
        sa.Column(
            "host_muavin_seferde_kullan", sa.Boolean(), nullable=False, server_default=sa.false()
        ),
    )
    op.create_foreign_key(
        "fk_araclar_kaptan_id_personeller", "araclar", "personeller", ["kaptan_id"], ["id"]
    )
    op.create_foreign_key(
        "fk_araclar_ikinci_sofor_id_personeller",
        "araclar",
        "personeller",
        ["ikinci_sofor_id"],
        ["id"],
    )
    op.create_foreign_key(
        "fk_araclar_host_muavin_id_personeller",
        "araclar",
        "personeller",
        ["host_muavin_id"],
        ["id"],
    )


def downgrade() -> None:
    op.drop_constraint("fk_araclar_host_muavin_id_personeller", "araclar", type_="foreignkey")
    op.drop_constraint("fk_araclar_ikinci_sofor_id_personeller", "araclar", type_="foreignkey")
    op.drop_constraint("fk_araclar_kaptan_id_personeller", "araclar", type_="foreignkey")
    op.drop_column("araclar", "host_muavin_seferde_kullan")
    op.drop_column("araclar", "ikinci_sofor_seferde_kullan")
    op.drop_column("araclar", "kaptan_seferde_kullan")
    op.drop_column("araclar", "host_muavin_id")
    op.drop_column("araclar", "ikinci_sofor_id")
    op.drop_column("araclar", "kaptan_id")
    op.drop_column("araclar", "donanimlar")
    op.drop_column("araclar", "son_bakim_tarihi")
    op.drop_column("araclar", "km")
    op.drop_column("araclar", "mulkiyet")
    op.drop_column("araclar", "model")
    op.drop_column("araclar", "durum")
