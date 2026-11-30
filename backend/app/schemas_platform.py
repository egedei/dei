"""8 Ekim 2026 (platform yonetimi): /platform/* istek sema'lari."""

from datetime import date
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, Field, field_validator


def _eposta(deger: str) -> str:
    deger = deger.strip().lower()
    if "@" not in deger or " " in deger or len(deger) < 5:
        raise ValueError("Gecerli bir e-posta girin")
    return deger


class FirmaAlanlari(BaseModel):
    plan: str | None = None
    iletisim_adi: str | None = None
    iletisim_telefon: str | None = None
    iletisim_email: str | None = None
    vergi_no: str | None = None
    vergi_dairesi: str | None = None
    adres: str | None = None
    notlar: str | None = None
    sozlesme_tarihi: date | None = None
    lisans_bitis: date | None = None
    aylik_ucret: Decimal | None = Field(default=None, ge=0)
    maks_kullanici: int | None = Field(default=None, ge=1)


class FirmaOlustur(FirmaAlanlari):
    firma_adi: str = Field(min_length=2, max_length=255)
    plan: str = "trial"
    moduller: list[str] | None = None
    sahip_email: str
    sahip_ad_soyad: str = Field(min_length=2, max_length=255)

    @field_validator("sahip_email")
    @classmethod
    def _sahip_email_kontrol(cls, deger: str) -> str:
        return _eposta(deger)


class FirmaGuncelle(FirmaAlanlari):
    firma_adi: str | None = Field(default=None, min_length=2, max_length=255)


class AskiyaAl(BaseModel):
    neden: str = Field(min_length=3, max_length=500)


class ModulGuncelle(BaseModel):
    moduller: list[str]


class DavetOlustur(BaseModel):
    tip: Literal["yeni_kullanici", "sifre_sifirla"]
    # yeni_kullanici: e-posta + ad soyad zorunlu; sifre_sifirla: kullanici_id zorunlu.
    email: str | None = None
    ad_soyad: str | None = Field(default=None, max_length=255)
    kullanici_id: int | None = None
    iki_adim_sifirla: bool = False

    @field_validator("email")
    @classmethod
    def _e(cls, deger: str | None) -> str | None:
        return None if deger is None else _eposta(deger)


class KullaniciDurumu(BaseModel):
    aktif_mi: bool


class DuyuruGonder(BaseModel):
    baslik: str = Field(min_length=2, max_length=255)
    icerik: str = Field(min_length=2, max_length=5000)
    # None/bos = tum aktif firmalar
    firma_idleri: list[int] | None = None


class DavetKabul(BaseModel):
    sifre: str

    @field_validator("sifre")
    @classmethod
    def _sifre(cls, deger: str) -> str:
        from app.sifre_politikasi import sifre_kontrol

        return sifre_kontrol(deger)
