"""16 Eylul 2026 (Oasis sentezi): Genel Bakis Dashboard testleri (roadmap'teki
7. adim). Rapor Katalogu testleriyle AYNI kaliba uyuyor - her test kendi izole
sefer/arac/bilet'ini olusturuyor. Onemli fark: doluluk-bazli uclar
(kpi.ortalama_doluluk_orani, doluluk-isi-haritasi) GERIYE DONUK bir pencere
kullaniyor (simdi - 30 gun .. simdi), rapor_katalogu testlerindeki GELECEK
tarihli seferlerin tersine - bu yuzden bu dosyadaki testler KASITLI olarak
GECMIS tarihli seferler kullaniyor, ve paylasilan hat uzerindeki olasi
onceki/sonraki testlerin etkisini gormezden gelmek icin DELTA (once/sonra)
karsilastirmasi yapiyor (bkz. proje genelindeki ayni yaklasim - test_kilit.py,
test_rapor_katalogu.py)."""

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


def _arac_olustur(client, op_headers, koltuk_sayisi: int = 4) -> dict:
    return client.post(
        "/araclar",
        json={
            "plaka": f"TEST {uuid.uuid4().hex[:6].upper()}",
            "koltuk_duzeni": "2+1",
            "koltuk_sayisi": koltuk_sayisi,
        },
        headers=op_headers,
    ).json()


def _sefer_olustur(
    client, op_headers, kalkis_zamani: datetime, koltuk_sayisi: int = 4, arac_ekle: bool = True
) -> tuple[int, int]:
    hat = client.get("/hatlar", headers=op_headers).json()[0]
    arac_id = _arac_olustur(client, op_headers, koltuk_sayisi)["id"] if arac_ekle else None
    govde = {"hat_id": hat["id"], "kalkis_zamani": _iso(kalkis_zamani)}
    if arac_id is not None:
        govde["arac_id"] = arac_id
    sefer = client.post("/seferler", json=govde, headers=op_headers).json()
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
        "yolcu_ad_soyad": "Dashboard Test",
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


def test_gise_dashboardi_goremez(client):
    gise_headers = _headers(client, "gise@esturizm.test")
    for uc in (
        "/dashboard/kpi",
        "/dashboard/satis-trendi",
        "/dashboard/doluluk-isi-haritasi",
        "/dashboard/performans-siralamasi",
        "/dashboard/kritik-aksiyonlar",
        "/dashboard/entegrasyon-durumu",
    ):
        yanit = client.get(uc, headers=gise_headers)
        assert yanit.status_code == 403, f"{uc}: {yanit.text}"


def test_operasyon_ve_muhasebe_dashboardi_gorebilir(client):
    for email in ("operasyon@esturizm.test", "muhasebe@esturizm.test", "sahip@esturizm.test"):
        yanit = client.get("/dashboard/kpi", headers=_headers(client, email))
        assert yanit.status_code == 200, f"{email}: {yanit.text}"


def test_kpi_bugunku_satisi_yansitir(client):
    op_headers = _headers(client, "operasyon@esturizm.test")
    gise_headers = _headers(client, "gise@esturizm.test")

    once = client.get("/dashboard/kpi", headers=op_headers).json()

    bugun = datetime.now(UTC)
    sefer_id, hat_id = _sefer_olustur(client, op_headers, bugun)
    bilet = _bilet_kes(client, gise_headers, sefer_id, hat_id)

    sonra = client.get("/dashboard/kpi", headers=op_headers).json()

    assert sonra["bugun_satilan_bilet_sayisi"] == once["bugun_satilan_bilet_sayisi"] + 1
    assert float(sonra["bugun_gelir"]) == float(once["bugun_gelir"]) + float(bilet["fiyat"])
    assert sonra["bu_ay_satilan_bilet_sayisi"] == once["bu_ay_satilan_bilet_sayisi"] + 1


def test_kpi_aktif_rezervasyon_sayisini_yansitir(client):
    op_headers = _headers(client, "operasyon@esturizm.test")

    once = client.get("/dashboard/kpi", headers=op_headers).json()

    gelecek = datetime.now(UTC) + timedelta(days=5)
    sefer_id, _ = _sefer_olustur(client, op_headers, gelecek)
    yanit = client.post(
        f"/seferler/{sefer_id}/koltuklar/1/rezervasyon-olustur",
        json={
            "yolcu_ad_soyad": "Dashboard Rezervasyon",
            "yolcu_tc_kimlik_no": "10000000146",
            "cinsiyet": "E",
        },
        headers=op_headers,
    )
    assert yanit.status_code == 201, yanit.text

    sonra = client.get("/dashboard/kpi", headers=op_headers).json()
    assert sonra["aktif_rezervasyon_sayisi"] == once["aktif_rezervasyon_sayisi"] + 1


