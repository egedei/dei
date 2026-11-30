"""8 Ekim 2026 (platform yonetimi): firma bazinda acilip kapatilabilen OPSIYONEL moduller.

Cekirdek ozellikler (bilet satisi, sefer, hat, filo, personel, musteri, raporlar, ayarlar,
kullanici/yetki yonetimi) her firmada HER ZAMAN acik. Asagidaki moduller ise platform
yoneticisi tarafindan firma bazinda kapatilabilir: kapali modulun uclari 403 doner
(bkz. app/deps.py::get_current_user) ve arayuzde menuden gizlenir.
Yeni modul eklemek: buraya bir satir ekle (anahtar, ad, aciklama, yol onekleri)."""

MODULLER: dict[str, dict] = {
    "kargo": {
        "ad": "Kargo",
        "aciklama": "Kargo kabul, takip ve teslim.",
        "yollar": ["/kargolar"],
    },
    "abone": {
        "ad": "Abonelik / Düzenli Yolcu",
        "aciklama": "Abone kartları ve indirim programları.",
        "yollar": ["/aboneler"],
    },
    "kara_liste": {
        "ad": "Kara Liste",
        "aciklama": "Riskli kimlik/telefon engelleme.",
        "yollar": ["/kara-liste"],
    },
    "sadakat": {
        "ad": "Sadakat / Puan",
        "aciklama": "Yolcu puan programı.",
        "yollar": ["/sadakat"],
    },
    "rezervasyon": {
        "ad": "Rezervasyon",
        "aciklama": "Süreli koltuk tutma.",
        "yollar": ["/rezervasyonlar"],
    },
    "kasa": {
        "ad": "Kasa",
        "aciklama": "Kişi ve dönem bazlı kasa yönetimi.",
        "yollar": ["/kasa"],
    },
    "uetds": {
        "ad": "U-ETDS Bildirimi",
        "aciklama": "Ulaştırma Bakanlığı sefer bildirimi.",
        "yollar": ["/uetds"],
    },
    "efatura": {
        "ad": "e-Fatura / e-Bilet",
        "aciklama": "Elektronik fatura ve bilet belgeleri.",
        "yollar": ["/efatura"],
    },
    "online_kanal": {
        "ad": "Online Satış Kanalı",
        "aciklama": "obilet, Turna gibi satış platformlarıyla bağlantı (anahtarlar, test, açma/kapama).",
        "yollar": ["/entegrasyonlar"],
    },
}

# Yeni firma acilirken varsayilan: hazir olan her sey acik, henuz gelistirilmeyen kanal kapali.
VARSAYILAN_MODULLER = [anahtar for anahtar in MODULLER if anahtar != "online_kanal"]

PLANLAR = ["trial", "baslangic", "standart", "kurumsal"]


def gecerli_moduller(liste: list[str]) -> list[str]:
    """Bilinmeyen anahtarlari at, tekrarlari sil, katalog sirasini koru."""
    istenen = set(liste)
    return [anahtar for anahtar in MODULLER if anahtar in istenen]


def yoldan_modul(yol: str) -> str | None:
    """Istek yolu opsiyonel bir modulun parcasiysa onun anahtarini, degilse None doner."""
    for anahtar, bilgi in MODULLER.items():
        for onek in bilgi["yollar"]:
            if yol == onek or yol.startswith(onek + "/"):
                return anahtar
    return None
