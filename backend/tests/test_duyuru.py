"""16 Eylul 2026 (Oasis sentezi): Duyurular - firma ici iletisim + okundu
teyidi. Yazma yetki_gerekli(DUYURU_YONET) (seed.py'de sahip/operasyon),
goruntuleme yetki_gerekli(DUYURU_GORUNTULE) (sahip/operasyon/gise/muhasebe -
BILINCLI olarak herkese acik). Sube-hedefleme testleri KENDI atilabilir
kullanicilarini/subelerini olusturuyor - seed'deki paylasilan kullanicilarin
sube_id'sine dokunulmuyor."""

import uuid


def _giris_yap(client, email: str, sifre: str = "test1234") -> str:
    yanit = client.post("/auth/login", data={"username": email, "password": sifre})
    assert yanit.status_code == 200, yanit.text
    return yanit.json()["access_token"]


def _headers(client, email):
    return {"Authorization": f"Bearer {_giris_yap(client, email)}"}


def _benzersiz(on_ek: str) -> str:
    return f"{on_ek} {uuid.uuid4().hex[:8]}"


def _gise_yetki_grubu_id(client, sahip_headers) -> int:
    """Yeni olusturulan bir kullanicinin yetki_grubu_id'si varsayilan olarak
    None'dir (bkz. app/deps.py::yetki_gerekli docstring'i - "guvenli
    varsayilan") - DUYURU_GORUNTULE gibi yetki_gerekli() korumali uclari
    test edebilmek icin ATANMIS bir grup gerekiyor, o yuzden seed.py'nin
    olusturdugu "Gise Personeli" grubunu buluyoruz."""
    gruplar = client.get("/yetki-gruplari", headers=sahip_headers).json()
    grup = next(g for g in gruplar if g["ad"] == "Gise Personeli")
    return grup["id"]


def _yeni_sube_kullanicisi_olustur(
    client, sahip_headers, sube_id: int | None, *, olusturma_sube_id: int | None = None
) -> dict:
    """4 Ekim 2026 (Ege, "Kullanici Ekle - sube zorunlu olsun" istegi):
    KullaniciOlustur.sube_id artik ZORUNLU (int, None degil) - sube_id=None
    isteyen cagiran (asagidaki "subesiz" senaryosu) icin ONCE gecici bir
    subeyle (olusturma_sube_id) olusturup ARDINDAN PATCH ile sube_id'yi
    null'a cekiyoruz. KullaniciGuncelle.sube_id HALA nullable - sadece
    OLUSTURMA ucu zorunlu oldu, bu test o ayrimi tam da dogruluyor."""
    email = f"duyuru-test-{uuid.uuid4().hex[:10]}@esturizm.test"
    yanit = client.post(
        "/kullanicilar",
        json={
            "email": email,
            "sifre": "test1234",
            "ad_soyad": "Duyuru Test",
            "rol": "gise",
            "sube_id": sube_id if sube_id is not None else olusturma_sube_id,
            "yetki_grubu_id": _gise_yetki_grubu_id(client, sahip_headers),
        },
        headers=sahip_headers,
    )
    assert yanit.status_code == 201, yanit.text
    kullanici = yanit.json()
    if sube_id is None:
        guncelle = client.patch(
            f"/kullanicilar/{kullanici['id']}", json={"sube_id": None}, headers=sahip_headers
        )
        assert guncelle.status_code == 200, guncelle.text
        kullanici = guncelle.json()
    kullanici["_sifre"] = "test1234"
    return kullanici


def test_gise_duyuru_olusturamaz(client):
    yanit = client.post(
        "/duyurular",
        json={"baslik": _benzersiz("Duyuru"), "icerik": "icerik"},
        headers=_headers(client, "gise@esturizm.test"),
    )
    assert yanit.status_code == 403, yanit.text


def test_operasyon_genel_duyuru_olusturabilir_ve_herkes_gorur(client):
    op_headers = _headers(client, "operasyon@esturizm.test")
    baslik = _benzersiz("Genel Duyuru")
    olusturulan = client.post(
        "/duyurular", json={"baslik": baslik, "icerik": "herkese acik"}, headers=op_headers
    )
    assert olusturulan.status_code == 201, olusturulan.text
    duyuru = olusturulan.json()
    assert duyuru["hedef_sube_idleri"] == []
    assert duyuru["okudu_mu"] is False

    gise_liste = client.get("/duyurular", headers=_headers(client, "gise@esturizm.test")).json()
    assert any(d["id"] == duyuru["id"] for d in gise_liste)


def test_ileri_tarihli_duyuru_henuz_gorunmuyor(client):
    op_headers = _headers(client, "operasyon@esturizm.test")
    baslik = _benzersiz("Zamanlanmis Duyuru")
    olusturulan = client.post(
        "/duyurular",
        json={
            "baslik": baslik,
            "icerik": "henuz yayinlanmadi",
            "yayin_tarihi": "2099-01-01T00:00:00Z",
        },
        headers=op_headers,
    ).json()

    liste = client.get("/duyurular", headers=op_headers).json()
    assert not any(d["id"] == olusturulan["id"] for d in liste)

    # Ama dogrudan id ile getirilebiliyor (yonetim onizleme yapabilsin diye).
    getir = client.get(f"/duyurular/{olusturulan['id']}", headers=op_headers)
    assert getir.status_code == 200, getir.text


