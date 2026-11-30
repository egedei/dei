"""Faz 3, Hafta 19: e-Fatura altyapisinin (henuz saglayici secilmemis STUB
asamasindaki) davranisini test eder.

Bilincli tasarim farki (test_uetds_bildirim.py'ye kiyasla): burada "eksik
veri varsa hic denenmesin" guard clause'u yok (bkz. app/efatura_bildirim.py
docstring'i) - bu yuzden testler de monkeypatch ile "saglayici var gibi
davran" / "saglayici yok" iki senaryoyu ayri ayri kontrol ediyor, "hic
cagrilmadi" senaryosu yok."""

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


def _bilet_kes(client, gise_headers, op_headers) -> dict:
    """Seed hattini kullanarak gercek bir bilet keser (U-ETDS testlerindeki
    gibi izole bir hat kurmuyoruz - fatura akisi Hat.unet_guzergah_kodu'ndan
    tamamen bagimsiz, o yuzden paylasilan seed hattini kullanmak burada
    risksiz, ag istegi tetiklemiyor)."""
    hat = client.get("/hatlar", headers=op_headers).json()[0]
    arac = client.post(
        "/araclar",
        json={
            "plaka": f"TEST {uuid.uuid4().hex[:6].upper()}",
            "koltuk_duzeni": "2+1",
            "koltuk_sayisi": 4,
        },
        headers=op_headers,
    ).json()
    sefer = client.post(
        "/seferler",
        json={"hat_id": hat["id"], "kalkis_zamani": "2027-09-01T09:00:00Z", "arac_id": arac["id"]},
        headers=op_headers,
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
            "yolcu_ad_soyad": "Fatura Testi",
            "yolcu_tc_kimlik_no": "10000000146",
            "cinsiyet": "E",
        },
        headers=gise_headers,
    )
    assert yanit.status_code == 201, yanit.text
    return yanit.json()


def test_bilet_kesilince_fatura_denemesi_kaydediliyor(client):
    """Saglayici secilmemis STUB durumunda bile - hatta ozellikle bu durumda -
    HER bilet kesiminde bir Fatura satiri olusmali (durum='hata', acik bir
    hata_mesaji ile)."""
    bilet = _bilet_kes(client, _gise_headers(client), _op_headers(client))

    faturalar = client.get(
        "/efatura/faturalar", params={"durum": "hata"}, headers=_sahip_headers(client)
    ).json()
    assert any(f["bilet_id"] == bilet["id"] for f in faturalar)


def test_fatura_hatasi_bilet_satisini_asla_engellemiyor(client, monkeypatch):
    """En onemli iddia: efatura_client.fatura_kes patlasa bile (beklenmeyen
    bir hata firlatsa bile) bilet-kes ucu yine de 201 doner - U-ETDS'deki ayni
    prensip (bkz. test_sefer_bildirimi_basarisiz_olsa_da_atama_basarili)."""

    def _her_zaman_patla(**_):
        raise RuntimeError("simule edilmis beklenmeyen entegrator hatasi")

    monkeypatch.setattr("app.efatura_bildirim.efatura_client.fatura_kes", _her_zaman_patla)
    bilet = _bilet_kes(client, _gise_headers(client), _op_headers(client))

    faturalar = client.get(
        "/efatura/faturalar", params={"durum": "hata"}, headers=_sahip_headers(client)
    ).json()
    assert any(
        f["bilet_id"] == bilet["id"]
        and "simule edilmis beklenmeyen entegrator hatasi" in f["hata_mesaji"]
        for f in faturalar
    )


def test_saglayici_secilince_basarili_fatura_kaydedilebiliyor(client, monkeypatch):
    """Ileride bir saglayici secilip efatura_client.fatura_kes gercek kodla
    doldugunda, orkestrasyonun basarili sonucu da dogru islemeye hazir
    oldugunu simdiden dogrular (monkeypatch ile 'saglayici var gibi
    davraniyoruz')."""
    monkeypatch.setattr(
        "app.efatura_bildirim.efatura_client.fatura_kes",
        lambda **_: (True, "Basarili.", "FTR-2026-000123"),
    )
    bilet = _bilet_kes(client, _gise_headers(client), _op_headers(client))

    faturalar = client.get(
        "/efatura/faturalar", params={"durum": "basarili"}, headers=_sahip_headers(client)
    ).json()
    assert any(
        f["bilet_id"] == bilet["id"] and f["fatura_no"] == "FTR-2026-000123" for f in faturalar
    )


def test_fatura_listesi_gise_rolu_giremiyor(client):
    yanit = client.get("/efatura/faturalar", headers=_gise_headers(client))
    assert yanit.status_code == 403
