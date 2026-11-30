"""hatlar.tavan_fiyat (Ege, derin arastirma sonrasi karar - "tavan fiyat /
%30 taban fiyat" istegi): arastirma, Ege'nin duydugu "bakanligin guncellenen
tavan fiyati + en dusuk %30 asagi satis" kuralinin GUNCEL/GECERLI bir devlet
kaynagi OLMADIGINI gosterdi (2021 COVID doneminde 3 ay gecerli, suresi
dolmus bir Teblig'e dayaniyormus, UETDS'nin kendi API'sinde de hicbir fiyat
alani yok). Ege'ye bu bildirildikten sonra Ege'nin tercihi: ayni UX'i (tavan
fiyat + %30 taban engeli) TAMAMEN kendi ic is kurali olarak, bakanlik
kaynagi OLMADAN kurmak - Hat basina Ege'nin ELLE girdigi bir tavan_fiyat,
%30 taban kontrolu app/fiyat_kontrol.py::tavan_fiyat_kontrol_et()'te.

Nullable + opt-in: tavan_fiyat girilmemis (None) hatlarda hicbir kisitlama
uygulanmaz - ozellik sadece Ege'nin acikca tavan fiyat girdigi hatlarda
devreye giriyor.

Revision ID: 0047
Revises: 0046
Create Date: 2026-10-04
"""

import sqlalchemy as sa
from alembic import op

revision = "0047"
down_revision = "0046"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "hatlar", sa.Column("tavan_fiyat", sa.Numeric(precision=10, scale=2), nullable=True)
    )


def downgrade() -> None:
    op.drop_column("hatlar", "tavan_fiyat")
