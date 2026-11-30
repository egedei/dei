"""U-ETDS icin gerekli alanlar + bildirim takip tablosu (Faz 3 - Hafta 18)

Revision ID: 0010
Revises: 0009
Create Date: 2026-09-14
"""

import sqlalchemy as sa
from alembic import op

revision = "0010"
down_revision = "0009"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Hat: U-ETDS'nin kendi guzergah kodu (obus sisteminde zaten kayitli, ornek: 51673).
    # Nullable - Ege her hat icin tek tek doldurmasi gerekiyor (PATCH /hatlar/{id}).
    op.add_column("hatlar", sa.Column("unet_guzergah_kodu", sa.String(length=20), nullable=True))
    # U-ETDS seferEkle'nin zorunlu "seyahatSuresi" alani icin - obus sisteminde
    # her hat icin zaten tanimli olan tahmini yolculuk suresi (saat cinsinden,
    # ondalikli - orn. 5.5 = 5 saat 30 dakika). Nullable - Ege PATCH /hatlar/{id}
    # ile dolduracak, doluymus olmadan bu hatta otomatik sefer bildirimi atlanir.
    op.add_column("hatlar", sa.Column("tahmini_sure_saat", sa.Numeric(4, 2), nullable=True))

    # Personel: U-ETDS personelEkle cagrisi icin zorunlu kimlik bilgileri. Mevcut
    # kayitlar icin nullable birakiyoruz (geriye donuk uyumluluk) ama yeni personel
    # eklenirken uygulama (Pydantic semasi) artik bunlari zorunlu tutuyor.
    op.add_column("personeller", sa.Column("tc_kimlik_no", sa.String(length=11), nullable=True))
    op.add_column("personeller", sa.Column("cinsiyet", sa.String(length=1), nullable=True))
    op.add_column(
        "personeller",
        sa.Column("uyruk_ulke", sa.String(length=10), nullable=False, server_default="TC"),
    )

    # Bilet: ayni sekilde - yolcu_tc_kimlik_no zaten vardi (Hafta 10'dan beri,
    # opsiyoneldi), cinsiyet yeni. Ikisi de DB'de nullable kaliyor (eski biletler
    # icin) ama yeni satislarda uygulama zorunlu tutuyor.
    op.add_column("biletler", sa.Column("cinsiyet", sa.String(length=1), nullable=True))
    op.add_column(
        "biletler",
        sa.Column("uyruk_ulke", sa.String(length=10), nullable=False, server_default="TC"),
    )

    # Sefer: basariyla U-ETDS'ye bildirilince bakanligin verdigi referans numarasi
    # burada saklanir - personelEkle/yolcuBiletEkle cagrilari bu referansi kullanmak
    # zorunda, bu yuzden her sefer icin en fazla bir kez uretilip burada tutuluyor.
    op.add_column(
        "seferler", sa.Column("uetds_sefer_referans_no", sa.String(length=50), nullable=True)
    )

    # Yeni tablo: her U-ETDS bildirim DENEMESININ (sefer/personel/bilet) sonucunu
    # (basarili/hata + bakanligin mesaji) kalici olarak kaydeder - hem denetim izi
    # hem de basarisiz bildirimleri sonradan gorup tekrar deneyebilmek icin.
    op.create_table(
        "uetds_bildirimler",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("tenant_id", sa.Integer(), sa.ForeignKey("tenants.id"), nullable=False),
        sa.Column("tur", sa.String(length=20), nullable=False),  # "sefer" | "personel" | "bilet"
        sa.Column("sefer_id", sa.Integer(), sa.ForeignKey("seferler.id"), nullable=False),
        sa.Column("personel_id", sa.Integer(), sa.ForeignKey("personeller.id"), nullable=True),
        sa.Column("bilet_id", sa.Integer(), sa.ForeignKey("biletler.id"), nullable=True),
        sa.Column("durum", sa.String(length=20), nullable=False),  # "basarili" | "hata"
        sa.Column("uetds_referans_no", sa.String(length=50), nullable=True),
        sa.Column("hata_mesaji", sa.Text(), nullable=True),
        sa.Column(
            "olusturulma_tarihi",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
    )
    op.create_index("ix_uetds_bildirimler_tenant_id", "uetds_bildirimler", ["tenant_id"])
    op.create_index("ix_uetds_bildirimler_sefer_id", "uetds_bildirimler", ["sefer_id"])


def downgrade() -> None:
    op.drop_index("ix_uetds_bildirimler_sefer_id", table_name="uetds_bildirimler")
    op.drop_index("ix_uetds_bildirimler_tenant_id", table_name="uetds_bildirimler")
    op.drop_table("uetds_bildirimler")
    op.drop_column("seferler", "uetds_sefer_referans_no")
    op.drop_column("hatlar", "tahmini_sure_saat")
    op.drop_column("biletler", "uyruk_ulke")
    op.drop_column("biletler", "cinsiyet")
    op.drop_column("personeller", "uyruk_ulke")
    op.drop_column("personeller", "cinsiyet")
    op.drop_column("personeller", "tc_kimlik_no")
    op.drop_column("hatlar", "unet_guzergah_kodu")
