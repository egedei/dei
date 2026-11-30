"""Faz 2, Hafta 14: cok kanalli gelir-gider defteri. Gise satislari bilet_kes
tarafindan otomatik yazilir (bkz. test_gise_satisi_otomatik_gelir_kaydi_olusturur);
dis kanal (obilet/turna) ve gider kayitlari muhasebe tarafindan elle girilir."""

import uuid


def _giris_yap(client, email: str, sifre: str = "test1234") -> str:
    yanit = client.post("/auth/login", data={"username": email, "password": sifre})
    assert yanit.status_code == 200, yanit.text
    return yanit.json()["access_token"]


def _muhasebe_headers(client):
    token = _giris_yap(client, "muhasebe@esturizm.test")
    return {"Authorization": f"Bearer {token}"}


def _yeni_arac_ve_sefer(
    client, koltuk_sayisi: int = 4, kalkis_zamani: str = "2027-06-01T09:00:00Z"
):
    """(sefer_id, hat_id) doner - kendi izole aracini + seferini kurar."""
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
        json={"hat_id": hat["id"], "kalkis_zamani": kalkis_zamani, "arac_id": arac["id"]},
        headers=op_headers,
    ).json()

    return sefer["id"], hat["id"]


def _bilet_kes(client, sefer_id: int, hat_id: int, koltuk_no: int = 1):
    token = _giris_yap(client, "gise@esturizm.test")
    headers = {"Authorization": f"Bearer {token}"}
    duraklar = next(h for h in client.get("/hatlar", headers=headers).json() if h["id"] == hat_id)[
        "duraklar"
    ]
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
            "yolcu_ad_soyad": "Gelir-Gider Testi Yolcusu",
            "yolcu_tc_kimlik_no": "10000000146",
            "cinsiyet": "E",
        },
        headers=headers,
    )
    assert yanit.status_code == 201, yanit.text
    return yanit.json()


def test_gise_satisi_otomatik_gelir_kaydi_olusturur(client):
    sefer_id, hat_id = _yeni_arac_ve_sefer(client)
    bilet = _bilet_kes(client, sefer_id, hat_id)

    kayitlar = client.get("/gelir-gider", headers=_muhasebe_headers(client)).json()
    kayit = next(k for k in kayitlar if k["bilet_id"] == bilet["id"])

    assert kayit["tur"] == "gelir"
    assert kayit["kaynak"] == "gise"
    assert kayit["tutar"] == "200.00"
    assert bilet["bilet_no"] in kayit["aciklama"]


def test_dis_satis_aktarilabiliyor(client):
    yanit = client.post(
        "/gelir-gider/dis-satis-aktar",
        json=[
            {
                "kaynak": "obilet",
                "tutar": "150.50",
                "aciklama": "obilet gunluk aktarim",
                "tarih": "2027-06-01T10:00:00Z",
            },
            {
                "kaynak": "turna",
                "tutar": "75.25",
                "aciklama": "turna gunluk aktarim",
                "tarih": "2027-06-01T10:00:00Z",
            },
        ],
        headers=_muhasebe_headers(client),
    )
    assert yanit.status_code == 201, yanit.text
    olusturulanlar = yanit.json()
    assert len(olusturulanlar) == 2
    assert {k["kaynak"] for k in olusturulanlar} == {"obilet", "turna"}
    assert all(k["tur"] == "gelir" for k in olusturulanlar)
    assert all(k["bilet_id"] is None for k in olusturulanlar)


def test_gecersiz_kaynak_ile_dis_satis_reddedilir(client):
    yanit = client.post(
        "/gelir-gider/dis-satis-aktar",
        json=[
            {
                "kaynak": "baska-bir-firma",
                "tutar": "100.00",
                "aciklama": "gecersiz kaynak",
                "tarih": "2027-06-01T10:00:00Z",
            }
        ],
        headers=_muhasebe_headers(client),
    )
    assert yanit.status_code == 400


def test_gise_dis_satis_aktaramaz(client):
    token = _giris_yap(client, "gise@esturizm.test")
    headers = {"Authorization": f"Bearer {token}"}
    yanit = client.post(
        "/gelir-gider/dis-satis-aktar",
        json=[
            {
                "kaynak": "obilet",
                "tutar": "100.00",
                "aciklama": "gise deneme",
                "tarih": "2027-06-01T10:00:00Z",
            }
        ],
        headers=headers,
    )
    assert yanit.status_code == 403


def test_gider_eklenebiliyor(client):
    yanit = client.post(
        "/gelir-gider/gider-ekle",
        json={"tutar": "500.00", "aciklama": "Yakit gideri", "tarih": "2027-06-01T08:00:00Z"},
        headers=_muhasebe_headers(client),
    )
    assert yanit.status_code == 201, yanit.text
    kayit = yanit.json()
    assert kayit["tur"] == "gider"
    assert kayit["kaynak"] == "manuel"
    assert kayit["tutar"] == "500.00"


def test_gise_gider_ekleyemez(client):
    token = _giris_yap(client, "gise@esturizm.test")
    headers = {"Authorization": f"Bearer {token}"}
    yanit = client.post(
        "/gelir-gider/gider-ekle",
        json={"tutar": "500.00", "aciklama": "Yakit gideri", "tarih": "2027-06-01T08:00:00Z"},
        headers=headers,
    )
    assert yanit.status_code == 403


def test_gelir_gider_listesi_tur_ile_filtrelenebiliyor(client):
    headers = _muhasebe_headers(client)
    client.post(
        "/gelir-gider/gider-ekle",
        json={
            "tutar": "321.00",
            "aciklama": "Filtre testi gideri",
            "tarih": "2027-06-05T08:00:00Z",
        },
        headers=headers,
    )

    yanit = client.get("/gelir-gider", params={"tur": "gider"}, headers=headers)
    assert yanit.status_code == 200
    kayitlar = yanit.json()
    assert len(kayitlar) > 0
    assert all(k["tur"] == "gider" for k in kayitlar)


def test_gelir_gider_listesi_kaynak_ile_filtrelenebiliyor(client):
    headers = _muhasebe_headers(client)
    client.post(
        "/gelir-gider/dis-satis-aktar",
        json=[
            {
                "kaynak": "turna",
                "tutar": "88.00",
                "aciklama": "Kaynak filtresi testi",
                "tarih": "2027-06-06T10:00:00Z",
            }
        ],
        headers=headers,
    )

    yanit = client.get("/gelir-gider", params={"kaynak": "turna"}, headers=headers)
    assert yanit.status_code == 200
    kayitlar = yanit.json()
    assert len(kayitlar) > 0
    assert all(k["kaynak"] == "turna" for k in kayitlar)


def test_gise_gelir_gider_listesini_goremez(client):
    token = _giris_yap(client, "gise@esturizm.test")
    headers = {"Authorization": f"Bearer {token}"}
    yanit = client.get("/gelir-gider", headers=headers)
    assert yanit.status_code == 403
