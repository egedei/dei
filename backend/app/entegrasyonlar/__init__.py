"""Kayitli online satis platformu adaptorleri. Yeni bir platform: adaptor sinifini yazip
asagidaki `_hazirla()` icinde kaydedin (bkz. app/entegrasyonlar/temel.py)."""

from app.config import CANLI_MI
from app.entegrasyonlar.temel import AlanTanimi, PlatformAdaptoru

__all__ = ["AlanTanimi", "PLATFORMLAR", "PlatformAdaptoru", "kaydet"]

PLATFORMLAR: dict[str, PlatformAdaptoru] = {}


def kaydet(adaptor: PlatformAdaptoru) -> None:
    PLATFORMLAR[adaptor.anahtar] = adaptor


def _hazirla() -> None:
    # Gercek platform adaptorleri (obilet, Turna...) platform anlasmasi ve teknik dokumani
    # geldikten sonra buraya eklenecek. Sahte deneme platformu yalnizca canli disinda vardir.
    if not CANLI_MI:
        from app.entegrasyonlar.deneme import DenemePlatformu

        kaydet(DenemePlatformu())


_hazirla()
