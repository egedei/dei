"""Faz 3, Hafta 18: sefer/personel/yolcu bildirimlerinin otomatik tetiklenmesi
icin testler.

Bilincli tasarim karari (Hafta 17'deki gibi): bu testler GERCEK bakanlik
sunucusuna baglanmiyor - app.uetds_client fonksiyonlari monkeypatch ile
sahteleniyor (app.uetds_bildirim modulu icindeki referans uzerinden).

Bilincli izolasyon karari: her test KENDI hattini POST /hatlar ile olusturur
(seed'deki PAYLASILAN hatti asla degistirmiyoruz) - cunku bir hatta bir kere
unet_guzergah_kodu/tahmini_sure_saat yazilirsa, o hattaki HERHANGI bir sefer
atamasi bundan sonra otomatik U-ETDS bildirimi DENEMEYE calisir; paylasilan
seed hattini degistirmek, bu dosyanin disindaki testlerin (test_operasyon.py
vb.) sessizce GERCEK ag istegi atmasina yol acabilirdi."""

import uuid


def _giris_yap(client, email: str, sifre: str = "test1234") -> str:
    yanit = client.post("/auth/login", data={"username": email, "password": sifre})
    assert yanit.status_code == 200, yanit.text
    return yanit.json()["access_token"]


def _op_headers(client):
    token = _giris_yap(client, "operasyon@esturizm.test")
    return {"Authorization": f"Bearer {token}"}


def _sahip_headers(client):
    token = _giris_yap(client, "sahip@esturizm.test")
    return {"Authorization": f"Bearer {token}"}


def _gise_headers(client):
    token = _giris_yap(client, "gise@esturizm.test")
    return {"Authorization": f"Bearer {token}"}


def _izole_hat_olustur(client, headers, kodu_ve_sure_dolu: bool = True) -> dict:
    veri = {"ad": f"Test Hat {uuid.uuid4().hex[:6]}"}
    if kodu_ve_sure_dolu:
        veri["unet_guzergah_kodu"] = "99999"
        veri["tahmini_sure_saat"] = "5.50"
    return client.post("/hatlar", json=veri, headers=headers).json()


def _izole_arac_olustur(client, headers) -> dict:
    return client.post(
        "/araclar",
        json={
            "plaka": f"TEST {uuid.uuid4().hex[:6].upper()}",
            "koltuk_duzeni": "2+1",
            "koltuk_sayisi": 4,
        },
        headers=headers,
    ).json()


def _izole_sefer_olustur(client, headers, hat_id: int) -> dict:
    return client.post(
        "/seferler",
        json={"hat_id": hat_id, "kalkis_zamani": "2027-07-01T09:00:00Z"},
        headers=headers,
    ).json()


def _izole_personel_olustur(client, headers, gorev: str = "sofor") -> dict:
    return client.post(
        "/personel",
        json={
            "ad_soyad": "Test Personel",
            "telefon": "05551112233",
            "gorev": gorev,
            "tc_kimlik_no": "10000000146",
            "cinsiyet": "E",
            "belge_gecerlilik_tarihi": "2030-01-01T00:00:00Z",
            "dogum_tarihi": "1985-01-01",
        },
        headers=headers,
    ).json()


def test_hat_olusturma_ve_guncelleme(client):
    headers = _op_headers(client)
    hat = client.post(
        "/hatlar", json={"ad": f"Yeni Hat {uuid.uuid4().hex[:6]}"}, headers=headers
    ).json()
    assert hat["unet_guzergah_kodu"] is None

    yanit = client.patch(
        f"/hatlar/{hat['id']}",
        json={"unet_guzergah_kodu": "51673", "tahmini_sure_saat": "6.00"},
        headers=headers,
    )
    assert yanit.status_code == 200, yanit.text
    guncel = yanit.json()
    assert guncel["unet_guzergah_kodu"] == "51673"
    assert guncel["tahmini_sure_saat"] == "6.00"


def test_gise_hat_guncelleyemez(client):
    headers = _gise_headers(client)
    yanit = client.patch("/hatlar/1", json={"unet_guzergah_kodu": "1"}, headers=headers)
    assert yanit.status_code == 403


