/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  // 22 Eylul 2026 (Ege, "modern SaaS light theme" istegi uzerine Tailwind
  // CSS'e gecis): Preflight (Tailwind'in global CSS reset katmani) BILINCLI
  // OLARAK KAPATILDI. Uygulamanin geri kalani (15+ ekran) hala eski custom
  // CSS (index.css, Turkce class isimleri) ile calisiyor ve o CSS,
  // Preflight'in varligini varsaymadan yazildi - Preflight acik olsaydi
  // butonlarin/basliklarin/listelerin varsayilan tarayici stilini sifirlayip
  // TUM dokunulmamis ekranlari bozardi. Bu yuzden Tailwind SADECE bir
  // utility-class kutuphanesi olarak kullaniliyor, global bir reset katmani
  // DEGIL - Tailwind'le yeniden yazilan bilesenler (KoltukHaritasi.jsx,
  // SeferOperasyonMerkezi.jsx'in Ana Sayfa/kompakt kismi) kendi stillerini
  // zaten TAM belirtiyor (bg/border/text/padding vb.), varsayilan tarayici
  // stiline guvenmiyor.
  corePlugins: {
    preflight: false,
  },
  theme: {
    extend: {},
  },
  plugins: [],
};
