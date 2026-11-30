"""6 Ekim 2026: JWT artik tarayicida localStorage yerine httpOnly cerezde tutuluyor.

Not: paylasilan test client'i cerez DEPOLAMIYOR (bkz. conftest.py), bu yuzden cerezi
yanittan okuyup sonraki isteklere 'Cookie' basligi olarak biz ekliyoruz - tarayicinin
yaptigi seyi elle taklit ediyoruz."""

import json
import uuid

import pytest
from starlette.websockets import WebSocketDisconnect

from app.config import CSRF_BASLIGI, CSRF_DEGERI, OTURUM_CEREZI

from .test_canli_yayin import _yeni_sefer_olustur

EMAIL = "gise@esturizm.test"


def _giris(client):
    yanit = client.post("/auth/login", data={"username": EMAIL, "password": "test1234"})
    assert yanit.status_code == 200, yanit.text
    return yanit


def _cerez_degeri(yanit) -> str:
    for baslik in yanit.headers.get_list("set-cookie"):
        if baslik.startswith(f"{OTURUM_CEREZI}="):
            return baslik.split(";", 1)[0].split("=", 1)[1]
    raise AssertionError("Oturum cerezi set edilmedi")


def _cerez_basligi(yanit) -> dict:
    return {"Cookie": f"{OTURUM_CEREZI}={_cerez_degeri(yanit)}"}


def test_giris_httponly_cerez_set_eder(client):
    yanit = _giris(client)
    cerez = next(
        b for b in yanit.headers.get_list("set-cookie") if b.startswith(f"{OTURUM_CEREZI}=")
    )
    kucuk = cerez.lower()
    assert "httponly" in kucuk
    assert "samesite=lax" in kucuk
    assert "path=/" in kucuk
    assert "max-age=" in kucuk


def test_cerezle_get_istegi_calisir(client):
    basliklar = _cerez_basligi(_giris(client))
    yanit = client.get("/auth/me", headers=basliklar)
    assert yanit.status_code == 200, yanit.text
    assert yanit.json()["email"] == EMAIL


def test_cerezle_post_csrf_basligi_olmadan_reddedilir(client):
    basliklar = _cerez_basligi(_giris(client))
    yanit = client.post(
        "/auth/sifre-degistir",
        json={"mevcut_sifre": "yanlis-sifre", "yeni_sifre": "Yeni-Sifre-123"},
        headers=basliklar,
    )
    assert yanit.status_code == 403


def test_cerezle_post_csrf_basligiyla_gecer(client):
    basliklar = _cerez_basligi(_giris(client))
    basliklar[CSRF_BASLIGI] = CSRF_DEGERI
    yanit = client.post(
        "/auth/sifre-degistir",
        json={"mevcut_sifre": "yanlis-sifre", "yeni_sifre": "Yeni-Sifre-123"},
        headers=basliklar,
    )
    # CSRF'i gecti; mevcut sifre yanlis oldugu icin is mantigi 400 doner (sifre degismez)
    assert yanit.status_code == 400


def test_bearer_ile_post_csrf_basligi_gerektirmez(client):
    token = _giris(client).json()["access_token"]
    yanit = client.post(
        "/auth/sifre-degistir",
        json={"mevcut_sifre": "yanlis-sifre", "yeni_sifre": "Yeni-Sifre-123"},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert yanit.status_code == 400


def test_token_yoksa_401(client):
    assert client.get("/auth/me").status_code == 401


def test_cikis_cerezi_siler(client):
    yanit = client.post("/auth/cikis")
    assert yanit.status_code == 204
    cerez = next(
        b for b in yanit.headers.get_list("set-cookie") if b.startswith(f"{OTURUM_CEREZI}=")
    )
    assert "max-age=0" in cerez.lower() or "expires=" in cerez.lower()


def test_websocket_cerezle_ve_izinli_origin_ile_baglanir(client):
    giris = _giris(client)
    sefer_id, _ = _yeni_sefer_olustur(client)
    basliklar = {**_cerez_basligi(giris), "Origin": "http://localhost:5173"}
    with client.websocket_connect(f"/ws/seferler/{sefer_id}/koltuklar", headers=basliklar) as ws:
        mesaj = json.loads(ws.receive_text())
        assert mesaj  # "baglandi" onayi geldi, ilk mesajda token gondermeye gerek kalmadi


def test_websocket_cerezle_ama_yabanci_origin_reddedilir(client):
    giris = _giris(client)
    sefer_id, _ = _yeni_sefer_olustur(client)
    basliklar = {**_cerez_basligi(giris), "Origin": "https://kotu-site.example"}
    with client.websocket_connect(f"/ws/seferler/{sefer_id}/koltuklar", headers=basliklar) as ws:
        with pytest.raises(WebSocketDisconnect) as hata:
            ws.receive_text()
        assert hata.value.code == 4403


def test_cerezle_yapilan_islem_denetim_kaydina_dusuyor(client):
    """Islem kaydi middleware'i kimligi cerezden de cozebilmeli (yoksa tarayici islemleri
    denetim kaydinda hic gorunmez)."""
    giris = client.post(
        "/auth/login", data={"username": "sahip@esturizm.test", "password": "test1234"}
    )
    basliklar = {**_cerez_basligi(giris), CSRF_BASLIGI: CSRF_DEGERI}
    ad = f"Cerez Denetim Sube {uuid.uuid4().hex[:8]}"
    yeni = client.post("/subeler", json={"ad": ad}, headers=basliklar)
    assert yeni.status_code == 201, yeni.text

    ben = client.get("/auth/me", headers=basliklar).json()
    kayitlar = client.get("/islem-kayitlari?limit=50", headers=basliklar).json()
    assert any(
        k["yol"] == "/subeler" and k["yontem"] == "POST" and k["user_id"] == ben["id"]
        for k in kayitlar
    )