def test_sefer_atamasi_basarili_uetds_bildirimini_tetikliyor(client, monkeypatch):
    monkeypatch.setattr(
        "app.uetds_bildirim.uetds_client.sefer_bildir",
        lambda **_: (True, "Basarili.", "UETDS-REF-123"),
    )
    headers = _op_headers(client)
    hat = _izole_hat_olustur(client, headers)
    arac = _izole_arac_olustur(client, headers)
    sefer = _izole_sefer_olustur(client, headers, hat["id"])

    yanit = client.patch(
        f"/seferler/{sefer['id']}/atama", json={"arac_id": arac["id"]}, headers=headers
    )
    assert yanit.status_code == 200, yanit.text
    assert yanit.json()["uetds_sefer_referans_no"] == "UETDS-REF-123"

    bildirimler = client.get(
        "/uetds/bildirimler", params={"durum": "basarili"}, headers=_sahip_headers(client)
    ).json()
    assert any(
        b["sefer_id"] == sefer["id"]
        and b["tur"] == "sefer"
        and b["uetds_referans_no"] == "UETDS-REF-123"
        for b in bildirimler
    )


def test_hat_kodu_eksikse_bildirim_denenmiyor(client, monkeypatch):
    def _cagrilirsa_patla(**_):
        raise AssertionError("hat kodu/sure eksikken sefer_bildir HIC cagrilmamali")

    monkeypatch.setattr("app.uetds_bildirim.uetds_client.sefer_bildir", _cagrilirsa_patla)
    headers = _op_headers(client)
    hat = _izole_hat_olustur(client, headers, kodu_ve_sure_dolu=False)
    arac = _izole_arac_olustur(client, headers)
    sefer = _izole_sefer_olustur(client, headers, hat["id"])

    yanit = client.patch(
        f"/seferler/{sefer['id']}/atama", json={"arac_id": arac["id"]}, headers=headers
    )
    assert yanit.status_code == 200, yanit.text
    assert yanit.json()["uetds_sefer_referans_no"] is None


def test_sefer_bildirimi_basarisiz_olsa_da_atama_basarili(client, monkeypatch):
    monkeypatch.setattr(
        "app.uetds_bildirim.uetds_client.sefer_bildir",
        lambda **_: (False, "Bakanlik sunucusu hata dondurdu.", None),
    )
    headers = _op_headers(client)
    hat = _izole_hat_olustur(client, headers)
    arac = _izole_arac_olustur(client, headers)
    sefer = _izole_sefer_olustur(client, headers, hat["id"])

    yanit = client.patch(
        f"/seferler/{sefer['id']}/atama", json={"arac_id": arac["id"]}, headers=headers
    )
    # En onemli iddia: bakanlik/U-ETDS hatasi, GERCEK atama islemini asla
    # basarisiz kilmaz.
    assert yanit.status_code == 200, yanit.text
    assert yanit.json()["uetds_sefer_referans_no"] is None

    bildirimler = client.get(
        "/uetds/bildirimler", params={"durum": "hata"}, headers=_sahip_headers(client)
    ).json()
    assert any(
        b["sefer_id"] == sefer["id"]
        and b["tur"] == "sefer"
        and "Bakanlik sunucusu hata dondurdu." in (b["hata_mesaji"] or "")
        for b in bildirimler
    )


def test_personel_ataninca_bildirim_gonderiliyor(client, monkeypatch):
    monkeypatch.setattr(
        "app.uetds_bildirim.uetds_client.sefer_bildir",
        lambda **_: (True, "Basarili.", "UETDS-REF-PERSONEL"),
    )
    monkeypatch.setattr(
        "app.uetds_bildirim.uetds_client.personel_bildir",
        lambda **_: (True, "Basarili."),
    )
    headers = _op_headers(client)
    hat = _izole_hat_olustur(client, headers)
    arac = _izole_arac_olustur(client, headers)
    sofor = _izole_personel_olustur(client, headers, gorev="sofor")
    sefer = _izole_sefer_olustur(client, headers, hat["id"])

    yanit = client.patch(
        f"/seferler/{sefer['id']}/atama",
        json={"arac_id": arac["id"], "sofor_id": sofor["id"]},
        headers=headers,
    )
    assert yanit.status_code == 200, yanit.text

    bildirimler = client.get(
        "/uetds/bildirimler", params={"durum": "basarili"}, headers=_sahip_headers(client)
    ).json()
    assert any(
        b["sefer_id"] == sefer["id"] and b["tur"] == "personel" and b["personel_id"] == sofor["id"]
        for b in bildirimler
    )


