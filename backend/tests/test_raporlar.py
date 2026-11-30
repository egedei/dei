"""Faz 2, Hafta 13: sefer bazli doluluk orani + gelir raporu. Her test kendi izole
aracini + seferini kurar (seed'in paylasilan sefer/aracina hicbir sekilde
guvenmiyoruz) - boylece hesaplanan sayilar (doluluk orani, toplam gelir) baska
testlerin ya da elle yapilan gise denemelerinin biriktirdigi biletlerden
ETKILENMEZ, her zaman tam olarak beklenen degeri verir."""

import uuid


def _giris_yap(client, email: str, sifre: str = "test1234") -> str:
    yanit = client.post("/auth/login", data={"username": email, "password": sifre})
    assert yanit.status_code == 200, yanit.text
    return yanit.json()["access_token"]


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


def _bilet_kes(client, sefer_id: int, hat_id: int, koltuk_no: int):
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
            "yolcu_ad_soyad": "Rapor Testi Yolcusu",
            "yolcu_tc_kimlik_no": "10000000146",
            "cinsiyet": "E",
        },
        headers=headers,
    )
    assert yanit.status_code == 201, yanit.text
    return yanit.json()


def test_sefer_ozeti_doluluk_ve_geliri_dogru_hesapliyor(client):
    sefer_id, hat_id = _yeni_arac_ve_sefer(client, koltuk_sayisi=4)
    _bilet_kes(client, sefer_id, hat_id, koltuk_no=1)

    token = _giris_yap(client, "operasyon@esturizm.test")
    headers = {"Authorization": f"Bearer {token}"}
    ozetler = client.get("/raporlar/sefer-ozeti", headers=headers).json()
    ozet = next(o for o in ozetler if o["sefer_id"] == sefer_id)

    assert ozet["koltuk_sayisi"] == 4
    assert ozet["satilan_koltuk_sayisi"] == 1
    assert ozet["doluluk_orani"] == 25.0
    assert ozet["toplam_gelir"] == "200.00"


def test_arac_atanmamis_seferin_doluluk_orani_sifir(client):
    op_token = _giris_yap(client, "operasyon@esturizm.test")
    op_headers = {"Authorization": f"Bearer {op_token}"}
    hat = client.get("/hatlar", headers=op_headers).json()[0]
    sefer = client.post(
        "/seferler",
        json={"hat_id": hat["id"], "kalkis_zamani": "2027-06-02T09:00:00Z"},
        headers=op_headers,
    ).json()

    ozetler = client.get("/raporlar/sefer-ozeti", headers=op_headers).json()
    ozet = next(o for o in ozetler if o["sefer_id"] == sefer["id"])

    assert ozet["koltuk_sayisi"] is None
    assert ozet["satilan_koltuk_sayisi"] == 0
    assert ozet["doluluk_orani"] == 0.0
    assert ozet["toplam_gelir"] == "0.00"


def test_gise_raporu_goremez(client):
    token = _giris_yap(client, "gise@esturizm.test")
    headers = {"Authorization": f"Bearer {token}"}
    yanit = client.get("/raporlar/sefer-ozeti", headers=headers)
    assert yanit.status_code == 403


def test_muhasebe_raporu_gorebilir(client):
    token = _giris_yap(client, "muhasebe@esturizm.test")
    headers = {"Authorization": f"Bearer {token}"}
    yanit = client.get("/raporlar/sefer-ozeti", headers=headers)
    assert yanit.status_code == 200


def test_baslangic_bitis_ile_filtrelenebiliyor(client):
    sefer_id, _ = _yeni_arac_ve_sefer(client, kalkis_zamani="2030-01-01T09:00:00Z")

    token = _giris_yap(client, "operasyon@esturizm.test")
    headers = {"Authorization": f"Bearer {token}"}

    icinde = client.get(
        "/raporlar/sefer-ozeti",
        params={"baslangic": "2029-01-01T00:00:00Z"},
        headers=headers,
    ).json()
    assert any(o["sefer_id"] == sefer_id for o in icinde)

    disinda = client.get(
        "/raporlar/sefer-ozeti",
        params={"baslangic": "2031-01-01T00:00:00Z"},
        headers=headers,
    ).json()
    assert not any(o["sefer_id"] == sefer_id for o in disinda)


