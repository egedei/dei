"""16 Eylul 2026 (Oasis sentezi): Ayarlar merkezi testleri (roadmap'teki SON
backend adimi, 8. adim). yetki_gerekli(AYARLAR_GORUNTULE) sahip/operasyon/
muhasebe'de var (gise'de yok); yetki_gerekli(AYARLAR_YONET) KASITLI olarak
SADECE sahip'te (bkz. app/routers/ayarlar.py modul docstring'i).

ONEMLI - paylasilan/persistan tenant durumu: TenantAyarModulu satirlari
TENANT-GENELI, test-izole DEGIL (Duyuru/Rezervasyon gibi kendi sefer/
kullanicisini yaratan modullerin aksine, burada 'modul' kavraminin kendisi
paylasiliyor). 'sadakat_abonelik' modulunu test_sadakat.py sabit 50 TL/puan
varsayimiyla kullaniyor - bu yuzden o modulu degistiren tek test, basarili
da basarisiz da olsa degeri MUTLAKA varsayilana (50) geri donduruyor
(try/finally). Diger genel CRUD testleri bu carpismayi yasamayan,
hicbir production kodunun okumadigi bir modulu (musteri_kategorileri)
kullaniyor."""

import uuid


def _giris_yap(client, email: str, sifre: str = "test1234") -> str:
    yanit = client.post("/auth/login", data={"username": email, "password": sifre})
    assert yanit.status_code == 200, yanit.text
    return yanit.json()["access_token"]


def _headers(client, email):
    return {"Authorization": f"Bearer {_giris_yap(client, email)}"}


def _benzersiz_tc() -> str:
    return str(uuid.uuid4().int)[:11]


def _yeni_musteri_olustur(client, headers) -> dict:
    return client.post(
        "/musteriler",
        json={"ad_soyad": f"Ayarlar Test {uuid.uuid4().hex[:8]}"},
        headers=headers,
    ).json()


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
        json={"hat_id": hat["id"], "kalkis_zamani": "2027-09-01T09:00:00Z", "arac_id": arac["id"]},
        headers=op_headers,
    ).json()
    return sefer["id"], hat["id"]


def _duraklari_bul(client, headers, hat_id: int) -> list[dict]:
    hatlar = client.get("/hatlar", headers=headers).json()
    hat = next(h for h in hatlar if h["id"] == hat_id)
    return hat["duraklar"]


def _bakiye(client, headers, musteri_id) -> int:
    return client.get(f"/sadakat/musteriler/{musteri_id}/bakiye", headers=headers).json()["bakiye"]


BEKLENEN_MODUL_ANAHTARLARI = {
    "mali_bilgiler",
    "satis_rezervasyon",
    "musteri_kategorileri",
    "terminal_satis_kurallari",
    "sadakat_abonelik",
    "odeme_pos",
    "komisyon_ayarlari",
    "para_birimi",
    "bildirim_ayarlari",
}


def test_gise_ayarlari_goremez(client):
    gise_headers = _headers(client, "gise@esturizm.test")
    for uc in ("/ayarlar/katalog", "/ayarlar/musteri_kategorileri"):
        yanit = client.get(uc, headers=gise_headers)
        assert yanit.status_code == 403, f"{uc}: {yanit.text}"


def test_operasyon_muhasebe_gorebilir_ama_duzenleyemez(client):
    for email in ("operasyon@esturizm.test", "muhasebe@esturizm.test"):
        headers = _headers(client, email)
        yanit = client.get("/ayarlar/katalog", headers=headers)
        assert yanit.status_code == 200, f"{email}: {yanit.text}"

        yanit = client.put(
            "/ayarlar/musteri_kategorileri", json={"ayar_json": {"deneme": True}}, headers=headers
        )
        assert yanit.status_code == 403, f"{email}: {yanit.text}"


def test_sahip_katalog_tum_modulleri_iceriyor(client):
    sahip_headers = _headers(client, "sahip@esturizm.test")
    yanit = client.get("/ayarlar/katalog", headers=sahip_headers)
    assert yanit.status_code == 200, yanit.text
    katalog = yanit.json()

    anahtarlar = {g["anahtar"] for g in katalog}
    assert anahtarlar == BEKLENEN_MODUL_ANAHTARLARI

    for giris in katalog:
        assert isinstance(giris["yapilandirildi_mi"], bool)
        assert giris["ad"]
        assert giris["aciklama"]


def test_bilinmeyen_modul_404(client):
    sahip_headers = _headers(client, "sahip@esturizm.test")
    assert client.get("/ayarlar/olmayan-modul", headers=sahip_headers).status_code == 404
    assert (
        client.put(
            "/ayarlar/olmayan-modul", json={"ayar_json": {}}, headers=sahip_headers
        ).status_code
        == 404
    )


