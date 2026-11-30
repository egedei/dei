import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Calendar, ChevronLeft, ChevronRight } from "lucide-react";

// 2 Ekim 2026 (Ege: "Yeni Personel Ekle"deki Dogum Tarihi/Belge Gecerlilik
// Tarihi gibi alanlar COK eski (dogum) veya COK ileri (belge gecerliligi)
// tarihler oldugu icin native <input type="date">'in acilir takvimiyle
// yil yil geri/ileri tiklamak son derece zahmetliydi - "elle yazilabilir
// olsun ama yazdikca takvim de senkron degissin, HER takvim gg/aa/yyyy
// sirasinda olsun" istegi): bu bilesen, 30 Eylul'de SADECE tarih+saat
// (Sefer Ekle) icin yazilmis TarihSaatGirisi.jsx'in BIREBIR AYNI mimarisi
// (custom takvim karti + yazarak-maskeli giris, createPortal+flip/clamp,
// ".tsg-panel" disari-tiklama deseni) - SADECE saat/dakika kismi
// cikarilmis, SADECE TARIH (gun/ay/yil) icin kucultulmus hali. Iki bilesen
// arasinda kod tekrari var (ayri saat bilesenleri gerektirmeyen cok sayida
// SADECE-tarih alani oldugu icin ayri bir dosya olarak tutuldu - ortak bir
// taban bilesene cikarmak gelecekte bir refactor adayi).
//
// value/onChange sozlesmesi: native <input type="date"> ile BIREBIR AYNI -
// "YYYY-MM-DD" ISO string (bos string = secilmemis) - boylece HER cagiran
// yer sadece <input type="date" .../> -> <TarihGirisi .../> degisikligiyle
// (ekstra donusum kodu yazmadan) tasinabildi.
//
// Gorunen bicim "gg/aa/yyyy" (egik cizgi) - Ege'nin bu turdaki acik
// talebiyle TarihSaatGirisi.jsx'teki eski "." ayiracindan "/" ayiracina
// GECILDI (bkz. o dosyadaki ayni tarihli not) - artik projedeki TUM
// tarih/tarih+saat alanlari ayni "/" dilini konusuyor.
export default function TarihGirisi({ value, onChange, className = "" }) {
  const parcalar = useMemo(() => {
    if (!value) return { yil: "", ay: "", gun: "" };
    const [y, a, g] = value.split("-");
    return { yil: y ?? "", ay: a ?? "", gun: g ?? "" };
  }, [value]);

  const [yil, setYil] = useState(parcalar.yil);
  const [ay, setAy] = useState(parcalar.ay);
  const [gun, setGun] = useState(parcalar.gun);
  const [acikMi, setAcikMi] = useState(false);
  const [gorunenAy, setGorunenAy] = useState(() => {
    if (parcalar.yil && parcalar.ay) {
      return new Date(Number(parcalar.yil), Number(parcalar.ay) - 1, 1);
    }
    const bugun = new Date();
    return new Date(bugun.getFullYear(), bugun.getMonth(), 1);
  });

  const [yaziliDeger, setYaziliDeger] = useState(() => metniOlustur(parcalar.yil, parcalar.ay, parcalar.gun));
  const odaktaRef = useRef(false);

  const tetikleyiciRef = useRef(null);
  const kartRef = useRef(null);
  const [konum, setKonum] = useState({ top: 0, left: 0 });

  useEffect(() => {
    setYil(parcalar.yil);
    setAy(parcalar.ay);
    setGun(parcalar.gun);
    if (!odaktaRef.current) {
      setYaziliDeger(metniOlustur(parcalar.yil, parcalar.ay, parcalar.gun));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  useLayoutEffect(() => {
    if (!acikMi) return;
    const buton = tetikleyiciRef.current;
    const kart = kartRef.current;
    if (!buton) return;
    const butonKutu = buton.getBoundingClientRect();
    const bosluk = 6;
    const kenarPayi = 8;
    const kartYuksekligi = kart ? kart.offsetHeight : 290;
    const kartGenisligi = kart ? kart.offsetWidth : 256;
    let top = butonKutu.bottom + bosluk;
    if (top + kartYuksekligi > window.innerHeight - kenarPayi) {
      top = butonKutu.top - kartYuksekligi - bosluk;
    }
    if (top < kenarPayi) top = kenarPayi;
    let left = butonKutu.left;
    if (left + kartGenisligi > window.innerWidth - kenarPayi) {
      left = window.innerWidth - kartGenisligi - kenarPayi;
    }
    if (left < kenarPayi) left = kenarPayi;
    setKonum({ top, left });
  }, [acikMi, gorunenAy]);

  useEffect(() => {
    if (!acikMi) return;
    function disariTiklaninca(e) {
      const tetikleyiciIcinde = tetikleyiciRef.current?.contains(e.target);
      const panelIcinde = !!(e.target.closest && e.target.closest(".tsg-panel"));
      if (!tetikleyiciIcinde && !panelIcinde) setAcikMi(false);
    }
    function kaydirmaOlunca(e) {
      if (e.target.closest && e.target.closest(".tsg-panel")) return;
      setAcikMi(false);
    }
    document.addEventListener("mousedown", disariTiklaninca);
    window.addEventListener("scroll", kaydirmaOlunca, true);
    return () => {
      document.removeEventListener("mousedown", disariTiklaninca);
      window.removeEventListener("scroll", kaydirmaOlunca, true);
    };
  }, [acikMi]);

  function alanDegisti(yeniYil, yeniAy, yeniGun) {
    setYil(yeniYil);
    setAy(yeniAy);
    setGun(yeniGun);
    setYaziliDeger(metniOlustur(yeniYil, yeniAy, yeniGun));
    if (yeniYil && yeniAy && yeniGun) {
      onChange(`${yeniYil}-${yeniAy}-${yeniGun}`);
    } else if (value !== "") {
      onChange("");
    }
  }

  function gunSecildi(tarihNesnesi) {
    const yeniYil = String(tarihNesnesi.getFullYear());
    const yeniAy = String(tarihNesnesi.getMonth() + 1).padStart(2, "0");
    const yeniGun = String(tarihNesnesi.getDate()).padStart(2, "0");
    alanDegisti(yeniYil, yeniAy, yeniGun);
    setAcikMi(false);
  }

  // Yazarak giris: her tus basisinda rakam-disi karakterleri at, 8 haneyle
  // (gg+aa+yyyy) sinirla, canli olarak "gg/aa/yyyy" seklinde yeniden
  // bicimlendir. 8. hane tamamlaninca deger aninda dogrulanip uygulanir.
  function metinGirisDegisti(e) {
    const ham = e.target.value.replace(/\D/g, "").slice(0, 8);
    setYaziliDeger(hamdenBicimliMetne(ham));
    if (ham.length === 8) {
      const gunHam = ham.slice(0, 2);
      const ayHam = ham.slice(2, 4);
      const yilHam = ham.slice(4, 8);
      const yilN = Number(yilHam);
      const ayN = Math.min(Math.max(Number(ayHam), 1), 12);
      const ayGunSayisi = new Date(yilN, ayN, 0).getDate();
      const gunN = Math.min(Math.max(Number(gunHam), 1), ayGunSayisi);
      setGorunenAy(new Date(yilN, ayN - 1, 1));
      alanDegisti(String(yilN).padStart(4, "0"), String(ayN).padStart(2, "0"), String(gunN).padStart(2, "0"));
    }
  }

  function metinOdaklandi() {
    odaktaRef.current = true;
  }

  function metinOdakKaybetti() {
    odaktaRef.current = false;
    const ham = yaziliDeger.replace(/\D/g, "");
    if (ham.length === 0) {
      if (value !== "") {
        setYil("");
        setAy("");
        setGun("");
        onChange("");
      }
      setYaziliDeger("");
      return;
    }
    if (ham.length < 8) {
      setYaziliDeger(metniOlustur(yil, ay, gun));
    }
  }

  const ayGunleri = useMemo(() => {
    const yilNo = gorunenAy.getFullYear();
    const ayIndex0 = gorunenAy.getMonth();
    const ilkGun = new Date(yilNo, ayIndex0, 1);
    const sonGun = new Date(yilNo, ayIndex0 + 1, 0);
    const bosluk = (ilkGun.getDay() + 6) % 7;
    const hucreler = Array(bosluk).fill(null);
    for (let g = 1; g <= sonGun.getDate(); g++) hucreler.push(new Date(yilNo, ayIndex0, g));
    return hucreler;
  }, [gorunenAy]);

  const bugun = useMemo(() => new Date(), []);
  function ayniGunMu(a, b) {
    return a && b && a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  }
  const seciliTarihNesnesi = yil && ay && gun ? new Date(Number(yil), Number(ay) - 1, Number(gun)) : null;

  const kart = acikMi
    ? createPortal(
        <div
          ref={kartRef}
          style={{ position: "fixed", top: konum.top, left: konum.left }}
          className="tsg-panel z-[110] w-64 rounded-md border border-gray-100 bg-white p-3 shadow-lg"
        >
          <div className="mb-2 flex items-center justify-between">
            <button
              type="button"
              aria-label="Önceki ay"
              onClick={() => setGorunenAy((a) => new Date(a.getFullYear(), a.getMonth() - 1, 1))}
              className="rounded-md p-1 text-slate-400 transition-colors hover:bg-gray-50 hover:text-slate-600"
            >
              <ChevronLeft size={16} strokeWidth={2.2} />
            </button>
            <span className="text-sm font-semibold capitalize text-slate-800">
              {gorunenAy.toLocaleDateString("tr-TR", { month: "long", year: "numeric" })}
            </span>
            <button
              type="button"
              aria-label="Sonraki ay"
              onClick={() => setGorunenAy((a) => new Date(a.getFullYear(), a.getMonth() + 1, 1))}
              className="rounded-md p-1 text-slate-400 transition-colors hover:bg-gray-50 hover:text-slate-600"
            >
              <ChevronRight size={16} strokeWidth={2.2} />
            </button>
          </div>

          <div className="grid grid-cols-7 gap-0.5 text-center text-[10px] font-semibold uppercase tracking-wide text-slate-400">
            {["Pt", "Sa", "Ça", "Pe", "Cu", "Ct", "Pz"].map((g) => (
              <span key={g}>{g}</span>
            ))}
          </div>
          <div className="mt-1 grid grid-cols-7 gap-0.5">
            {ayGunleri.map((hucre, i) => {
              if (!hucre) return <span key={`bos-${i}`} />;
              const seciliMi = ayniGunMu(hucre, seciliTarihNesnesi);
              const bugunMu = ayniGunMu(hucre, bugun);
              return (
                <button
                  key={hucre.toISOString()}
                  type="button"
                  onClick={() => gunSecildi(hucre)}
                  className={`h-7 w-7 rounded-md text-sm transition-colors ${
                    seciliMi
                      ? "bg-indigo-600 font-semibold text-white shadow-sm"
                      : bugunMu
                      ? "font-semibold text-indigo-600 hover:bg-indigo-50"
                      : "text-slate-700 hover:bg-gray-50"
                  }`}
                >
                  {hucre.getDate()}
                </button>
              );
            })}
          </div>
        </div>,
        document.body
      )
    : null;

  return (
    <>
      <div
        ref={tetikleyiciRef}
        className={`flex items-center gap-2 rounded-md border border-slate-200 bg-white px-3 py-2 text-sm shadow-sm transition-colors focus-within:border-indigo-500 focus-within:ring-2 focus-within:ring-indigo-500/50 hover:border-slate-300 ${className}`}
      >
        <button
          type="button"
          aria-label="Takvimi aç"
          onClick={() => setAcikMi((o) => !o)}
          className="shrink-0 text-slate-400 transition-colors hover:text-slate-600"
        >
          <Calendar size={14} strokeWidth={2.2} />
        </button>
        <input
          type="text"
          inputMode="numeric"
          autoComplete="off"
          value={yaziliDeger}
          onChange={metinGirisDegisti}
          onFocus={metinOdaklandi}
          onBlur={metinOdakKaybetti}
          placeholder="gg/aa/yyyy"
          className="w-full bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
        />
      </div>
      {kart}
    </>
  );
}

// "gg/aa/yyyy" bicimli, tamamlanmis (8 haneli) goruntu metnini uretir -
// hem yazarak giriste "son gecerli degere geri don" icin, hem de
// disaridan gelen `value` senkronizasyonunda kullanilir. Eksik parca
// varsa bos dondurur (placeholder gorunur).
function metniOlustur(y, a, g) {
  if (!y || !a || !g) return "";
  return `${g}/${a}/${y}`;
}

// Ham (sadece rakam) diziyi canli olarak "gg/aa/yyyy" maskesine
// donusturur - 2. ve 4. haneden sonra "/" eklenir.
function hamdenBicimliMetne(ham) {
  let metin = "";
  for (let i = 0; i < ham.length; i++) {
    metin += ham[i];
    const sayac = i + 1;
    if (sayac === 2 || sayac === 4) metin += "/";
  }
  return metin;
}
