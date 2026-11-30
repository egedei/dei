"""rezervasyonlar.yolcu_tc_kimlik_no + rezervasyonlar.cinsiyet (Ege, "TC ve
cinsiyet rezervasyon asamasinda istenmeli, satisa donustururken tekrar
sorulmamali, sadece degistirilebilir sekilde ekranda cikmali" istegi):
Bilet.yolcu_tc_kimlik_no/cinsiyet ile ayni kalip - nullable (eski
rezervasyonlarla geriye donuk uyumluluk icin), RezervasyonOlustur semasi
artik zorunlu tutuyor.

4 Ekim 2026, ayni gun 2. duzeltme (Ege, "yabanciya bilet kesiliyorsa TC
Kimlik No alani pasaport no'yu da kabul etmeli" istegi): bu migration HENUZ
hic deploy edilmemisti (bir onceki turda olusturuldu), bu yuzden yolcu_tc_
kimlik_no'nun uzunlugu String(11) -> String(20) olarak BURADA DUZELTILDI
(ayri bir "hemen ertesinde genislet" migration'i eklemek yerine) - pasaport
numaralari (orn. Turk pasaportu "U12345678") 11 haneyi asabiliyor/harf
icerebiliyor. Bilet.yolcu_tc_kimlik_no icin AYNI genisleme, O sutun zaten
Hafta 1'den beri var oldugu (migration 0005) ve muhtemelen deploy edildigi
icin ayri bir migration'da (0046) yapildi.

Revision ID: 0045
Revises: 0044
Create Date: 2026-10-04
"""

import sqlalchemy as sa
from alembic import op

revision = "0045"
down_revision = "0044"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "rezervasyonlar", sa.Column("yolcu_tc_kimlik_no", sa.String(length=20), nullable=True)
    )
    op.add_column("rezervasyonlar", sa.Column("cinsiyet", sa.String(length=1), nullable=True))


def downgrade() -> None:
    op.drop_column("rezervasyonlar", "cinsiyet")
    op.drop_column("rezervasyonlar", "yolcu_tc_kimlik_no")