# 4 Ekim 2026 (Ege, "firma sahibi subelere gore satis analizlerini de gormek
# istiyor" istegi): GET /raporlar/sube-ozeti testleri. Yukaridaki _bilet_kes
# yardimcisi KASITLI OLARAK kullanilmadi - o yardimci "fiyat" alanini hic
# gondermiyor, ki bu artik (28 Eylul 2026 degisikligi sonrasi) backend
# tarafinda ZORUNLU (bkz. schemas.py::BiletKes docstring'i) - o yuzden
# asagidaki yeni testler KENDI, fiyat'i acikca gonderen bilet-kes cagrisini
# kullaniyor (test_bilet.py'deki tavan-fiyat testleriyle AYNI desen).


def _yeni_sube_ve_kullanici(client, sahip_headers, rol: str = "gise"):
    """Kendi izole subesini + o subeye bagli, atilabilir kullanicisini
    olusturur - (sube_id, email, kullanici_id) doner."""
    sube = client.post(
        "/subeler",
        json={"ad": f"Rapor Test Sube {uuid.uuid4().hex[:8]}"},
        headers=sahip_headers,
    ).json()
    email = f"rapor-sube-test-{uuid.uuid4().hex[:10]}@esturizm.test"
    kullanici = client.post(
        "/kullanicilar",
        json={
            "email": email,
            "sifre": "test1234",
            "ad_soyad": "Rapor Sube Test",
            "rol": rol,
            "sube_id": sube["id"],
        },
        headers=sahip_headers,
    ).json()
    return sube["id"], email, kullanici["id"]


def test_sube_ozeti_bilet_gelirini_dogru_subeye_atfediyor(client):
    sahip_token = _giris_yap(client, "sahip@esturizm.test")
    sahip_headers = {"Authorization": f"Bearer {sahip_token}"}
    sube_id, gise_email, _ = _yeni_sube_ve_kullanici(client, sahip_headers)

    sefer_id, hat_id = _yeni_arac_ve_sefer(client, koltuk_sayisi=4)

    gise_token = _giris_yap(client, gise_email)
    gise_headers = {"Authorization": f"Bearer {gise_token}"}
    duraklar = next(
        h for h in client.get("/hatlar", headers=gise_headers).json() if h["id"] == hat_id
    )["duraklar"]
    kilit = client.post(f"/seferler/{sefer_id}/koltuklar/1/kilitle", headers=gise_headers).json()
    bilet = client.post(
        f"/seferler/{sefer_id}/koltuklar/1/bilet-kes",
        json={
            "kilit_id": kilit["kilit_id"],
            "binis_durak_id": duraklar[0]["id"],
            "inis_durak_id": duraklar[-1]["id"],
            "kanal": "gise",
            "yolcu_telefon": "05551234567",
            "odeme_yontemi": "nakit",
            "yolcu_ad_soyad": "Sube Rapor Testi",
            "yolcu_tc_kimlik_no": "10000000148",
            "cinsiyet": "K",
            "fiyat": 150,
        },
        headers=gise_headers,
    )
    assert bilet.status_code == 201, bilet.text

    ozetler = client.get("/raporlar/sube-ozeti", headers=sahip_headers).json()
    ozet = next(o for o in ozetler if o["sube_id"] == sube_id)
    assert ozet["kullanici_sayisi"] == 1
    assert ozet["bilet_sayisi"] == 1
    assert ozet["bilet_geliri"] == "150.00"
    assert ozet["toplam_gelir"] == "150.00"


def test_gise_sube_ozeti_goremez(client):
    token = _giris_yap(client, "gise@esturizm.test")
    headers = {"Authorization": f"Bearer {token}"}
    yanit = client.get("/raporlar/sube-ozeti", headers=headers)
    assert yanit.status_code == 403


def test_muhasebe_sube_ozeti_gorebilir(client):
    token = _giris_yap(client, "muhasebe@esturizm.test")
    headers = {"Authorization": f"Bearer {token}"}
    yanit = client.get("/raporlar/sube-ozeti", headers=headers)
    assert yanit.status_code == 200