def test_satis_trendi_bugunu_icerir(client):
    op_headers = _headers(client, "operasyon@esturizm.test")
    gise_headers = _headers(client, "gise@esturizm.test")

    bugun = datetime.now(UTC)
    sefer_id, hat_id = _sefer_olustur(client, op_headers, bugun)
    _bilet_kes(client, gise_headers, sefer_id, hat_id)

    trend = client.get("/dashboard/satis-trendi", headers=op_headers).json()
    bugun_anahtari = bugun.date().isoformat()
    bugunku_satir = next((g for g in trend if g["tarih"] == bugun_anahtari), None)
    assert bugunku_satir is not None
    assert bugunku_satir["bilet_sayisi"] >= 1


def test_doluluk_isi_haritasi_gecmis_seferi_hesaba_katar(client):
    """Doluluk penceresi GERIYE donuk (simdi-30gun..simdi) - bkz. dosya
    docstring'i. Paylasilan hat uzerinde baska testlerin de veri birikmis
    olabilecegini varsayarak DELTA (agirlikli ortalama) karsilastirmasi
    yapiyoruz."""
    op_headers = _headers(client, "operasyon@esturizm.test")
    gise_headers = _headers(client, "gise@esturizm.test")

    # ONCE'i sefer olusturulmadan ONCE yakalamak sart - aksi halde yeni sefer
    # 0 satisla bile (doluluk %0) "once" anketine cihaz kaydediyor, ve
    # sefer_sayisi once/sonra arasinda hic degismemis gibi gorunuyor (bu,
    # ilk yazimda yakalanan gercek bir test hatasiydi - bkz. Ege'nin
    # 16 Eylul pytest ciktisi: "assert 7 == (7 + 1)").
    hat = client.get("/hatlar", headers=op_headers).json()[0]
    hat_id = hat["id"]
    once = client.get("/dashboard/doluluk-isi-haritasi", headers=op_headers).json()
    once_satir = next((s for s in once if s["hat_id"] == hat_id), None)
    once_sayisi = once_satir["sefer_sayisi"] if once_satir else 0
    once_ortalama = once_satir["ortalama_doluluk_orani"] if once_satir else 0.0

    gecmis = datetime.now(UTC) - timedelta(days=1)
    sefer_id, hat_id = _sefer_olustur(client, op_headers, gecmis, koltuk_sayisi=4)

    _bilet_kes(client, gise_headers, sefer_id, hat_id, koltuk_no=1)
    _bilet_kes(client, gise_headers, sefer_id, hat_id, koltuk_no=2)
    # 4 koltuktan 2'si satildi -> bu sefer icin doluluk %50.

    sonra = client.get("/dashboard/doluluk-isi-haritasi", headers=op_headers).json()
    sonra_satir = next(s for s in sonra if s["hat_id"] == hat_id)
    assert sonra_satir["sefer_sayisi"] == once_sayisi + 1

    # once_ortalama, /dashboard/doluluk-isi-haritasi endpoint'inin ZATEN 1
    # ondalige YUVARLADIGI bir deger (bkz. app/routers/dashboard.py:
    # round(sum(oranlar) / len(oranlar), 1)) - bu yuzden agirlikli ortalamayi
    # ondan tam olarak geri insa etmek MUMKUN DEGIL: gercek (yuvarlanmamis)
    # gecmis oranlar kaybolmus durumda. once_sayisi paylasilan/persistan test
    # DB'sinde zamanla buyudukce (bkz. dosya docstring'i), bu yuzden exact-match
    # yerine yuvarlama hatasinin teorik ust siniri kadar tolerans kullaniyoruz:
    # once_ortalama'nin kendisi en fazla 0.05 sapabilir, agirlikli ortalamaya
    # (once_sayisi/(once_sayisi+1) < 1 katsayisiyla) tasinir, sonra bir de
    # sonucun kendisi 1 ondalige yuvarlanirken en fazla 0.05 daha sapabilir ->
    # toplam ust sinir ~0.1; guvenli pay icin 0.15 kullaniyoruz.
    beklenen_ortalama_yaklasik = (once_ortalama * once_sayisi + 50.0) / (once_sayisi + 1)
    fark = abs(sonra_satir["ortalama_doluluk_orani"] - beklenen_ortalama_yaklasik)
    assert fark <= 0.15, (
        f"sonra={sonra_satir['ortalama_doluluk_orani']} "
        f"beklenen~={beklenen_ortalama_yaklasik} fark={fark}"
    )


