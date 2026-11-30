"""Bu testler backend/seed.py'nin olusturdugu test kullanicilarina ihtiyac duyar."""


def _giris_yap(client, email: str, sifre: str = "test1234") -> str:
    yanit = client.post("/auth/login", data={"username": email, "password": sifre})
    assert yanit.status_code == 200, yanit.text
    return yanit.json()["access_token"]


def test_gise_kendi_ekranina_girebilir(client):
    token = _giris_yap(client, "gise@esturizm.test")
    yanit = client.get("/ornek/gise-ekrani", headers={"Authorization": f"Bearer {token}"})
    assert yanit.status_code == 200


def test_gise_muhasebe_raporuna_giremez(client):
    token = _giris_yap(client, "gise@esturizm.test")
    yanit = client.get("/ornek/muhasebe-raporu", headers={"Authorization": f"Bearer {token}"})
    assert yanit.status_code == 403


def test_muhasebe_muhasebe_raporuna_girebilir(client):
    token = _giris_yap(client, "muhasebe@esturizm.test")
    yanit = client.get("/ornek/muhasebe-raporu", headers={"Authorization": f"Bearer {token}"})
    assert yanit.status_code == 200


def test_yanlis_sifre_reddedilir(client):
    yanit = client.post(
        "/auth/login", data={"username": "gise@esturizm.test", "password": "yanlis-sifre"}
    )
    assert yanit.status_code == 401


def test_gecersiz_token_reddedilir(client):
    yanit = client.get("/auth/me", headers={"Authorization": "Bearer gecersiz-token"})
    assert yanit.status_code == 401


def test_me_cozumlenmis_yetkileri_donuyor(client):
    """16 Eylul 2026 (konsolide frontend fazi baslangici): /auth/me artik
    kullanicinin yetki grubundan cozumlenmis yetkiler listesini de donuyor
    (bkz. app/routers/auth.py::ben_kimim) - frontend sidebar/ekran gorunurlugu
    bunu kullanacak. sahip'in Sahip/Yonetici grubu TUM_YETKILER'i icerdigi
    icin (bkz. seed.py) sahip-only AYARLAR_YONET'i icerdigini dogruluyoruz."""
    token = _giris_yap(client, "sahip@esturizm.test")
    yanit = client.get("/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert yanit.status_code == 200, yanit.text
    govde = yanit.json()
    assert govde["yetki_grubu_id"] is not None
    assert isinstance(govde["yetkiler"], list)
    assert "ayarlar.yonet" in govde["yetkiler"]

    # gise'nin yetki grubunda sahip-only AYARLAR_YONET olmamali.
    gise_token = _giris_yap(client, "gise@esturizm.test")
    gise_yanit = client.get("/auth/me", headers={"Authorization": f"Bearer {gise_token}"})
    assert gise_yanit.status_code == 200, gise_yanit.text
    assert "ayarlar.yonet" not in gise_yanit.json()["yetkiler"]
