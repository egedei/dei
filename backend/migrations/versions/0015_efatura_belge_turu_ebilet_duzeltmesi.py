"""e-Bilet duzeltmesi: belge_turu varsayilani 'e-arsiv-fatura' degil 'e-bilet' olmali (Faz 3)

Revision ID: 0015
Revises: 0014
Create Date: 2026-09-15
"""

from alembic import op

revision = "0015"
down_revision = "0014"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # 15 Eylul 2026 duzeltmesi: migration 0013'teki gerekce YANLISTI. "Otobus
    # yolcularinin neredeyse tamami bireysel oldugu icin e-Fatura degil
    # e-Arsiv Fatura dogru olur" mantigi GENEL perakende isletmeler icin
    # gecerli olsa da BU is icin (Pilotfirma, D1 yetki belgeli sehirlerarasi
    # yolcu tasimaciligi) gecerli degil: GIB, D1 yetki belgeli firmalarin
    # 1 Ocak 2021'den beri yolcu bilet satislarinda "e-Bilet" kullanmasini
    # ZORUNLU kilmis - e-Bilet, e-Arsiv Fatura'dan AYRI, kendine ozgu bir
    # e-belge turu (e-Fatura/e-Arsiv Fatura degil).
    #
    # Kaynaklar (WebSearch + WebFetch ile dogrulandi, 15 Eylul 2026):
    #   - https://www.muhasebenews.com/e-bilet-uygulamasi/
    #   - https://www.innova.com.tr/blog/elektronik-bilet-e-bilet-nedir
    #
    # NOT: bu migration SADECE dogru belge turu SINIFLANDIRMASINI duzeltiyor.
    # Gercek istek/yanit formati (JSON mu UBL-TR XML mi, hangi alanlar
    # zorunlu) hala HANGI entegratoru sectigimize bagli - bkz.
    # app/efatura_client.py'nin STUB docstring'i. Simdiye kadar hicbir gercek
    # entegrator secilmedigi icin faturalar tablosunda henuz "basarili"
    # durumunda satir yok - bu yuzden bu duzeltme guvenle veri de gunceller.
    op.alter_column("faturalar", "belge_turu", server_default="e-bilet")
    op.execute("UPDATE faturalar SET belge_turu = 'e-bilet' WHERE belge_turu = 'e-arsiv-fatura'")


def downgrade() -> None:
    op.execute("UPDATE faturalar SET belge_turu = 'e-arsiv-fatura' WHERE belge_turu = 'e-bilet'")
    op.alter_column("faturalar", "belge_turu", server_default="e-arsiv-fatura")
