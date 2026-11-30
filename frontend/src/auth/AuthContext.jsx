import { createContext, useContext, useEffect, useState } from "react";
import { apiFetch } from "../api.js";

const AuthContext = createContext(null);

// 6 Ekim 2026: oturum anahtari httpOnly cerezde (JavaScript goremez, XSS ile calinamaz).
// Giris yapilmis mi bilgisi sunucudan /auth/me ile ogrenilir; "token" state'i artik yok.
export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [yukleniyor, setYukleniyor] = useState(true);

  // Eski surumden kalan token'i tarayicidan sil (artik kullanilmiyor).
  useEffect(() => {
    try {
      localStorage.removeItem("otobus_token");
    } catch {
      /* gizli sekme vb. - onemli degil */
    }
  }, []);

  async function kullaniciyiYukle() {
    try {
      const res = await apiFetch("/auth/me");
      if (!res.ok) throw new Error("oturum yok");
      setUser(await res.json());
      return true;
    } catch {
      setUser(null);
      return false;
    }
  }

  useEffect(() => {
    kullaniciyiYukle().finally(() => setYukleniyor(false));
  }, []);

  // Donus: { ikiAdimGerekli: false } (oturum acildi) ya da
  // { ikiAdimGerekli: true, geciciToken } (hesapta 2FA acik, kod sorulmali).
  async function girisYap(email, sifre) {
    const form = new URLSearchParams();
    form.set("username", email);
    form.set("password", sifre);

    const res = await apiFetch("/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: form,
    });

    if (!res.ok) {
      const hata = await res.json().catch(() => ({}));
      throw new Error(typeof hata.detail === "string" ? hata.detail : "Giris basarisiz");
    }

    const data = await res.json();
    if (data.iki_adim_gerekli) {
      return { ikiAdimGerekli: true, geciciToken: data.gecici_token };
    }
    await oturumuAc();
    return { ikiAdimGerekli: false };
  }

  // 2FA'li hesap: gecici token + Authenticator kodu (ya da kurtarma kodu) ile oturum acar.
  async function ikiAdimDogrula(geciciToken, kod) {
    const res = await apiFetch("/auth/giris-ikinci-adim", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ gecici_token: geciciToken, kod }),
    });
    if (!res.ok) {
      const hata = await res.json().catch(() => ({}));
      const mesaj = typeof hata.detail === "string" ? hata.detail : "Dogrulama basarisiz";
      const err = new Error(mesaj);
      err.gecersizOturum = res.status === 401 && mesaj.startsWith("Gecersiz veya suresi");
      throw err;
    }
    await oturumuAc();
  }

  async function oturumuAc() {
    // Cerez set edildi; kullanici bilgisini yukle
    if (!(await kullaniciyiYukle())) {
      throw new Error("Giris yapildi ama oturum acilamadi (tarayici cerezleri engelliyor olabilir)");
    }
  }

  async function cikisYap() {
    try {
      await apiFetch("/auth/cikis", { method: "POST" });
    } catch {
      /* ag hatasi olsa da ekrandan cikis yap */
    }
    setUser(null);
  }

  return (
    <AuthContext.Provider value={{ user, yukleniyor, girisYap, ikiAdimDogrula, cikisYap, kullaniciyiYukle }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
