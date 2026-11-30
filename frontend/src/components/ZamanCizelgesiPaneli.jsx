import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle } from "lucide-react";

// 28 Eylul 2026 (Ege, "Zaman Cizelgesini Komuta Merkezi'ne Tasima" istegi):
// bu dosya, ONCEDEN Seferler.jsx'in ic kismina gomulu olan
// ZamanCizelgesiGorunumu bileseni + onun butun bagimliliklari (sabitler/
// yardimci fonksiyonlar) - Ege'nin "bu bileseni tamamen oradan al" talimati
// uzerine KENDI PAYLASILABILIR dosyasina TASINDI (kopyalanmadi - Seferler.jsx
// artik bunlari HIC icermiyor, bkz. o dosyanin kendi notu). Artik SADECE
// Komuta Merkezi'nde ("Canli Filo Cizelgesi" paneli) kullaniliyor.
//
// 28 Eylul 2026, 2. tur (Ege, "Tek Ekrana Sigdirma / Yatay Scroll Iptali"
// istegi, KESIN OLARAK): onceki turdaki piksel-tabanli genislik sistemi
// (GANTT_SAAT_GENISLIGI_PX=120, overflow-x-auto, sticky sol sutun)
// TAMAMEN KALDIRILDI. Saat alanindaki her seyin (saat cizgileri, sefer
// kapsulleri, "Su An" cizgisi) konumu artik o alanin KENDI genisliginin
// YUZDESI olarak hesaplaniyor (1440 dakikaya gore) - ekran ne kadar
// genis/dar olursa olsun otomatik olcekleniyor, KESINLIKLE yatay scroll
// cikmiyor.
//
// 28 Eylul 2026, 3. tur (Ege, "Plaka Kesilme Sorunu" istegi, KESIN
// OLARAK): 2. turdaki "Plaka 1 birim / Saat alani 24 birim" ORANSAL
// (flex-grow) yaklasimi, plakalari ("06 TE...") kesecek kadar
// daraltiyordu - Ege bunun yerine SABIT bir plaka genisligi istedi.
// Artik Plaka sutunu SABIT `w-28` (112px) + `shrink-0` (asla daralmiyor,
// asla buyumuyor), Saat alani ise `flex-1` ile KALAN butun boslugu
// dolduruyor (ekran ne kadar genis olursa olsun saat alani onu esit 24
// parcaya bolerek kullaniyor). Plaka hucresine `title={arac.plaka}` da
// eklendi - fare uzerine gelince native tarayici tooltip'i tam plakayi
// gosteriyor (kesilmis metnin tam hali icin).
//
// Tooltip mekanizmasi (bir onceki turda React Portal'a tasinmisti) HIC
// degismedi - hala onMouseEnter/Leave + document.body'ye fixed+z-[9999]
// render, kapsayici kartin sinirlarindan bagimsiz. 3. turda EKLENEN:
// `ipucunuGoster` artik hesapladigi `sol` (left) degerini viewport
// genisligine (window.innerWidth) gore KIRPIYOR (clamp) - tooltip'in
// yarisi (112px, w-56'nin yarisi) ekranin sag (veya sol) kenarindan
// tasmayacak sekilde konum otomatik iceri cekiliyor, boylece cizelgenin
// en sagindaki (23:00 gibi) bir sefere gelindiginde bile kutu
// KESINLIKLE goruntu alani (viewport) icinde kaliyor.

