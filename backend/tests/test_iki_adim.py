"""6 Ekim 2026: kullanici 2FA (TOTP). Her test KENDI atilabilir kullanicisini olusturur -
seed'deki paylasilan test kullanicilarinda 2FA ASLA acilmaz (diger butun testler bozulurdu).
Zaman, iki_adim.simdi monkeypatch'iyle kontrol edilir (her taze kod icin 90 sn ilerler)."""

import base64
import time
import types

import pytest

from app import iki_adim

from .test_kullanici import _headers, _yeni_kullanici_olustur


@pytest.fixture
def taze_kod(monkeypatch):
    saat = types.SimpleNamespace(t=time.time())
    monkeypatch.setattr(iki_adim, "simdi", lambda: saat.t)

    def uret(gizli: str) -> str:
        saat.t += 90  # onceki kodlarin adimindan kesin ileride
        return iki_adim.kod_uret(gizli, saat.t)

    return uret


def _kullanici(client) -> tuple[str, dict]:
    sahip = _headers(client, "sahip@esturizm.test")
    yeni = _yeni_kullanici_olustur(client, sahip)
    return yeni["email"], _headers(client, yeni["email"])


def _giris_adim1(client, email: str):
    return client.post("/auth/login", data={"username": email, "password": "test1234"})


def _iki_adim_ac(client, taze_kod) -> tuple[str, str, list[str]]:
    """Yeni kullanici olusturur, 2FA'yi acar. (email, gizli, kurtarma_kodlari) doner."""
    email, basliklar = _kullanici(client)
    kurulum = client.post("/auth/2fa/kurulum", headers=basliklar)
    assert kurulum.status_code == 200, kurulum.text
    gizli = kurulum.json()["gizli"]
    etkin = client.post("/auth/2fa/etkinlestir", json={"kod": taze_kod(gizli)}, headers=basliklar)
    assert etkin.status_code == 200, etkin.text
    return email, gizli, etkin.json()["kurtarma_kodlari"]


def _tam_giris(client, email: str, kod: str) -> str:
    adim1 = _giris_adim1(client, email).json()
    yanit = client.post(
        "/auth/giris-ikinci-adim", json={"gecici_token": adim1["gecici_token"], "kod": kod}
    )
    assert yanit.status_code == 200, yanit.text
    return yanit.json()["access_token"]


def test_rfc6238_resmi_test_vektorleri():
    gizli = base64.b32encode(b"12345678901234567890").decode()
    beklenen = {59: "287082", 1111111109: "081804", 1111111111: "050471", 2000000000: "279037"}
    for zaman, kod in beklenen.items():
        assert iki_adim.kod_uret(gizli, zaman) == kod


def test_kod_dogrulama_tolerans_ve_tekrar_kullanim(monkeypatch):
    gizli = iki_adim.gizli_uret()
    monkeypatch.setattr(iki_adim, "simdi", lambda: 1_000_000.0)
    adim = iki_adim.adim_no(1_000_000.0)
    assert iki_adim.kod_dogrula(gizli, iki_adim.kod_uret(gizli, 1_000_000.0), None) == adim
    # bir adim onceki/sonraki kabul, iki adim sapma reddedilir
    assert iki_adim.kod_dogrula(gizli, iki_adim.kod_uret(gizli, 1_000_000.0 - 30), None) == adim - 1
    assert iki_adim.kod_dogrula(gizli, iki_adim.kod_uret(gizli, 1_000_000.0 - 90), None) is None
    # ayni adim ikinci kez kullanilamaz
    assert iki_adim.kod_dogrula(gizli, iki_adim.kod_uret(gizli, 1_000_000.0), adim) is None
    # bicim hatalari
    assert iki_adim.kod_dogrula(gizli, "12345", None) is None
    assert iki_adim.kod_dogrula(gizli, "abcdef", None) is None


