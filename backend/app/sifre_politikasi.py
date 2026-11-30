"""6 Ekim 2026 (altyapi/guvenlik turu): ortak sifre kurali - kullanici olusturma ve
sifre degistirmede ayni dogrulama. Kasitli olarak basit: en az 8 karakter, en az bir
harf ve bir rakam (en cok 72 bayt - bcrypt bunun otesini yok sayar)."""


def sifre_kontrol(sifre: str) -> str:
    if len(sifre) < 8:
        raise ValueError("Sifre en az 8 karakter olmali")
    if len(sifre.encode("utf-8")) > 72:
        raise ValueError("Sifre cok uzun (en fazla 72 bayt)")
    if not any(c.isalpha() for c in sifre) or not any(c.isdigit() for c in sifre):
        raise ValueError("Sifre en az bir harf ve bir rakam icermeli")
    return sifre
