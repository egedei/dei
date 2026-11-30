def test_kok(client):
    yanit = client.get("/")
    assert yanit.status_code == 200
    assert yanit.json() == {"mesaj": "Otobüs ERP backend çalışıyor"}


def test_saglik(client):
    yanit = client.get("/saglik")
    assert yanit.status_code == 200
    assert yanit.json() == {"durum": "ok"}