def test_bilet_kesilince_sefer_bildirilmemisse_bildirim_atlaniyor(client, monkeypatch):
    """Tam mutlu senaryoyu (sefer basariyla bildirilmis + bilet kesilince
    yolcu_bilet_bildir cagriliyor) HTTP uzerinden izole test etmek, izole bir
    hattin duraklari/ucreti olmadigi icin (POST /hatlar bunlari olusturmuyor -
    bilincli kapsam disi, bkz. HatOlustur semasi) pratik degil: gercek bir bilet
    kesebilmek icin seed hattinin duraklarina/ucretine ihtiyac var, ama seed
    hattinin unet_guzergah_kodu'nu KALICI OLARAK degistirmek diger tum
    testlerin (test_operasyon.py vb.) sessizce gercek ag istegi atmasina yol
    acar (bkz. dosya basi docstring'i) - o yuzden bu riski almiyoruz.

    Bunun yerine burada, en az o kadar onemli olan GUARD CLAUSE'u dogruluyoruz:
    sefer HENUZ U-ETDS'ye bildirilmemisken (seed hattinin kodu bos oldugu icin
    hep boyle) bilet kesilirse, yolcu_bilet_bildir HIC CAGRILMAMALI - erken
    donup sessizce atlanmali. Tam mutlu senaryo Ege'nin kendi gercek
    terminalinde (Hafta 17'deki gibi) dogrulanacak."""

    def _cagrilirsa_patla(**_):
        raise AssertionError("sefer bildirilmemisken yolcu_bilet_bildir HIC cagrilmamali")

    monkeypatch.setattr("app.uetds_bildirim.uetds_client.yolcu_bilet_bildir", _cagrilirsa_patla)

    headers = _op_headers(client)
    gise_headers = _gise_headers(client)
    hat = client.get("/hatlar", headers=headers).json()[0]  # seed hatti - kodu HEP bos
    arac = _izole_arac_olustur(client, headers)
    sefer = client.post(
        "/seferler",
        json={"hat_id": hat["id"], "kalkis_zamani": "2027-08-01T09:00:00Z", "arac_id": arac["id"]},
        headers=headers,
    ).json()
    duraklar = hat["duraklar"]

    kilit = client.post(f"/seferler/{sefer['id']}/koltuklar/1/kilitle", headers=gise_headers).json()
    yanit = client.post(
        f"/seferler/{sefer['id']}/koltuklar/1/bilet-kes",
        json={
            "kilit_id": kilit["kilit_id"],
            "binis_durak_id": duraklar[0]["id"],
            "inis_durak_id": duraklar[-1]["id"],
            "kanal": "gise",
            "yolcu_telefon": "05551234567",
            "fiyat": 200,
            "odeme_yontemi": "nakit",
            "yolcu_ad_soyad": "Guard Clause Testi",
            "yolcu_tc_kimlik_no": "10000000146",
            "cinsiyet": "E",
        },
        headers=gise_headers,
    )
    # En onemli iddia: monkeypatch yukarida "cagrilirsa patla" dedi ve
    # patlamadi (assert yanit basarili) - yani gercekten cagrilmadi.
    assert yanit.status_code == 201, yanit.text


def test_bildirim_listesi_gise_rolu_giremiyor(client):
    yanit = client.get("/uetds/bildirimler", headers=_gise_headers(client))
    assert yanit.status_code == 403


