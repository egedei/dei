import { createContext, useContext, useEffect, useState } from "react";

// 25 Eylul 2026 (Ege, "Insan Onayli Yapay Zeka" mimarisi istegi): AI
// asistan ozelliklerinin opt-in (acik/kapali) tercihlerini tutan kucuk bir
// global context - Ayarlar.jsx'teki 3 salter buradan okuyup yaziyor,
// KomutaMerkezi.jsx da buradan okuyup ilgili AI onerilerini gosterip
// gostermeyecegine karar veriyor. Ege'nin acik tercihi geregi
// ("simdilik LocalStorage/App seviyesinde state") localStorage'da
// saklaniyor - sayfa yenilense/kapatilip acilsa da ayarlar kaybolmuyor.
const STORAGE_ANAHTARI = "otobus_ai_ayarlari";

const VARSAYILAN_AYARLAR = {
  dinamikFiyatlama: false,
  kayipMusteriAnalizi: false,
  zincirlemeRotarTahmini: false,
};

function ayarlariOku() {
  try {
    const ham = localStorage.getItem(STORAGE_ANAHTARI);
    if (!ham) return VARSAYILAN_AYARLAR;
    return { ...VARSAYILAN_AYARLAR, ...JSON.parse(ham) };
  } catch {
    return VARSAYILAN_AYARLAR;
  }
}

const AiAyarlariContext = createContext(null);

export function AiAyarlariProvider({ children }) {
  const [ayarlar, setAyarlar] = useState(ayarlariOku);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_ANAHTARI, JSON.stringify(ayarlar));
    } catch {
      // localStorage erisilemezse (gizli sekme, kota dolu vb.) sessizce
      // yok say - ayarlar sadece bu oturumda bellekte kalir.
    }
  }, [ayarlar]);

  function toggleAyar(anahtar) {
    setAyarlar((onceki) => ({ ...onceki, [anahtar]: !onceki[anahtar] }));
  }

  return (
    <AiAyarlariContext.Provider value={{ ayarlar, toggleAyar }}>{children}</AiAyarlariContext.Provider>
  );
}

export function useAiAyarlari() {
  return useContext(AiAyarlariContext);
}
