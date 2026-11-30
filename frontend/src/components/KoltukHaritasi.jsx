// Faz 1: Hafta 8'de olusturuldu (statik goruntuleme), Hafta 10'da paylasilan bir
// bilesene cikarildi - hem Operasyon (goruntuleme/kilitleme) hem Gise (bilet
// satisi) ekrani ayni koltuk grid'ini kullaniyor. Hangi koltugun hangi renkte
// gorunecegine `sinifBelirle` (Tailwind sinif dizesi donduren bir fonksiyon)
// ile CAGIRAN SAYFA karar veriyor - bu bilesen sadece yapiyi/boyutu cizer.
// Su an iki cagiran var: SeferOperasyonMerkezi.jsx (Ana Sayfa + /gise) ve
// Seferler.jsx (Tum Seferler tablosundaki mini harita) - ikisi de asagidaki
// yeni Tailwind sozlesmesine gore guncellendi (bkz. o dosyalardaki
// sinifBelirle/koltukSinifi fonksiyonlari).
//
// 22 Eylul 2026 (Ege, rakip bir SaaS'in acik/modern "light theme" tasarimini
// ornek gostererek): custom CSS class'lari (.koltuk, .koltuk-bos vb.)
// TAMAMEN KALDIRILDI, yerine Tailwind utility class'lari geldi - koltuklar
// artik ince gri sinirli estetik kutucuklar. `kompakt` prop'u boyutu
// kucultuyor (Ana Sayfa kullanimi) - standalone /gise ve Seferler.jsx'te
// varsayilan (kompakt=false) daha buyuk kalıyor.
//
// AYNI GUN (Ege: "koltuk numaralarının yanına sıra numaraları da yazılmış o
// çok kötü duruyor"): sira numarasi sutunu TAMAMEN KALDIRILDI - artik sadece
// koltuklar + aralarindaki koridor bosluğu var, ekstra bir metin sutunu yok.
//
// AYNI GUN, 2. tur (Ege ekran goruntusuyle 5 maddelik ince ayar istedi -
// "koltuklar hesap makinesi tus takimi gibi bitisik duruyor, koridor
// hissiyati yok" + "lejant sadece yazi, anlamsiz"): koridor sutunu
// kompakt/standalone'a gore belirgin sekilde genisletildi, lejant
// kutucuklari 2.5px'ten 4px'e buyutuldu ve bu bilesenin kendi dis cercevesi
// (border) kaldirildi - artik SADECE bg-slate-50 zemin farkiyla ayristiriyor,
// cagiran sayfadaki (beyaz, hafif golgeli) kart ile ic ice iki ayri border
// gorunmesin diye ("border fatigue" geri bildirimi).
//
// AYNI GUN, 3. tur (Ege: "koltuklar hala esit araliki ayri kutular gibi
// duruyor - ciftli koltuklar birbirine daha yakin, koridor cok daha belirgin
// olmali, hangisi ciftli hangisi koridor anlasilmiyor"): render mantigi
// TAMAMEN degisti - tek bir CSS Grid yerine (tum sutunlar ayni sabit
// bosluklu tek bir grid oldugu icin ciftli-koltuk hissiyati zayifti) artik
// HER SATIR icin iki ayri flex grubu (sol grup / sag grup) olusturuluyor:
// grup ICI dar bir gap (ciftGapSinifi), gruplar ARASI ise sabit ve genis bir
// gap (koridorGapSinifi, min 40px) - koridorun neresi oldugu artik gozle
// ACIKCA belli. Sutun hizalamasi ("kesinlikle kaymasin") hala korunuyor:
// eksik koltuklu satirlarda ayni boyutta GORUNMEZ (bos) kutucuklar araya
// giriyor, boylece her satirin sol/sag grup genislikleri (sabit koltuk
// boyutu x sabit sayida yuva) TUM satirlarda birebir ayni kaliyor.
// Mikro-animasyonlar (Ege, "koltuklar statik durmasin"): hover'da hafif
// buyume+golge, tiklaninca hafif ice cokme - bkz. koltukDugmesi().
//
// Arka "birlesik sira" (Ege: "otobuslerin en arka sirasi genelde koridorsuz
// tek parca") - su anki backend koltuk ureticisi (koltuk_haritasi_uret,
// app/models/operasyon.py) her satirda SABIT bir sol+sag bolunmesi
// uretiyor, "farkli sekilli" ayri bir arka sira KAVRAMI yok (sadece son
// satir, koltuk sayisi tam bolunmuyorsa, ayni bolunmenin YARIM kalmis hali
// olabiliyor). Bu yuzden burada veriye dayali, genel bir kural uygulandi:
// bir satirin iki bloğundan biri TAMAMEN bos, digeri doluysa (`birlesikMi`)
// - koridor HIC gosterilmiyor, o satirdaki butun koltuklar tek bir dar
// araliği grup olarak yan yana diziliyor. Bu, gercekten "N'li tam birlesik
// arka sira" seklinde modellenmis bir arac gelirse doğru davranir; ama
// bugunku veri modeliyle EN SIK karsilasilacak durum, koltuk sayisi tam
// bolunmediginde kalan birkac koltuklu kismi son satirdir. Gercek bir "N'li
// koridorsuz arka banki" ozelligini garanti bir sekilde modellemek icin
// (sadece SON satir icin farkli bir blok sekli) kucuk bir backend eklentisi
// gerekir - bugun icin istenmedi.
// 22 Eylul 2026 (Ege, erisilebilirlik: "40-50 yas arasi personel icin koltuk
// renkleri daha belirgin olmali"): lejant kutucuklari artik koltuklarin
// KENDI dolgu renkleriyle (solid bg-*-500) BIREBIR ayni doygunlukta -
// eskiden soluk/pastel (bg-*-50 + border-*-300) idi, ekranda neredeyse hic
// gorunmuyordu. `renkSinif` artik dogrudan bir div arka planina uygulaniyor
// (asagida), swatch kendisi border-transparent (Bos haric, o hala ince gri
// cerceveli beyaz kaliyor).
const LEJANT_OGELERI = [
  { renkSinif: "bg-white border border-slate-300 shadow-sm", etiket: "Boş" },
  { renkSinif: "bg-blue-500 shadow-sm border border-transparent", etiket: "Erkek Yolcu" },
  { renkSinif: "bg-pink-500 shadow-sm border border-transparent", etiket: "Kadın Yolcu" },
  { renkSinif: "bg-amber-500 shadow-sm border border-transparent", etiket: "Kilitli (geçici)" },
  { renkSinif: "bg-purple-500 shadow-sm border border-transparent", etiket: "Rezerve" },
];