def test_personel_olustururken_tc_kimlik_no_zorunlu(client):
    headers = _op_headers(client)
    yanit = client.post(
        "/personel",
        json={"ad_soyad": "Eksik Bilgili", "telefon": "05550000000", "gorev": "sofor"},
        headers=headers,
    )
    assert yanit.status_code == 422


def test_bilet_kesme_cinsiyet_ve_tc_kimlik_no_zorunlu(client):
    headers = _gise_headers(client)
    yanit = client.post(
        "/seferler/1/koltuklar/1/bilet-kes",
        json={
            "kilit_id": "onemli-degil",
            "binis_durak_id": 1,
            "inis_durak_id": 2,
            "kanal": "gise",
            "yolcu_telefon": "05551234567",
            "fiyat": 200,
            "odeme_yontemi": "nakit",
            "yolcu_ad_soyad": "Eksik Bilgili Yolcu",
        },
        headers=headers,
    )
    assert yanit.status_code == 422


def test_arac_degisince_plaka_degisikligi_bildiriliyor(client, monkeypatch):
    """Faz 3, Hafta 21: sefer ZATEN bildirilmisken (ilk atamada) araci
    DEGISTIRMEK (ariza, yedek arac vb.) ayrica bir seferPlakaDegistir cagrisini
    tetiklemeli."""
    monkeypatch.setattr(
        "app.uetds_bildirim.uetds_client.sefer_bildir",
        lambda **_: (True, "Basarili.", "UETDS-REF-PLAKA"),
    )
    monkeypatch.setattr(
        "app.uetds_bildirim.uetds_client.sefer_plaka_degistir",
        lambda **_: (True, "Basarili."),
    )
    headers = _op_headers(client)
    hat = _izole_hat_olustur(client, headers)
    arac1 = _izole_arac_olustur(client, headers)
    arac2 = _izole_arac_olustur(client, headers)
    sefer = _izole_sefer_olustur(client, headers, hat["id"])

    ilk = client.patch(
        f"/seferler/{sefer['id']}/atama", json={"arac_id": arac1["id"]}, headers=headers
    )
    assert ilk.status_code == 200, ilk.text
    assert ilk.json()["uetds_sefer_referans_no"] == "UETDS-REF-PLAKA"

    degisiklik = client.patch(
        f"/seferler/{sefer['id']}/atama", json={"arac_id": arac2["id"]}, headers=headers
    )
    assert degisiklik.status_code == 200, degisiklik.text
    assert degisiklik.json()["arac_id"] == arac2["id"]

    bildirimler = client.get(
        "/uetds/bildirimler", params={"durum": "basarili"}, headers=_sahip_headers(client)
    ).json()
    assert any(
        b["sefer_id"] == sefer["id"] and b["tur"] == "plaka_degisikligi" for b in bildirimler
    )


def test_ilk_atamada_plaka_degisikligi_bildirilmiyor(client, monkeypatch):
    """Ilk atama bir 'degisiklik' degil - dogru plaka zaten seferEkleYerKodlu
    ile gonderiliyor, ayrica seferPlakaDegistir'e gerek yok."""
    monkeypatch.setattr(
        "app.uetds_bildirim.uetds_client.sefer_bildir",
        lambda **_: (True, "Basarili.", "UETDS-REF-ILK"),
    )

    def _cagrilirsa_patla(**_):
        raise AssertionError("ilk atamada sefer_plaka_degistir HIC cagrilmamali")

    monkeypatch.setattr("app.uetds_bildirim.uetds_client.sefer_plaka_degistir", _cagrilirsa_patla)
    headers = _op_headers(client)
    hat = _izole_hat_olustur(client, headers)
    arac = _izole_arac_olustur(client, headers)
    sefer = _izole_sefer_olustur(client, headers, hat["id"])

    yanit = client.patch(
        f"/seferler/{sefer['id']}/atama", json={"arac_id": arac["id"]}, headers=headers
    )
    assert yanit.status_code == 200, yanit.text


