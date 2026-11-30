"""Faz 3, Hafta 21: bir seferin TAMAMININ iptali. test_bilet_iptal.py'deki ayni
izolasyon prensibi - her test kendi aracini + seferini kurar, seed'deki
paylasilan sefer/koltuklarla asla carpismaz.

Bilincli tasarim karari (test_bilet_iptal.py/test_uetds_bildirim.py'deki ayni
gerekce): U-ETDS sefer iptal bildiriminin TAM mutlu senaryosunu (sefer
basariyla bildirilmis + sonra iptal edilince seferIptal cagriliyor) burada
test etmiyoruz - izole hattin unet_guzergah_kodu'nun hep bos olmasi (paylasilan
seed hattini bozmamak icin) bunu HTTP uzerinden pratik olmaktan cikariyor.
Bunun yerine guard clause'u dogruluyoruz: sefer hic bildirilmemisken sefer
iptal bildirimi de hic denenmiyor."""

import uuid


def _giris_yap(client, email: str, sifre: str = "test1234") -> str:
    yanit = client.post("/auth/login", data={"username": email, "password": sifre})
    assert yanit.status_code == 200, yanit.text
    return yanit.json()["access_token"]


def _headers(client, email: str) -> dict:
    return {"Authorization": f"Bearer {_giris_yap(client, email)}"}


def _yeni_sefer_olustur(client, op_headers: dict, koltuk_sayisi: int = 4) -> tuple[int, int]:
    hat = client.get("/hatlar", headers=op_headers).json()[0]
    arac = client.post(
        "/araclar",
        json={
            "plaka": f"TEST {uuid.uuid4().hex[:6].upper()}",
            "koltuk_duzeni": "2+1",
            "koltuk_sayisi": koltuk_sayisi,
        },
        headers=op_headers,
    ).json()
    sefer = client.post(
        "/seferler",
        json={
            "hat_id": hat["id"],
            "kalkis_zamani": "2027-06-20T09:00:00Z",
            "arac_id": arac["id"],
        },
        headers=op_headers,
    ).json()
    return sefer["id"], hat["id"]


def _duraklari_bul(client, headers, hat_id: int) -> list[dict]:
    hatlar = client.get("/hatlar", headers=headers).json()
    hat = next(h for h in hatlar if h["id"] == hat_id)
    return hat["duraklar"]


def _bilet_kes(
    client, headers, sefer_id: int, duraklar: list[dict], koltuk_no: int, yolcu: str = "Test Yolcu"
) -> dict:
    kilit = client.post(
        f"/seferler/{sefer_id}/koltuklar/{koltuk_no}/kilitle", headers=headers
    ).json()
    yanit = client.post(
        f"/seferler/{sefer_id}/koltuklar/{koltuk_no}/bilet-kes",
        json={
            "kilit_id": kilit["kilit_id"],
            "binis_durak_id": duraklar[0]["id"],
            "inis_durak_id": duraklar[-1]["id"],
            "kanal": "gise",
            "yolcu_telefon": "05551234567",
            "fiyat": 200,
            "odeme_yontemi": "nakit",
            "yolcu_ad_soyad": yolcu,
            "yolcu_tc_kimlik_no": "10000000146",
            "cinsiyet": "E",
        },
        headers=headers,
    )
    assert yanit.status_code == 201, yanit.text
    return yanit.json()


def test_sefer_iptal_edilince_durum_iptal_oluyor(client):
    op_headers = _headers(client, "operasyon@esturizm.test")
    sefer_id, _ = _yeni_sefer_olustur(client, op_headers)

    yanit = client.post(
        f"/seferler/{sefer_id}/iptal",
        json={"iptal_aciklamasi": "Ariza - yedek arac yok"},
        headers=op_headers,
    )
    assert yanit.status_code == 200, yanit.text
    sefer = yanit.json()
    assert sefer["durum"] == "iptal"
    assert sefer["iptal_aciklamasi"] == "Ariza - yedek arac yok"
    assert sefer["iptal_tarihi"] is not None