export default function KoltukHaritasi({
  koltuklar,
  sinifBelirle,
  onKoltukTiklandi,
  detayBelirle,
  kompakt = false,
}) {
  const satirlar = [...new Set(koltuklar.map((k) => k.sira))]
    .sort((a, b) => a - b)
    .map((sira) => ({
      sira,
      sol: koltuklar
        .filter((k) => k.sira === sira && k.blok === "sol")
        .sort((a, b) => a.blok_pozisyon - b.blok_pozisyon),
      sag: koltuklar
        .filter((k) => k.sira === sira && k.blok === "sag")
        .sort((a, b) => a.blok_pozisyon - b.blok_pozisyon),
    }));

  const solSayisi = Math.max(1, ...satirlar.map((s) => s.sol.length));
  const sagSayisi = Math.max(1, ...satirlar.map((s) => s.sag.length));

  // 23 Eylul 2026, 4. tur (Ege: "son yaptigimiz sikistirma/kuculutme
  // denemesi arayuzu bozdu, eski rahat/okunakli boyutlara geri don"):
  // arka arkaya iki tur (once h-7->h-6 kare, sonra h-10 w-9 dikey-uzun
  // "gercek koltuk" siluet denemesi) GERI ALINDI - koltuk boyutu/sekli
  // artik BU OTURUM ONCESINDEKI (c09bc26) orijinal haline, sade
  // `rounded-md` kutulara dondu. SADECE beyaz kartlarin ekranin altina
  // kadar uzamasi (index.css'teki grid stretch + bu dosyanin disindaki
  // flex-1'ler) KORUNDU - Ege bunu acikca istedi.
  // 24 Eylul 2026, 3. tur (Ege: "44 koltuk hala 36'da kesiliyor, dikey
  // yuksekligi biraz daha kisalt"): SADECE kompakt modda, SADECE
  // YUKSEKLIK h-7->h-6 (genislik w-7 AYNI kaldi - kare degil, enine
  // biraz daha genis bir "gercek koltuk" hissi de veriyor). Genislik de
  // kucultulseydi (h-6 w-6 gibi) bu, Ege'nin DAHA ONCE (38539a0'da) acikca
  // "okunmaz kucuklukte" diye reddettigi TAM boyuta geri donerdi - o
  // yuzden bilincli olarak SADECE dikey eksen kisaltildi, satir basina
  // dusen alan azalirken koltuklarin "kare kutu" hissi tekrar etmiyor.
  // 30 Eylul 2026, 2. tur (Ege: "adamlarinki [Oasis] gibi koltuklar
  // hem daha buyuk/guzel gorunsun HEM de sayfada scroll olmasin"): bir
  // onceki turde (h-5 w-6) asiri kucultulmustu - simdi asil kok sebep
  // (SeferOperasyonMerkezi.jsx + index.css .operasyon-merkezi-kompakt,
  // sayfanin GERCEKTEN ihtiyacindan fazla yukseklik almasiydi) 
  // duzeltildigi icin koltuk boyutu bir onceki (daha okunakli) adima
  // GERI donduruldu - artik "no-scroll" garantisi asiri kucultmeye
  // degil, orta panelin kendi ic `flex-1 overflow-y-auto` sarmalayicisina
  // dayaniyor.
  // 1 Ekim 2026 (Ege: "otobus haritasinin oldugu kutuda bos alan kaldi,
  // biraz daha buyutebilirsin"): ILK DENEME hucre YUKSEKLIGINI de buyuttu
  // (h-6->h-7) - 44 koltuklu (11 satir) bir otobuste satir basina
  // kucucuk bir artisin 11 kez birikmesi toplam ~44px fazladan yukseklige
  // donustu, kutu tekrar KENDI icinde scroll gerektirdi (Ege: "alttaki
  // erkek kiz falan yazan kisim sigmamis"). 2. DUZELTME: YUKSEKLIK eski
  // (garanti sigan) h-6'ya GERI ALINDI - SADECE GENISLIK (w-7->w-8)
  // buyudu, bu satir sayisindan bagimsiz saf yatay bir kazanc, dikey
  // tasmaya hic katkisi yok.
  const koltukBoyutSinifi = kompakt ? "h-6 w-8 text-[10px]" : "h-10 w-10 text-sm";
  // Ciftli koltuklar arasi DAR bosluk (ayni gruptalar hissi) vs. sol/sag
  // gruplar arasi GENIS, sabit koridor bosluğu (min 40px - Ege'nin talebi).
  const ciftGapSinifi = kompakt ? "gap-1.5" : "gap-1.5";
  const koridorGapSinifi = kompakt ? "gap-9" : "gap-10";
  // 24 Eylul 2026, 3. tur: satirlar arasi dikey bosluk da kompaktta
  // gap-1.5 -> gap-1 (44 koltugun tamami sigsin diye).
  // 30 Eylul 2026, 3. tur (Ege: "yine sigmadi, koltuklarin alanini
  // buyut" - olcumle dogrulandi: 840px yukseklikte bir pencerede
  // ~41pxlik acik vardi): satirlar arasi bosluk bir tik daha
  // sikilastirildi (gap-1 -> gap-0.5), hucre BOYUTU (h-6 w-7) DOKUNULMADI
  // - Ege bu boyutu onceki turde acikca begenmisti.
  // 1 Ekim 2026, 2. duzeltme: bir onceki turde gap-1'e buyutulmustu,
  // 44 koltukta (11 satir) bu da tasmaya katkida bulunuyordu - eski
  // gap-0.5'e GERI ALINDI (yukaridaki koltukBoyutSinifi yorumuna bkz.).
  const satirGapSinifi = kompakt ? "gap-0.5" : "gap-1.5";

  // 24 Eylul 2026, 2. tur (Ege, "durum izleme panelinde tiklanabilir/secilir
  // gibi durmasin, salt-okunur olsun" istegi): bu bilesen iki farkli baglamda
  // kullaniliyor - Gise'de (SeferOperasyonMerkezi.jsx) tiklanip kilitlenebilir
  // gercek bir satis haritasi, Seferler.jsx'in Sefer Detay'inda ise SADECE
  // durum goruntuleyen salt-okunur bir panel. Ikisini ayirmak icin ayri bir
  // "readOnly" prop'u eklemek yerine, `onKoltukTiklandi` VERILMEMISSE bu
  // koltuk artik tiklanamaz bir <div> olarak render ediliyor (hover/active
  // mikro-animasyonlari da kaldiriliyor) - Seferler.jsx bu prop'u hic
  // gecmiyor.
  // 24 Eylul 2026, 4. tur (Ege, "tooltip sadece isim/fiyat yeterli degil,
  // operatorun yolcuyu hizlica dogrulayabilmesi icin TC ve telefon da
  // gorunsun, coklu satirli gercek bir tooltip kutusu olsun" istegi): native
  // `title` attribute'u (tek satir, stilsiz) yerine `group`/`group-hover` ile
  // acilan ozel bir kutu - sidebar'daki (Layout.jsx) ayni siyah tooltip
  // deseniyle (bg-gray-900, opacity/visibility gecisi) BIREBIR ayni dil.
  // `detayBelirle` artik tek bir string degil, { isim, fiyatMetni, tc,
  // telefon } seklinde yapisal bir obje (veya bos/kilitli koltuklarda null)
  // donduruyor - tc/telefon YOKSA o satir hic render edilmiyor (bkz.
  // Seferler.jsx::koltukDetayi - rezervasyonlarda TC hic toplanmiyor, o
  // yuzden UYDURULMUYOR).
  function koltukDugmesi(koltuk, anahtar) {
    if (!koltuk) {
      // Sutun hizalamasini korumak icin gorunmez ama AYNI boyutta bos yuva.
      return <div key={anahtar} className={koltukBoyutSinifi} />;
    }
    const ortakSinif = `${koltukBoyutSinifi} group relative flex items-center justify-center rounded-md border font-semibold ${sinifBelirle(koltuk)}`;
    const detay = detayBelirle ? detayBelirle(koltuk) : null;
    const tooltip = detay && (
      <div className="pointer-events-none invisible absolute bottom-full left-1/2 z-20 mb-1.5 flex -translate-x-1/2 flex-col gap-1 whitespace-nowrap rounded-md bg-gray-900 px-3 py-2 text-left opacity-0 shadow-lg transition-opacity duration-150 group-hover:visible group-hover:opacity-100">
        <span className="text-xs font-semibold text-white">
          {detay.isim}
          {detay.fiyatMetni ? ` - ${detay.fiyatMetni}` : ""}
        </span>
        {detay.tc && <span className="text-[10px] text-slate-300">TC: {detay.tc}</span>}
        {detay.telefon && <span className="text-[10px] text-slate-300">Tel: {detay.telefon}</span>}
      </div>
    );
    if (!onKoltukTiklandi) {
      return (
        <div key={koltuk.koltuk_no} className={`${ortakSinif} transition-colors duration-200`}>
          {koltuk.koltuk_no}
          {tooltip}
        </div>
      );
    }
    return (
      <button
        key={koltuk.koltuk_no}
        type="button"
        onClick={() => onKoltukTiklandi(koltuk)}
        className={`${ortakSinif} transition-all duration-200 ease-in-out hover:z-10 hover:scale-110 hover:shadow-md active:scale-95`}
      >
        {koltuk.koltuk_no}
        {tooltip}
      </button>
    );
  }

  function satirGoster({ sira, sol, sag }) {
    const birlesikMi = sol.length + sag.length > 0 && (sol.length === 0) !== (sag.length === 0);
    if (birlesikMi) {
      const hepsi = [...sol, ...sag].sort((a, b) => a.blok_pozisyon - b.blok_pozisyon);
      return (
        <div key={sira} className={`flex items-center justify-center ${ciftGapSinifi}`}>
          {hepsi.map((k) => koltukDugmesi(k, `birlesik-${sira}-${k.koltuk_no}`))}
        </div>
      );
    }
    return (
      <div key={sira} className={`flex items-center justify-center ${koridorGapSinifi}`}>
        <div className={`flex items-center ${ciftGapSinifi}`}>
          {Array.from({ length: solSayisi }).map((_, i) => koltukDugmesi(sol[i], `sol-${sira}-${i}`))}
        </div>
        <div className={`flex items-center ${ciftGapSinifi}`}>
          {Array.from({ length: sagSayisi }).map((_, i) => koltukDugmesi(sag[i], `sag-${sira}-${i}`))}
        </div>
      </div>
    );
  }

  // 30 Eylul 2026 (Ege, "Kompakt Operasyon Modu" istegi): disaridaki
  // cerceve/ust rozet/alt lejant boslukları da kompaktta bir tık
  // sıkıştırıldı - sadece koltuk hucrelerini kucultmek tek basina
  // yeterli degildi, cevresindeki chrome de dikeyde yer yiyordu.
  // Standalone /gise (kompakt=false) BILINCLI OLARAK eski degerlerinde
  // kaldi.
  const disCerceveSinifi = kompakt ? "rounded-xl bg-slate-50 p-2" : "rounded-xl bg-slate-50 p-3";
  const onRozetSarmalayiciSinifi = kompakt ? "mb-1.5 flex justify-center" : "mb-2.5 flex justify-center";
  const lejantSarmalayiciSinifi = kompakt
    ? "mt-1.5 flex flex-wrap items-center justify-center gap-2.5 border-t border-slate-200 pt-1.5 text-[11px]"
    : "mt-3 flex flex-wrap items-center justify-center gap-4 border-t border-slate-200 pt-2.5 text-xs";

  return (
    <div className={disCerceveSinifi}>
      <div className={onRozetSarmalayiciSinifi}>
        <span className="rounded-full bg-slate-200 px-3 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
          Ön
        </span>
      </div>

      <div className={`flex flex-col ${satirGapSinifi}`}>{satirlar.map(satirGoster)}</div>

      {/* 24 Eylul 2026, 3. tur (Ege, "lejant dagmik/kaymis duruyor" istegi):
          duz bir flex-wrap satirina alindi (justify-center + items-center,
          tum ogeler ayni gap ile), her ogenin kendi text boyutu parent'taki
          text-xs'e devrediliyor - artik renk kutucugu + metin ayni eksende
          hizali. */}
      <div className={lejantSarmalayiciSinifi}>
        {LEJANT_OGELERI.map(({ renkSinif, etiket }) => (
          <span
            key={etiket}
            className={`flex items-center font-medium text-slate-500 ${kompakt ? "gap-1.5" : "gap-1.5"}`}
          >
            <span className={`rounded-sm ${kompakt ? "h-3.5 w-3.5" : "h-4 w-4"} ${renkSinif}`} />
            {kompakt && etiket === "Kilitli (geçici)" ? "Kilitli" : etiket}
          </span>
        ))}
      </div>
    </div>
  );
}