def test_performans_siralamasi_satan_kullaniciya_gore(client):
    op_headers = _headers(client, "operasyon@esturizm.test")
    gise_headers = _headers(client, "gise@esturizm.test")

    once = client.get("/dashboard/performans-siralamasi", headers=op_headers).json()
    once_gise = next((s for s in once if s["ad_soyad"] == "Test Gise"), None)
    once_adet = once_gise["satilan_bilet_sayisi"] if once_gise else 0

    bugun = datetime.now(UTC)
    sefer_id, hat_id = _sefer_olustur(client, op_headers, bugun)
    _bilet_kes(client, gise_headers, sefer_id, hat_id)

    sonra = client.get("/dashboard/performans-siralamasi", headers=op_headers).json()
    sonra_gise = next(s for s in sonra if s["ad_soyad"] == "Test Gise")
    assert sonra_gise["satilan_bilet_sayisi"] == once_adet + 1


def test_kritik_aksiyon_arac_atanmamis_sefer(client):
    """2 Ekim 2026 (Ege: "Duzenli sefer olusturulunca bildirimler de cok
    sisiyor, orayi da gunluk yapman daha saglikli olur" - bu test eskiden
    3 gun sonrasina planlanmis bir seferin arac_eksik/personel_eksik
    bildirimi UREttigini varsayiyordu; bu TAM OLARAK duzeltilen asiri-genis-
    pencere davranisiydi, bkz. dashboard.py::kritik_aksiyonlari_getir).
    Artik kritik-aksiyonlar sadece BUGUN kalkacak seferleri tariyor, o yuzden
    test sefer saatini "bugun, birazdan" olarak kuruyor - boylece hem
    kalkis_zamani > simdi hem de ayni UTC gunu icinde kaliyor (gece yarisina
    5 dakikadan az kalmissa gun sonuna kadar sikistiriliyor, bu arada test
    calismasi pratikte hic rastlanmayacak bir durum)."""
    op_headers = _headers(client, "operasyon@esturizm.test")

    simdi = datetime.now(UTC)
    gunun_sonu = (simdi + timedelta(days=1)).replace(hour=0, minute=0, second=0, microsecond=0)
    gelecek = min(simdi + timedelta(hours=2), gunun_sonu - timedelta(minutes=5))
    sefer_id, _ = _sefer_olustur(client, op_headers, gelecek, arac_ekle=False)

    aksiyonlar = client.get("/dashboard/kritik-aksiyonlar", headers=op_headers).json()
    eslesen = [a for a in aksiyonlar if a["tur"] == "arac_eksik" and a["ilgili_id"] == sefer_id]
    assert len(eslesen) == 1
    assert eslesen[0]["onem"] == "yuksek"

    # Ayni sefer arac/personel atamasi eksikligi nedeniyle personel_eksik de
    # uretmeli (sofor_id/muavin_id hicbiri atanmadi).
    personel_eksik = [
        a for a in aksiyonlar if a["tur"] == "personel_eksik" and a["ilgili_id"] == sefer_id
    ]
    assert len(personel_eksik) == 1


def test_kritik_aksiyon_rezervasyon_suresi_yaklasiyor(client):
    op_headers = _headers(client, "operasyon@esturizm.test")

    gelecek = datetime.now(UTC) + timedelta(days=3)
    sefer_id, _ = _sefer_olustur(client, op_headers, gelecek)
    yanit = client.post(
        f"/seferler/{sefer_id}/koltuklar/1/rezervasyon-olustur",
        json={
            "yolcu_ad_soyad": "Yaklasan Rezervasyon",
            "yolcu_tc_kimlik_no": "10000000146",
            "cinsiyet": "E",
            "gecerlilik_saat": 1,
        },
        headers=op_headers,
    )
    assert yanit.status_code == 201, yanit.text
    rezervasyon_id = yanit.json()["id"]

    aksiyonlar = client.get("/dashboard/kritik-aksiyonlar", headers=op_headers).json()
    eslesen = [
        a
        for a in aksiyonlar
        if a["tur"] == "rezervasyon_suresi_yaklasiyor" and a["ilgili_id"] == rezervasyon_id
    ]
    assert len(eslesen) == 1