def test_kurulum_yaniti_qr_ve_anahtar_iceriyor(client):
    _, basliklar = _kullanici(client)
    yanit = client.post("/auth/2fa/kurulum", headers=basliklar)
    assert yanit.status_code == 200, yanit.text
    veri = yanit.json()
    assert veri["otpauth_uri"].startswith("otpauth://totp/")
    assert veri["gizli"] in veri["otpauth_uri"]
    assert veri["qr_svg"].startswith("<svg")
    # Gizli anahtar veritabaninda sifreli saklanir (me yanitinda hic gorunmez)
    ben = client.get("/auth/me", headers=basliklar).json()
    assert ben["iki_adim_aktif"] is False
    assert "gizli" not in str(ben)


def test_yanlis_kodla_etkinlestirme_reddedilir_ve_kurulumsuz_olmaz(client):
    _, basliklar = _kullanici(client)
    yok = client.post("/auth/2fa/etkinlestir", json={"kod": "123456"}, headers=basliklar)
    assert yok.status_code == 400  # once kurulum gerekir
    client.post("/auth/2fa/kurulum", headers=basliklar)
    yanlis = client.post("/auth/2fa/etkinlestir", json={"kod": "000000"}, headers=basliklar)
    assert yanlis.status_code == 400
    assert client.get("/auth/me", headers=basliklar).json()["iki_adim_aktif"] is False


def test_etkinlestirme_kurtarma_kodlarini_verir_ve_eski_oturumlari_dusurur(client, taze_kod):
    email, basliklar = _kullanici(client)
    gizli = client.post("/auth/2fa/kurulum", headers=basliklar).json()["gizli"]
    etkin = client.post("/auth/2fa/etkinlestir", json={"kod": taze_kod(gizli)}, headers=basliklar)
    assert etkin.status_code == 200, etkin.text
    kodlar = etkin.json()["kurtarma_kodlari"]
    assert len(kodlar) == 10 and len(set(kodlar)) == 10
    # token_surumu artti: etkinlestirmeden onceki oturum artik gecersiz
    assert client.get("/auth/me", headers=basliklar).status_code == 401
    # 2FA zaten aciksa tekrar kurulum reddedilir
    token = _tam_giris(client, email, taze_kod(gizli))
    yeniden = client.post("/auth/2fa/kurulum", headers={"Authorization": f"Bearer {token}"})
    assert yeniden.status_code == 400


def test_giris_iki_adim_gerektirir_ve_gecici_token_oturum_degildir(client, taze_kod):
    email, gizli, _ = _iki_adim_ac(client, taze_kod)

    adim1 = _giris_adim1(client, email)
    assert adim1.status_code == 200, adim1.text
    veri = adim1.json()
    assert veri["iki_adim_gerekli"] is True
    assert "access_token" not in veri
    assert adim1.headers.get_list("set-cookie") == []  # oturum cerezi YOK

    # gecici token Bearer olarak oturum yerine gecmez
    sahte = client.get("/auth/me", headers={"Authorization": f"Bearer {veri['gecici_token']}"})
    assert sahte.status_code == 401

    # yanlis kod
    yanlis = client.post(
        "/auth/giris-ikinci-adim", json={"gecici_token": veri["gecici_token"], "kod": "000000"}
    )
    assert yanlis.status_code == 401

    # dogru kod: oturum acilir, cerez gelir
    kod = taze_kod(gizli)
    dogru = client.post(
        "/auth/giris-ikinci-adim", json={"gecici_token": veri["gecici_token"], "kod": kod}
    )
    assert dogru.status_code == 200, dogru.text
    assert any(b.startswith("oturum=") for b in dogru.headers.get_list("set-cookie"))
    ben = client.get(
        "/auth/me", headers={"Authorization": f"Bearer {dogru.json()['access_token']}"}
    ).json()
    assert ben["iki_adim_aktif"] is True
    assert ben["kurtarma_kodu_kalan"] == 10

    # ayni kod ikinci kez kullanilamaz (replay)
    tekrar_adim1 = _giris_adim1(client, email).json()
    tekrar = client.post(
        "/auth/giris-ikinci-adim", json={"gecici_token": tekrar_adim1["gecici_token"], "kod": kod}
    )
    assert tekrar.status_code == 401


