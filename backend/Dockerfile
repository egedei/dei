FROM python:3.12-slim

# Loglar aninda gorunsun, .pyc uretilmesin
ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1

WORKDIR /app

# 6 Ekim 2026: surumleri kilitli bagimliliklar (requirements.lock)
COPY requirements.lock .
RUN pip install --no-cache-dir -r requirements.lock

COPY . .

# Root olmayan kullanici: konteyner ele gecirilse bile saldirganin yetkisi sinirli kalir
RUN useradd --create-home --uid 10001 uygulama && chown -R uygulama /app
USER uygulama

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
    CMD python -c "import urllib.request; urllib.request.urlopen('http://localhost:8000/saglik', timeout=4)" || exit 1

# Her baslangicta bekleyen migration'lari uygula, sonra sunucuyu ac.
# --proxy-headers: Caddy'nin arkasinda gercek istemci IP'sini (giris korumasi icin) okur.
CMD ["sh", "-c", "python -m alembic upgrade head && exec uvicorn app.main:app --host 0.0.0.0 --port 8000 --proxy-headers --forwarded-allow-ips='*'"]