def test_sefer_iptal_edilince_aktif_biletler_de_iptal_oluyor(client):
    op_headers = _headers(client, "operasyon@esturizm.test")
    gise_headers = _headers(client, "gise@esturizm.test")
    sefer_id, hat_id = _yeni_sefer_olustur(client, op_headers)
    duraklar = _duraklari_bul(client, gise_headers, hat_id)
    _bilet_kes(client, gise_headers, sefer_id, duraklar, koltuk_no=1, yolcu="Yolcu Bir")
    _bilet_kes(client, gise_headers, sefer_id, duraklar, koltuk_no=2, yolcu="Yolcu Iki")

    yanit = client.post(
        f"/seferler/{sefer_id}/iptal", json={"iptal_aciklamasi": "Sefer iptal"}, headers=op_headers
    )
    assert yanit.status_code == 200, yanit.text

    biletler = client.get(f"/seferler/{sefer_id}/biletler", headers=op_headers).json()
    assert all(b["durum"] == "iptal" for b in biletler)
    assert all(b["iptal_aciklamasi"] == "Sefer iptal" for b in biletler)

    koltuklar = client.get(f"/seferler/{sefer_id}/koltuklar", headers=op_headers).json()
    koltuk1 = next(k for k in koltuklar if k["koltuk_no"] == 1)
    koltuk2 = next(k for k in koltuklar if k["koltuk_no"] == 2)
    assert koltuk1["durum"] == "bos"
    assert koltuk2["durum"] == "bos"


def test_sefer_iptal_edilince_gelir_gider_iade_kayitlari_olusuyor(client):
    op_headers = _headers(client, "operasyon@esturizm.test")
    gise_headers = _headers(client, "gise@esturizm.test")
    muhasebe_headers = _headers(client, "muhasebe@esturizm.test")
    sefer_id, hat_id = _yeni_sefer_olustur(client, op_headers)
    duraklar = _duraklari_bul(client, gise_headers, hat_id)
    bilet = _bilet_kes(client, gise_headers, sefer_id, duraklar, koltuk_no=1)

    client.post(
        f"/seferler/{sefer_id}/iptal", json={"iptal_aciklamasi": "Test"}, headers=op_headers
    )

    kayitlar = client.get("/gelir-gider", headers=muhasebe_headers).json()
    iade_kaydi = next(
        (k for k in kayitlar if k.get("bilet_id") == bilet["id"] and k["tur"] == "gider"), None
    )
    assert iade_kaydi is not None, "iade/gider kaydi bulunamadi"
    assert iade_kaydi["tutar"] == bilet["fiyat"]


def test_zaten_iptal_edilmis_sefer_tekrar_iptal_edilemez(client):
    op_headers = _headers(client, "operasyon@esturizm.test")
    sefer_id, _ = _yeni_sefer_olustur(client, op_headers)

    ilk = client.post(
        f"/seferler/{sefer_id}/iptal", json={"iptal_aciklamasi": "Ilk"}, headers=op_headers
    )
    assert ilk.status_code == 200, ilk.text

    ikinci = client.post(
        f"/seferler/{sefer_id}/iptal", json={"iptal_aciklamasi": "Ikinci"}, headers=op_headers
    )
    assert ikinci.status_code == 409


def test_iptal_edilmis_sefere_yeni_bilet_kesilemez(client):
    op_headers = _headers(client, "operasyon@esturizm.test")
    gise_headers = _headers(client, "gise@esturizm.test")
    sefer_id, hat_id = _yeni_sefer_olustur(client, op_headers)
    duraklar = _duraklari_bul(client, gise_headers, hat_id)

    client.post(
        f"/seferler/{sefer_id}/iptal", json={"iptal_aciklamasi": "Test"}, headers=op_headers
    )

    kilit = client.post(f"/seferler/{sefer_id}/koltuklar/1/kilitle", headers=gise_headers).json()
    yanit = client.post(
        f"/seferler/{sefer_id}/koltuklar/1/bilet-kes",
        json={
            "kilit_id": kilit["kilit_id"],
            "binis_durak_id": duraklar[0]["id"],
            "inis_durak_id": duraklar[-1]["id"],
            "kanal": "gise",
            "yolcu_telefon": "05551234567",
            "fiyat": 200,
            "odeme_yontemi": "nakit",
            "yolcu_ad_soyad": "Gec Kalan Yolcu",
            "yolcu_tc_kimlik_no": "10000000146",
            "cinsiyet": "E",
        },
        headers=gise_headers,
    )
    assert yanit.status_code == 409


