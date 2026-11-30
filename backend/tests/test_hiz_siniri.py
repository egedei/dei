"""7 Ekim 2026: genel API hiz siniri (bkz. app/hiz_siniri.py). Varsayilan olarak testte KAPALI;
burada monkeypatch ile acilir, her test benzersiz bir Redis oneki ve kucuk limitlerle calisir."""

import uuid

import pytest

from app import hiz_siniri
from app.kilit import redis_client


@pytest.fixture
def sinir_acik(monkeypatch, client):
    onek = f"hiz-test-{uuid.uuid4().hex[:10]}"
    monkeypatch.setattr(hiz_siniri, "aktif_mi", lambda: True)
    monkeypatch.setattr(hiz_siniri, "ANAHTAR_ONEKI", onek)
    monkeypatch.setattr(hiz_siniri, "GENEL_LIMIT", 3)
    monkeypatch.setattr(hiz_siniri, "AUTH_LIMIT", 2)
    yield
    for kova in ("genel", "auth"):
        client.portal.call(redis_client.delete, f"{onek}:{kova}:testclient")


def test_genel_limit_asilinca_429(client, sinir_acik):
    for _ in range(3):
        assert client.get("/auth/me").status_code == 401  # token yok ama sayildi, engellenmedi
    asildi = client.get("/auth/me")
    assert asildi.status_code == 429, asildi.text
    assert int(asildi.headers["Retry-After"]) > 0


def test_auth_kovasi_ayri_ve_daha_siki(client, sinir_acik):
    assert client.post("/auth/cikis").status_code == 204
    assert client.post("/auth/cikis").status_code == 204
    assert client.post("/auth/cikis").status_code == 429
    # genel kova etkilenmedi
    assert client.get("/auth/me").status_code == 401


def test_saglik_ucu_sayilmaz(client, sinir_acik):
    for _ in range(10):
        assert client.get("/saglik").status_code == 200


def test_sinir_kapaliyken_hic_engel_yok(client):
    # varsayilan test ortami: koruma kapali
    for _ in range(10):
        assert client.get("/auth/me").status_code == 401
