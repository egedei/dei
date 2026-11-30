// Backend adresi. Gelistirmede varsayilan http://localhost:8000. Canlida build alirken
// VITE_API_URL="/api" verilir: tarayici sayfayla AYNI alan adindan konusur, Caddy "/api/*"
// yollarini backend'e iletir (bkz. docker-compose.prod.yml / deploy/Caddyfile).
export const API_BASE_URL = import.meta.env.VITE_API_URL ?? "http://localhost:8000";

// 6 Ekim 2026: oturum anahtari (JWT) artik JavaScript'in okuyamayacagi httpOnly cerezde.
// Cerez her istekte tarayici tarafindan kendiliginden gonderilir; kod token'i hic gormez.
// Cerezle giden state-degistiren (POST/PATCH/DELETE) isteklere CSRF korumasi icin bu baslik eklenir.
const CSRF_BASLIGI = { "X-Istemci": "web" };

// WebSocket adresi: API_BASE_URL'in ws:// (https ise wss://) karsiligi; goreli ("/api") ise
// sayfanin kendi adresinden turetilir.
function soketTabanAdresi() {
  if (API_BASE_URL.startsWith("/") || API_BASE_URL === "") {
    const sema = window.location.protocol === "https:" ? "wss" : "ws";
    return `${sema}://${window.location.host}${API_BASE_URL}`;
  }
  return API_BASE_URL.replace(/^http/, "ws");
}
export const WS_BASE_URL = soketTabanAdresi();

// Koltuk canli yayini: el sikismada cerez otomatik gider (backend Origin'i de denetler),
// ilk mesajda token gondermeye gerek yok.
export function koltukSoketiAc(seferId) {
  return new WebSocket(`${WS_BASE_URL}/ws/seferler/${seferId}/koltuklar`);
}

export async function apiFetch(path, options = {}) {
  const headers = { ...CSRF_BASLIGI, ...(options.headers || {}) };
  return fetch(`${API_BASE_URL}${path}`, { ...options, headers, credentials: "include" });
}
