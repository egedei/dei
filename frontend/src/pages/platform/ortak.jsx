import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "../../api.js";

// 8 Ekim 2026 (platform yonetimi): platform ekranlarinin ortak yardimcilari ve kucuk arayuz
// parcalari. Tailwind preflight kapali oldugu icin her parca kendi stilini TAM belirtir.

export async function platformIstek(yol, { method = "GET", govde } = {}) {
  const secenek = { method };
  if (govde !== undefined) {
    secenek.headers = { "Content-Type": "application/json" };
    secenek.body = JSON.stringify(govde);
  }
  const res = await apiFetch(`/platform${yol}`, secenek);
  if (!res.ok) {
    const hata = await res.json().catch(() => ({}));
    let mesaj = "Islem basarisiz";
    if (typeof hata.detail === "string") mesaj = hata.detail;
    else if (Array.isArray(hata.detail) && hata.detail[0]?.msg) mesaj = hata.detail[0].msg;
    throw new Error(mesaj);
  }
  return res.status === 204 ? null : res.json();
}

// GET verisini yukler; yol degisirse yeniden yukler. yenile() ile elle tazelenir.
export function useYukle(yol) {
  const [veri, setVeri] = useState(null);
  const [hata, setHata] = useState("");
  const [yukleniyor, setYukleniyor] = useState(true);

  const yenile = useCallback(async () => {
    setHata("");
    try {
      setVeri(await platformIstek(yol));
    } catch (err) {
      setHata(err.message);
    } finally {
      setYukleniyor(false);
    }
  }, [yol]);

  useEffect(() => {
    setYukleniyor(true);
    yenile();
  }, [yenile]);

  return { veri, hata, yukleniyor, yenile };
}

export function tarihSaat(iso) {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("tr-TR", { dateStyle: "short", timeStyle: "short" });
}

export function tarihYaz(iso) {
  if (!iso) return "—";
  const d = iso.length === 10 ? new Date(`${iso}T00:00:00`) : new Date(iso);
  return d.toLocaleDateString("tr-TR");
}

export function bayt(n) {
  if (n == null) return "—";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 ** 3) return `${(n / 1024 / 1024).toFixed(1)} MB`;
  return `${(n / 1024 ** 3).toFixed(1)} GB`;
}

export function para(n) {
  if (n == null || n === "") return "—";
  return Number(n).toLocaleString("tr-TR", { style: "currency", currency: "TRY" });
}

export function kacGunOnce(iso) {
  if (!iso) return null;
  return Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);
}

export const GIRDI = "w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900";
export const BUTON =
  "inline-flex items-center gap-1.5 rounded-md border-0 bg-slate-800 px-3.5 py-2 text-sm font-semibold text-white cursor-pointer hover:bg-slate-700 disabled:opacity-50 disabled:cursor-not-allowed";
export const BUTON_IKINCIL =
  "inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 cursor-pointer hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed";
export const BUTON_TEHLIKE =
  "inline-flex items-center gap-1.5 rounded-md border-0 bg-red-700 px-3.5 py-2 text-sm font-semibold text-white cursor-pointer hover:bg-red-600 disabled:opacity-50 disabled:cursor-not-allowed";
export const BUTON_KUCUK =
  "inline-flex items-center rounded border border-slate-300 bg-white px-2 py-1 text-xs font-semibold text-slate-700 cursor-pointer hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed";

export function Sayfa({ baslik, aciklama, sag, children }) {
  return (
    <div>
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="m-0 text-xl font-semibold text-slate-900">{baslik}</h1>
          {aciklama && <p className="m-0 mt-1 max-w-2xl text-sm text-slate-500">{aciklama}</p>}
        </div>
        {sag && <div className="flex flex-wrap items-center gap-2">{sag}</div>}
      </div>
      {children}
    </div>
  );
}

export function Kart({ baslik, sag, children, className = "" }) {
  return (
    <section className={`rounded-xl border border-slate-200 bg-white p-4 shadow-sm ${className}`}>
      {(baslik || sag) && (
        <div className="mb-3 flex items-center justify-between gap-2">
          {baslik && <h2 className="m-0 text-sm font-semibold text-slate-800">{baslik}</h2>}
          {sag}
        </div>
      )}
      {children}
    </section>
  );
}

const ROZET_RENKLERI = {
  yesil: "bg-emerald-100 text-emerald-800",
  sari: "bg-amber-100 text-amber-800",
  kirmizi: "bg-red-100 text-red-800",
  gri: "bg-slate-100 text-slate-600",
  mavi: "bg-blue-100 text-blue-800",
};

