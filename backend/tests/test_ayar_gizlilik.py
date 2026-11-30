"""6 Ekim 2026: gizli ayar alanlari (sifre/token/api_key...) yanitlarda maskelenir,
maskeli geri gonderilince eski deger korunur. Modul: bildirim_ayarlari (serbest JSON)."""

from app.ayar_gizlilik import (
    MASKE,
    SIFRE_ONEKI,
    gizli_degeri_coz,
    gizlileri_sifrele,
    maskele,
    maskeli_degerleri_koru,
)


def test_maskele_gizli_alanlari_gizler_digerlerini_birakir():
    veri = {"kullanici_adi": "firma", "api_key": "abc", "ic": {"sifre": "x", "bos_sifre": ""}}
    assert maskele(veri) == {
        "kullanici_adi": "firma",
        "api_key": MASKE,
        "ic": {"sifre": MASKE, "bos_sifre": ""},
    }


def test_maskeli_deger_geri_gelirse_eski_deger_korunur():
    eski = {"api_key": "gercek-anahtar", "kullanici_adi": "eski"}
    yeni = {"api_key": MASKE, "kullanici_adi": "yeni"}
    assert maskeli_degerleri_koru(yeni, eski) == {
        "api_key": "gercek-anahtar",
        "kullanici_adi": "yeni",
    }
    # kullanici gercekten yeni bir deger girdiyse o yazilir
    assert maskeli_degerleri_koru({"api_key": "yeni-anahtar"}, eski) == {"api_key": "yeni-anahtar"}


def test_ayar_api_gizli_alani_dondurmez_ve_maskeliyi_korur(client):
    giris = client.post(
        "/auth/login", data={"username": "sahip@esturizm.test", "password": "test1234"}
    )
    basliklar = {"Authorization": f"Bearer {giris.json()['access_token']}"}
    yol = "/ayarlar/bildirim_ayarlari"
    onceki = client.get(yol, headers=basliklar).json()
    try:
        yanit = client.put(
            yol,
            json={"ayar_json": {"sms_api_key": "cok-gizli", "gonderici": "ESTUR"}},
            headers=basliklar,
        )
        assert yanit.status_code == 200, yanit.text
        assert yanit.json()["ayar_json"] == {"sms_api_key": MASKE, "gonderici": "ESTUR"}

        # maskeli haliyle geri gonder -> gercek deger korunmali (tekrar maskeli gorunur, silinmemis)
        client.put(
            yol, json={"ayar_json": {"sms_api_key": MASKE, "gonderici": "YENI"}}, headers=basliklar
        )
        son = client.get(yol, headers=basliklar).json()["ayar_json"]
        assert son == {"sms_api_key": MASKE, "gonderici": "YENI"}
    finally:
        client.put(yol, json={"ayar_json": onceki["ayar_json"]}, headers=basliklar)


def test_gizli_alanlar_sifrelenir_digerleri_dokunulmaz():
    veri = {
        "kullanici_adi": "firma",
        "api_key": "cok-gizli",
        "ic": {"sifre": "x1"},
        "bos_token": "",
    }
    sifreli = gizlileri_sifrele(veri)
    assert sifreli["kullanici_adi"] == "firma"
    assert sifreli["bos_token"] == ""
    assert sifreli["api_key"].startswith(SIFRE_ONEKI) and "cok-gizli" not in sifreli["api_key"]
    assert sifreli["ic"]["sifre"].startswith(SIFRE_ONEKI)
    assert gizli_degeri_coz(sifreli["api_key"]) == "cok-gizli"
    assert gizli_degeri_coz(sifreli["ic"]["sifre"]) == "x1"
    # duz (eski) deger oldugu gibi okunur
    assert gizli_degeri_coz("eski-duz-deger") == "eski-duz-deger"


def test_sifreleme_tekrar_uygulaninca_cift_sifrelemez():
    bir = gizlileri_sifrele({"api_key": "abc"})
    iki = gizlileri_sifrele(bir)
    assert bir == iki


def test_maskeli_geri_gelen_deger_sifreli_haliyle_korunur():
    sifreli_eski = gizlileri_sifrele({"api_key": "gercek"})
    yeni = maskeli_degerleri_koru({"api_key": MASKE, "gonderici": "X"}, sifreli_eski)
    kaydedilecek = gizlileri_sifrele(yeni)
    assert kaydedilecek["api_key"] == sifreli_eski["api_key"]
    assert gizli_degeri_coz(kaydedilecek["api_key"]) == "gercek"