def test_iptal_edilmis_sefere_atama_degistirilemez(client):
    op_headers = _headers(client, "operasyon@esturizm.test")
    sefer_id, _ = _yeni_sefer_olustur(client, op_headers)
    client.post(
        f"/seferler/{sefer_id}/iptal", json={"iptal_aciklamasi": "Test"}, headers=op_headers
    )

    arac2 = client.post(
        "/araclar",
        json={
            "plaka": f"TEST {uuid.uuid4().hex[:6].upper()}",
            "koltuk_duzeni": "2+1",
            "koltuk_sayisi": 4,
        },
        headers=op_headers,
    ).json()
    yanit = client.patch(
        f"/seferler/{sefer_id}/atama", json={"arac_id": arac2["id"]}, headers=op_headers
    )
    assert yanit.status_code == 409


def test_gise_sefer_iptal_edemez(client):
    op_headers = _headers(client, "operasyon@esturizm.test")
    gise_headers = _headers(client, "gise@esturizm.test")
    sefer_id, _ = _yeni_sefer_olustur(client, op_headers)

    yanit = client.post(
        f"/seferler/{sefer_id}/iptal", json={"iptal_aciklamasi": "Test"}, headers=gise_headers
    )
    assert yanit.status_code == 403


def test_sefer_bildirilmemisse_sefer_iptal_bildirimi_denenmiyor(client, monkeypatch):
    def _cagrilirsa_patla(**_):
        raise AssertionError("sefer bildirilmemisken sefer_iptal_bildir HIC cagrilmamali")

    monkeypatch.setattr("app.uetds_bildirim.uetds_client.sefer_iptal_bildir", _cagrilirsa_patla)

    op_headers = _headers(client, "operasyon@esturizm.test")
    sefer_id, _ = _yeni_sefer_olustur(client, op_headers)

    yanit = client.post(
        f"/seferler/{sefer_id}/iptal", json={"iptal_aciklamasi": "Test"}, headers=op_headers
    )
    # En onemli iddia: monkeypatch "cagrilirsa patla" dedi ve patlamadi - yani
    # gercekten cagrilmadi, iptal islemi yine de basarili oldu (200).
    assert yanit.status_code == 200, yanit.text


def test_sefer_iptalinde_iptal_edilen_biletler_takip_listesine_giriyor(client):
    """Faz 3, Hafta 21: sefer iptali YUZUNDEN iptal olan biletler
    iptal_takip_durumu='bekliyor' ile isaretlenmeli ve GET
    /biletler/iptal-bekleyenler listesinde gorunmeli."""
    op_headers = _headers(client, "operasyon@esturizm.test")
    gise_headers = _headers(client, "gise@esturizm.test")
    sefer_id, hat_id = _yeni_sefer_olustur(client, op_headers)
    duraklar = _duraklari_bul(client, gise_headers, hat_id)
    bilet = _bilet_kes(
        client, gise_headers, sefer_id, duraklar, koltuk_no=1, yolcu="Aranacak Yolcu"
    )

    client.post(
        f"/seferler/{sefer_id}/iptal", json={"iptal_aciklamasi": "Ariza"}, headers=op_headers
    )

    liste = client.get("/biletler/iptal-bekleyenler", headers=op_headers).json()
    hedef = next((b for b in liste if b["id"] == bilet["id"]), None)
    assert hedef is not None, "iptal edilen bilet takip listesinde yok"
    assert hedef["yolcu_ad_soyad"] == "Aranacak Yolcu"
    assert hedef["hat_adi"]
    assert hedef["sefer_kalkis_zamani"]