def test_kritik_aksiyon_kasa_devir_ve_tahsilat_talepleri(client):
    """kasa/devir-talepleri ve kasa/tahsilat-talepleri akislari test_kasa.py'de
    zaten detayli test ediliyor - burada sadece 'bekliyor' durumundaki bir
    talebin dashboard'un Kritik Aksiyonlar karti tarafindan dogru sekilde
    yakalandigini dogruluyoruz."""
    sahip_headers = _headers(client, "sahip@esturizm.test")
    gise_headers = _headers(client, "gise@esturizm.test")

    assert client.post("/kasa/donem-ac", headers=sahip_headers).status_code in (201, 409)
    assert client.post("/kasa/donem-ac", headers=gise_headers).status_code in (201, 409)
    sahip_id = client.get("/auth/me", headers=sahip_headers).json()["id"]
    gise_id = client.get("/auth/me", headers=gise_headers).json()["id"]

    gelir_kat = client.get(
        "/kasa/kategoriler", params={"tur": "gelir"}, headers=gise_headers
    ).json()[0]["id"]
    client.post(
        "/kasa/gelir-ekle", json={"tutar": "500.00", "kategori_id": gelir_kat}, headers=gise_headers
    )

    once = client.get("/dashboard/kritik-aksiyonlar", headers=sahip_headers).json()
    once_devir = {a["ilgili_id"] for a in once if a["tur"] == "kasa_devir_bekliyor"}
    once_tahsilat = {a["ilgili_id"] for a in once if a["tur"] == "kasa_tahsilat_bekliyor"}

    devir_yaniti = client.post(
        "/kasa/devir-talepleri",
        json={"alici_user_id": sahip_id, "tutar": "25.00", "aciklama": "dashboard testi"},
        headers=gise_headers,
    )
    assert devir_yaniti.status_code == 201, devir_yaniti.text
    tahsilat_yaniti = client.post(
        "/kasa/tahsilat-talepleri",
        json={"hedef_user_id": gise_id, "tutar": "10.00", "aciklama": "dashboard testi"},
        headers=sahip_headers,
    )
    assert tahsilat_yaniti.status_code == 201, tahsilat_yaniti.text

    sonra = client.get("/dashboard/kritik-aksiyonlar", headers=sahip_headers).json()
    sonra_devir = {a["ilgili_id"] for a in sonra if a["tur"] == "kasa_devir_bekliyor"}
    sonra_tahsilat = {a["ilgili_id"] for a in sonra if a["tur"] == "kasa_tahsilat_bekliyor"}

    assert sonra_devir == once_devir | {devir_yaniti.json()["id"]}
    assert sonra_tahsilat == once_tahsilat | {tahsilat_yaniti.json()["id"]}


def test_kritik_aksiyon_surucu_belgesi_suresi(client):
    sahip_headers = _headers(client, "sahip@esturizm.test")

    personel = client.post(
        "/personel",
        json={
            "ad_soyad": f"Dashboard Sofor {uuid.uuid4().hex[:6]}",
            "telefon": "05551234567",
            "gorev": "sofor",
            "tc_kimlik_no": str(uuid.uuid4().int)[:11],
            "cinsiyet": "E",
            "belge_gecerlilik_tarihi": "2030-01-01T00:00:00Z",
            "dogum_tarihi": "1985-01-01",
        },
        headers=sahip_headers,
    ).json()

    gecmis_tarih = datetime.now(UTC) - timedelta(days=1)
    guncelle_yaniti = client.patch(
        f"/personel/{personel['id']}",
        json={"belge_gecerlilik_tarihi": _iso(gecmis_tarih)},
        headers=sahip_headers,
    )
    assert guncelle_yaniti.status_code == 200, guncelle_yaniti.text
    assert guncelle_yaniti.json()["belge_gecerlilik_tarihi"] is not None

    aksiyonlar = client.get("/dashboard/kritik-aksiyonlar", headers=sahip_headers).json()
    eslesen = [
        a
        for a in aksiyonlar
        if a["tur"] == "surucu_belgesi_suresi" and a["ilgili_id"] == personel["id"]
    ]
    assert len(eslesen) == 1
    assert eslesen[0]["onem"] == "yuksek"  # gecmis tarih -> yuksek onem


def test_entegrasyon_durumu_yapisi(client):
    op_headers = _headers(client, "operasyon@esturizm.test")

    yanit = client.get("/dashboard/entegrasyon-durumu", headers=op_headers)
    assert yanit.status_code == 200, yanit.text
    veri = yanit.json()
    assert "uetds_uyum_orani" in veri
    assert veri["uetds_son_30_gun_deneme_sayisi"] >= 0
    # e-Bilet ve Canli Filo harici entegrasyona bagli oldugu icin (henuz
    # baglanmadi) KASITLI placeholder donuyor.
    assert veri["ebilet_durumu"] == "yapilandirilmadi"
    assert veri["canli_filo_durumu"] == "yapilandirilmadi"
