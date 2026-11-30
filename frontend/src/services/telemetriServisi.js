// 27 Eylul 2026 (Ege, "Filo Modulleri Mimari Entegrasyonu" istegi, madde 5 -
// "Gelecek Telemetri (GPS) API'sine Mimari Hazırlık"): routeService.js'teki
// AYNI "Separation of Concerns" deseni - Konum/Hız/Son Güncelleme (ve
// baglanti durumu) GERCEKTE bir GPS/WebSocket kaynagindan gelecek, bugun
// icin YOK. Bu dosya o kaynagi SIMULE eder ve disariya SADECE
// `telemetriAkisiBaslat(aracIdListesi, veriGeldiginde)` arayuzunu verir.
// Yarin gercek telemetri baglandiginda SADECE bu dosyanin icini (asagidaki
// setInterval + sahte-rastgele uretim) bir WebSocket/polling client'iyla
// degistirmek yeterli - Filo.jsx/OtobusDetay.jsx HIC DEGISMEYECEK, ikisi de
// zaten sadece "id -> {hiz, yakitYuzdesi, motorSicakligi, sonKonumDakika,
// baglantiDurumu, sonGuncelleme}" sozlugu bekliyor.
//
// Otobüsler/Araç Takip tablolarindaki Plaka/Durum (Aktif/Bakımda) BURADAN
// GELMEZ - onlar VeriContext'teki GERCEK `araclar` state'inden (migration
// 0038) okunuyor; bu dosya SADECE henuz gercek bir kaynagi olmayan
// konum/hiz/baglanti verisinden sorumlu.

const GUNCELLEME_ARALIGI_MS = 4000;

const BAGLANTI_DURUMU_SIRASI = ["bagli", "bagli", "bagli", "sinyal_zayif", "baglanti_yok"];

// Canli Sistem Paneli'nin (OtobusDetay) ve Araç Takip onizlemesinin
// (Filo.jsx) her "tik"te FARKLI ama id'ye bagli deterministik bir
// pseudo-random uretmesi icin - `tik` degeri arttikca deger degisir (gercek
// bir canli akis hissi), ama Math.random() gibi tamamen kontrolsuz degil.
function tekAracIcinTelemetriUret(aracId, tik) {
  const tohum = (aracId * 9301 + 49297 + tik * 104729) % 233280;
  const oran = tohum / 233280;
  return {
    hiz: Math.round(oran * 90),
    yakitYuzdesi: Math.round(20 + (((tohum * 7) % 233280) / 233280) * 75),
    motorSicakligi: Math.round(75 + (((tohum * 13) % 233280) / 233280) * 25),
    sonKonumDakika: Math.round(1 + (((tohum * 3) % 233280) / 233280) * 40),
    baglantiDurumu: BAGLANTI_DURUMU_SIRASI[aracId % BAGLANTI_DURUMU_SIRASI.length],
    sonGuncelleme: new Date().toISOString(),
  };
}

// "Servis katmani" cagrisi - id listesi -> {[id]: telemetri} sozlugu.
// Gercek entegrasyonda bu fonksiyonun GOVDESI degisir (orn. bir REST
// polling cagrisi), imzasi AYNI kalir.
function telemetriVerisiGetir(aracIdListesi, tik) {
  const sonuc = {};
  for (const id of aracIdListesi) {
    sonuc[id] = tekAracIcinTelemetriUret(id, tik);
  }
  return sonuc;
}

/**
 * Verilen arac id'leri icin telemetri "akisina" abone olur - ilk veriyi HEMEN
 * verir, sonra GUNCELLEME_ARALIGI_MS'de bir yeni veri "gelmis" gibi simule
 * eder (gercek bir WebSocket'in `onmessage`ina benzer). Donen fonksiyon
 * aboneligi iptal eder (gercek WebSocket'te `.close()`e karsilik gelir) -
 * cagiran taraf bunu React useEffect temizleme fonksiyonu olarak kullanir.
 *
 * @param {number[]} aracIdListesi
 * @param {(veri: Record<number, object>) => void} veriGeldiginde
 * @returns {() => void} aboneligiIptalEt
 */
export function telemetriAkisiBaslat(aracIdListesi, veriGeldiginde) {
  let tik = 0;
  veriGeldiginde(telemetriVerisiGetir(aracIdListesi, tik));
  const zamanlayici = setInterval(() => {
    tik += 1;
    veriGeldiginde(telemetriVerisiGetir(aracIdListesi, tik));
  }, GUNCELLEME_ARALIGI_MS);
  return () => clearInterval(zamanlayici);
}