export function Rozet({ renk = "gri", children }) {
  return (
    <span
      className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold ${ROZET_RENKLERI[renk]}`}
    >
      {children}
    </span>
  );
}

export function Hata({ children }) {
  if (!children) return null;
  return (
    <div className="mb-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
      {children}
    </div>
  );
}

export function Basari({ children }) {
  if (!children) return null;
  return (
    <div className="mb-3 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
      {children}
    </div>
  );
}

export function Yukleniyor() {
  return <p className="py-8 text-center text-sm text-slate-500">Yükleniyor...</p>;
}

export function Alan({ etiket, ipucu, children, className = "" }) {
  return (
    <label className={`block ${className}`}>
      <span className="mb-1 block text-xs font-semibold text-slate-600">{etiket}</span>
      {children}
      {ipucu && <span className="mt-1 block text-xs text-slate-400">{ipucu}</span>}
    </label>
  );
}

export function Tablo({ basliklar, children, bos }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-left text-sm">
        <thead>
          <tr>
            {basliklar.map((b) => (
              <th
                key={b}
                className="whitespace-nowrap border-b border-slate-200 px-3 py-2 text-xs font-semibold uppercase tracking-wide text-slate-500"
              >
                {b}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
      {bos && <p className="py-6 text-center text-sm text-slate-400">{bos}</p>}
    </div>
  );
}

export const HUCRE = "border-b border-slate-100 px-3 py-2 align-middle text-slate-800";

// Yeni olusturulan davet baglantisini bir kez gosterir. Token bir daha gosterilmez.
export function DavetKutusu({ davet, baslik = "Davet bağlantısı hazır" }) {
  const [kopyalandi, setKopyalandi] = useState(false);
  const baglanti = `${window.location.origin}/davet/${davet.token}`;
  const mesaj = `Merhaba, hesabını oluşturmak için bu bağlantıyı aç (7 gün geçerli, tek kullanımlık): ${baglanti}`;

  async function kopyala() {
    try {
      await navigator.clipboard.writeText(baglanti);
      setKopyalandi(true);
    } catch {
      window.prompt("Bağlantıyı kopyalayın:", baglanti);
    }
  }

  return (
    <div className="rounded-lg border border-amber-300 bg-amber-50 p-4">
      <div className="mb-1 text-sm font-semibold text-amber-900">{baslik}</div>
      <p className="m-0 mb-3 text-xs text-amber-800">
        Bu bağlantı <b>yalnızca şimdi</b> görünür, sonra tekrar gösterilemez. {davet.email}{" "}
        adresine ait kişiye güvenli bir kanaldan (WhatsApp, yüz yüze) iletin. 7 gün geçerli, tek
        kullanımlık. Kişi şifresini kendisi belirler; siz hiçbir şifre bilmezsiniz.
      </p>
      <input
        readOnly
        value={baglanti}
        onFocus={(e) => e.target.select()}
        className={`${GIRDI} mb-3 font-mono text-xs`}
      />
      <div className="flex flex-wrap gap-2">
        <button type="button" className={BUTON} onClick={kopyala}>
          {kopyalandi ? "Kopyalandı ✓" : "Bağlantıyı kopyala"}
        </button>
        <a
          className={`${BUTON_IKINCIL} no-underline`}
          href={`https://wa.me/?text=${encodeURIComponent(mesaj)}`}
          target="_blank"
          rel="noreferrer"
        >
          WhatsApp ile gönder
        </a>
      </div>
    </div>
  );
}

export const ISLEM_ETIKETLERI = {
  firma_olustur: "Firma oluşturuldu",
  firma_guncelle: "Firma bilgisi güncellendi",
  firma_askiya_al: "Firma askıya alındı",
  firma_ac: "Firma yeniden açıldı",
  modul_guncelle: "Modüller değiştirildi",
  davet_yeni_sahip: "Yeni sahip daveti",
  davet_sifre_sifirla: "Şifre sıfırlama daveti",
  davet_iptal: "Davet iptal edildi",
  kullanici_aktif: "Kullanıcı aktifleştirildi",
  kullanici_pasif: "Kullanıcı pasife alındı",
  oturumlari_kapat: "Oturumlar kapatıldı",
  giris_kilidi_ac: "Giriş kilidi açıldı",
  duyuru_gonder: "Duyuru gönderildi",
  entegrasyon_kapat: "Entegrasyon kapatıldı",
};
