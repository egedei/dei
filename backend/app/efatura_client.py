"""Faz 3, Hafta 19: e-Fatura/e-Arsiv entegrator istemcisi - KASITLI OLARAK STUB.

15 Eylul 2026 notu (proje kuralindan dogrudan miras): Hafta 17'de yasanan
seferEkle/seferEkleYerKodlu hatasi (resmi PDF dokumanina guvenip GERCEK WSDL'i
dogrulamadan kod yazmanin bedeli) burada tekrarlanmiyor. Henuz bir entegrator
(NES/Uyumsoft/Sovos-Foriba) secilmeden ve gercek API dokumantasyonu/Swagger'i
elimize gecmeden UBL-TR XML formatini ya da istek/yanit semasini TAHMIN
ETMIYORUZ.

Bu dosya bilerek calismiyor - EFATURA_SAGLAYICI ortam degiskeni bos oldugu
surece acik ve anlasilir bir hata firlatir. Boylece cevresindeki mimari
(Fatura modeli, app/efatura_bildirim.py orkestrasyonu, routers/bilet.py
hook'u, GET /efatura/faturalar listeleme ucu) simdiden hazir ve dogru olsun -
entegrator secilince SADECE bu dosyanin ici, dogrulanmis gercek API cagrisiyla
degistirilecek (uetds_client.py'nin WSDL dogrulama surecinde oldugu gibi).

Ayrica dikkat: coğu gercek entegrator API'si (NES ve Uyumsoft dahil, ilk
izlenimlere gore) muhtemelen JSON/REST istek aliyor ve UBL-TR XML'ini KENDI
tarafinda uretiyor - yani elle bir XML generator yazmamiz hic gerekmeyebilir.
Bu varsayimi da gercek dokumantasyonu gormeden dogrulamiyoruz; sadece
Fatura.ubl_xml alaninin simdilik bos birakilma sebebini aciklamak icin not
dusuluyor."""

import os
from datetime import datetime

EFATURA_SAGLAYICI = os.environ.get("EFATURA_SAGLAYICI", "")


def fatura_kes(
    *,
    satici_unvan: str,
    satici_vergi_no: str,
    satici_vergi_dairesi: str | None,
    satici_adres: str | None,
    alici_ad_soyad: str,
    alici_tc_kimlik_no: str | None,
    bilet_no: str,
    tutar: str,
    tarih: datetime,
    ubl_uuid: str,
) -> tuple[bool, str, str | None]:
    """(basarili, mesaj, fatura_no) doner - app/uetds_client.py'deki
    fonksiyonlarla ayni imza tarzi (bilerek: entegrator secilince bu dosyayi
    dolduracak kisi ayni desene aliskin olsun).

    Parametreler, gercek bir entegrator API'sinin muhtemelen ihtiyac duyacagi
    asgari alanlara gore TAHMINI olarak seçildi (satici/alici kimlik bilgileri,
    bilet no, tutar, tarih) - gercek dokumantasyon geldiginde eksik/fazla alan
    cikarsa bu imza guncellenecek.

    Saglayici secilmeden bu fonksiyon HER ZAMAN acik bir hata firlatir -
    cagiran taraf (app/efatura_bildirim.py) bunu yakalayip Fatura.durum='hata'
    olarak kaydeder, gercek bilet satisini ASLA etkilemez."""
    if not EFATURA_SAGLAYICI:
        raise RuntimeError(
            "e-Fatura saglayicisi henuz secilmedi (EFATURA_SAGLAYICI ortam "
            "degiskeni bos/tanimsiz). NES/Uyumsoft/Sovos-Foriba'dan biri "
            "secilip gercek API dokumantasyonu WSDL/Swagger uzerinden "
            "dogrulaninca bu fonksiyon gercek kodla yazilacak."
        )
    raise NotImplementedError(
        f"EFATURA_SAGLAYICI='{EFATURA_SAGLAYICI}' icin fatura_kes henuz "
        "yazilmadi - gercek API dokumantasyonuna gore doldurulmali, tahmini "
        "kod yazilmayacak (bkz. modul docstring'i)."
    )
