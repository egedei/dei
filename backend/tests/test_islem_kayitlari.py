"""6 Ekim 2026: degistirici istekler denetim tablosuna yazilir, sahip kendi firmasininkini gorur."""

import uuid


def _basliklar(client, email):
    yanit = client.post("/auth/login", data={"username": email, "password": "test1234"})
    return {"Authorization": f"Bearer {yanit.json()['access_token']}"}


def test_degistirici_istek_denetim_kaydina_duser(client):
    sahip = _basliklar(client, "sahip@esturizm.test")
    ad = f"Denetim Test Sube {uuid.uuid4().hex[:8]}"
    yeni = client.post("/subeler", json={"ad": ad}, headers=sahip)
    assert yeni.status_code == 201, yeni.text

    kayitlar = client.get("/islem-kayitlari?limit=50", headers=sahip).json()
    assert any(
        k["yontem"] == "POST" and k["yol"] == "/subeler" and k["durum_kodu"] == 201
        for k in kayitlar
    )


def test_okuma_istegi_kayit_birakmaz_ve_gise_goremez(client):
    sahip = _basliklar(client, "sahip@esturizm.test")
    gise = _basliklar(client, "gise@esturizm.test")
    # Dosya tek basina calisirsa liste bos olmasin diye once bir degistirici istek at
    client.post("/subeler", json={"ad": f"Denetim Test Sube {uuid.uuid4().hex[:8]}"}, headers=sahip)
    once = client.get("/islem-kayitlari?limit=1", headers=sahip).json()
    client.get("/hatlar", headers=sahip)
    sonra = client.get("/islem-kayitlari?limit=1", headers=sahip).json()
    assert once[0]["id"] == sonra[0]["id"]  # GET kayit eklemedi
    assert client.get("/islem-kayitlari", headers=gise).status_code == 403
