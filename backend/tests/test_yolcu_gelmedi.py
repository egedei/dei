"""Faz 3, Hafta 21: yolcu gelmedi (no-show) isaretlemesi. test_sefer_iptal.py'deki
ayni izolasyon prensibi - her test kendi aracini + seferini kurar."""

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
        json={"hat_id": hat["id"], "kalkis_zamani": "2027-06-25T09:00:00Z", "arac_id": arac["id"]},
        headers=op_headers,
    ).json()
    return sefer["id"], hat["id"]


def _duraklari_bul(client, headers, hat_id: int) -> list[dict]:
    hatlar = client.get("/hatlar", headers=headers).json()
    hat = next(h for h in hatlar if h["id"] == hat_id)
    return hat["duraklar"]


def _bilet_kes(client, headers, sefer_id: int, duraklar: list[dict], koltuk_no: int = 1) -> dict:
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
            "yolcu_ad_soyad": "Test Yolcu",
            "yolcu_tc_kimlik_no": "10000000146",
            "cinsiyet": "E",
        },
        headers=headers,
    )
    assert yanit.status_code == 201, yanit.text
    return yanit.json()


def test_yolcu_gelmedi_isaretlenince_bilet_iptal_olmuyor(client):
    """En onemli iddia: no-show isaretlemesi bileti IPTAL ETMEZ - satis
    gecerli kalir, sadece yolcu_gelmedi_mi True olur."""
    op_headers = _headers(client, "operasyon@esturizm.test")
    gise_headers = _headers(client, "gise@esturizm.test")
    sefer_id, hat_id = _yeni_sefer_olustur(client, op_headers)
    duraklar = _duraklari_bul(client, gise_headers, hat_id)
    bilet = _bilet_kes(client, gise_headers, sefer_id, duraklar)

    yanit = client.post(
        f"/seferler/{sefer_id}/koltuklar/1/gelmedi",
        json={"aciklama": "Yolcu sefere gelmedi"},
        headers=gise_headers,
    )
    assert yanit.status_code == 200, yanit.text
    isaretlenen = yanit.json()
    assert isaretlenen["yolcu_gelmedi_mi"] is True
    assert isaretlenen["yolcu_gelmedi_tarihi"] is not None
    assert isaretlenen["yolcu_gelmedi_aciklamasi"] == "Yolcu sefere gelmedi"
    assert isaretlenen["durum"] == "aktif"
    assert isaretlenen["id"] == bilet["id"]

    koltuklar = client.get(f"/seferler/{sefer_id}/koltuklar", headers=gise_headers).json()
    koltuk_1 = next(k for k in koltuklar if k["koltuk_no"] == 1)
    assert koltuk_1["durum"] == "satildi"


def test_zaten_gelmedi_isaretli_bilet_tekrar_isaretlenemez(client):
    op_headers = _headers(client, "operasyon@esturizm.test")
    gise_headers = _headers(client, "gise@esturizm.test")
    sefer_id, hat_id = _yeni_sefer_olustur(client, op_headers)
    duraklar = _duraklari_bul(client, gise_headers, hat_id)
    _bilet_kes(client, gise_headers, sefer_id, duraklar)

    ilk = client.post(f"/seferler/{sefer_id}/koltuklar/1/gelmedi", json={}, headers=gise_headers)
    assert ilk.status_code == 200, ilk.text

    ikinci = client.post(f"/seferler/{sefer_id}/koltuklar/1/gelmedi", json={}, headers=gise_headers)
    assert ikinci.status_code == 409


def test_olmayan_bilet_gelmedi_isaretlenemez(client):
    op_headers = _headers(client, "operasyon@esturizm.test")
    sefer_id, _ = _yeni_sefer_olustur(client, op_headers)

    yanit = client.post(f"/seferler/{sefer_id}/koltuklar/1/gelmedi", json={}, headers=op_headers)
    assert yanit.status_code == 404


def test_iptal_edilmis_bilet_gelmedi_isaretlenemez(client):
    op_headers = _headers(client, "operasyon@esturizm.test")
    gise_headers = _headers(client, "gise@esturizm.test")
    sefer_id, hat_id = _yeni_sefer_olustur(client, op_headers)
    duraklar = _duraklari_bul(client, gise_headers, hat_id)
    _bilet_kes(client, gise_headers, sefer_id, duraklar)
    client.post(f"/seferler/{sefer_id}/koltuklar/1/bilet-iptal", json={}, headers=gise_headers)

    yanit = client.post(f"/seferler/{sefer_id}/koltuklar/1/gelmedi", json={}, headers=gise_headers)
    assert yanit.status_code == 404


def test_muhasebe_gelmedi_isaretleyemez(client):
    op_headers = _headers(client, "operasyon@esturizm.test")
    gise_headers = _headers(client, "gise@esturizm.test")
    muhasebe_headers = _headers(client, "muhasebe@esturizm.test")
    sefer_id, hat_id = _yeni_sefer_olustur(client, op_headers)
    duraklar = _duraklari_bul(client, gise_headers, hat_id)
    _bilet_kes(client, gise_headers, sefer_id, duraklar)

    yanit = client.post(
        f"/seferler/{sefer_id}/koltuklar/1/gelmedi", json={}, headers=muhasebe_headers
    )
    assert yanit.status_code == 403


def test_sefer_bildirilmemisse_gelmedi_bildirimi_denenmiyor(client, monkeypatch):
    """Izole hattin unet_guzergah_kodu'nun hep bos olmasi sayesinde bu sefer
    ASLA U-ETDS'ye bildirilmiyor - dolayisiyla gelmedi bildirimi de hic
    denenmemeli."""

    def _cagrilirsa_patla(**_):
        raise AssertionError("sefer bildirilmemisken yolcu_gelmedi_bildir HIC cagrilmamali")

    monkeypatch.setattr("app.uetds_bildirim.uetds_client.yolcu_gelmedi_bildir", _cagrilirsa_patla)

    op_headers = _headers(client, "operasyon@esturizm.test")
    gise_headers = _headers(client, "gise@esturizm.test")
    sefer_id, hat_id = _yeni_sefer_olustur(client, op_headers)
    duraklar = _duraklari_bul(client, gise_headers, hat_id)
    _bilet_kes(client, gise_headers, sefer_id, duraklar)

    yanit = client.post(f"/seferler/{sefer_id}/koltuklar/1/gelmedi", json={}, headers=gise_headers)
    # En onemli iddia: monkeypatch "cagrilirsa patla" dedi ve patlamadi - yani
    # gercekten cagrilmadi, isaretleme yine de basarili oldu (200).
    assert yanit.status_code == 200, yanit.text