const VARSAYILAN_SEFER_SURESI_SAAT = 2;
const ROTAR_MINIMUM_BOSLUK_DK = 30;
// 1 Ekim 2026 (Ege, "Canli Filo Cizelgesi'nin bitis saati rastgele/anlamsiz
// gozukuyor" geri bildirimi): kapsul artik tam yolculuk suresini (kalkis +
// tahmini_sure_saat/VARSAYILAN 2 saat - bu hala asagidaki
// seferBitisZamaniTahminiHesapla'da, SADECE Rotar Riski hesaplamasi icin
// kullaniliyor) GOSTERMIYOR - bunun yerine aracin PERONDA GECIRDIGI pencereyi
// (kalkistan PERON_GIRIS_DAKIKA once -> kalkis) gosteriyor. Tesaduefen
// ROTAR_MINIMUM_BOSLUK_DK ile AYNI sayisal deger (30) ama kavramsal olarak
// TAMAMEN FARKLI bir sabit - kasitli olarak ayri tutuluyor.
const PERON_GIRIS_DAKIKA = 30;
const ROTAR_UYARI_METNI =
  "Dikkat: Araç hazırlığı ve temizlik için yetersiz süre (30 dakikadan az). Rötar riski yüksek!";
const DAKIKA_GUN_TOPLAMI = 24 * 60;
// 3. tur (Ege, "Plaka Kesilme Sorunu"): plaka sutunu artik oransal degil,
// SABIT genislikte (`w-28` Tailwind sinifiyla ayni, 112px) - bu sabiti
// tooltip'in yarim genislik hesaplamasinda KULLANMIYORUZ (o, kendi w-56
// genisliginden turetiliyor), sadece dokumantasyon icin burada.
const GANTT_PLAKA_SABIT_GENISLIK_PX = 112;

function saatFormatla(iso) {
  return new Date(iso).toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit", hour12: false });
}

function seferBitisZamaniTahminiHesapla(sefer, hatMapById) {
  const hat = hatMapById.get(sefer.hat_id);
  const sureSaat =
    hat?.tahmini_sure_saat != null && Number(hat.tahmini_sure_saat) > 0
      ? Number(hat.tahmini_sure_saat)
      : VARSAYILAN_SEFER_SURESI_SAAT;
  return new Date(new Date(sefer.kalkis_zamani).getTime() + sureSaat * 60 * 60 * 1000);
}

// Ayni araca (plakaya) atanmis, iptal olmayan seferleri kalkis saatine gore
// sıralayip, art arda gelen her ikili icin bosluğu hesaplar; boslugu
// ROTAR_MINIMUM_BOSLUK_DK'dan azsa SONRAKI seferin id'sini "riskli" olarak
// isaretler.
export function rotarRiskliSeferIdleriniHesapla(seferler, hatMapById) {
  const riskli = new Set();
  const araclaraGoreGrupla = new Map();
  seferler
    .filter((s) => s.durum !== "iptal" && s.arac_id)
    .forEach((s) => {
      if (!araclaraGoreGrupla.has(s.arac_id)) araclaraGoreGrupla.set(s.arac_id, []);
      araclaraGoreGrupla.get(s.arac_id).push(s);
    });
  araclaraGoreGrupla.forEach((liste) => {
    const sirali = [...liste].sort((a, b) => new Date(a.kalkis_zamani) - new Date(b.kalkis_zamani));
    for (let i = 1; i < sirali.length; i += 1) {
      const onceki = sirali[i - 1];
      const simdiki = sirali[i];
      const oncekiBitis = seferBitisZamaniTahminiHesapla(onceki, hatMapById);
      const bosluklarDk = (new Date(simdiki.kalkis_zamani).getTime() - oncekiBitis.getTime()) / 60000;
      if (bosluklarDk < ROTAR_MINIMUM_BOSLUK_DK) {
        riskli.add(simdiki.id);
      }
    }
  });
  return riskli;
}

function hatGuzergahBilgisi(hat) {
  if (!hat || !hat.duraklar || hat.duraklar.length === 0) {
    return { nereden: "—", nereye: "—", tip: "—" };
  }
  const duraklar = [...hat.duraklar].sort((a, b) => a.sira - b.sira);
  return {
    nereden: duraklar[0].ad,
    nereye: duraklar[duraklar.length - 1].ad,
    tip: duraklar.length > 2 ? "Molalı" : "Direkt",
  };
}

