import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "../api.js";

// 8 Ekim 2026: firmanin online satis platformu baglantilari (obilet, Turna vb.).
// Anahtar/kod alanlari, platformun kendi adaptorunun tanimladigi alanlardan otomatik cizilir
// (bkz. backend app/entegrasyonlar). Gizli alanlar sunucudan "********" olarak gelir; kullanici
// degistirmezse ayni deger geri gonderilir ve eski anahtar korunur.

const GIRDI =
  "w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-400 focus:outline-none";
const BUTON =
  "inline-flex items-center rounded-md border-0 bg-indigo-600 px-3.5 py-2 text-sm font-semibold text-white cursor-pointer hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-50";
const BUTON_IKINCIL =
  "inline-flex items-center rounded-md border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 cursor-pointer hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50";
const BUTON_TEHLIKE =
  "inline-flex items-center rounded-md border border-red-300 bg-white px-3.5 py-2 text-sm font-semibold text-red-700 cursor-pointer hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50";

const DURUM = {
  kurulmadi: ["bg-slate-100 text-slate-600", "Kurulmadı"],
  baglandi: ["bg-emerald-100 text-emerald-800", "Bağlandı"],
  hata: ["bg-red-100 text-red-800", "Bağlantı hatası"],
};

function tarihSaat(iso) {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("tr-TR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

async function istek(yol, { method = "GET", govde } = {}) {
  const secenek = { method };
  if (govde !== undefined) {
    secenek.headers = { "Content-Type": "application/json" };
    secenek.body = JSON.stringify(govde);
  }
  const res = await apiFetch(`/entegrasyonlar${yol}`, secenek);
  if (!res.ok) {
    const hata = await res.json().catch(() => ({}));
    let mesaj = "İşlem başarısız";
    if (typeof hata.detail === "string") mesaj = hata.detail;
    else if (Array.isArray(hata.detail) && hata.detail[0]?.msg) mesaj = hata.detail[0].msg;
    throw new Error(mesaj);
  }
  return res.status === 204 ? null : res.json();
}

export default function Entegrasyonlar() {
  const [platformlar, setPlatformlar] = useState(null);
  const [hata, setHata] = useState("");

  const yukle = useCallback(async () => {
    try {
      setPlatformlar(await istek(""));
      setHata("");
    } catch (err) {
      setHata(err.message);
    }
  }, []);

  useEffect(() => {
    yukle();
  }, [yukle]);

  return (
    <div className="mx-auto max-w-3xl p-6">
      <h1 className="m-0 text-xl font-semibold text-slate-900">Online Satış Kanalları</h1>
      <p className="mb-5 mt-1 text-sm text-slate-500">
        obilet, Turna gibi satış platformlarından aldığınız anahtar ve kodları buradan girin. Anahtarlar
        şifrelenerek saklanır ve bir daha ekranda gösterilmez. Bir bağlantıyı açmadan önce bağlantı
        testinin başarılı olması gerekir; bilgileri değiştirirseniz bağlantı kapanır ve yeniden test
        etmeniz gerekir.
      </p>
      {hata && (
        <div className="mb-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{hata}</div>
      )}
      {platformlar && platformlar.length === 0 && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-600 shadow-sm">
          Henüz bağlanabilecek bir platform tanımlı değil. Bir platformla anlaşma yaptığınızda ve entegrasyonu
          sisteme eklendiğinde burada görünecek.
        </div>
      )}
      {platformlar &&
        platformlar.map((p) => <PlatformKarti key={p.platform} platform={p} yenile={yukle} />)}
    </div>
  );
}

function PlatformKarti({ platform, yenile }) {
  const kurulum = platform.kurulum;
  const [form, setForm] = useState(() =>
    Object.fromEntries(platform.alanlar.map((a) => [a.anahtar, kurulum?.ayarlar?.[a.anahtar] || ""]))
  );
  const [bekle, setBekle] = useState(false);
  const [mesaj, setMesaj] = useState(null); // { tur: "ok" | "hata", metin }
  const [kayitlar, setKayitlar] = useState(null);

  async function calistir(islem, basariMetni) {
    setBekle(true);
    setMesaj(null);
    try {
      const sonuc = await islem();
      await yenile();
      setMesaj({ tur: "ok", metin: basariMetni(sonuc) });
      return { tamam: true, sonuc };
    } catch (err) {
      setMesaj({ tur: "hata", metin: err.message });
      return { tamam: false, sonuc: null };
    } finally {
      setBekle(false);
    }
  }

  async function gunlugunuTazele() {
    try {
      setKayitlar(await istek(`/${platform.platform}/kayitlar`));
    } catch (err) {
      setMesaj({ tur: "hata", metin: err.message });
    }
  }

  async function kaydet() {
    const { tamam, sonuc } = await calistir(
      () => istek(`/${platform.platform}`, { method: "PUT", govde: { ayarlar: form } }),
      () => "Ayarlar kaydedildi. Şimdi bağlantıyı test edin."
    );
    if (tamam && sonuc?.kurulum) {
      setForm(Object.fromEntries(platform.alanlar.map((a) => [a.anahtar, sonuc.kurulum.ayarlar[a.anahtar] || ""])));
    }
    if (tamam && kayitlar !== null) gunlugunuTazele();
  }

  async function test() {
    const { tamam } = await calistir(
      () => istek(`/${platform.platform}/baglanti-testi`, { method: "POST" }),
      (s) => (s.basarili ? `Bağlantı başarılı: ${s.mesaj}` : `Bağlantı başarısız: ${s.mesaj}`)
    );
    if (tamam && kayitlar !== null) gunlugunuTazele();
  }

  async function aktifYap(aktif) {
    const { tamam } = await calistir(
      () => istek(`/${platform.platform}/aktif`, { method: "PATCH", govde: { aktif } }),
      () => (aktif ? "Bağlantı açıldı." : "Bağlantı kapatıldı.")
    );
    if (tamam && kayitlar !== null) gunlugunuTazele();
  }

  async function kaldir() {
    if (!window.confirm("Bu platformun kayıtlı anahtarları ve olay günlüğü silinecek. Emin misiniz?")) return;
    const { tamam } = await calistir(
      () => istek(`/${platform.platform}`, { method: "DELETE" }),
      () => "Entegrasyon kaldırıldı."
    );
    if (tamam) {
      setForm(Object.fromEntries(platform.alanlar.map((a) => [a.anahtar, ""])));
      setKayitlar(null);
    }
  }

  const [durumSinifi, durumEtiketi] = DURUM[kurulum?.durum || "kurulmadi"] || DURUM.kurulmadi;

  return (
    <section className="mb-5 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="m-0 text-base font-semibold text-slate-900">{platform.ad}</h2>
          <p className="m-0 mt-0.5 text-xs text-slate-500">{platform.aciklama}</p>
        </div>
        <div className="flex items-center gap-2">
          <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${durumSinifi}`}>{durumEtiketi}</span>
          <span
            className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
              kurulum?.aktif_mi ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-600"
            }`}
          >
            {kurulum?.aktif_mi ? "Açık" : "Kapalı"}
          </span>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        {platform.alanlar.map((a) => (
          <label key={a.anahtar} className="block text-sm text-slate-700">
            <span className="mb-1 block font-medium">
              {a.etiket}
              {a.zorunlu ? " *" : ""}
            </span>
            <input
              className={GIRDI}
              type={a.gizli ? "password" : "text"}
              autoComplete="off"
              value={form[a.anahtar]}
              onChange={(e) => setForm({ ...form, [a.anahtar]: e.target.value })}
            />
            {a.ipucu && <span className="mt-1 block text-xs text-slate-400">{a.ipucu}</span>}
          </label>
        ))}
      </div>

      {kurulum?.son_hata && (
        <p className="mb-0 mt-3 text-xs text-red-700">Son hata: {kurulum.son_hata}</p>
      )}
      <p className="mb-0 mt-3 text-xs text-slate-400">
        Son deneme: {tarihSaat(kurulum?.son_deneme_tarihi)} · Son başarılı bağlantı:{" "}
        {tarihSaat(kurulum?.son_basari_tarihi)}
      </p>

      {mesaj && (
        <div
          className={`mt-3 rounded-md border px-3 py-2 text-sm ${
            mesaj.tur === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-red-200 bg-red-50 text-red-700"
          }`}
        >
          {mesaj.metin}
        </div>
      )}

      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" className={BUTON} disabled={bekle} onClick={kaydet}>
          Kaydet
        </button>
        <button type="button" className={BUTON_IKINCIL} disabled={bekle || !kurulum} onClick={test}>
          Bağlantıyı test et
        </button>
        {kurulum?.aktif_mi ? (
          <button type="button" className={BUTON_IKINCIL} disabled={bekle} onClick={() => aktifYap(false)}>
            Bağlantıyı kapat
          </button>
        ) : (
          <button
            type="button"
            className={BUTON_IKINCIL}
            disabled={bekle || kurulum?.durum !== "baglandi"}
            onClick={() => aktifYap(true)}
            title={kurulum?.durum !== "baglandi" ? "Önce bağlantı testi başarılı olmalı" : ""}
          >
            Bağlantıyı aç
          </button>
        )}
        <button type="button" className={BUTON_TEHLIKE} disabled={bekle || !kurulum} onClick={kaldir}>
          Kaldır
        </button>
        <button type="button" className={BUTON_IKINCIL} disabled={bekle || !kurulum} onClick={gunlugunuTazele}>
          Olay günlüğü
        </button>
      </div>

      {kayitlar && (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="text-slate-500">
                <th className="border-b border-slate-200 px-2 py-1.5">Zaman</th>
                <th className="border-b border-slate-200 px-2 py-1.5">Olay</th>
                <th className="border-b border-slate-200 px-2 py-1.5">Sonuç</th>
                <th className="border-b border-slate-200 px-2 py-1.5">Mesaj</th>
              </tr>
            </thead>
            <tbody>
              {kayitlar.length === 0 && (
                <tr>
                  <td colSpan={4} className="px-2 py-3 text-slate-400">
                    Henüz olay yok.
                  </td>
                </tr>
              )}
              {kayitlar.map((k) => (
                <tr key={k.id}>
                  <td className="whitespace-nowrap border-b border-slate-100 px-2 py-1.5 text-slate-500">
                    {tarihSaat(k.tarih)}
                  </td>
                  <td className="border-b border-slate-100 px-2 py-1.5">{k.olay}</td>
                  <td className="border-b border-slate-100 px-2 py-1.5">{k.basarili_mi ? "Başarılı" : "Hata"}</td>
                  <td className="border-b border-slate-100 px-2 py-1.5 text-slate-500">{k.mesaj || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