def test_ayar_modulu_guncelleme_ve_geri_okuma(client):
    """musteri_kategorileri - hicbir production kodunun okumadigi, tamamen
    genel-amacli CRUD davranisini test etmeye uygun bir modul."""
    sahip_headers = _headers(client, "sahip@esturizm.test")
    benzersiz_deger = f"kategori-{uuid.uuid4().hex[:8]}"

    yanit = client.put(
        "/ayarlar/musteri_kategorileri",
        json={"ayar_json": {"ornek_kategori": benzersiz_deger}},
        headers=sahip_headers,
    )
    assert yanit.status_code == 200, yanit.text
    govde = yanit.json()
    assert govde["modul_anahtari"] == "musteri_kategorileri"
    assert govde["yapilandirildi_mi"] is True
    assert govde["ayar_json"] == {"ornek_kategori": benzersiz_deger}
    assert govde["guncelleme_tarihi"] is not None

    okuma = client.get("/ayarlar/musteri_kategorileri", headers=sahip_headers).json()
    assert okuma["ayar_json"] == {"ornek_kategori": benzersiz_deger}
    assert okuma["yapilandirildi_mi"] is True

    katalog = client.get("/ayarlar/katalog", headers=sahip_headers).json()
    katalog_girisi = next(g for g in katalog if g["anahtar"] == "musteri_kategorileri")
    assert katalog_girisi["yapilandirildi_mi"] is True


def test_sadakat_entegrasyonu_ayarlar_uzerinden_puan_oranini_okuyor(client):
    """PUAN_BASINA_TUTAR artik Ayarlar merkezinden okunuyor (bkz.
    app/sadakat_entegrasyon.py::_puan_basina_tutari_getir) - bu, roadmap'in
    'ileride Ayarlar merkezinde yapilandirilabilir hale gelecek' sozunu
    tutan ILK gercek entegrasyon. Test sonunda deger MUTLAKA 50'ye geri
    donduruluyor (bkz. dosya docstring'i - test_sadakat.py'nin sabit
    varsayimini bozmamak icin)."""
    sahip_headers = _headers(client, "sahip@esturizm.test")
    op_headers = _headers(client, "operasyon@esturizm.test")
    gise_headers = _headers(client, "gise@esturizm.test")

    try:
        yanit = client.put(
            "/ayarlar/sadakat_abonelik",
            json={"ayar_json": {"puan_basina_tutar": "100"}},
            headers=sahip_headers,
        )
        assert yanit.status_code == 200, yanit.text
        assert yanit.json()["ayar_json"]["puan_basina_tutar"] == "100"

        musteri = _yeni_musteri_olustur(client, gise_headers)
        once = _bakiye(client, op_headers, musteri["id"])

        sefer_id, hat_id = _yeni_sefer_olustur(client, op_headers)
        duraklar = _duraklari_bul(client, gise_headers, hat_id)
        kilit = client.post(
            f"/seferler/{sefer_id}/koltuklar/1/kilitle", headers=gise_headers
        ).json()
        bilet = client.post(
            f"/seferler/{sefer_id}/koltuklar/1/bilet-kes",
            json={
                "kilit_id": kilit["kilit_id"],
                "binis_durak_id": duraklar[0]["id"],
                "inis_durak_id": duraklar[-1]["id"],
                "kanal": "gise",
                "yolcu_telefon": "05551234567",
                "fiyat": 200,
                "odeme_yontemi": "nakit",
                "yolcu_ad_soyad": "Ayarlar Sadakat Test",
                "yolcu_tc_kimlik_no": _benzersiz_tc(),
                "cinsiyet": "E",
                "musteri_id": musteri["id"],
            },
            headers=gise_headers,
        ).json()

        # 50 DEGIL 100 TL'de 1 puan kazanilmali - ayarin gercekten okundugunun kaniti.
        beklenen_puan_100_ile = int(float(bilet["fiyat"]) // 100)
        beklenen_puan_varsayilan_50_ile = int(float(bilet["fiyat"]) // 50)
        assert beklenen_puan_100_ile != beklenen_puan_varsayilan_50_ile, (
            "test bileti fiyati 50 ve 100 TL esiklerinde ayni sonucu veriyor, "
            "testin ayrim gucu yok - sefer/hat fiyatini kontrol et"
        )

        sonra = _bakiye(client, op_headers, musteri["id"])
        assert sonra - once == beklenen_puan_100_ile
    finally:
        yanit = client.put(
            "/ayarlar/sadakat_abonelik",
            json={"ayar_json": {"puan_basina_tutar": "50"}},
            headers=sahip_headers,
        )
        assert yanit.status_code == 200, yanit.text
