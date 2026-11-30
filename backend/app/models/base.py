from sqlalchemy.orm import DeclarativeBase


class Base(DeclarativeBase):
    """Tüm modellerin ortak atası. Alembic bu metadata'ya bakarak migration üretir."""
