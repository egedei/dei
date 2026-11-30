"""Faz 1, Hafta 11: WebSocket ile canli yayin - bir koltugun durumu degisince
(kilitlenince/acilinca/satilinca) o sefere bakan tum ekranlara aninda bildirim
gitmeli. Her test kendi izole aracini + seferini olusturur (bkz.
_yeni_sefer_olustur) ki paylasilan seed sefer uzerinde baska testlerin ya da elle
yapilan gise denemelerinin sattigi koltuklarla asla çakismasin.

Hafta 15'te bulunan bir yaris durumu icin not: websocket_connect() donunce
sunucu tarafinda Redis'e abone olma islemi HENUZ bitmemis olabilir (ikisi de
ayni event loop'ta ayri task'lar) - eger bu sirada bir HTTP istegi (orn. koltuk
kilitle) atilip Redis'e yayin yapilirsa ve abonelik tam o anda hazir degilse,
mesaj sonsuza kadar kaybolur ve ws.receive_text() hic bitmeyen bir beklemeye
girer (nadiren, zamanlamaya bagli). Duzeltme: sunucu artik abone olur olmaz
kucuk bir "baglandi" mesaji gonderiyor (bkz. app/routers/canli_yayin.py) - her
test once bu mesaji okuyup atiyor, GERCEK islemi ancak ondan sonra tetikliyor."""

import json
import uuid


def _giris_yap(client, email: str, sifre: str = "test1234") -> str:
    yanit = client.post("/auth/login", data={"username": email, "password": sifre})
    assert yanit.status_code == 200, yanit.text
    return yanit.json()["access_token"]


def _yeni_sefer_olustur(client, koltuk_sayisi: int = 4) -> tuple[int, int]:
    """Testin kendi izole aracini + seferini olusturur (seed'deki hatti kullanarak,
    ki durak/ucret verisi hazir olsun). (sefer_id, hat_id) doner."""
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
        json={
            "hat_id": hat["id"],
            "kalkis_zamani": "2027-06-01T09:00:00Z",
            "arac_id": arac["id"],
        },
        headers=op_headers,
    ).json()

    return sefer["id"], hat["id"]


def _duraklari_bul(client, headers, hat_id: int) -> list[dict]:
    hatlar = client.get("/hatlar", headers=headers).json()
    hat = next(h for h in hatlar if h["id"] == hat_id)
    return hat["duraklar"]


def test_koltuk_kilitlenince_websocket_ile_bildirim_geliyor(client):
    token = _giris_yap(client, "gise@esturizm.test")
    headers = {"Authorization": f"Bearer {token}"}
    sefer_id, _ = _yeni_sefer_olustur(client)

    with client.websocket_connect(f"/ws/seferler/{sefer_id}/koltuklar") as ws:
        ws.send_text(token)  # 6 Ekim 2026: ilk mesaj = JWT (bkz. app/routers/canli_yayin.py)
        ws.receive_text()  # abonelik onayi ("baglandi") - gercek mesajlardan once gelir
        yanit = client.post(f"/seferler/{sefer_id}/koltuklar/1/kilitle", headers=headers)
        assert yanit.status_code == 200, yanit.text

        mesaj = json.loads(ws.receive_text())
        assert mesaj == {"koltuk_no": 1, "durum": "kilitli"}


def test_kilit_acilinca_websocket_ile_bildirim_geliyor(client):
    token = _giris_yap(client, "gise@esturizm.test")
    headers = {"Authorization": f"Bearer {token}"}
    sefer_id, _ = _yeni_sefer_olustur(client)

    kilit = client.post(f"/seferler/{sefer_id}/koltuklar/1/kilitle", headers=headers).json()

    with client.websocket_connect(f"/ws/seferler/{sefer_id}/koltuklar") as ws:
        ws.send_text(token)  # 6 Ekim 2026: ilk mesaj = JWT (bkz. app/routers/canli_yayin.py)
        ws.receive_text()  # abonelik onayi ("baglandi") - gercek mesajlardan once gelir
        yanit = client.request(
            "DELETE",
            f"/seferler/{sefer_id}/koltuklar/1/kilit",
            params={"kilit_id": kilit["kilit_id"]},
            headers=headers,
        )
        assert yanit.status_code == 200, yanit.text

        mesaj = json.loads(ws.receive_text())
        assert mesaj == {"koltuk_no": 1, "durum": "bos"}


