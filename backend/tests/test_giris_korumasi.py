"""6 Ekim 2026: /auth/login brute-force korumasi (bkz. app/giris_korumasi.py).
Koruma varsayilan olarak gelistirme/testte KAPALI oldugu icin burada monkeypatch ile
acilir; her test benzersiz bir e-posta kullanir ve Redis anahtarlarini temizler."""

import uuid

import pytest

from app import giris_korumasi
from app.kilit import redis_client


@pytest.fixture
def koruma_acik(monkeypatch, client):
    monkeypatch.setattr(giris_korumasi, "aktif_mi", lambda: True)
    yield


def _hata(client, email, sifre="yanlis-sifre"):
    return client.post("/auth/login", data={"username": email, "password": sifre})


def _temizle(client, email):
    # TestClient'in event loop'unda calismasi icin portal kullanilir
    client.portal.call(redis_client.delete, f"giris_hata:e:{email.lower()}")
    client.portal.call(redis_client.delete, "giris_hata:ip:testclient")


def test_besinci_hatadan_sonra_hesap_kilitlenir(client, koruma_acik):
    email = f"kilit-test-{uuid.uuid4().hex[:10]}@esturizm.test"
    try:
        for _ in range(giris_korumasi.EPOSTA_LIMIT):
            assert _hata(client, email).status_code == 401
        kilitli = _hata(client, email)
        assert kilitli.status_code == 429, kilitli.text
        assert int(kilitli.headers["Retry-After"]) > 0
    finally:
        _temizle(client, email)


def test_kilitliyken_dogru_sifre_de_reddedilir(client, koruma_acik):
    email = f"kilit-test-{uuid.uuid4().hex[:10]}@esturizm.test"
    try:
        for _ in range(giris_korumasi.EPOSTA_LIMIT):
            _hata(client, email)
        # gise seed hesabinin dogru sifresi bile bu e-posta icin degil, ama asil nokta:
        # kilit kontrolu sifre kontrolunden ONCE yapiliyor -> 429, 401 degil
        assert _hata(client, email, sifre="test1234").status_code == 429
    finally:
        _temizle(client, email)


def test_basarili_giris_sayaci_sifirlar(client, koruma_acik):
    # seed hesapla: 4 hata + 1 basari -> sayac sifirlanir, sonraki hata kilit yapmaz
    email = "muhasebe@esturizm.test"
    try:
        for _ in range(giris_korumasi.EPOSTA_LIMIT - 1):
            assert _hata(client, email).status_code == 401
        assert _hata(client, email, sifre="test1234").status_code == 200
        assert _hata(client, email).status_code == 401  # kilit yok
    finally:
        _temizle(client, email)


def test_koruma_kapaliyken_sinirsiz_deneme_kilitlemez(client):
    email = f"kilit-test-{uuid.uuid4().hex[:10]}@esturizm.test"
    for _ in range(giris_korumasi.EPOSTA_LIMIT + 2):
        assert _hata(client, email).status_code == 401
