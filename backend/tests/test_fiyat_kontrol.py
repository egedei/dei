"""4 Ekim 2026 (Ege, "tavan fiyat / %30 taban fiyat" istegi - derin arastirma
sonrasi karar, bkz. app/fiyat_kontrol.py modul docstring'i): saf mantik
testleri - gercek bir Hat/DB satirina ihtiyac duymadan, basit bir obje
(SimpleNamespace) ile tavan_fiyat_kontrol_et()'in kendisini test eder.
Router seviyesindeki entegrasyon testleri test_bilet.py / test_rezervasyon.py
/ test_operasyon.py icinde (gercek Hat/Sefer/Bilet akisiyla)."""

from types import SimpleNamespace

import pytest
from fastapi import HTTPException

from app.fiyat_kontrol import tavan_fiyat_kontrol_et


def _hat(tavan_fiyat):
    return SimpleNamespace(ad="Test Hattı", tavan_fiyat=tavan_fiyat)


def test_tavan_fiyat_bos_ise_kisitlama_yok():
    # Ozellik opt-in: Ege bu hat icin tavan fiyat girmemis, hicbir fiyat
    # (0'a yakin bile olsa) reddedilmemeli.
    tavan_fiyat_kontrol_et(_hat(None), 1)


def test_tavan_fiyatin_tam_yuzde_30_altindaki_fiyat_kabul_edilir():
    # tavan=100 -> taban=70.00, tam 70.00 KABUL edilmeli (sinirin KENDISI
    # gecerli, "alti" degil).
    tavan_fiyat_kontrol_et(_hat(100), 70)


def test_tavan_fiyatin_yuzde_30_altina_inen_fiyat_reddedilir():
    with pytest.raises(HTTPException) as hata:
        tavan_fiyat_kontrol_et(_hat(100), 69.99)
    assert hata.value.status_code == 400
    assert "tavan fiyat" in hata.value.detail.lower()


def test_tavan_fiyatin_ustundeki_fiyat_her_zaman_kabul_edilir():
    tavan_fiyat_kontrol_et(_hat(100), 100)
    tavan_fiyat_kontrol_et(_hat(100), 150)
