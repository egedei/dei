"""Faz 3, Hafta 17: U-ETDS baglanti/kesif uclari icin testler.

Bilincli tasarim karari: bu testler GERCEK bakanlik sunucusuna baglanmiyor -
app.uetds_client fonksiyonlari monkeypatch ile sahteleniyor. Sebebi: CI her
push'ta calisiyor, gercek bir devlet sunucusuna otomatik/tekrar tekrar SOAP
istegi atmak hem kirilgan (ag/sunucu kesintisi testleri kirar) hem de uygun
degil. Gercek bakanlik baglantisinin asil dogrulamasi Ege'nin kendi
terminalinden manuel olarak yapiliyor (bkz. Hafta 17 Obsidian notu)."""

from app import uetds_client


def _giris_yap(client, email: str, sifre: str = "test1234") -> str:
    yanit = client.post("/auth/login", data={"username": email, "password": sifre})
    assert yanit.status_code == 200, yanit.text
    return yanit.json()["access_token"]


def _sahip_headers(client):
    token = _giris_yap(client, "sahip@esturizm.test")
    return {"Authorization": f"Bearer {token}"}


def _gise_headers(client):
    token = _giris_yap(client, "gise@esturizm.test")
    return {"Authorization": f"Bearer {token}"}


def test_servis_metodlari_basarili(client, monkeypatch):
    monkeypatch.setattr(
        "app.routers.uetds.uetds_client.servis_metodlarini_getir",
        lambda: ["ipListele", "seferEkle", "yolcuBiletEkle"],
    )
    yanit = client.get("/uetds/servis-metodlari", headers=_sahip_headers(client))
    assert yanit.status_code == 200, yanit.text
    assert "seferEkle" in yanit.json()


def test_servis_metodlari_hata_durumunda_502(client, monkeypatch):
    def _patlayan():
        raise RuntimeError("WSDL indirilemedi")

    monkeypatch.setattr("app.routers.uetds.uetds_client.servis_metodlarini_getir", _patlayan)
    yanit = client.get("/uetds/servis-metodlari", headers=_sahip_headers(client))
    assert yanit.status_code == 502
    assert "WSDL indirilemedi" in yanit.json()["detail"]


def test_servis_metodlari_gise_rolu_giremiyor(client):
    yanit = client.get("/uetds/servis-metodlari", headers=_gise_headers(client))
    assert yanit.status_code == 403


def test_baglanti_testi_basarili(client, monkeypatch):
    # Hafta 18 notu: gercek bakanlik cevabinin her IP kaydi bir obje (id +
    # ipBaslangic/ipBitis alanlari) oldugu Hafta 17'de kesinlesti (bkz.
    # UetdsBaglantiTestYaniti.ipler: list[dict]) - sahte veri de buna uymali,
    # yoksa Pydantic dogrulamasi sessizce basarisiz -> basarili=False'a duser.
    monkeypatch.setattr(
        "app.routers.uetds.uetds_client.ip_listele",
        lambda: [{"id": "1", "ipBaslangic": "1.2.3.4", "ipBitis": "1.2.3.4"}],
    )
    yanit = client.get("/uetds/baglanti-testi", headers=_sahip_headers(client))
    assert yanit.status_code == 200, yanit.text
    veri = yanit.json()
    assert veri["basarili"] is True
    assert veri["ipler"] == [{"id": "1", "ipBaslangic": "1.2.3.4", "ipBitis": "1.2.3.4"}]


def test_baglanti_testi_basarisiz_olunca_hata_govdede_donuyor(client, monkeypatch):
    def _patlayan():
        raise RuntimeError("Yetkilendirme hatasi")

    monkeypatch.setattr("app.routers.uetds.uetds_client.ip_listele", _patlayan)
    yanit = client.get("/uetds/baglanti-testi", headers=_sahip_headers(client))
    # Bilincli tasarim: HTTP 200 donuyor ama govdede basarili=False - cunku bu
    # "sistem hatasi" degil, "bakanlik sunucusundan alinan gercek bir cevap"
    # (ya da baglanti hatasi) - cagiran taraf govdeye bakarak ayirt ediyor.
    assert yanit.status_code == 200, yanit.text
    veri = yanit.json()
    assert veri["basarili"] is False
    assert "Yetkilendirme hatasi" in veri["mesaj"]


def test_baglanti_testi_gise_rolu_giremiyor(client):
    yanit = client.get("/uetds/baglanti-testi", headers=_gise_headers(client))
    assert yanit.status_code == 403