def test_bilet_kesilince_websocket_ile_bildirim_geliyor(client):
    token = _giris_yap(client, "gise@esturizm.test")
    headers = {"Authorization": f"Bearer {token}"}
    sefer_id, hat_id = _yeni_sefer_olustur(client)
    duraklar = _duraklari_bul(client, headers, hat_id)

    kilit = client.post(f"/seferler/{sefer_id}/koltuklar/1/kilitle", headers=headers).json()

    with client.websocket_connect(f"/ws/seferler/{sefer_id}/koltuklar") as ws:
        ws.send_text(token)  # 6 Ekim 2026: ilk mesaj = JWT (bkz. app/routers/canli_yayin.py)
        ws.receive_text()  # abonelik onayi ("baglandi") - gercek mesajlardan once gelir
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
                "yolcu_ad_soyad": "Canli Yayin Testi",
                "yolcu_tc_kimlik_no": "10000000146",
                "cinsiyet": "E",
            },
            headers=headers,
        )
        assert yanit.status_code == 201, yanit.text

        mesaj = json.loads(ws.receive_text())
        assert mesaj == {"koltuk_no": 1, "durum": "satildi"}


def test_uctan_uca_senaryo_kilitleme_ve_satis(client):
    """Faz 1'in milestone senaryosu: gise bir koltugu kilitler, ekrandaki (WebSocket'e
    bagli) herkes aninda 'kilitli' gorur; sonra bilet kesilir, herkes aninda 'satildi'
    gorur; GET /koltuklar de ayni sonucu (kalici olarak) dogrular."""
    token = _giris_yap(client, "gise@esturizm.test")
    headers = {"Authorization": f"Bearer {token}"}
    sefer_id, hat_id = _yeni_sefer_olustur(client)
    duraklar = _duraklari_bul(client, headers, hat_id)

    with client.websocket_connect(f"/ws/seferler/{sefer_id}/koltuklar") as ws:
        ws.send_text(token)  # 6 Ekim 2026: ilk mesaj = JWT (bkz. app/routers/canli_yayin.py)
        ws.receive_text()  # abonelik onayi ("baglandi") - gercek mesajlardan once gelir
        kilit_yaniti = client.post(f"/seferler/{sefer_id}/koltuklar/1/kilitle", headers=headers)
        assert kilit_yaniti.status_code == 200, kilit_yaniti.text
        assert json.loads(ws.receive_text()) == {"koltuk_no": 1, "durum": "kilitli"}

        bilet_yaniti = client.post(
            f"/seferler/{sefer_id}/koltuklar/1/bilet-kes",
            json={
                "kilit_id": kilit_yaniti.json()["kilit_id"],
                "binis_durak_id": duraklar[0]["id"],
                "inis_durak_id": duraklar[-1]["id"],
                "kanal": "gise",
                "yolcu_telefon": "05551234567",
                "fiyat": 200,
                "odeme_yontemi": "pos",
                "yolcu_ad_soyad": "Uctan Uca Yolcu",
                "yolcu_tc_kimlik_no": "10000000146",
                "cinsiyet": "E",
            },
            headers=headers,
        )
        assert bilet_yaniti.status_code == 201, bilet_yaniti.text
        assert json.loads(ws.receive_text()) == {"koltuk_no": 1, "durum": "satildi"}

    koltuklar = client.get(f"/seferler/{sefer_id}/koltuklar", headers=headers).json()
    koltuk_1 = next(k for k in koltuklar if k["koltuk_no"] == 1)
    assert koltuk_1["durum"] == "satildi"


def test_gecersiz_token_ile_websocket_reddedilir(client):
    """6 Ekim 2026: kimliksiz/sahte token ile baglanan 4401 ile atilir."""
    import pytest
    from starlette.websockets import WebSocketDisconnect

    sefer_id, _ = _yeni_sefer_olustur(client)
    with client.websocket_connect(f"/ws/seferler/{sefer_id}/koltuklar") as ws:
        ws.send_text("sahte-token")
        with pytest.raises(WebSocketDisconnect) as hata:
            ws.receive_text()
        assert hata.value.code == 4401


def test_olmayan_sefere_websocket_reddedilir(client):
    import pytest
    from starlette.websockets import WebSocketDisconnect

    token = _giris_yap(client, "gise@esturizm.test")
    with client.websocket_connect("/ws/seferler/999999999/koltuklar") as ws:
        ws.send_text(token)
        with pytest.raises(WebSocketDisconnect) as hata:
            ws.receive_text()
        assert hata.value.code == 4403