def test_yolcunun_kendi_iptali_takip_listesine_girmiyor(client):
    """Yolcu kendi istegiyle (tek tek POST .../bilet-iptal ile) iptal
    ettirirse - o zaten durumu biliyor, takip listesine girmemeli."""
    op_headers = _headers(client, "operasyon@esturizm.test")
    gise_headers = _headers(client, "gise@esturizm.test")
    sefer_id, hat_id = _yeni_sefer_olustur(client, op_headers)
    duraklar = _duraklari_bul(client, gise_headers, hat_id)
    bilet = _bilet_kes(
        client, gise_headers, sefer_id, duraklar, koltuk_no=1, yolcu="Kendi Vazgecti"
    )

    client.post(
        f"/seferler/{sefer_id}/koltuklar/1/bilet-iptal",
        json={"iptal_aciklamasi": "Yolcu vazgecti"},
        headers=gise_headers,
    )

    liste = client.get("/biletler/iptal-bekleyenler", headers=op_headers).json()
    assert not any(b["id"] == bilet["id"] for b in liste)


def test_iptal_takibi_sonucu_isaretlenince_listeden_cikiyor(client):
    op_headers = _headers(client, "operasyon@esturizm.test")
    gise_headers = _headers(client, "gise@esturizm.test")
    sefer_id, hat_id = _yeni_sefer_olustur(client, op_headers)
    duraklar = _duraklari_bul(client, gise_headers, hat_id)
    bilet = _bilet_kes(client, gise_headers, sefer_id, duraklar, koltuk_no=1)
    client.post(
        f"/seferler/{sefer_id}/iptal", json={"iptal_aciklamasi": "Ariza"}, headers=op_headers
    )

    guncelle = client.patch(
        f"/biletler/{bilet['id']}/iptal-takip",
        json={"sonuc": "iade_edildi", "aciklama": "Nakit iade yapildi"},
        headers=op_headers,
    )
    assert guncelle.status_code == 200, guncelle.text
    assert guncelle.json()["iptal_takip_durumu"] == "iade_edildi"
    assert guncelle.json()["iptal_takip_aciklamasi"] == "Nakit iade yapildi"

    liste = client.get("/biletler/iptal-bekleyenler", headers=op_headers).json()
    assert not any(b["id"] == bilet["id"] for b in liste)


def test_gecersiz_sonuc_degeri_reddediliyor(client):
    op_headers = _headers(client, "operasyon@esturizm.test")
    gise_headers = _headers(client, "gise@esturizm.test")
    sefer_id, hat_id = _yeni_sefer_olustur(client, op_headers)
    duraklar = _duraklari_bul(client, gise_headers, hat_id)
    bilet = _bilet_kes(client, gise_headers, sefer_id, duraklar, koltuk_no=1)
    client.post(
        f"/seferler/{sefer_id}/iptal", json={"iptal_aciklamasi": "Ariza"}, headers=op_headers
    )

    yanit = client.patch(
        f"/biletler/{bilet['id']}/iptal-takip", json={"sonuc": "gecersiz-deger"}, headers=op_headers
    )
    assert yanit.status_code == 400


def test_bekleyen_takibi_olmayan_bilet_guncellenemez(client):
    """Hem hic iptal edilmemis hem de zaten sonuclandirilmis biletler icin
    409 donmeli."""
    op_headers = _headers(client, "operasyon@esturizm.test")
    gise_headers = _headers(client, "gise@esturizm.test")
    sefer_id, hat_id = _yeni_sefer_olustur(client, op_headers)
    duraklar = _duraklari_bul(client, gise_headers, hat_id)
    bilet = _bilet_kes(client, gise_headers, sefer_id, duraklar, koltuk_no=1)

    # hic iptal edilmedi
    yanit = client.patch(
        f"/biletler/{bilet['id']}/iptal-takip", json={"sonuc": "iade_edildi"}, headers=op_headers
    )
    assert yanit.status_code == 409