# 4 Ekim 2026 (Ege, "hat kodu otomatik cekilsin" istegi - derin arastirma
# sonucu, bkz. notlar/): asagidaki iki grup test - once uetds_client.
# hat_kodu_tahmini_bul()'un SAF esleme mantigini (hat_izinleri_sorgula/
# guzergah_yer_listesi'yi monkeypatch'leyerek, GERCEK SOAP cagrisi
# YAPMADAN) dogruluyor, sonra router ucunu (yukaridaki testlerle AYNI
# monkeypatch deseni, ama hat_kodu_tahmini_bul'un KENDISI sahteleniyor)
# dogruluyor - test_uetds_client.py gibi ayri bir dosya yerine burada,
# cunku bu dosyanin ustteki testleri de "gercek bakanlik baglantisini
# sahteleyerek" ayni seyi yapiyor (bkz. dosya basindaki docstring).


def test_hat_kodu_tahmini_bul_eslesirse_kodlari_doner(monkeypatch):
    # Gercek alan adlari HENUZ kalibre edilmedigi icin (bkz. uetds_client.
    # hat_izinleri_sorgula() docstring'i) kasitli olarak FARKLI/UYDURMA alan
    # adlariyla test ediliyor - esleme mantigi alan ADINA degil, TUM string
    # DEGERLERE bakarak calismali.
    monkeypatch.setattr(
        uetds_client,
        "hat_izinleri_sorgula",
        lambda: [
            {"baslangicIli": "Ankara", "bitisIli": "Kırıkkale", "unetGuzergahKodu": 51673},
            {"baslangicIli": "İstanbul", "bitisIli": "İzmir", "unetGuzergahKodu": 12345},
        ],
    )
    monkeypatch.setattr(
        uetds_client,
        "guzergah_yer_listesi",
        lambda guzergah_no: [
            {"yerAdi": "Ankara", "yerKodu": "TR06001"},
            {"yerAdi": "Kırıkkale", "yerKodu": "TR71001"},
        ],
    )
    sonuc = uetds_client.hat_kodu_tahmini_bul("Ankara", "Kırıkkale")
    assert sonuc == {
        "unet_guzergah_kodu": "51673",
        "kalkis_uetds_kodu": "TR06001",
        "varis_uetds_kodu": "TR71001",
    }


def test_hat_kodu_tahmini_bul_eslesmezse_none_doner(monkeypatch):
    monkeypatch.setattr(
        uetds_client,
        "hat_izinleri_sorgula",
        lambda: [{"baslangicIli": "İstanbul", "bitisIli": "İzmir", "unetGuzergahKodu": 12345}],
    )
    sonuc = uetds_client.hat_kodu_tahmini_bul("Ankara", "Kırıkkale")
    assert sonuc is None


def test_hat_kodu_tahmini_bul_bakanlik_hatasinda_none_doner(monkeypatch):
    def _patlayan():
        raise RuntimeError("baglanti hatasi")

    monkeypatch.setattr(uetds_client, "hat_izinleri_sorgula", _patlayan)
    assert uetds_client.hat_kodu_tahmini_bul("Ankara", "Kırıkkale") is None


def test_hat_kodu_tahmini_ucu_bulundu(client, monkeypatch):
    monkeypatch.setattr(
        "app.routers.uetds.uetds_client.hat_kodu_tahmini_bul",
        lambda nereden, nereye: {
            "unet_guzergah_kodu": "51673",
            "kalkis_uetds_kodu": "TR06001",
            "varis_uetds_kodu": "TR71001",
        },
    )
    yanit = client.get(
        "/uetds/hat-kodu-tahmini?nereden=Ankara&nereye=K%C4%B1r%C4%B1kkale",
        headers=_sahip_headers(client),
    )
    assert yanit.status_code == 200, yanit.text
    veri = yanit.json()
    assert veri["bulundu"] is True
    assert veri["unet_guzergah_kodu"] == "51673"
    assert veri["kalkis_uetds_kodu"] == "TR06001"
    assert veri["varis_uetds_kodu"] == "TR71001"


def test_hat_kodu_tahmini_ucu_bulunamadi(client, monkeypatch):
    monkeypatch.setattr(
        "app.routers.uetds.uetds_client.hat_kodu_tahmini_bul",
        lambda nereden, nereye: None,
    )
    yanit = client.get(
        "/uetds/hat-kodu-tahmini?nereden=Ankara&nereye=K%C4%B1r%C4%B1kkale",
        headers=_sahip_headers(client),
    )
    assert yanit.status_code == 200, yanit.text
    veri = yanit.json()
    assert veri["bulundu"] is False
    assert veri["unet_guzergah_kodu"] is None


def test_hat_kodu_tahmini_gise_rolu_giremiyor(client):
    yanit = client.get(
        "/uetds/hat-kodu-tahmini?nereden=Ankara&nereye=Kırıkkale",
        headers=_gise_headers(client),
    )
    assert yanit.status_code == 403
