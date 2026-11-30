import os

from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

# Docker Compose'daki postgres servisiyle uyumlu varsayılan bağlantı.
# Farklı bir ortamda çalıştırmak için DATABASE_URL environment değişkenini set edebilirsin.
DATABASE_URL = os.environ.get(
    "DATABASE_URL",
    "postgresql+asyncpg://otobus:otobus_dev_sifre@localhost:5432/otobus_erp",
)

engine = create_async_engine(DATABASE_URL, echo=False)
AsyncSessionLocal = async_sessionmaker(engine, expire_on_commit=False)


async def get_db():
    """FastAPI dependency: her istekte bir veritabanı oturumu açar, iş bitince kapatır."""
    async with AsyncSessionLocal() as session:
        yield session
