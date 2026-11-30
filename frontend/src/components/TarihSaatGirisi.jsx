import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Calendar, ChevronLeft, ChevronRight } from "lucide-react";

// 28 Eylul 2026 (Ege, "Saat Formati Standardizasyonu (Kesin 24 Saat Kurali)"
// - kritik hata raporu): SAAT kismi hicbir sekilde AM/PM gosteremesin diye
// (native datetime-local'in OS/tarayici diline bagli AM/PM riski) saat/
// dakika HER ZAMAN ayri, sadece "00".."23"/"00".."59" iceren secenek
// listeleriyle secildi - bu ilke asagida da (artik ozel/custom liste
// kutulariyla) aynen koruniyor.
//
// 30 Eylul 2026, 1. duzeltme (Ege, "tarih GG/AA/YYYY olmali" kritik hata
// raporu): native <input type="date">'in GORUNEN alan sirasi `lang="tr"`
// attribute'una RAGMEN tarayici/OS bolge ayarina gore degisiyordu (Safari
// bunu guvenilir sekilde dikkate almiyor) - once bu native input, zaten
// var olan Saat/Dakika native <select> deseniyle tutarli 3 ayri native
// <select>'e (Gun/Ay/Yil) cevrildi.
//
// 30 Eylul 2026, 2. duzeltme (Ege: "hala cig/dandik gozukuyor, ozellikle
// acilir liste ekrani - sen nasil guzel/estetik/modern gozukurse oyle
// yap"): native <select>'in ACILIR LISTESI tarayicinin/OS'un KENDI menusu
// - hicbir CSS ile stillenemiyor, bu yuzden hala "sistem menusu" gibi
// duruyordu. Bu TAMAMEN ozel/custom bir bilesene cevrildi: tek bir
// tetikleyici buton (secili deger "30 Eylul 2026 - 17:11" olarak
// gosteriliyor, secim yoksa soluk "Tarih ve saat sec" placeholder'i) +
// tiklaninca acilan, projenin zaten onayli "Islemler" menusu diliyle
// (bg-white, shadow-lg, rounded-md, border-gray-100, hover:bg-gray-50 -
// bkz. SeferOperasyonMerkezi.jsx'teki Islemler menusu, commit f438e41)
// BIREBIR tutarli bir kart: gercek bir AY TAKVIMI (onceki/sonraki ay
// oklari, gun gun tiklanabilir kutucuklar, bugun/secili vurgusu) + altta
// yine ozel/custom (native SELECT DEGIL) Saat/Dakika acilir listeleri.
// Click-outside-ile-kapanma deseni projenin kendi Islemler menusundekiyle
// (islemlerRef + mousedown listener) AYNI.
//
// 30 Eylul 2026, 3. duzeltme (Ege: "bu pencereler asagida kaliyor, scroll
// yapmam gerekiyor, scrollsuz gorebilecegim bir hal alamaz mi"): takvim
// kartinin kendisi paylasilan `.modal-kutu`nun (Modal.jsx, TUM modallerde
// kullanilan) `max-height:90vh; overflow-y:auto` kuralina TAKILIYORDU -
// kart normal DOM akisinda (`position:absolute`, ama modal govdesinin
// ICINDE) render edildigi icin, modal govdesi kisaysa kartin tasan kismi
// modalin kendi scroll alani icinde kaliyordu - kullanicinin modali
// kaydirmasi gerekiyordu. Cozum: takvim/saat karti artik `createPortal`
// ile DOGRUDAN `document.body`ye tasiniyor (`position:fixed`, tetikleyici
// butonun `getBoundingClientRect()` konumuna gore hesaplanan
// koordinatlarla) - boylece HANGI modal/kaydirilan kapsayici icinde
// olursa olsun ASLA kirpilmiyor. Ekranin alt kenarina sigmiyorsa
// otomatik olarak butonun USTUNE donuyor (flip), sag kenara tasmasi da
// clamp'leniyor. Kart acikken disaridaki (orn. modal govdesi) bir yer
// kaydirilirsa kart basitce kapatiliyor (surekli takip etmek yerine, en
// guvenilir/az-hata-riskli davranis - zaten bu fix modal govdesinin
// kendisinin artik neredeyse hic scroll GEREKTIRMEMESINI de sagliyor,
// Sefer Ekle formunda sadece Hat + bu buton kaliyor).
//
// 30 Eylul 2026, 4. duzeltme (Ege ekran goruntusuyle: kart artik modalin
// ARKASINDA/ALTINDA aciliyordu, karanlik modal-arkaplan perdesinin
// arkasinda soluk gorunuyordu): document.body'ye portallanmis olmak
// kartin DOM'unu modalin DISINA cikardi ama z-index'ini DEGISTIRMEDI -
// Tailwind `z-50` (50), Modal.jsx'in paylasilan `.modal-arkaplan`
// kuralinin (`index.css`) `z-index:100` degerinden DUSUK kaldigi icin
// kart, root stacking context'te modal perdesinin ALTINA cizildi. Kart
// artik `z-[110]` (projedeki tum CSS'te en yuksek z-index olan 100'un
// UZERINDE) - herhangi bir modalin ustunde her zaman gorunecek. Standing
// ders: `createPortal(..., document.body)` DOM konumunu degistirir ama
// stacking sirasi hala z-index'e bagli kalir - bir modal/overlay'in
// USTUNDE gorunmesi gereken her portal, o modalin kendi z-index'ini
// (burada 100) bilerek asmali.
//
// 2 Ekim 2026 (Ege, TUM takvim alanlarini kapsayan istek: "gg/aa/yyyy
// onemli, her takvime uygula"): asagidaki maskeleme ayiraci "."den "/"e
// GECTI (eskiden "gg.aa.yyyy ss:dd") - yeni TarihGirisi.jsx (sadece-tarih
// kardesi) ile AYNI "/" dilini konusuyor, artik projedeki TUM tarih/
// tarih+saat alanlari tutarli.
//
// 30 Eylul 2026, 5. duzeltme (Ege ekran goruntusuyle: Saat/Dakika acilir
// listesi ekranin alt kenarinda "30", "31" gibi kutusuz/kirpilmis
// gorunuyordu + "tarih ve saat yazarak da girilebilsin" istegi):
// (a) OzelAcilirListe (Saat/Dakika) ana takvim kartinin BIR ALT
// SEVIYESINDE, ayni "modal kirpmasi" sorununun bir benzerini yasiyordu -
// kendisi hala eski `position:absolute` + flip/clamp'siz bir acilir
// listeydi, ana kart ekranin alt kenarina yakin acildiginda (ki ana
// kartin kendisi zaten kirpilmayi COZMUS olsa da) icindeki bu ikinci
// seviye liste (60 satirlik dakika listesi) gercek viewport'un disina
// tasiyordu. Ana kartla AYNI createPortal + position:fixed + flip/clamp
// deseni buraya da uygulandi (bkz. asagida OzelAcilirListe). Bu ikisi
// artik iki AYRI document.body cocugu oldugu icin (biri ana kart, digeri
// onun icindeki Saat/Dakika listesi), disari-tiklama/kaydirma
// kontrollerinin ref.contains() ile "ici" sayilmasi artik yetmiyordu -
// ikisine de ortak ".tsg-panel" class'i eklenip kontroller
// `e.target.closest(".tsg-panel")` ile genisletildi, yoksa Saat/Dakika
// listesinden bir deger secmek ana takvim kartinin kendisini kapatirdi.
// (b) Tetikleyici artik salt-okunur bir <button> DEGIL - icinde hem
// takvim ikonlu (acilir karti acan) bir dugme HEM DE serbestce
// yazilabilen bir <input> barindiran tek bir kutu. Kullanici gg.aa.yyyy
// ss:dd formatinda DOGRUDAN rakam yazabiliyor - her tus basisinda
// alandaki rakam-disi karakterler atilip 12 haneye kadar otomatik olarak
// "gg.aa.yyyy ss:dd" seklinde yeniden bicimlendiriliyor (basit, soldan-
// saga maskeleme - imlecin ortasina ekleme yapmak yerine her zaman en
// sona yazmaya devam etmek beklenen kullanim). 12. hane girilir girilmez
// (veya alandan cikilinca/blur) deger dogrulanip (ay 1-12'ye, gun o ayin
// GERCEK gun sayisina - artik yillar dahil -, saat 0-23'e, dakika 0-59'a
// clamp'lenerek) `alanDegisti` ile aynen takvimden secim yapilmis gibi
// state'e/onChange'e islenıyor. Takvim ikonu tikla-ac karti hala AYNEN
// calismaya devam ediyor - iki giris yontemi birbirinden bagimsiz, ayni
// state'i besliyor.
//
// value/onChange sozlesmesi DEGISMEDI: "YYYY-MM-DDTHH:mm" ISO string (bos
// string = secilmemis) - cagiran taraflarin (Sefer Ekle x2, Yonetim.jsx
// duyuru formu) HICBIR kodu degismedi.
export default function TarihSaatGirisi({ value, onChange }) {
  const [tarihParcalari, saatParcalari] = useMemo(() => {
    if (!value) return [{ yil: "", ay: "", gun: "" }, { saat: "", dakika: "" }];
    const [t, s] = value.split("T");
    const [y, a, g] = (t || "").split("-");
    const [h, m] = (s || "").split(":");
    return [{ yil: y ?? "", ay: a ?? "", gun: g ?? "" }, { saat: h ?? "", dakika: m ?? "" }];
  }, [value]);

  const [yil, setYil] = useState(tarihParcalari.yil);
  const [ay, setAy] = useState(tarihParcalari.ay);
  const [gun, setGun] = useState(tarihParcalari.gun);
  const [saat, setSaat] = useState(saatParcalari.saat);
  const [dakika, setDakika] = useState(saatParcalari.dakika);
  const [acikMi, setAcikMi] = useState(false);
  // Takvimde gosterilen ay (secili tarih varsa onun ayi, yoksa bugunun ayi).
  const [gorunenAy, setGorunenAy] = useState(() => {
    if (tarihParcalari.yil && tarihParcalari.ay) {
      return new Date(Number(tarihParcalari.yil), Number(tarihParcalari.ay) - 1, 1);
    }
    const bugun = new Date();
    return new Date(bugun.getFullYear(), bugun.getMonth(), 1);
  });

  // Yazarak giris icin: kutuda gorunen bicimlendirilmis metin. Kullanici
  // aktif olarak yazarken (odaktaRef.current === true) disaridan gelen
  // `value` senkronizasyonu bu alani EZMEZ (bkz. asagidaki useEffect).
  const [yaziliDeger, setYaziliDeger] = useState(() =>
    metniOlustur(tarihParcalari.yil, tarihParcalari.ay, tarihParcalari.gun, saatParcalari.saat, saatParcalari.dakika)
  );
  const odaktaRef = useRef(false);

  // Tetikleyici kutunun kendisi ve (artik portal'a tasindigi icin AYRI bir
  // DOM dalinda yasayan) acilir kart - ikisi de disari-tiklama kontrolunde
  // "ici" sayilmasi gerekiyor.
  const tetikleyiciRef = useRef(null);
  const kartRef = useRef(null);
  const [konum, setKonum] = useState({ top: 0, left: 0 });

  // `value` prop'u DISARIDAN degistiginde (form reset/duzenleme) local
  // state'i senkronize et - bkz. dosya basi notu (Saat/Dakika icin daha
  // once cozulmus olan "parcali secim state kaybi" hatasinin AYNI cozumu).
  useEffect(() => {
    setYil(tarihParcalari.yil);
    setAy(tarihParcalari.ay);
    setGun(tarihParcalari.gun);
    setSaat(saatParcalari.saat);
    setDakika(saatParcalari.dakika);
    if (!odaktaRef.current) {
      setYaziliDeger(
        metniOlustur(tarihParcalari.yil, tarihParcalari.ay, tarihParcalari.gun, saatParcalari.saat, saatParcalari.dakika)
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  // Kart her acildiginda (ve ay degisip yukseklik degistiginde) tetikleyici
  // kutuya gore konumunu hesaplar - ekranin altina sigmiyorsa kutunun
  // USTUNE doner (flip), sag kenara tasmayi da clamp'ler. useLayoutEffect
  // kullaniliyor ki boyama (paint) oncesi doğru konumla cizilsin, goze
  // carpan bir "zipla" olmasin.
  useLayoutEffect(() => {
    if (!acikMi) return;
    const buton = tetikleyiciRef.current;
    const kart = kartRef.current;
    if (!buton) return;
    const butonKutu = buton.getBoundingClientRect();
    const bosluk = 6;
    const kenarPayi = 8;
    const kartYuksekligi = kart ? kart.offsetHeight : 380;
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

  // Islemler menusuyle AYNI click-outside deseni (bkz. SeferOperasyonMerkezi.jsx
  // islemlerRef) - artik iki ayri DOM dalini (tetikleyici kutu + portal'daki
  // ana kart VE onun icindeki Saat/Dakika listesinin kendi portal'i) da
  // kontrol ediyor - bu yuzden artik sadece kartRef.contains() yetmiyor,
  // ortak ".tsg-panel" class'ina sahip TUM portal'lar "ici" sayiliyor (bkz.
  // dosya basi 5. duzeltme notu). Kart acikken disaridaki (orn. modal
  // govdesi) bir yer kaydirilirsa kart basitce kapatiliyor.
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

  function alanDegisti(yeniYil, yeniAy, yeniGun, yeniSaat, yeniDakika) {
    setYil(yeniYil);
    setAy(yeniAy);
    setGun(yeniGun);
    setSaat(yeniSaat);
    setDakika(yeniDakika);
    setYaziliDeger(metniOlustur(yeniYil, yeniAy, yeniGun, yeniSaat, yeniDakika));
    if (yeniYil && yeniAy && yeniGun && yeniSaat !== "" && yeniDakika !== "") {
      onChange(`${yeniYil}-${yeniAy}-${yeniGun}T${yeniSaat}:${yeniDakika}`);
    } else if (value !== "") {
      onChange("");
    }
  }

  function gunSecildi(tarihNesnesi) {
    const yeniYil = String(tarihNesnesi.getFullYear());
    const yeniAy = String(tarihNesnesi.getMonth() + 1).padStart(2, "0");
    const yeniGun = String(tarihNesnesi.getDate()).padStart(2, "0");
    alanDegisti(yeniYil, yeniAy, yeniGun, saat, dakika);
  }

  // Yazarak giris: her tus basisinda rakam-disi karakterleri at, 12 haneyle
  // sinirla, canli olarak "gg.aa.yyyy ss:dd" seklinde yeniden bicimlendir.
  // 12. hane tamamlaninca deger aninda dogrulanip uygulanir.
  function metinGirisDegisti(e) {
    const ham = e.target.value.replace(/\D/g, "").slice(0, 12);
    setYaziliDeger(hamdenBicimliMetne(ham));
    if (ham.length === 12) {
      const gunHam = ham.slice(0, 2);
      const ayHam = ham.slice(2, 4);
      const yilHam = ham.slice(4, 8);
      const saatHam = ham.slice(8, 10);
      const dakikaHam = ham.slice(10, 12);
      const yilN = Number(yilHam);
      const ayN = Math.min(Math.max(Number(ayHam), 1), 12);
      const ayGunSayisi = new Date(yilN, ayN, 0).getDate();
      const gunN = Math.min(Math.max(Number(gunHam), 1), ayGunSayisi);
      const saatN = Math.min(Number(saatHam), 23);
      const dakikaN = Math.min(Number(dakikaHam), 59);
      setGorunenAy(new Date(yilN, ayN - 1, 1));
      alanDegisti(
        String(yilN).padStart(4, "0"),
        String(ayN).padStart(2, "0"),
        String(gunN).padStart(2, "0"),
        String(saatN).padStart(2, "0"),
        String(dakikaN).padStart(2, "0")
      );
    }
  }

  function metinOdaklandi() {
    odaktaRef.current = true;
  }

  // Alandan cikilinca: tamamlanmamis (1-11 hane) bir yazim varsa son
  // GECERLI/kayitli degere geri donulur (yarim yazilmis bir tarih state'e
  // asla islenmez); tamamen bosaltildiysa secim temizlenir.
  function metinOdakKaybetti() {
    odaktaRef.current = false;
    const ham = yaziliDeger.replace(/\D/g, "");
    if (ham.length === 0) {
      if (value !== "") {
        setYil("");
        setAy("");
        setGun("");
        setSaat("");
        setDakika("");
        onChange("");
      }
      setYaziliDeger("");
      return;
    }
    if (ham.length < 12) {
      setYaziliDeger(metniOlustur(yil, ay, gun, saat, dakika));
    }
  }

  const ayGunleri = useMemo(() => {
    const yilNo = gorunenAy.getFullYear();
    const ayIndex0 = gorunenAy.getMonth();
    const ilkGun = new Date(yilNo, ayIndex0, 1);
    const sonGun = new Date(yilNo, ayIndex0 + 1, 0);
    // JS Date.getDay(): 0=Pazar..6=Cumartesi -> Pazartesi-basli TR takvimi icin kaydir.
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

  const saatSecenekleri = useMemo(() => Array.from({ length: 24 }, (_, i) => String(i).padStart(2, "0")), []);
  const dakikaSecenekleri = useMemo(() => Array.from({ length: 60 }, (_, i) => String(i).padStart(2, "0")), []);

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

          <div className="mt-3 flex items-center justify-center gap-1.5 border-t border-gray-100 pt-3">
            <OzelAcilirListe
              etiket="Saat"
              deger={saat}
              secenekler={saatSecenekleri}
              onSec={(yeniSaat) => alanDegisti(yil, ay, gun, yeniSaat, dakika)}
            />
            <span className="text-sm font-semibold text-slate-400">:</span>
            <OzelAcilirListe
              etiket="Dakika"
              deger={dakika}
              secenekler={dakikaSecenekleri}
              onSec={(yeniDakika) => alanDegisti(yil, ay, gun, saat, yeniDakika)}
            />
          </div>
        </div>,
        document.body
      )
    : null;

  return (
    <>
      <div
        ref={tetikleyiciRef}
        className="flex items-center gap-2 rounded-md border border-slate-200 bg-white px-3 py-2 text-sm shadow-sm transition-colors focus-within:border-indigo-500 focus-within:ring-2 focus-within:ring-indigo-500/50 hover:border-slate-300"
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
          placeholder="gg/aa/yyyy ss:dd"
          className={`w-full bg-transparent text-sm focus:outline-none ${
            yil && ay && gun ? "text-slate-900" : "text-slate-900 placeholder:text-slate-400"
          }`}
        />
      </div>
      {kart}
    </>
  );
}

// "gg.aa.yyyy ss:dd" bicimli, tamamlanmis (12 haneli) goruntu metnini
// uretir - hem yazarak giriste "son gecerli degere geri don" icin, hem de
// disaridan gelen `value` senkronizasyonunda kullanilir. Eksik parca varsa
// bos dondurur (placeholder gorunur).
function metniOlustur(y, a, g, s, d) {
  if (!y || !a || !g) return "";
  return `${g}/${a}/${y}${s !== "" && d !== "" ? ` ${s}:${d}` : ""}`;
}

// Ham (sadece rakam) diziyi canli olarak "gg.aa.yyyy ss:dd" maskesine
// donusturur - 2. ve 4. haneden sonra ".", 8. haneden sonra " ", 10.
// haneden sonra ":" eklenir.
function hamdenBicimliMetne(ham) {
  let metin = "";
  for (let i = 0; i < ham.length; i++) {
    metin += ham[i];
    const sayac = i + 1;
    if (sayac === 2 || sayac === 4) metin += "/";
    else if (sayac === 8) metin += " ";
    else if (sayac === 10) metin += ":";
  }
  return metin;
}

// Native <select>'in stillemesi imkansiz acilir listesi yerine kendi
// kartimiz - Islemler menusuyle (bg-white/shadow-lg/rounded-md/border-
// gray-100/hover:bg-gray-50) AYNI dil, secili oge indigo vurgulu.
//
// 30 Eylul 2026, 5. duzeltme: ana takvim kartinin AYNI createPortal +
// position:fixed + flip/clamp deseni buraya da uygulandi (bkz. dosya basi
// notu) - eskiden basit bir `position:absolute` acilir listeydi ve ana
// kart ekranin alt kenarina yakin actiginda kirpiliyordu/tasiyordu.
function OzelAcilirListe({ etiket, deger, secenekler, onSec }) {
  const [acikMi, setAcikMi] = useState(false);
  const tetikleyiciRef = useRef(null);
  const kartRef = useRef(null);
  const [konum, setKonum] = useState({ top: 0, left: 0 });

  useLayoutEffect(() => {
    if (!acikMi) return;
    const buton = tetikleyiciRef.current;
    const kart = kartRef.current;
    if (!buton) return;
    const butonKutu = buton.getBoundingClientRect();
    const bosluk = 4;
    const kenarPayi = 8;
    const kartYuksekligi = kart ? kart.offsetHeight : 176;
    const kartGenisligi = kart ? kart.offsetWidth : 56;
    let top = butonKutu.bottom + bosluk;
    if (top + kartYuksekligi > window.innerHeight - kenarPayi) {
      top = butonKutu.top - kartYuksekligi - bosluk;
    }
    if (top < kenarPayi) top = kenarPayi;
    let left = butonKutu.left + butonKutu.width / 2 - kartGenisligi / 2;
    if (left + kartGenisligi > window.innerWidth - kenarPayi) {
      left = window.innerWidth - kartGenisligi - kenarPayi;
    }
    if (left < kenarPayi) left = kenarPayi;
    setKonum({ top, left });
  }, [acikMi]);

  useEffect(() => {
    if (!acikMi) return;
    function disariTiklaninca(e) {
      const tetikleyiciIcinde = tetikleyiciRef.current?.contains(e.target);
      const kartIcinde = kartRef.current?.contains(e.target);
      if (!tetikleyiciIcinde && !kartIcinde) setAcikMi(false);
    }
    document.addEventListener("mousedown", disariTiklaninca);
    return () => document.removeEventListener("mousedown", disariTiklaninca);
  }, [acikMi]);

  return (
    <>
      <button
        ref={tetikleyiciRef}
        type="button"
        aria-label={etiket}
        onClick={() => setAcikMi((o) => !o)}
        className="w-12 rounded-md border border-slate-200 bg-white px-2 py-1 text-center text-sm text-slate-900 shadow-sm transition-colors hover:border-slate-300 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
      >
        {deger !== "" ? deger : "--"}
      </button>
      {acikMi &&
        createPortal(
          <div
            ref={kartRef}
            style={{ position: "fixed", top: konum.top, left: konum.left }}
            className="tsg-panel z-[110] max-h-44 w-14 overflow-y-auto rounded-md border border-gray-100 bg-white py-1 shadow-lg"
          >
            {secenekler.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => {
                  onSec(s);
                  setAcikMi(false);
                }}
                className={`block w-full px-2 py-1 text-center text-sm transition-colors hover:bg-gray-50 ${
                  s === deger ? "bg-indigo-50 font-semibold text-indigo-600" : "text-gray-800"
                }`}
              >
                {s}
              </button>
            ))}
          </div>,
          document.body
        )}
    </>
  );
}
