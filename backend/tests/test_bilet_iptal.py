"""Faz 3, Hafta 20: bilet iptali. Her test kendi izole aracini + seferini
olusturur (bkz. tests/test_bilet.py'deki ayni prensip) - seed'deki paylasilan
sefer/koltuklarla asla carpismaz.

Bilincli tasarim karari (test_uetds_bildirim.py'deki ayni gerekce): U-ETDS
iptal bildiriminin TAM mutlu senaryosunu (sefer basariyla bildirilmis + bilet
basariyla bildirilmis + sonra iptal edilince yolcu_bilet_iptal_bildir
cagriliyor) burada test etmiyoruz - izole hattin unet_guzergah_kodu'nun hep
bos olmasi (paylasilan seed hattini bozmamak icin, bkz. test_bilet.py) bunu
HTTP uzerinden pratik olmaktan cikariyor. Bunun yerine en az o kadar onemli
olan GUARD CLAUSE'u dogruluyoruz: sefer hic bildirilmemisken iptal de hic
denenmiyor."""

import uuid


def _giris_yap(client, email: str, sifre: str = "test1234") -> str:
    yanit = client.post("/auth/login", data={"username": email, "password": sifre})
    assert yanit.status_code == 200, yanit.text
    return yanit.json()["access_token"]


def _yeni_sefer_olustur(client, koltuk_sayisi: int = 4) -> tuple[int, int]:
    op_token = _giris_yap(client, "operasyon@esturizm.test")
    op_headers = {"Authorization": f"Bearer {op_token}"}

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
            "kalkis_zamani": "2027-06-15T09:00:00Z",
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
    client,
    headers,
    sefer_id: int,
    duraklar: list[dict],
    koltuk_no: int = 1,
    yolcu: str = "Test Yolcu",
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


def test_bilet_iptal_edilince_koltuk_tekrar_bos_oluyor(client):
    headers = {"Authorization": f"Bearer {_giris_yap(client, 'gise@esturizm.test')}"}
    sefer_id, hat_id = _yeni_sefer_olustur(client)
    duraklar = _duraklari_bul(client, headers, hat_id)
    _bilet_kes(client, headers, sefer_id, duraklar)

    yanit = client.post(
        f"/seferler/{sefer_id}/koltuklar/1/bilet-iptal",
        json={"iptal_aciklamasi": "Yolcu vazgecti"},
        headers=headers,
    )
    assert yanit.status_code == 200, yanit.text
    iptal_edilen = yanit.json()
    assert iptal_edilen["durum"] == "iptal"
    assert iptal_edilen["iptal_aciklamasi"] == "Yolcu vazgecti"
    assert iptal_edilen["iptal_tarihi"] is not None

    koltuklar = client.get(f"/seferler/{sefer_id}/koltuklar", headers=headers).json()
    koltuk_1 = next(k for k in koltuklar if k["koltuk_no"] == 1)
    assert koltuk_1["durum"] == "bos"


def test_iptal_sonrasi_ayni_koltuga_yeni_bilet_kesilebiliyor(client):
    """En onemli iddia: kismi (partial) unique index gercekten calisiyor -
    iptal edilmis eski bilet varken ayni (sefer_id, koltuk_no) icin yeni bir
    AKTIF bilet kesilebiliyor (veritabani seviyesinde engellenmiyor)."""
    headers = {"Authorization": f"Bearer {_giris_yap(client, 'gise@esturizm.test')}"}
    sefer_id, hat_id = _yeni_sefer_olustur(client)
    duraklar = _duraklari_bul(client, headers, hat_id)
    ilk_bilet = _bilet_kes(client, headers, sefer_id, duraklar, yolcu="Ilk Yolcu")

    iptal_yanit = client.post(
        f"/seferler/{sefer_id}/koltuklar/1/bilet-iptal", json={}, headers=headers
    )
    assert iptal_yanit.status_code == 200, iptal_yanit.text

    yeni_bilet = _bilet_kes(client, headers, sefer_id, duraklar, yolcu="Yeni Yolcu")
    assert yeni_bilet["id"] != ilk_bilet["id"]
    assert yeni_bilet["durum"] == "aktif"

    koltuklar = client.get(f"/seferler/{sefer_id}/koltuklar", headers=headers).json()
    koltuk_1 = next(k for k in koltuklar if k["koltuk_no"] == 1)
    assert koltuk_1["durum"] == "satildi"


