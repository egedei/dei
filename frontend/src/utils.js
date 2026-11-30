import { useEffect } from "react";

// 23 Eylul 2026 (Ege: "buradaki kriterler değiştirildiğinde (hem bilet hem
// kargo için) ara butonuna basmadan direkt yenilensin çıksın, mesela nakit
// seçtim ara butonuna basmadan sadece direkt nakitler gelsin ekrana"):
// BiletBulModal.jsx ve KargoBulModal.jsx'in ikisinin de kullandigi basit
// bir debounce yardimcisi. `deps` degisiminden `delayMs` sonra `callback`'i
// bir kere calistirir; o sure dolmadan `deps` tekrar degisirse ONCEKI
// zamanlayici iptal edilir (React'in useEffect temizleme mekanizmasiyla).
// Metin alanlarinda (yolcu adi, telefon vb.) her tus vurusunda backend'e
// istek atmamak icin var - secim/tarih alanlari da ayni yoldan geciyor,
// ama onlarda zaten "tek seferlik" bir degisiklik oldugu icin gecikme
// hissedilmiyor.
export function useDebouncedEffect(callback, deps, delayMs) {
  useEffect(() => {
    const zamanlayici = setTimeout(callback, delayMs);
    return () => clearTimeout(zamanlayici);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}

// 23 Eylul 2026 (Ege, "Bilet Bul"/"Kargo Bul" arama modalleri istegi):
// hataMesajiCikar onceden SADECE SeferOperasyonMerkezi.jsx icinde tanimliydi
// (7c645a1, "Seferi Iptal Et" cokme kok-sebep duzeltmesi). Yeni arama
// modallerinin (BiletBulModal.jsx / KargoBulModal.jsx) de ayni fonksiyona
// ihtiyaci oldugu icin buraya, paylasilan bir dosyaya tasindi - orijinal
// davranis AYNEN korunuyor, sadece konum degisti.
//
// FastAPI'nin 422 (Unprocessable Content) govdesi `detail` alaninda ya duz
// bir metin ya da {type,loc,msg,input} nesnelerinden olusan bir DIZI
// dondurebiliyor - ikinci durumda bu diziyi dogrudan JSX'e basmaya
// calismak "Objects are not valid as a React child" ile sayfayi
// cokertiyordu (bkz. 7c645a1 kok-sebep analizi). Bu fonksiyon her iki
// sekli de guvenle okunabilir bir metne ceviriyor.
export function hataMesajiCikar(detay, varsayilan) {
  const detail = detay?.detail;
  if (typeof detail === "string" && detail.trim() !== "") return detail;
  if (Array.isArray(detail) && detail.length > 0) {
    return (
      detail
        .map((h) => (typeof h === "string" ? h : h?.msg))
        .filter(Boolean)
        .join(" ") || varsayilan
    );
  }
  return varsayilan;
}


// 1 Ekim 2026 (Ege, "Sefer Ekle" ekraninda duzenli/tekrarlayan sefer
// ekleme istegi): backend DuzenliSeferSablonu.haftanin_gunleri Python'un
// date.weekday() kuraliyla sayiyor (0=Pazartesi ... 6=Pazar) - frontend'de
// gun secici (checkbox grubu) ve "Pzt/Sal/..." rozetleri bu AYNI 0-6
// numaralandirmayi kullanir, iki ayri kuralla kafa karistirmamak icin.
export const HAFTA_GUNLERI = [
  { deger: 0, kisa: "Pzt", tam: "Pazartesi" },
  { deger: 1, kisa: "Sal", tam: "Salı" },
  { deger: 2, kisa: "Çar", tam: "Çarşamba" },
  { deger: 3, kisa: "Per", tam: "Perşembe" },
  { deger: 4, kisa: "Cum", tam: "Cuma" },
  { deger: 5, kisa: "Cmt", tam: "Cumartesi" },
  { deger: 6, kisa: "Paz", tam: "Pazar" },
];
