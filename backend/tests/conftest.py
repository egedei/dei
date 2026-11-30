import http.cookiejar
import os

# 6 Ekim 2026 (altyapi/guvenlik turu): pytest ARTIK gelistirme veritabanina (otobus_erp)
# DOKUNMAZ. Eskiden her `pytest` calistirmasi Ege'nin gercek dev DB'sine binlerce satir
# test verisi biraktigi icin Operasyon/Gise ekranlari kirleniyordu (6 Ekim'de elle temizlendi).
# Bu ayarlar `app` import edilmeden ONCE yapilmali (app.db / app.kilit baglanti adreslerini
# import aninda okur). Test veritabani `python scripts/test_db_hazirla.py` ile kurulur.
TEST_DB_URL = os.environ.get(
    "TEST_DATABASE_URL",
    "postgresql+asyncpg://otobus:otobus_dev_sifre@localhost:5432/otobus_erp_test",
)
_db_adi = TEST_DB_URL.rsplit("/", 1)[-1]
if not _db_adi.endswith("_test") and not os.environ.get("CI"):
    raise RuntimeError(
        f"Guvenlik: test veritabani adi '_test' ile bitmeli (su an: {_db_adi}). "
        "Gelistirme veritabanina pytest calistirilamaz."
    )
os.environ["DATABASE_URL"] = TEST_DB_URL
os.environ["APP_ENV"] = "test"
# Redis'in 1 numarali mantiksal veritabani: dev koltuk kilitleriyle (0) karismasin.
os.environ["REDIS_URL"] = os.environ.get("TEST_REDIS_URL", "redis://localhost:6379/1")

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.main import app  # noqa: E402


@pytest.fixture(scope="session")
def client():
    """Butun test dosyalari icin TEK bir TestClient (dolayisiyla tek bir event loop)
    kullanilmasini sagliyoruz - her test dosyasi kendi client'ini acarsa, veritabani
    baglanti havuzu farkli event loop'lar arasinda paylasilip cakisma hatasi veriyor."""
    with TestClient(app) as c:
        # 6 Ekim 2026: oturum artik httpOnly cerezle de calisiyor. Bu TEK paylasilan client'in
        # cerez saklamasi, bir testteki girisin sonraki testleri 'giris yapilmis' gibi
        # gostermesine yol acardi - bu yuzden cerez DEPOLAMAYI kapatiyoruz; cerez testleri
        # Cookie basligini kendileri gonderir (bkz. tests/test_oturum_cerezi.py).
        c.cookies.jar.set_policy(http.cookiejar.DefaultCookiePolicy(allowed_domains=[]))
        yield c