def test_iptal_edilince_gelir_gider_iade_kaydi_olusuyor(client):
    headers = {"Authorization": f"Bearer {_giris_yap(client, 'gise@esturizm.test')}"}
    muhasebe_headers = {"Authorization": f"Bearer {_giris_yap(client, 'muhasebe@esturizm.test')}"}
    sefer_id, hat_id = _yeni_sefer_olustur(client)
    duraklar = _duraklari_bul(client, headers, hat_id)
    bilet = _bilet_kes(client, headers, sefer_id, duraklar)

    client.post(f"/seferler/{sefer_id}/koltuklar/1/bilet-iptal", json={}, headers=headers)

    kayitlar = client.get("/gelir-gider", headers=muhasebe_headers).json()
    iade_kaydi = next(
        (k for k in kayitlar if k.get("bilet_id") == bilet["id"] and k["tur"] == "gider"), None
    )
    assert iade_kaydi is not None, "iade/gider kaydi bulunamadi"
    assert iade_kaydi["tutar"] == bilet["fiyat"]

    orijinal_gelir = next(
        (k for k in kayitlar if k.get("bilet_id") == bilet["id"] and k["tur"] == "gelir"), None
    )
    assert orijinal_gelir is not None, "orijinal gelir kaydi silinmemeli"


def test_zaten_iptal_edilmis_bilet_tekrar_iptal_edilemez(client):
    headers = {"Authorization": f"Bearer {_giris_yap(client, 'gise@esturizm.test')}"}
    sefer_id, hat_id = _yeni_sefer_olustur(client)
    duraklar = _duraklari_bul(client, headers, hat_id)
    _bilet_kes(client, headers, sefer_id, duraklar)

    ilk = client.post(f"/seferler/{sefer_id}/koltuklar/1/bilet-iptal", json={}, headers=headers)
    assert ilk.status_code == 200, ilk.text

    ikinci = client.post(f"/seferler/{sefer_id}/koltuklar/1/bilet-iptal", json={}, headers=headers)
    assert ikinci.status_code == 404


def test_olmayan_bilet_iptal_edilemez(client):
    headers = {"Authorization": f"Bearer {_giris_yap(client, 'gise@esturizm.test')}"}
    sefer_id, hat_id = _yeni_sefer_olustur(client)

    yanit = client.post(f"/seferler/{sefer_id}/koltuklar/1/bilet-iptal", json={}, headers=headers)
    assert yanit.status_code == 404


def test_muhasebe_bilet_iptal_edemez(client):
    gise_headers = {"Authorization": f"Bearer {_giris_yap(client, 'gise@esturizm.test')}"}
    muhasebe_headers = {"Authorization": f"Bearer {_giris_yap(client, 'muhasebe@esturizm.test')}"}
    sefer_id, hat_id = _yeni_sefer_olustur(client)
    duraklar = _duraklari_bul(client, gise_headers, hat_id)
    _bilet_kes(client, gise_headers, sefer_id, duraklar)

    yanit = client.post(
        f"/seferler/{sefer_id}/koltuklar/1/bilet-iptal", json={}, headers=muhasebe_headers
    )
    assert yanit.status_code == 403


def test_sefer_bildirilmemisse_iptal_bildirimi_denenmiyor(client, monkeypatch):
    """Izole hattin unet_guzergah_kodu'nun hep bos olmasi sayesinde bu sefer
    ASLA U-ETDS'ye bildirilmiyor - dolayisiyla iptal bildirimi de hic
    denenmemeli (bkz. app/uetds_bildirim.py::bilet_iptalini_dene guard
    clause'u)."""

    def _cagrilirsa_patla(**_):
        raise AssertionError("sefer bildirilmemisken yolcu_bilet_iptal_bildir HIC cagrilmamali")

    monkeypatch.setattr(
        "app.uetds_bildirim.uetds_client.yolcu_bilet_iptal_bildir", _cagrilirsa_patla
    )

    headers = {"Authorization": f"Bearer {_giris_yap(client, 'gise@esturizm.test')}"}
    sefer_id, hat_id = _yeni_sefer_olustur(client)
    duraklar = _duraklari_bul(client, headers, hat_id)
    _bilet_kes(client, headers, sefer_id, duraklar)

    yanit = client.post(f"/seferler/{sefer_id}/koltuklar/1/bilet-iptal", json={}, headers=headers)
    # En onemli iddia: monkeypatch "cagrilirsa patla" dedi ve patlamadi - yani
    # gercekten cagrilmadi, iptal islemi yine de basarili oldu (200).
    assert yanit.status_code == 200, yanit.text
