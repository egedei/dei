import { useState } from "react";
import TarihGirisi from "./TarihGirisi.jsx";

// 28 Eylul 2026 (Ege, "Satış modülü - Biletler & Kargolar" istegi):
// Biletler.jsx VE Kargolar.jsx'in ikisinde de istenen "Tarih Seçici (Tüm
// Zamanlar varsayılan)" filtre kutusu - tek bir paylasilan bilesen olarak
// yazildi (Single Source of Truth, bu projede defalarca vurgulanan ilke).
// Disariya HER ZAMAN backend'in zaten bekledigi iki alani verir:
// { baslangicTarihi: "YYYY-MM-DD" | "", bitisTarihi: "YYYY-MM-DD" | "" } -
// "Tüm Zamanlar" ikisi de bos demek (hicbir tarih filtresi backend'e
// gonderilmez). Diger secenekler (Bugün/Son 7 Gün/Bu Ay) bu iki degeri
// KENDI hesaplayip yukari bildirir; "Özel Aralık" secilince altta iki
// TarihGirisi belirir (yazarak-girilebilir takvim, bkz. TarihGirisi.jsx), kullanici kendi araligini girer.
const SECENEKLER = [
  { deger: "tumu", etiket: "Tüm Zamanlar" },
  { deger: "bugun", etiket: "Bugün" },
  { deger: "son7gun", etiket: "Son 7 Gün" },
  { deger: "buay", etiket: "Bu Ay" },
  { deger: "ozel", etiket: "Özel Aralık" },
];

function tarihiYYYYMMDD(tarih) {
  return tarih.toISOString().slice(0, 10);
}

function araligiHesapla(secim) {
  const bugun = new Date();
  if (secim === "bugun") {
    const g = tarihiYYYYMMDD(bugun);
    return { baslangicTarihi: g, bitisTarihi: g };
  }
  if (secim === "son7gun") {
    const baslangic = new Date(bugun);
    baslangic.setDate(baslangic.getDate() - 6);
    return { baslangicTarihi: tarihiYYYYMMDD(baslangic), bitisTarihi: tarihiYYYYMMDD(bugun) };
  }
  if (secim === "buay") {
    const ayBasi = new Date(bugun.getFullYear(), bugun.getMonth(), 1);
    return { baslangicTarihi: tarihiYYYYMMDD(ayBasi), bitisTarihi: tarihiYYYYMMDD(bugun) };
  }
  return { baslangicTarihi: "", bitisTarihi: "" };
}

// `deger`/`onDegistir`: { baslangicTarihi, bitisTarihi } seklinde kontrollu -
// caginin kendi filtre state'ine ekleyip diger alanlarla ayni desende
// (URLSearchParams'a donusturup apiFetch'e vermek) kullanmasi icin.
export default function TarihAraligiSecici({ deger, onDegistir, className = "" }) {
  // Native select'in kendi "hangi preset secili" durumu - "ozel" disindaki
  // secenekler deger'i DOGRUDAN hesaplayip yukari bildirdigi icin, deger'in
  // kendisinden preset'i geri turetmeye calismak yerine (orn. bugun'un
  // tarihiyle "ozel" araligi cakisabilir) ayri bir local state tutuluyor.
  const [secim, setSecim] = useState(deger.baslangicTarihi || deger.bitisTarihi ? "ozel" : "tumu");

  function secimDegisti(yeniSecim) {
    setSecim(yeniSecim);
    if (yeniSecim === "ozel") {
      // Kullanici henuz iki tarihi de girmedigi surece filtre bos kalsin -
      // asagidaki inputlar bos "" ile baslar.
      onDegistir({ baslangicTarihi: "", bitisTarihi: "" });
      return;
    }
    onDegistir(araligiHesapla(yeniSecim));
  }

  return (
    <div className={`flex flex-col gap-1.5 ${className}`}>
      <label className="text-xs font-medium text-slate-500">Tarih</label>
      <select
        value={secim}
        onChange={(e) => secimDegisti(e.target.value)}
        className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-700 shadow-sm focus:border-indigo-400 focus:outline-none"
      >
        {SECENEKLER.map((s) => (
          <option key={s.deger} value={s.deger}>
            {s.etiket}
          </option>
        ))}
      </select>
      {secim === "ozel" && (
        // 2 Ekim 2026 (Ege, TUM takvim alanlarini kapsayan "gg/aa/yyyy"
        // istegi): native <input type="date"> yerine yazarak-girilebilir +
        // takvimli TarihGirisi.jsx kondu - deger sozlesmesi ("YYYY-MM-DD")
        // ayni oldugu icin sadece etiket degisti.
        <div className="flex items-center gap-1.5">
          <TarihGirisi
            value={deger.baslangicTarihi}
            onChange={(yeniDeger) => onDegistir({ ...deger, baslangicTarihi: yeniDeger })}
            className="w-full text-xs"
          />
          <span className="text-xs text-slate-400">–</span>
          <TarihGirisi
            value={deger.bitisTarihi}
            onChange={(yeniDeger) => onDegistir({ ...deger, bitisTarihi: yeniDeger })}
            className="w-full text-xs"
          />
        </div>
      )}
    </div>
  );
}