def test_sefer_bildirilmemisken_arac_degisince_plaka_bildirilmiyor(client, monkeypatch):
    """Guard clause: sefer hic bildirilmemisse (hat kodu eksik) arac degisse
    bile seferPlakaDegistir denenmemeli."""

    def _cagrilirsa_patla(**_):
        raise AssertionError("sefer bildirilmemisken sefer_plaka_degistir HIC cagrilmamali")

    monkeypatch.setattr("app.uetds_bildirim.uetds_client.sefer_plaka_degistir", _cagrilirsa_patla)
    headers = _op_headers(client)
    hat = _izole_hat_olustur(client, headers, kodu_ve_sure_dolu=False)
    arac1 = _izole_arac_olustur(client, headers)
    arac2 = _izole_arac_olustur(client, headers)
    sefer = _izole_sefer_olustur(client, headers, hat["id"])

    client.patch(f"/seferler/{sefer['id']}/atama", json={"arac_id": arac1["id"]}, headers=headers)
    yanit = client.patch(
        f"/seferler/{sefer['id']}/atama", json={"arac_id": arac2["id"]}, headers=headers
    )
    assert yanit.status_code == 200, yanit.text
    assert yanit.json()["uetds_sefer_referans_no"] is None


def test_sofor_degisince_personel_iptali_bildiriliyor(client, monkeypatch):
    """Faz 3, Hafta 21 (2): sefer ZATEN bildirilmis ve eski sofor ZATEN basariyla
    bildirilmisken soforu DEGISTIRMEK ayrica bir personelIptal cagrisini (eski
    sofor icin) tetiklemeli."""
    monkeypatch.setattr(
        "app.uetds_bildirim.uetds_client.sefer_bildir",
        lambda **_: (True, "Basarili.", "UETDS-REF-PERSONEL-IPTAL"),
    )
    monkeypatch.setattr(
        "app.uetds_bildirim.uetds_client.personel_bildir",
        lambda **_: (True, "Basarili."),
    )
    monkeypatch.setattr(
        "app.uetds_bildirim.uetds_client.personel_iptal_bildir",
        lambda **_: (True, "Basarili."),
    )
    headers = _op_headers(client)
    hat = _izole_hat_olustur(client, headers)
    arac = _izole_arac_olustur(client, headers)
    sofor1 = _izole_personel_olustur(client, headers, gorev="sofor")
    sofor2 = _izole_personel_olustur(client, headers, gorev="sofor")
    sefer = _izole_sefer_olustur(client, headers, hat["id"])

    ilk = client.patch(
        f"/seferler/{sefer['id']}/atama",
        json={"arac_id": arac["id"], "sofor_id": sofor1["id"]},
        headers=headers,
    )
    assert ilk.status_code == 200, ilk.text
    assert ilk.json()["uetds_sefer_referans_no"] == "UETDS-REF-PERSONEL-IPTAL"

    degisiklik = client.patch(
        f"/seferler/{sefer['id']}/atama", json={"sofor_id": sofor2["id"]}, headers=headers
    )
    assert degisiklik.status_code == 200, degisiklik.text
    assert degisiklik.json()["sofor_id"] == sofor2["id"]

    bildirimler = client.get(
        "/uetds/bildirimler", params={"durum": "basarili"}, headers=_sahip_headers(client)
    ).json()
    assert any(
        b["sefer_id"] == sefer["id"]
        and b["tur"] == "personel_iptal"
        and b["personel_id"] == sofor1["id"]
        for b in bildirimler
    )


def test_ilk_atamada_personel_iptali_bildirilmiyor(client, monkeypatch):
    """Ilk atama bir 'degisiklik' degil - iptal edilecek onceki bir personel
    bildirimi yok, personel_iptal_bildir HIC cagrilmamali."""
    monkeypatch.setattr(
        "app.uetds_bildirim.uetds_client.sefer_bildir",
        lambda **_: (True, "Basarili.", "UETDS-REF-ILK-PERSONEL"),
    )
    monkeypatch.setattr(
        "app.uetds_bildirim.uetds_client.personel_bildir",
        lambda **_: (True, "Basarili."),
    )

    def _cagrilirsa_patla(**_):
        raise AssertionError("ilk atamada personel_iptal_bildir HIC cagrilmamali")

    monkeypatch.setattr("app.uetds_bildirim.uetds_client.personel_iptal_bildir", _cagrilirsa_patla)
    headers = _op_headers(client)
    hat = _izole_hat_olustur(client, headers)
    arac = _izole_arac_olustur(client, headers)
    sofor = _izole_personel_olustur(client, headers, gorev="sofor")
    sefer = _izole_sefer_olustur(client, headers, hat["id"])

    yanit = client.patch(
        f"/seferler/{sefer['id']}/atama",
        json={"arac_id": arac["id"], "sofor_id": sofor["id"]},
        headers=headers,
    )
    assert yanit.status_code == 200, yanit.text


