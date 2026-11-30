"""Faz 1, Hafta 11: bir koltugun durumu degistiginde (kilitlendi/acildi/satildi),
o sefere bakan tum acik ekranlara ANINDA (polling olmadan) haber vermek icin.

Redis'in Pub/Sub ozelligini kullaniyoruz - zaten koltuk kilitleme icin Redis
kullaniyorduk (Hafta 9), ayni altyapiyi buraya da genisletmek dogal oldu. Redis
Pub/Sub kullanmanin bir avantaji da: backend birden fazla process/worker ile
calissa bile (production'da normal olan bir durum), hepsi ayni Redis'e
baglandigi icin yayin hepsine ulasir - sadece tek bir process'in hafizasinda
tutulan bir "baglanti listesi" ile bu mumkun olmazdi."""

import json

from app.kilit import redis_client


def _kanal_adi(sefer_id: int) -> str:
    return f"koltuk-kanal:{sefer_id}"


async def guncelleme_yayinla(sefer_id: int, koltuk_no: int, durum: str) -> None:
    """Bir koltugun yeni durumunu (kilitli/bos/satildi), o sefere abone olan tum
    WebSocket baglantilarina yayinlar. Hicbir ekran o an acik degilse (kanalda
    dinleyen yoksa) bu cagri sessizce hicbir sey yapmaz - Redis PUBLISH, dinleyen
    yoksa mesaji kaybeder, ki bizim durumumuzda bu sorun degil (ekran acilinca
    zaten GET /koltuklar ile guncel durumu cekiyor)."""
    mesaj = json.dumps({"koltuk_no": koltuk_no, "durum": durum})
    await redis_client.publish(_kanal_adi(sefer_id), mesaj)
