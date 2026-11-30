"""4 Ekim 2026 (Ege, "tavan fiyat / %30 taban fiyat" istegi - derin arastirma
sonrasi karar): Ege "ulastirma bakanliginin guncellenen bir tavan fiyat ve
hat kodu bilgisi oldugunu, bunun %30 asagisina kadar satis yapabildigini"
duydugunu belirtip bunun otomatik/canli cekilmesini istedi. Derin arastirma
(bkz. notlar/, ilgili commit mesaji) sunu gosterdi: boyle bir kural GUNCEL
degil - 2021 COVID doneminde 3 ay gecerli olmus, suresi COKTAN dolmus bir
Resmi Gazete Tebligi'ne dayaniyor, ve UETDS'nin kendi SOAP API'sinde (23
operasyon) HICBIR fiyat/tarife alani yok - yani bakanliktan "canli cekmek"
mumkun degil.

Ege'ye bu acikca bildirildikten sonra Ege'nin tercihi (3 secenekten):
AYNI davranisi (tavan fiyat + sabit %30 taban engeli), ama TAMAMEN kendi ic
is kurali olarak kurmak - bakanlik kaynagi OLMADAN, Hat basina Ege'nin ELLE
girdigi bir tavan_fiyat (bkz. Hat modeli / migration 0047) ile.

Bu modul, o kuralin TEK uygulama noktasi - "ne seferler kısmından ne de
satış yapılırken gişede" (Ege'nin orijinal istegi) altina giren UC ayri
yer bunu kullaniyor: routers/operasyon.py::sefer_taban_fiyati_guncelle,
routers/bilet.py::bilet_kes, routers/rezervasyon.py::rezervasyon_satisa_donustur."""

from fastapi import HTTPException, status

from app.models import Hat

# Ege'nin secimi: sabit %30 (degistirilebilir yuzde secenegi reddedildi -
# ileride gerekirse TEK degisim noktasi burasi).
TAVAN_FIYAT_TABAN_ORANI = 0.30


def tavan_fiyat_kontrol_et(hat: Hat, fiyat) -> None:
    """hat.tavan_fiyat BOS ise (Ege bu hat icin tavan fiyat belirlememis)
    HICBIR kisitlama uygulanmaz - ozellik opt-in, Ege'nin tavan fiyat
    girmedigi hatlarda eski (kisitlamasiz) davranis aynen devam eder.

    fiyat, hat.tavan_fiyat'in (1 - TAVAN_FIYAT_TABAN_ORANI) katindan (yani
    tavanin %30 asagisindan) dusukse HTTPException(400) firlatir - cagiran
    taraf bunu baska bir sekilde yakalamiyor, dogrudan isteme 400 olarak
    donuyor (gise/Seferler ekraninda engelleyici bir uyari olarak gorunur)."""
    if hat.tavan_fiyat is None:
        return
    tavan = float(hat.tavan_fiyat)
    taban = round(tavan * (1 - TAVAN_FIYAT_TABAN_ORANI), 2)
    # 0.001 toleransi: kayan nokta yuvarlama farklarinin (orn. tam tabanin
    # kendisi girilmisken) yanlislikla reddedilmesini onlemek icin.
    if float(fiyat) < taban - 0.001:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                f"Bu fiyat ({float(fiyat):.2f} TL), '{hat.ad}' hattinin tavan fiyatinin "
                f"(%{int(TAVAN_FIYAT_TABAN_ORANI * 100)}) altina dusuyor - en az {taban:.2f} TL "
                f"olmali (tavan fiyat: {tavan:.2f} TL)."
            ),
        )