def test_eski_personel_hic_bildirilmemisse_iptal_denenmiyor(client, monkeypatch):
    """Guard clause: eski sofor icin daha once BASARILI bir 'personel'
    bildirimi hic yapilmamissa (orn. tc_kimlik_no o zaman eksikti), soforu
    degistirmek personel_iptal_bildir'i tetiklememeli - bakanlikta zaten kaydi
    olmayan birini iptal etmeye calismiyoruz."""
    monkeypatch.setattr(
        "app.uetds_bildirim.uetds_client.sefer_bildir",
        lambda **_: (True, "Basarili.", "UETDS-REF-BILDIRILMEMIS"),
    )

    def _personel_bildir_hep_basarisiz(**_):
        return False, "Simule edilmis bakanlik hatasi."

    monkeypatch.setattr(
        "app.uetds_bildirim.uetds_client.personel_bildir", _personel_bildir_hep_basarisiz
    )

    def _cagrilirsa_patla(**_):
        raise AssertionError(
            "eski sofor hic basariyla bildirilmemisken personel_iptal_bildir HIC cagrilmamali"
        )

    monkeypatch.setattr("app.uetds_bildirim.uetds_client.personel_iptal_bildir", _cagrilirsa_patla)
    headers = _op_headers(client)
    hat = _izole_hat_olustur(client, headers)
    arac = _izole_arac_olustur(client, headers)
    sofor1 = _izole_personel_olustur(client, headers, gorev="sofor")
    sofor2 = _izole_personel_olustur(client, headers, gorev="sofor")
    sefer = _izole_sefer_olustur(client, headers, hat["id"])

    client.patch(
        f"/seferler/{sefer['id']}/atama",
        json={"arac_id": arac["id"], "sofor_id": sofor1["id"]},
        headers=headers,
    )
    yanit = client.patch(
        f"/seferler/{sefer['id']}/atama", json={"sofor_id": sofor2["id"]}, headers=headers
    )
    assert yanit.status_code == 200, yanit.text


def test_sefer_bildirilmemisken_sofor_degisince_personel_iptali_bildirilmiyor(client, monkeypatch):
    """Guard clause: sefer hic bildirilmemisse (hat kodu eksik) sofor degisse
    bile personel_iptal_bildir denenmemeli."""

    def _cagrilirsa_patla(**_):
        raise AssertionError("sefer bildirilmemisken personel_iptal_bildir HIC cagrilmamali")

    monkeypatch.setattr("app.uetds_bildirim.uetds_client.personel_iptal_bildir", _cagrilirsa_patla)
    headers = _op_headers(client)
    hat = _izole_hat_olustur(client, headers, kodu_ve_sure_dolu=False)
    arac = _izole_arac_olustur(client, headers)
    sofor1 = _izole_personel_olustur(client, headers, gorev="sofor")
    sofor2 = _izole_personel_olustur(client, headers, gorev="sofor")
    sefer = _izole_sefer_olustur(client, headers, hat["id"])

    client.patch(
        f"/seferler/{sefer['id']}/atama",
        json={"arac_id": arac["id"], "sofor_id": sofor1["id"]},
        headers=headers,
    )
    yanit = client.patch(
        f"/seferler/{sefer['id']}/atama", json={"sofor_id": sofor2["id"]}, headers=headers
    )
    assert yanit.status_code == 200, yanit.text
    assert yanit.json()["uetds_sefer_referans_no"] is None
