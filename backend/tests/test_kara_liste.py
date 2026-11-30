"""16 Eylul 2026 (Oasis sentezi): Kara Liste modulu - riskli kimlik engelleme
+ engellenen denemelerin audit izi. Yazma yetki_gerekli(KARA_LISTE_YONET)
(seed.py'de sadece sahip/operasyon), goruntuleme yetki_gerekli(
KARA_LISTE_GORUNTULE) (sahip/operasyon/gise)."""

import uuid


def _giris_yap(client, email: str, sifre: str = "test1234") -> str:
    yanit = client.post("/auth/login", data={"username": email, "password": sifre})
    assert yanit.status_code == 200, yanit.text
    return yanit.json()["access_token"]


def _headers(client, email):
    return {"Authorization": f"Bearer {_giris_yap(client, email)}"}


def _benzersiz_tc() -> str:
    # Gercek bir TC algoritmasi dogrulanmiyor (backend'de de yok) - sadece
    # testler arasi cakismayi onlemek icin benzersiz 11 haneli bir deger.
    return str(uuid.uuid4().int)[:11]


def _yeni_sefer_olustur(client, op_headers, koltuk_sayisi: int = 4) -> tuple[int, int]:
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
        json={"hat_id": hat["id"], "kalkis_zamani": "2027-08-01T09:00:00Z", "arac_id": arac["id"]},
        headers=op_headers,
    ).json()
    return sefer["id"], hat["id"]


def _duraklari_bul(client, headers, hat_id: int) -> list[dict]:
    hatlar = client.get("/hatlar", headers=headers).json()
    hat = next(h for h in hatlar if h["id"] == hat_id)
    return hat["duraklar"]


def test_gise_kara_listeye_kayit_ekleyemez(client):
    yanit = client.post(
        "/kara-liste",
        json={"tip": "tc", "kimlik": _benzersiz_tc(), "neden": "test"},
        headers=_headers(client, "gise@esturizm.test"),
    )
    assert yanit.status_code == 403, yanit.text


def test_operasyon_kara_listeye_kayit_ekleyebilir(client):
    yanit = client.post(
        "/kara-liste",
        json={"tip": "tc", "kimlik": _benzersiz_tc(), "neden": "gecmiste sorun cikardi"},
        headers=_headers(client, "operasyon@esturizm.test"),
    )
    assert yanit.status_code == 201, yanit.text
    kayit = yanit.json()
    assert kayit["durum"] == "aktif"


def test_gise_kara_listeyi_goruntuleyebilir(client):
    yanit = client.get("/kara-liste", headers=_headers(client, "gise@esturizm.test"))
    assert yanit.status_code == 200, yanit.text


def test_ayni_kimlik_icin_ikinci_aktif_kayit_reddedilir(client):
    headers = _headers(client, "operasyon@esturizm.test")
    tc = _benzersiz_tc()
    ilk = client.post(
        "/kara-liste", json={"tip": "tc", "kimlik": tc, "neden": "ilk"}, headers=headers
    )
    assert ilk.status_code == 201, ilk.text

    ikinci = client.post(
        "/kara-liste", json={"tip": "tc", "kimlik": tc, "neden": "ikinci"}, headers=headers
    )
    assert ikinci.status_code == 409, ikinci.text


def test_gecersiz_tip_reddedilir(client):
    yanit = client.post(
        "/kara-liste",
        json={"tip": "gecersiz", "kimlik": "12345", "neden": "test"},
        headers=_headers(client, "operasyon@esturizm.test"),
    )
    assert yanit.status_code == 400, yanit.text


def test_kara_listedeki_tc_ile_bilet_kesilemez_ve_deneme_kaydedilir(client):
    op_headers = _headers(client, "operasyon@esturizm.test")
    gise_headers = _headers(client, "gise@esturizm.test")
    tc = _benzersiz_tc()

    kayit = client.post(
        "/kara-liste",
        json={"tip": "tc", "kimlik": tc, "neden": "riskli yolcu"},
        headers=op_headers,
    ).json()

    sefer_id, hat_id = _yeni_sefer_olustur(client, op_headers)
    duraklar = _duraklari_bul(client, gise_headers, hat_id)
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
            "yolcu_ad_soyad": "Riskli Yolcu",
            "yolcu_tc_kimlik_no": tc,
            "cinsiyet": "E",
        },
        headers=gise_headers,
    )
    assert yanit.status_code == 403, yanit.text

    denemeler = client.get(f"/kara-liste/{kayit['id']}/denemeler", headers=op_headers).json()
    assert len(denemeler) == 1
    assert denemeler[0]["sefer_id"] == sefer_id
    assert denemeler[0]["koltuk_no"] == 1

    # Reddedilen deneme kilidi TUKETMEDI (kara liste kontrolu kilidi_ac()'tan
    # ONCE calisiyor - bkz. app/routers/bilet.py::bilet_kes), o yuzden AYNI
    # koltugun kilidi 3dk boyunca hala tutuluyor olabilir (Redis SET NX).
    # Bunu test kirilganligina (bilinen test_kilit.py TTL yarisiyla ayni sebep)
    # sebep olmadan dogrulamak icin FARKLI bir koltuk kullaniyoruz - amac zaten
    # "kara liste engelledigi koltugu FIILEN satmadi" degil, "kara liste
    # kontrolu sistemin geri kalanini bozmuyor" - normal bir yolcu hala
    # rahatca satin alabiliyor.
    kilit2 = client.post(f"/seferler/{sefer_id}/koltuklar/2/kilitle", headers=gise_headers).json()
    normal_satis = client.post(
        f"/seferler/{sefer_id}/koltuklar/2/bilet-kes",
        json={
            "kilit_id": kilit2["kilit_id"],
            "binis_durak_id": duraklar[0]["id"],
            "inis_durak_id": duraklar[-1]["id"],
            "kanal": "gise",
            "yolcu_telefon": "05551234567",
            "fiyat": 200,
            "odeme_yontemi": "nakit",
            "yolcu_ad_soyad": "Normal Yolcu",
            "yolcu_tc_kimlik_no": _benzersiz_tc(),
            "cinsiyet": "K",
        },
        headers=gise_headers,
    )
    assert normal_satis.status_code == 201, normal_satis.text


def test_pasife_alinan_kayit_artik_engellemiyor(client):
    op_headers = _headers(client, "operasyon@esturizm.test")
    gise_headers = _headers(client, "gise@esturizm.test")
    tc = _benzersiz_tc()

    kayit = client.post(
        "/kara-liste", json={"tip": "tc", "kimlik": tc, "neden": "test"}, headers=op_headers
    ).json()
    guncelle = client.patch(
        f"/kara-liste/{kayit['id']}", json={"durum": "pasif"}, headers=op_headers
    )
    assert guncelle.status_code == 200, guncelle.text
    assert guncelle.json()["durum"] == "pasif"

    sefer_id, hat_id = _yeni_sefer_olustur(client, op_headers)
    duraklar = _duraklari_bul(client, gise_headers, hat_id)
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
            "yolcu_ad_soyad": "Artik Serbest",
            "yolcu_tc_kimlik_no": tc,
            "cinsiyet": "E",
        },
        headers=gise_headers,
    )
    assert yanit.status_code == 201, yanit.text


def test_olmayan_kayit_404(client):
    yanit = client.get("/kara-liste/999999", headers=_headers(client, "operasyon@esturizm.test"))
    assert yanit.status_code == 404, yanit.text
