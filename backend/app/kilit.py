"""Faz 1, Hafta 9: Redis tabanli koltuk kilitleme (optimistic concurrency).

Bir kullanici bir koltuk secip odeme adimina gectiginde, o koltuk KILIT_SURESI_SANIYE
(180 sn = 3 dakika) boyunca baska kimse tarafindan secilemez hale gelir. Redis'in TTL
ozelligi sayesinde, sure dolunca kilit KENDILIGINDEN aciliyor - ayrica bir "temizlik"
isi/arka plan gorevi calistirmaya gerek yok.

Kilitleme SET ... NX (sadece anahtar yoksa yaz) ile atomik yapiliyor - iki kullanici
ayni koltugu tam ayni anda kilitlemeye calissa bile, Redis tek bir komutta karar
verdigi icin klasik "iki islem de once kontrol edip sonra yazar" race condition'i
burada olusmuyor.

28 Eylul 2026 (Ege, "Bilet Kesme Fonksiyonunun Cokmesi" - kritik hata raporu):
bu dosyadaki fonksiyonlar daha once Redis'e hic ulasilamadigi durumu (redis-server/
docker-compose'daki redis container'i calismiyorsa) YAKALAMIYORDU - ham bir
redis.exceptions.RedisError (ConnectionError vb.) routers/bilet.py::bilet_kes ve
koltugu_kilitle_ucu icinden hic yakalanmadan disari sizip FastAPI'nin 500 Internal
Server Error'una, terminalde cig gibi bir traceback'e ve gise ekraninda "Bilet
kesilemedi." gibi anlamsiz bir mesaja donusuyordu. app/uetds_bildirim.py, app/
efatura_bildirim.py ve app/kasa_entegrasyon.py'deki "hicbir fonksiyon exception
yukseltmez" kuraliyla TUTARLI OLMASI icin (bkz. o dosyalarin docstring'i) burada
da ayni disiplin uygulaniyor - ama onlardan farkli olarak kilitleme GERCEK bir
is akisi kilidi (kara_liste_kontrolu.py gibi "engelleme" davranisinda): Redis'e
ulasilamiyorsa satisin GUVENLE devam edip etmedigini bilemeyiz, o yuzden
sessizce gecmek yerine ACIK VE ANLASILIR bir HTTPException(503) firlatilir -
gise ekraninda "Bilet kesilemedi." yerine artik net bir Turkce mesaj gorunur.
sefer_kilitli_koltuklari_getir() ISTISNA: bu sadece koltuk haritasinin renklerini
besliyor (aktif bir islemi degil) - Redis kisa bir sure erisilemez olsa bile TUM
koltuk haritasini cokertmek yerine bos bir set donup sessizce devam eder."""

import os
import uuid

from fastapi import HTTPException, status
from redis.asyncio import Redis
from redis.exceptions import RedisError

REDIS_URL = os.environ.get("REDIS_URL", "redis://localhost:6379/0")
KILIT_SURESI_SANIYE = 180  # 3 dakika

redis_client = Redis.from_url(REDIS_URL, decode_responses=True)

_REDIS_HATA_MESAJI = (
    "Koltuk kilitleme servisine (Redis) ulasilamadi. Lutfen Redis'in "
    "(yerelde: `docker compose up -d`) calistigindan emin olup tekrar deneyin."
)


def _kilit_anahtari(sefer_id: int, koltuk_no: int) -> str:
    return f"koltuk_kilit:{sefer_id}:{koltuk_no}"


async def koltugu_kilitle(sefer_id: int, koltuk_no: int, kullanici_id: int) -> str | None:
    """Koltugu kilitlemeye calisir. Basarili olursa bu kilidi acmak icin gereken
    kilit_id'yi (rastgele bir token) doner. Koltuk zaten baskasi tarafindan kilitliyse
    None doner - cagiran taraf bunu 409 Conflict'e cevirir. Redis'e hic ulasilamiyorsa
    (bkz. modul docstring'i) 503 HTTPException firlatir."""
    kilit_id = str(uuid.uuid4())
    deger = f"{kullanici_id}:{kilit_id}"
    try:
        basarili = await redis_client.set(
            _kilit_anahtari(sefer_id, koltuk_no), deger, nx=True, ex=KILIT_SURESI_SANIYE
        )
    except RedisError as hata:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=_REDIS_HATA_MESAJI,
        ) from hata
    return kilit_id if basarili else None


async def kilidi_ac(sefer_id: int, koltuk_no: int, kilit_id: str) -> bool:
    """Kilidi erken acar - ama SADECE verilen kilit_id, o kilidi acan kisiye ait
    kilit_id ile eslesiyorsa. Boylece baskasinin kilidini yanlislikla (ya da kasten)
    acmak mumkun degil. Redis'e hic ulasilamiyorsa (bkz. modul docstring'i) 503
    HTTPException firlatir - bilet_kes bu durumda satisi ASLA tamamlamamali,
    cunku kilit gercekten dogrulanamadi."""
    anahtar = _kilit_anahtari(sefer_id, koltuk_no)
    try:
        mevcut_deger = await redis_client.get(anahtar)
    except RedisError as hata:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=_REDIS_HATA_MESAJI,
        ) from hata
    if mevcut_deger is None:
        return False
    _, mevcut_kilit_id = mevcut_deger.split(":", 1)
    if mevcut_kilit_id != kilit_id:
        return False
    try:
        await redis_client.delete(anahtar)
    except RedisError as hata:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=_REDIS_HATA_MESAJI,
        ) from hata
    return True


async def sefer_kilitli_koltuklari_getir(sefer_id: int, koltuk_nolar: list[int]) -> set[int]:
    """Verilen koltuk numaralarindan hangilerinin su an kilitli oldugunu topluca
    (tek Redis round-trip'i ile, MGET) doner - koltuk haritasini gosterirken her
    koltuk icin ayri ayri Redis'e gitmemek icin.

    Digerlerinden FARKLI OLARAK burada Redis hatasi sessizce yutulur (bos set
    doner) - bu fonksiyon sadece haritanin gorsel renklendirmesini besliyor,
    aktif bir satis/kilitleme islemini degil; Redis kisa bir sure erisilemez
    olsa bile TUM koltuk haritasi ekraninin cokmesine gerek yok."""
    if not koltuk_nolar:
        return set()
    anahtarlar = [_kilit_anahtari(sefer_id, no) for no in koltuk_nolar]
    try:
        degerler = await redis_client.mget(anahtarlar)
    except RedisError:
        return set()
    return {no for no, deger in zip(koltuk_nolar, degerler) if deger is not None}