def test_subeye_hedeflenen_duyuru_sadece_o_subedeki_kullaniciya_gorunuyor(client):
    op_headers = _headers(client, "operasyon@esturizm.test")
    sahip_headers = _headers(client, "sahip@esturizm.test")

    hedef_sube = client.post(
        "/subeler", json={"ad": _benzersiz("Hedef Sube")}, headers=op_headers
    ).json()
    diger_sube = client.post(
        "/subeler", json={"ad": _benzersiz("Diger Sube")}, headers=op_headers
    ).json()

    duyuru = client.post(
        "/duyurular",
        json={
            "baslik": _benzersiz("Sube Duyurusu"),
            "icerik": "sadece hedef sube",
            "hedef_sube_idleri": [hedef_sube["id"]],
        },
        headers=op_headers,
    ).json()

    hedef_kullanici = _yeni_sube_kullanicisi_olustur(client, sahip_headers, hedef_sube["id"])
    diger_kullanici = _yeni_sube_kullanicisi_olustur(client, sahip_headers, diger_sube["id"])
    subesiz_kullanici = _yeni_sube_kullanicisi_olustur(
        client, sahip_headers, None, olusturma_sube_id=diger_sube["id"]
    )

    hedef_liste = client.get(
        "/duyurular", headers=_headers(client, hedef_kullanici["email"])
    ).json()
    assert any(d["id"] == duyuru["id"] for d in hedef_liste)

    diger_liste = client.get(
        "/duyurular", headers=_headers(client, diger_kullanici["email"])
    ).json()
    assert not any(d["id"] == duyuru["id"] for d in diger_liste)

    subesiz_liste = client.get(
        "/duyurular", headers=_headers(client, subesiz_kullanici["email"])
    ).json()
    assert not any(d["id"] == duyuru["id"] for d in subesiz_liste)


def test_olmayan_sube_hedeflemesi_404(client):
    yanit = client.post(
        "/duyurular",
        json={
            "baslik": _benzersiz("Gecersiz"),
            "icerik": "x",
            "hedef_sube_idleri": [999999],
        },
        headers=_headers(client, "operasyon@esturizm.test"),
    )
    assert yanit.status_code == 404, yanit.text


def test_okundu_isaretleme_idempotent_ve_okudu_mu_guncelleniyor(client):
    op_headers = _headers(client, "operasyon@esturizm.test")
    gise_headers = _headers(client, "gise@esturizm.test")

    duyuru = client.post(
        "/duyurular",
        json={"baslik": _benzersiz("Okuma Testi"), "icerik": "x"},
        headers=op_headers,
    ).json()

    once = client.get(f"/duyurular/{duyuru['id']}", headers=gise_headers).json()
    assert once["okudu_mu"] is False

    ilk_isaret = client.post(f"/duyurular/{duyuru['id']}/okundu-isaretle", headers=gise_headers)
    assert ilk_isaret.status_code == 200, ilk_isaret.text
    ilk_id = ilk_isaret.json()["id"]

    ikinci_isaret = client.post(f"/duyurular/{duyuru['id']}/okundu-isaretle", headers=gise_headers)
    assert ikinci_isaret.status_code == 200, ikinci_isaret.text
    assert ikinci_isaret.json()["id"] == ilk_id  # yeni kayit acilmadi

    sonra = client.get(f"/duyurular/{duyuru['id']}", headers=gise_headers).json()
    assert sonra["okudu_mu"] is True


def test_gise_okuyanlari_goremez_ama_operasyon_gorebilir(client):
    op_headers = _headers(client, "operasyon@esturizm.test")
    gise_headers = _headers(client, "gise@esturizm.test")

    duyuru = client.post(
        "/duyurular",
        json={"baslik": _benzersiz("Okuyanlar Testi"), "icerik": "x"},
        headers=op_headers,
    ).json()
    client.post(f"/duyurular/{duyuru['id']}/okundu-isaretle", headers=gise_headers)

    gise_yanit = client.get(f"/duyurular/{duyuru['id']}/okuyanlar", headers=gise_headers)
    assert gise_yanit.status_code == 403, gise_yanit.text

    op_yanit = client.get(f"/duyurular/{duyuru['id']}/okuyanlar", headers=op_headers)
    assert op_yanit.status_code == 200, op_yanit.text
    assert len(op_yanit.json()) >= 1


def test_olmayan_duyuru_404(client):
    yanit = client.get("/duyurular/999999", headers=_headers(client, "operasyon@esturizm.test"))
    assert yanit.status_code == 404, yanit.text