def test_gecersiz_gecici_token_reddedilir(client):
    yanit = client.post("/auth/giris-ikinci-adim", json={"gecici_token": "sahte", "kod": "123456"})
    assert yanit.status_code == 401
    # normal oturum tokeni gecici token yerine kullanilamaz
    _, basliklar = _kullanici(client)
    normal = basliklar["Authorization"].removeprefix("Bearer ")
    yanit = client.post("/auth/giris-ikinci-adim", json={"gecici_token": normal, "kod": "123456"})
    assert yanit.status_code == 401


def test_kurtarma_kodu_ile_giris_tek_kullanimlik(client, taze_kod):
    email, _, kodlar = _iki_adim_ac(client, taze_kod)

    token = _tam_giris(client, email, kodlar[0].lower())  # kucuk harf de kabul
    ben = client.get("/auth/me", headers={"Authorization": f"Bearer {token}"}).json()
    assert ben["kurtarma_kodu_kalan"] == 9

    adim1 = _giris_adim1(client, email).json()
    ikinci = client.post(
        "/auth/giris-ikinci-adim", json={"gecici_token": adim1["gecici_token"], "kod": kodlar[0]}
    )
    assert ikinci.status_code == 401  # tek kullanimlik


def test_kapatma_sifre_ve_kod_ister(client, taze_kod):
    email, gizli, _ = _iki_adim_ac(client, taze_kod)
    token = _tam_giris(client, email, taze_kod(gizli))
    basliklar = {"Authorization": f"Bearer {token}"}

    yanlis_sifre = client.post(
        "/auth/2fa/kapat", json={"sifre": "yanlis123", "kod": taze_kod(gizli)}, headers=basliklar
    )
    assert yanlis_sifre.status_code == 400
    yanlis_kod = client.post(
        "/auth/2fa/kapat", json={"sifre": "test1234", "kod": "000000"}, headers=basliklar
    )
    assert yanlis_kod.status_code == 400

    kapat = client.post(
        "/auth/2fa/kapat", json={"sifre": "test1234", "kod": taze_kod(gizli)}, headers=basliklar
    )
    assert kapat.status_code == 204, kapat.text

    # artik normal giris: dogrudan token
    yanit = _giris_adim1(client, email)
    assert yanit.status_code == 200 and "access_token" in yanit.json()


def test_kurtarma_kodlarini_yenileme_eskileri_gecersiz_kilar(client, taze_kod):
    email, gizli, eski = _iki_adim_ac(client, taze_kod)
    token = _tam_giris(client, email, taze_kod(gizli))
    basliklar = {"Authorization": f"Bearer {token}"}

    yenile = client.post(
        "/auth/2fa/kurtarma-kodlari-yenile",
        json={"sifre": "test1234", "kod": taze_kod(gizli)},
        headers=basliklar,
    )
    assert yenile.status_code == 200, yenile.text
    yeni = yenile.json()["kurtarma_kodlari"]
    assert len(yeni) == 10 and not set(yeni) & set(eski)

    adim1 = _giris_adim1(client, email).json()
    eski_kod = client.post(
        "/auth/giris-ikinci-adim", json={"gecici_token": adim1["gecici_token"], "kod": eski[0]}
    )
    assert eski_kod.status_code == 401
    assert _tam_giris(client, email, yeni[0])  # yeni kod calisir


def test_cerezle_2fa_kurulumu_csrf_basligi_ister(client):
    """Cerezle gelen POST /auth/2fa/kurulum, X-Istemci basligi olmadan reddedilir."""
    email, _ = _kullanici(client)
    giris = _giris_adim1(client, email)
    cerez = next(b for b in giris.headers.get_list("set-cookie") if b.startswith("oturum="))
    basliklar = {"Cookie": cerez.split(";", 1)[0]}
    assert client.post("/auth/2fa/kurulum", headers=basliklar).status_code == 403
