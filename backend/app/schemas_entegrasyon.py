from datetime import datetime

from pydantic import BaseModel, Field


class AlanYaniti(BaseModel):
    anahtar: str
    etiket: str
    gizli: bool
    zorunlu: bool
    ipucu: str


class KurulumYaniti(BaseModel):
    ayarlar: dict[str, str]  # gizli alanlar dolu ise "********" olarak doner
    aktif_mi: bool
    durum: str
    son_deneme_tarihi: datetime | None = None
    son_basari_tarihi: datetime | None = None
    son_hata: str | None = None


class PlatformYaniti(BaseModel):
    platform: str
    ad: str
    aciklama: str
    alanlar: list[AlanYaniti]
    kurulum: KurulumYaniti | None = None


class EntegrasyonKaydet(BaseModel):
    ayarlar: dict[str, str] = Field(default_factory=dict)


class AktifDegistir(BaseModel):
    aktif: bool


class BaglantiTestiYaniti(BaseModel):
    basarili: bool
    mesaj: str


class KayitYaniti(BaseModel):
    id: int
    olay: str
    basarili_mi: bool
    mesaj: str | None = None
    tarih: datetime

    model_config = {"from_attributes": True}
