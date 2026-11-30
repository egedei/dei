import { Alan, GIRDI } from "./ortak.jsx";

// Firma olustururken ve duzenlerken ortak kullanilan alanlar. `deger` bir form nesnesi,
// `degistir(alan, yeniDeger)` tek bir alani gunceller.

export const PLANLAR = [
  ["trial", "Deneme (trial)"],
  ["baslangic", "Başlangıç"],
  ["standart", "Standart"],
  ["kurumsal", "Kurumsal"],
];

export const BOS_FORM = {
  plan: "trial",
  iletisim_adi: "",
  iletisim_telefon: "",
  iletisim_email: "",
  vergi_no: "",
  vergi_dairesi: "",
  adres: "",
  notlar: "",
  sozlesme_tarihi: "",
  lisans_bitis: "",
  aylik_ucret: "",
  maks_kullanici: "",
};

// Sunucudan gelen firmayi forma cevirir (null -> bos metin)
export function firmadanForma(firma) {
  const f = { ...BOS_FORM };
  for (const anahtar of Object.keys(f)) {
    f[anahtar] = firma[anahtar] ?? "";
  }
  return f;
}

// Formu API govdesine cevirir: bos metinler null, sayilar sayi olur.
export function formdanVeriye(f) {
  const bosNull = (v) => (v === "" || v == null ? null : v);
  return {
    plan: f.plan || "trial",
    iletisim_adi: bosNull(f.iletisim_adi),
    iletisim_telefon: bosNull(f.iletisim_telefon),
    iletisim_email: bosNull(f.iletisim_email),
    vergi_no: bosNull(f.vergi_no),
    vergi_dairesi: bosNull(f.vergi_dairesi),
    adres: bosNull(f.adres),
    notlar: bosNull(f.notlar),
    sozlesme_tarihi: bosNull(f.sozlesme_tarihi),
    lisans_bitis: bosNull(f.lisans_bitis),
    aylik_ucret: f.aylik_ucret === "" ? null : Number(f.aylik_ucret),
    maks_kullanici: f.maks_kullanici === "" ? null : parseInt(f.maks_kullanici, 10),
  };
}

export default function FirmaFormu({ deger, degistir }) {
  const alan = (ad) => ({
    value: deger[ad],
    onChange: (e) => degistir(ad, e.target.value),
    className: GIRDI,
  });
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Alan etiket="Plan">
        <select {...alan("plan")}>
          {PLANLAR.map(([anahtar, ad]) => (
            <option key={anahtar} value={anahtar}>
              {ad}
            </option>
          ))}
        </select>
      </Alan>
      <Alan etiket="Lisans bitiş tarihi" ipucu="Boş bırakırsanız süresiz sayılır; sistem uyarı vermez.">
        <input type="date" {...alan("lisans_bitis")} />
      </Alan>
      <Alan etiket="Sözleşme tarihi">
        <input type="date" {...alan("sozlesme_tarihi")} />
      </Alan>
      <Alan etiket="Aylık ücret (₺)" ipucu="Sadece sizin takibiniz için; sistem ödeme almaz.">
        <input type="number" min="0" step="0.01" {...alan("aylik_ucret")} />
      </Alan>
      <Alan
        etiket="Azami aktif kullanıcı sayısı"
        ipucu="Doluysa firma bu sayının üstünde kullanıcı açamaz. Boş = sınırsız."
      >
        <input type="number" min="1" step="1" {...alan("maks_kullanici")} />
      </Alan>
      <div className="hidden sm:block" />
      <Alan etiket="İletişim kişisi">
        <input type="text" {...alan("iletisim_adi")} />
      </Alan>
      <Alan etiket="İletişim telefonu">
        <input type="tel" {...alan("iletisim_telefon")} />
      </Alan>
      <Alan etiket="İletişim e-postası">
        <input type="email" {...alan("iletisim_email")} />
      </Alan>
      <div className="hidden sm:block" />
      <Alan etiket="Vergi no">
        <input type="text" {...alan("vergi_no")} />
      </Alan>
      <Alan etiket="Vergi dairesi">
        <input type="text" {...alan("vergi_dairesi")} />
      </Alan>
      <Alan etiket="Adres" className="sm:col-span-2">
        <textarea rows={2} {...alan("adres")} />
      </Alan>
      <Alan etiket="Dahili notlar" ipucu="Yalnızca platform yöneticileri görür." className="sm:col-span-2">
        <textarea rows={3} {...alan("notlar")} />
      </Alan>
    </div>
  );
}

// Modul secim listesi (checkbox)
export function ModulSecici({ katalog, secili, degistir }) {
  function degistirTek(anahtar, acik) {
    degistir(acik ? [...secili, anahtar] : secili.filter((m) => m !== anahtar));
  }
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {katalog.map((m) => (
        <label
          key={m.anahtar}
          className="flex cursor-pointer items-start gap-2 rounded-lg border border-slate-200 bg-white p-3"
        >
          <input
            type="checkbox"
            className="mt-0.5"
            checked={secili.includes(m.anahtar)}
            onChange={(e) => degistirTek(m.anahtar, e.target.checked)}
          />
          <span>
            <span className="block text-sm font-semibold text-slate-800">{m.ad}</span>
            <span className="block text-xs text-slate-500">{m.aciklama}</span>
          </span>
        </label>
      ))}
    </div>
  );
}
