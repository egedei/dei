"""e-Fatura altyapisi: tenant vergi bilgileri + faturalar tablosu (Faz 3 - Hafta 19)

Revision ID: 0013
Revises: 0012
Create Date: 2026-09-15
"""

import sqlalchemy as sa
from alembic import op

revision = "0013"
down_revision = "0012"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # e-Fatura/e-Arsiv kesebilmek icin tenant'in kendi ticari vergi bilgileri
    # gerekiyor (satici bilgisi olarak fatura uzerinde yer alir). Nullable -
    # Ege doldurana/seed edilene kadar bos kalabilir, o yuzden fatura kesme
    # denemesi bu alanlar boşken app/efatura_bildirim.py icinde acik bir
    # hatayla (durum="hata") kayit altina alinir, sessizce atlanmaz.
    op.add_column("tenants", sa.Column("vergi_no", sa.String(length=20), nullable=True))
    op.add_column("tenants", sa.Column("vergi_dairesi", sa.String(length=100), nullable=True))
    op.add_column("tenants", sa.Column("adres", sa.Text(), nullable=True))

    # 15 Eylul 2026, Hafta 19 - Ege'nin AskUserQuestion ile secimiyle: hangi
    # entegrator (NES/Uyumsoft/Sovos-Foriba) secilirse secilsin AYNI KALACAK
    # kisimlari simdiden kuruyoruz (bkz. app/efatura_client.py'deki STUB -
    # gercek API dokumantasyonu olmadan format tahmin edilmiyor, U-ETDS'deki
    # seferEkle/seferEkleYerKodlu dersinden hareketle). Bu tablo, U-ETDS'nin
    # uetds_bildirimler tablosuyla BIREBIR ayni append-log tasarimini izliyor.
    op.create_table(
        "faturalar",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column(
            "tenant_id", sa.Integer(), sa.ForeignKey("tenants.id"), nullable=False, index=True
        ),
        sa.Column(
            "bilet_id", sa.Integer(), sa.ForeignKey("biletler.id"), nullable=False, index=True
        ),
        # belge_turu varsayilani "e-arsiv-fatura": Turkiye'de e-Fatura SADECE
        # iki VKN'li e-Fatura mukellefi arasinda kesilebilir - otobus
        # yolcularinin neredeyse tamami bireysel musteri (Bilet modelinde
        # alici VKN alani da yok), bu yuzden hukuken dogru varsayim budur.
        # Bilinen sinirlama: kurumsal/acente satislar icin ileride Bilet'e
        # bir VKN alani eklenirse "e-fatura" da secilebilir hale gelecek.
        # DUZELTME (bkz. migration 0015, 15 Eylul 2026): asagidaki gerekce
        # YANLIS cikti - varsayilan artik "e-bilet". Tarihi kayit olarak
        # birakiliyor, migration'lar geriye donuk degistirilmiyor.
        sa.Column(
            "belge_turu", sa.String(length=30), nullable=False, server_default="e-arsiv-fatura"
        ),
        sa.Column("ubl_uuid", sa.String(length=36), nullable=False),
        sa.Column("fatura_no", sa.String(length=50), nullable=True),
        sa.Column("durum", sa.String(length=20), nullable=False),
        sa.Column("hata_mesaji", sa.Text(), nullable=True),
        # Gercek entegrator secilip XML uretimi bizim tarafimizda gerekirse
        # diye ayrilmis bos alan - simdilik hep NULL (bkz. efatura_client.py
        # docstring'i: coğu entegrator XML'i kendi tarafinda uretiyor olabilir).
        sa.Column("ubl_xml", sa.Text(), nullable=True),
        sa.Column("olusturulma_tarihi", sa.DateTime(timezone=True), server_default=sa.func.now()),
    )


def downgrade() -> None:
    op.drop_table("faturalar")
    op.drop_column("tenants", "adres")
    op.drop_column("tenants", "vergi_dairesi")
    op.drop_column("tenants", "vergi_no")
