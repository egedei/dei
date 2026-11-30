"""16 Eylul 2026 (Oasis sentezi): Rapor Katalogu + somut ilk raporlar (Ileri
Tarihli Satislar, Son Dakika Biletleri, Aboneye Satislar, Iadeler). Hepsi
yetki_gerekli(RAPOR_GORUNTULE) - seed.py'de sadece operasyon/muhasebe/sahip
(gise'de yok, mevcut sefer-ozeti ucuyla AYNI erisim niyeti). Her test kendi
izole sefer/bilet'ini olusturur - seed'deki paylasilan sefer/biletlerle
cakismasin diye."""

import uuid
from datetime import UTC, datetime, timedelta


def _giris_yap(client, email: str, sifre: str = "test1234") -> str:
    yanit = client.post("/auth/login", data={"username": email, "password": sifre})
    assert yanit.status_code == 200, yanit.text
    return yanit.json()["access_token"]


def _headers(client, email):
    return {"Authorization": f"Bearer {_giris_yap(client, email)}"}


def _iso(dt: datetime) -> str:
    return dt.strftime("%Y-%m-%dT%H:%M:%SZ")


def _sefer_olustur(
    client, op_headers, kalkis_zamani: datetime, koltuk_sayisi: int = 4
) -> tuple[int, int]:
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
        json={"hat_id": hat["id"], "kalkis_zamani": _iso(kalkis_zamani), "arac_id": arac["id"]},
        headers=op_headers,
    ).json()
    return sefer["id"], hat["id"]


def _duraklari_bul(client, headers, hat_id: int) -> list[dict]:
    hatlar = client.get("/hatlar", headers=headers).json()
    hat = next(h for h in hatlar if h["id"] == hat_id)
    return hat["duraklar"]


def _bilet_kes(client, gise_headers, sefer_id, hat_id, koltuk_no=1, ekstra=None) -> dict:
    duraklar = _duraklari_bul(client, gise_headers, hat_id)
    kilit = client.post(
        f"/seferler/{sefer_id}/koltuklar/{koltuk_no}/kilitle", headers=gise_headers
    ).json()
    govde = {
        "kilit_id": kilit["kilit_id"],
        "binis_durak_id": duraklar[0]["id"],
        "inis_durak_id": duraklar[-1]["id"],
        "kanal": "gise",
        "yolcu_telefon": "05551234567",
        "fiyat": 200,
        "odeme_yontemi": "nakit",
        "yolcu_ad_soyad": "Rapor Test",
        "yolcu_tc_kimlik_no": str(uuid.uuid4().int)[:11],
        "cinsiyet": "E",
    }
    if ekstra:
        govde.update(ekstra)
    yanit = client.post(
        f"/seferler/{sefer_id}/koltuklar/{koltuk_no}/bilet-kes", json=govde, headers=gise_headers
    )
    assert yanit.status_code == 201, yanit.text
    return yanit.json()


def test_gise_raporlari_goremez(client):
    yanit = client.get("/raporlar/katalog", headers=_headers(client, "gise@esturizm.test"))
    assert yanit.status_code == 403, yanit.text


def test_katalog_bes_giris_iceriyor(client):
    yanit = client.get("/raporlar/katalog", headers=_headers(client, "operasyon@esturizm.test"))
    assert yanit.status_code == 200, yanit.text
    anahtarlar = {g["anahtar"] for g in yanit.json()}
    assert anahtarlar == {
        "sefer-ozeti",
        "ileri-tarihli-satislar",
        "son-dakika-biletleri",
        "aboneye-satislar",
        "iadeler",
    }


def test_ileri_tarihli_satislar_raporu(client):
    op_headers = _headers(client, "operasyon@esturizm.test")
    gise_headers = _headers(client, "gise@esturizm.test")

    gelecek = datetime.now(UTC) + timedelta(days=30)
    sefer_id, hat_id = _sefer_olustur(client, op_headers, gelecek)
    bilet = _bilet_kes(client, gise_headers, sefer_id, hat_id)

    rapor = client.get("/raporlar/ileri-tarihli-satislar", headers=op_headers).json()
    assert any(b["id"] == bilet["id"] for b in rapor)


def test_son_dakika_biletleri_raporu(client):
    op_headers = _headers(client, "operasyon@esturizm.test")
    gise_headers = _headers(client, "gise@esturizm.test")

    # Kalkisa 30 dakika kalmis bir sefer - varsayilan esik (2 saat) altinda,
    # "son dakika" sayilmali.
    yakin = datetime.now(UTC) + timedelta(minutes=30)
    yakin_sefer_id, yakin_hat_id = _sefer_olustur(client, op_headers, yakin)
    son_dakika_bilet = _bilet_kes(client, gise_headers, yakin_sefer_id, yakin_hat_id)

    # 30 gun sonrasi icin - esigin cok disinda, "son dakika" SAYILMAMALI.
    uzak = datetime.now(UTC) + timedelta(days=30)
    uzak_sefer_id, uzak_hat_id = _sefer_olustur(client, op_headers, uzak)
    uzak_bilet = _bilet_kes(client, gise_headers, uzak_sefer_id, uzak_hat_id)

    rapor = client.get("/raporlar/son-dakika-biletleri", headers=op_headers).json()
    idler = {b["id"] for b in rapor}
    assert son_dakika_bilet["id"] in idler
    assert uzak_bilet["id"] not in idler


def test_aboneye_satislar_raporu(client):
    op_headers = _headers(client, "operasyon@esturizm.test")
    gise_headers = _headers(client, "gise@esturizm.test")

    abone = client.post(
        "/aboneler", json={"ad_soyad": f"Rapor Abone {uuid.uuid4().hex[:6]}"}, headers=gise_headers
    ).json()

    gelecek = datetime.now(UTC) + timedelta(days=10)
    sefer_id, hat_id = _sefer_olustur(client, op_headers, gelecek)
    aboneli_bilet = _bilet_kes(
        client, gise_headers, sefer_id, hat_id, koltuk_no=1, ekstra={"abone_id": abone["id"]}
    )
    abonesiz_bilet = _bilet_kes(client, gise_headers, sefer_id, hat_id, koltuk_no=2)

    rapor = client.get("/raporlar/aboneye-satislar", headers=op_headers).json()
    idler = {b["id"] for b in rapor}
    assert aboneli_bilet["id"] in idler
    assert abonesiz_bilet["id"] not in idler


def test_iadeler_raporu(client):
    op_headers = _headers(client, "operasyon@esturizm.test")
    gise_headers = _headers(client, "gise@esturizm.test")

    gelecek = datetime.now(UTC) + timedelta(days=10)
    sefer_id, hat_id = _sefer_olustur(client, op_headers, gelecek)
    bilet = _bilet_kes(client, gise_headers, sefer_id, hat_id)

    rapor_oncesi = client.get("/raporlar/iadeler", headers=op_headers).json()
    assert not any(b["id"] == bilet["id"] for b in rapor_oncesi)

    client.post(
        f"/seferler/{sefer_id}/koltuklar/1/bilet-iptal",
        json={"iptal_aciklamasi": "rapor testi"},
        headers=gise_headers,
    )

    rapor_sonrasi = client.get("/raporlar/iadeler", headers=op_headers).json()
    assert any(b["id"] == bilet["id"] and b["durum"] == "iptal" for b in rapor_sonrasi)