// Yatay eksen = o gunun saatleri (00:00-24:00), dikey eksen = arac (plaka)
// satirlari; her sefer, atandigi aracin satirinda doğru saat dilimine
// denk gelen renkli bir kapsul olarak yerlesiyor.
//
// Not: arac_id atanmamis seferler bir satira yerlestirilemiyor (hangi
// plakanin satirinda gosterilecegi belirsiz) - bu yuzden Gantt'ta
// GORUNMUYORLAR.
export default function ZamanCizelgesiGorunumu({
  gunSeferleri,
  araclar,
  hatAdi,
  hatMapById,
  rotarRiskliSeferIdleri,
  personelAdi,
  gun,
}) {
  const gunBaslangici = useMemo(() => {
    const [yil, ay, gunSayisi] = gun.split("-").map(Number);
    return new Date(yil, ay - 1, gunSayisi, 0, 0, 0, 0);
  }, [gun]);

  const araclaraGoreSeferler = useMemo(() => {
    const harita = new Map();
    gunSeferleri
      .filter((s) => s.arac_id)
      .forEach((s) => {
        if (!harita.has(s.arac_id)) harita.set(s.arac_id, []);
        harita.get(s.arac_id).push(s);
      });
    return harita;
  }, [gunSeferleri]);

  const gosterilecekAraclar = useMemo(
    () =>
      [...araclar]
        .filter((a) => araclaraGoreSeferler.has(a.id))
        .sort((a, b) => (a.plaka || "").localeCompare(b.plaka || "", "tr")),
    [araclar, araclaraGoreSeferler]
  );

  // 0-23 (saat basliklari + saat cizgileri icin) - eskiden 25 elemanliydi
  // (24:00 sinirini da cizmek icin), artik saat alani % genislige gore
  // cizildigi icin son cizgiye ihtiyac yok (kapsayicinin sag kenari zaten
  // 24:00'u temsil ediyor).
  const saatEtiketleri = Array.from({ length: 24 }, (_, i) => i);

  function dakikayaCevir(zamanDamgasi) {
    const fark = (new Date(zamanDamgasi).getTime() - gunBaslangici.getTime()) / 60000;
    return Math.max(0, Math.min(DAKIKA_GUN_TOPLAMI, fark));
  }

  const [suAnkiZaman, setSuAnkiZaman] = useState(() => new Date());
  useEffect(() => {
    const zamanlayici = setInterval(() => setSuAnkiZaman(new Date()), 60000);
    return () => clearInterval(zamanlayici);
  }, []);
  const suAnDakikaHam = (suAnkiZaman.getTime() - gunBaslangici.getTime()) / 60000;
  const suAnBuGunIcindeMi = suAnDakikaHam >= 0 && suAnDakikaHam < DAKIKA_GUN_TOPLAMI;
  const suAnYuzdeSaatAlaninda = Math.min(100, Math.max(0, (suAnDakikaHam / DAKIKA_GUN_TOPLAMI) * 100));

  // 28 Eylul 2026 (Ege, "Tooltip Kesilme Sorunu" istegi): tooltip artik
  // CSS group-hover DEGIL - hover edilen kapsulun gercek ekran konumu
  // (getBoundingClientRect) JS state'ine yaziliyor, asagida bir React
  // Portal ile document.body'ye (bu bilesenin kendi DOM hiyerarsisinin
  // TAMAMEN DISINA) render ediliyor.
  const [ipucu, setIpucu] = useState(null);

  function ipucunuGoster(olay, veri) {
    const dikdortgen = olay.currentTarget.getBoundingClientRect();
    const merkezSol = dikdortgen.left + dikdortgen.width / 2;
    // 28 Eylul 2026, 3. tur (Ege, "Tooltip Sag Kenar Tasmasi" istegi):
    // tooltip `w-56` (224px) genisliginde ve `-translate-x-1/2` ile
    // `sol` degerinin USTUNE ortalaniyor - yani ekrandan tasmamasi icin
    // `sol - 112`nin >= bir kenar payi VE `sol + 112`nin <= ekran
    // genisligi - kenar payi olmasi gerekiyor. Cizelgenin en sagindaki
    // (23:00 gibi) bir sefere gelindiginde `merkezSol` viewport'un cok
    // yakinina/disina dusebiliyordu - asagidaki clamp bunu KESINLIKLE
    // engelliyor, kutu her zaman goruntu alani icinde kaliyor.
    const YARIM_GENISLIK = 112;
    const KENAR_PAYI = 12;
    const guvenliSol = Math.min(
      Math.max(merkezSol, YARIM_GENISLIK + KENAR_PAYI),
      window.innerWidth - YARIM_GENISLIK - KENAR_PAYI
    );
    setIpucu({ ...veri, sol: guvenliSol, ust: dikdortgen.top });
  }

  function ipucunuGizle() {
    setIpucu(null);
  }

  if (gosterilecekAraclar.length === 0) {
    return (
      <p className="bilgi-notu mt-4">
        {gun} tarihinde araca atanmış bir sefer bulunmuyor (Zaman Çizelgesi yalnızca bir araca atanmış
        seferleri gösterebilir).
      </p>
    );
  }

  return (
    <div className="overflow-hidden rounded-xl bg-white shadow-sm">
      {/* 28 Eylul 2026, 2. tur (Ege, madde 2 birebir): overflow-x-auto VE
          min-w-[...] TAMAMEN KALDIRILDI - butun tablo (plaka + 24 saat)
          %100 genislige sigiyor, yatay scroll asla cikmiyor. Plaka sutunu
          `flex:1`, saat alani `flex:24` - Ege'nin "1 birim / 24 eşit
          birim" orani BIREBIR. */}
      <div className="w-full">
        <div className="flex border-b-2 border-slate-300 bg-slate-50">
          <div className="w-28 shrink-0 truncate border-r border-slate-300 bg-slate-100 px-2 py-2 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            Plaka
          </div>
          <div className="flex flex-1">
            {saatEtiketleri.map((saat) => (
              <div
                key={saat}
                className="flex-1 truncate border-l border-slate-300 px-0.5 py-2 text-center text-[10px] font-medium text-slate-400"
              >
                {String(saat).padStart(2, "0")}
              </div>
            ))}
          </div>
        </div>

        <div className="relative">
          {gosterilecekAraclar.map((arac, index) => {
            const seferlerBu = araclaraGoreSeferler.get(arac.id) || [];
            return (
              <div key={arac.id} className="flex border-b border-slate-100 last:border-b-0">
                <div
                  className="flex w-28 shrink-0 items-center truncate border-r border-slate-300 bg-slate-100 px-2 py-3 text-[11px] font-medium text-slate-700"
                  title={arac.plaka || `Araç #${arac.id}`}
                >
                  <span className="truncate">{arac.plaka || `#${arac.id}`}</span>
                </div>
                <div
                  className={`relative flex-1 ${index % 2 === 0 ? "bg-white" : "bg-slate-50"}`}
                  style={{ height: 52 }}
                >
                  {saatEtiketleri.map((saat) => (
                    <div
                      key={saat}
                      className="absolute top-0 h-full border-l border-slate-200"
                      style={{ left: `${(saat / 24) * 100}%` }}
                    />
                  ))}
                  {seferlerBu.map((sefer) => {
                    // Kapsul artik "peronda gecirilen pencere"yi gosteriyor:
                    // kalkistan PERON_GIRIS_DAKIKA once baslar, kalkista biter.
                    // Gercek yolculuk suresi (seferBitisZamaniTahminiHesapla)
                    // burada KULLANILMIYOR artik - o fonksiyon hala asagidaki
                    // rotarRiskliSeferIdleri hesabinda (ayri bir amac: arac
                    // devir/temizlik riski) kullaniliyor, dokunulmadi.
                    const kalkisZamani = new Date(sefer.kalkis_zamani);
                    const peronBaslangicZamani = new Date(
                      kalkisZamani.getTime() - PERON_GIRIS_DAKIKA * 60 * 1000
                    );
                    const baslangicDk = dakikayaCevir(peronBaslangicZamani);
                    const bitisDk = Math.max(baslangicDk + 15, dakikayaCevir(kalkisZamani));
                    const solYuzde = (baslangicDk / DAKIKA_GUN_TOPLAMI) * 100;
                    const genislikYuzde = ((bitisDk - baslangicDk) / DAKIKA_GUN_TOPLAMI) * 100;
                    const riskli = rotarRiskliSeferIdleri.has(sefer.id);
                    const suAn = suAnkiZaman.getTime();
                    // "Gecmis" = kalkisi gecmis (peronu terk etti), "Aktif" =
                    // su an peronda bekliyor (peron girisi <= su an < kalkis).
                    const gecmisMi = sefer.durum !== "iptal" && kalkisZamani.getTime() < suAn;
                    const aktifMi =
                      sefer.durum !== "iptal" &&
                      peronBaslangicZamani.getTime() <= suAn &&
                      suAn < kalkisZamani.getTime();
                    const renkSinifi =
                      sefer.durum === "iptal"
                        ? "bg-slate-400"
                        : riskli
                        ? "bg-amber-500"
                        : aktifMi
                        ? "bg-emerald-500"
                        : gecmisMi
                        ? "bg-slate-300"
                        : "bg-blue-500";
                    const guzergah = hatGuzergahBilgisi(hatMapById.get(sefer.hat_id));
                    const dolulukKapasite = arac.koltuk_sayisi || null;
                    const dolulukSatilan = sefer.satilan_koltuk_sayisi ?? 0;
                    const dolulukOran =
                      dolulukKapasite && dolulukKapasite > 0
                        ? Math.round((dolulukSatilan / dolulukKapasite) * 100)
                        : null;
                    const kaptanAdi = personelAdi(sefer.sofor_id);
                    const ipucuVerisi = {
                      guzergah,
                      kalkisSaati: saatFormatla(kalkisZamani),
                      peronGirisSaati: saatFormatla(peronBaslangicZamani),
                      plaka: arac.plaka || "—",
                      kaptanAdi,
                      dolulukOran,
                      riskli,
                    };
                    return (
                      // 1 Ekim 2026, 2. tur (Ege: "boyle de cok kucuk oldu
                      // anlamsiz gozukuyor" - peron penceresi artik dogru
                      // ama 30dk, 1440dk'lik gun olceginde ~%2 genislik,
                      // saat+hat etiketi hic sigmiyordu, "1.." diye
                      // kesiliyordu). Ege'nin onayladigi cozum: bar GERCEK/
                      // DOGRU genislikte ince kalsin (dogruluktan odun yok),
                      // etiket barin ICINE DEGIL HEMEN SAGINA, kutunun
                      // disina serbestce akan okunakli koyu metin olarak
                      // tasinsin - kutu `overflow` kirpmiyor (varsayilan
                      // `visible`), ikinci flex eleman (etiket) `shrink-0`
                      // oldugu icin kutunun dar genisligine SIKISTIRILMIYOR,
                      // sadece gorsel olarak disina tasiyor (layout'u
                      // bozmadan, cunku her kapsul kendi satirinda bagimsiz
                      // `position:absolute`).
                      <div
                        key={sefer.id}
                        className="absolute top-1/2 flex -translate-y-1/2 items-center gap-1.5"
                        style={{ left: `${solYuzde}%`, width: `${genislikYuzde}%`, minWidth: 18 }}
                        onMouseEnter={(e) => ipucunuGoster(e, ipucuVerisi)}
                        onMouseLeave={ipucunuGizle}
                      >
                        <div
                          className={`flex h-5 w-full shrink-0 items-center justify-center rounded-full shadow-md ${renkSinifi}`}
                        >
                          {riskli && <AlertTriangle size={10} strokeWidth={2.6} className="text-white" />}
                        </div>
                        <span className="shrink-0 whitespace-nowrap text-[10px] font-semibold text-slate-700">
                          {saatFormatla(sefer.kalkis_zamani)}
                          <span className="font-normal text-slate-400"> | {hatAdi(sefer.hat_id)}</span>
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}

          {/* 28 Eylul 2026, 2. tur: "Su An" cizgisi artik piksel ofset
              degil - plaka sutunuyla AYNI flex oranini (1/24) kullanan
              gorunmez bir overlay satiri icinde, saat alaninin kendi
              yuzdesiyle hizalaniyor - boylece ekran genisligi ne olursa
              olsun her zaman dogru saatin ustunde kaliyor. */}
          {suAnBuGunIcindeMi && (
            <div className="pointer-events-none absolute inset-0 z-30 flex">
              <div className="w-28 shrink-0" />
              <div className="relative flex-1">
                <div className="absolute inset-y-0" style={{ left: `${suAnYuzdeSaatAlaninda}%` }}>
                  <div className="absolute -top-2.5 left-1/2 flex -translate-x-1/2 items-center gap-1 whitespace-nowrap rounded-full bg-red-500 px-2 py-0.5 text-[10px] font-bold text-white shadow-sm">
                    <span className="h-1.5 w-1.5 rounded-full bg-white" />
                    Şu An
                  </div>
                  <div className="h-full w-0 border-l-2 border-dashed border-red-500" />
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* 28 Eylul 2026 (Ege, madde 3 birebir): tooltip artik burada, React
          Portal ile document.body'ye render ediliyor - `position:fixed` +
          `z-[9999]` sayesinde kapsayici kartin/gridin sinirlarindan
          TAMAMEN bagimsiz, ekranin neresinde olursa olsun tam gorunuyor. */}
      {ipucu &&
        createPortal(
          <div
            className="pointer-events-none fixed z-[9999] w-56 -translate-x-1/2 -translate-y-full rounded-lg bg-gray-900 px-3 py-2.5 text-left text-[11px] font-medium leading-relaxed text-white shadow-lg"
            style={{ top: ipucu.ust - 8, left: ipucu.sol }}
          >
            <div className="mb-1 text-[12px] font-bold text-white">
              {ipucu.guzergah.nereden} - {ipucu.guzergah.nereye}
            </div>
            {/* 1 Ekim 2026 (Ege: "ustune geldigimizde cikan bilgilerde cok
                net bir sekilde kalkis saati yazsin"): kapsul artik peron
                penceresini gosterse de, tooltip'teki asil/net bilgi HER ZAMAN
                kalkis saati - buyuk ve kalin. Peron girisi (kalkistan 30dk
                once) ayri, kucuk bir alt satir olarak context icin kaliyor. */}
            <div className="flex items-center justify-between gap-3">
              <span className="text-slate-400">Kalkış</span>
              <span className="text-[13px] font-bold text-white">{ipucu.kalkisSaati}</span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-slate-400">Peron Girişi</span>
              <span>{ipucu.peronGirisSaati}</span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-slate-400">Plaka</span>
              <span>{ipucu.plaka}</span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-slate-400">Kaptan</span>
              {ipucu.kaptanAdi ? (
                <span>{ipucu.kaptanAdi}</span>
              ) : (
                <span className="font-semibold text-red-400">Atanmadı</span>
              )}
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-slate-400">Doluluk</span>
              <span>{ipucu.dolulukOran !== null ? `%${ipucu.dolulukOran}` : "—"}</span>
            </div>
            {ipucu.riskli && (
              <div className="mt-1.5 border-t border-white/10 pt-1.5 text-amber-300">{ROTAR_UYARI_METNI}</div>
            )}
          </div>,
          document.body
        )}
    </div>
  );
}
