import { TURKIYE_ILLERI } from "../data/turkiyeIlleri.js";

// 25 Eylul 2026 (Ege, "Separation of Concerns (OSRM ve İş Mantığını Ayırma)"
// istegi): OSRM'e fetch atan, mesafeyi/sureyi hesaplayan mantik eskiden
// dogrudan HatYonetimi.jsx'in icindeydi (UI bileseni = ag istegi + is
// mantigi ayni yerde) - artik burada, ayri bir servis katmaninda. UI
// bileseni sadece `await getRouteData(nereden, nereye)` cagirip donen temiz
// objeyi state'e yaziyor. Yarin OSRM yerine Google Maps/baska bir saglayiciya
// gecilirse SADECE bu dosya degisir, HatYonetimi.jsx'e hic dokunulmaz.
//
// NOT: router.project-osrm.org ucretsiz/genel bir DEMO sunucu - kendi
// SLA'si/hiz limiti yok, bu yuzden hata durumu (agir yuk, zaman asimi, rota
// bulunamamasi) ayri bir Error olarak firlatiliyor, sessizce yutulmuyor -
// cagiran taraf (HatYonetimi.jsx) bunu yakalayip kullaniciya gosteriyor.

const OSRM_TABAN_URL = "https://router.project-osrm.org/route/v1/driving";

// Otobusler otomobillerden daha yavas/hiz sinirlamali oldugu icin OSRM'in
// donduğu (otomobil) suresi bu katsayiyla carpiliyor - Ege'nin kendi
// belirttigi katsayi.
const OTOBUS_SURE_KATSAYISI = 1.25;

function ilKoordinatiBul(ilAdi) {
  return TURKIYE_ILLERI.find((il) => il.ad === ilAdi) || null;
}

/**
 * Iki il arasindaki gercek karayolu mesafesini (km) ve otobus suresini (dk)
 * hesaplar. Basarisiz olursa (ag hatasi, rota bulunamadi, il koordinati
 * bilinmiyor) Error firlatir - cagiran taraf try/catch ile yakalamali.
 *
 * @param {string} neredenIlAdi
 * @param {string} nereyeIlAdi
 * @returns {Promise<{ mesafeKm: number, sureDk: number }>}
 */
export async function getRouteData(neredenIlAdi, nereyeIlAdi) {
  const kalkisIl = ilKoordinatiBul(neredenIlAdi);
  const varisIl = ilKoordinatiBul(nereyeIlAdi);
  if (!kalkisIl || !varisIl) {
    throw new Error("Seçilen şehirlerin koordinat bilgisi bulunamadı.");
  }

  const osrmUrl =
    `${OSRM_TABAN_URL}/${kalkisIl.lng},${kalkisIl.lat};${varisIl.lng},${varisIl.lat}` +
    `?overview=false`;

  let yanit;
  try {
    yanit = await fetch(osrmUrl);
  } catch {
    throw new Error(
      "Gerçek karayolu mesafesi hesaplanamadı (rota servisine ulaşılamadı). İnternet bağlantınızı kontrol edip tekrar deneyin."
    );
  }
  if (!yanit.ok) {
    throw new Error("OSRM sunucusundan hata yanıtı geldi.");
  }

  const veri = await yanit.json();
  const rota = veri?.routes?.[0];
  if (veri?.code !== "Ok" || !rota) {
    throw new Error("İki şehir arasında karayolu rotası bulunamadı.");
  }

  return {
    mesafeKm: Math.round(rota.distance / 1000),
    sureDk: Math.round((rota.duration / 60) * OTOBUS_SURE_KATSAYISI),
  };
}
