import { Fragment, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Bell, BarChart3, Building2, Bus, ChevronDown, ChevronRight, CreditCard, PieChart, TrendingUp, Ticket, Wallet } from "lucide-react";
import { apiFetch } from "../api.js";
import { useAuth } from "../auth/AuthContext.jsx";
import { useVeri } from "../context/VeriContext.jsx";
import TarihGirisi from "../components/TarihGirisi.jsx";

// 16 Eylul 2026 (konsolide frontend fazi, 6. modul): Rapor Katalogu eklendi.
// Mevcut "Sefer Ozeti" raporu (Faz 2, Hafta 13) kendi sekmesinde AYNEN
// korundu - Rapor Katalogu, app/rapor_katalogu.py'nin metadata listesini
// kart-grid olarak gosterip her karta tiklaninca ilgili GERCEK rapor ucunu
// (orn. /raporlar/iadeler) cagiran YENI, ikinci bir sekme. "sefer-ozeti"
// katalog girisine tiklamak, ayri bir kopya cizmek yerine Sefer Ozeti
// sekmesine gecis yapiyor - iki UI'nin ayni veriyi cift gostermesini onluyor.
//
// 17 Eylul 2026: Bu ekran zaten Oasis-tarzi kart-grid + istatistik kart
// desenini kullaniyordu, buyuk bir degisiklik gerekmedi - sadece katalog
// sonuc tablosundaki Durum sutunu (Aktif/Iptal) duz metin yerine rozet oldu.
//
// 21 Eylul 2026 (Ege, Ana Sayfa'ya gomulu Sefer Operasyon Merkezi'ni
// begendikten SONRA fikrini degistirdi - Oasis'in kendi "Raporlar > Genel
// Bakis" ekran goruntusunu paylasarak): "vazgectim ana sayfaya raporlari
// koyma, grafikleri de. Raporlar adi sol tarafta yeni bir ikon olsun orada
// da bu tarz grafikler olsun". Dashboard.jsx'teki TUM KPI/analiz bolumu
// (KpiKartlari, SatisTrendi, DolulukIsiHaritasi, PerformansSiralamasi,
// KritikAksiyonlar, EntegrasyonDurumu + DikeyBarGrafik/PeriyotSecici
// yardimcilari) BURAYA, yeni bir "Genel Bakis" sekmesine (varsayilan/ilk
// sekme - Oasis'te de Genel Bakis ilk/secili sekme) tasindi - kod
// birebir ayni, sadece dosya degisti. Ana Sayfa artik SADECE Sefer
// Operasyon Merkezi'ni gosteriyor (bkz. Dashboard.jsx'in kendi notu).
//
// 30 Eylul 2026, 1. tur (Ege, "Enterprise SaaS standardi" istegi, KESIN
// OLARAK): ic ice scroll (`.dashboard-kompakt` -> `.raporlar-finansal-ozet`,
// bkz. index.css) duzeltildi, sekmeler "Finansal Ozet"/"Sefer Karlilik
// Analizi" olarak yeniden adlandirildi, "Rapor Katalogu" 3. sekmesi
// silindi, Sefer Karlilik Analizi tablosu beyaz karta + renkli Doluluk
// rozetine alindi, Finansal Ozet'e (o turda hala eski /dashboard/kpi
// tabanli KpiKartlari() ile birlikte) Odeme Kirilimi/Satis Kanali/Resmi
// Bildirim Durumu eklendi (commit 24117ed).
//
// 30 Eylul 2026, 2. tur (Ege, "Is Zekasi (BI) panosu" istegi, KESIN OLARAK
// ve harfiyen - tam mimari plan verdi): bu sayfa artik projenin TEK
// Raporlar sayfasi - ayri `/raporlar/genel-bakis` (RaporlarGenelBakis.jsx,
// sidebar maddesi, App.jsx route'u) TAMAMEN SILINDI, o sayfanin 4 modulu
// (tarih filtresi + gercek KPI/kirilim hesaplamalari) BURAYA, "Finansal
// Ozet" sekmesine tasindi. Eski `/dashboard/kpi` tabanli KpiKartlari()
// (Bu Ay/Ortalama Doluluk/Aktif Rezervasyon/Bekleyen Iptal Takip kartlari),
// KritikAksiyonlar() ve EntegrasyonDurumu() bilesenleri (+ ONEM_SINIFI/
// ONEM_ETIKETI/ENTEGRASYON_DURUM_ETIKETLERI sabitleri) KODDAN TAMAMEN
// SILINDI - Ege'nin verdigi kesin 5 bolumluk sayfa siralamasinda (Tarih
// Filtresi -> Tepe KPI -> Finansal Kirilimlar -> Grafikler -> Performans
// Tablosu) yer almiyorlardi, "Resmi Bildirim Durumu" karti da (bir onceki
// turda eklenmisti) ayni sebeple kaldirildi - bu bir yorum karari, Ege'ye
// raporlandi (istersen geri eklenir).
// Satis Trendi + Hat Bazinda Doluluk grafikleri (DikeyBarGrafik) dataviz
// prensiplerine gore yeniden tasarlandi: <=24px kalinlik, 4px yuvarlatilmis
// tepe, duz taban çizgisi, hover/focus'ta gercek deger gosteren pozisyonlu
// tooltip (eskiden sadece native `title` attribute'u vardi).

function paraFormatla(deger) {
  return Number(deger || 0).toLocaleString("tr-TR", { minimumFractionDigits: 2 }) + " TL";
}

function gunTarihiKisaFormatla(isoTarih) {
  return new Date(isoTarih + "T00:00:00").toLocaleDateString("tr-TR", {
    day: "2-digit",
    month: "2-digit",
  });
}

function ayiKisaFormatla(isoTarih) {
  return new Date(isoTarih + "T00:00:00").toLocaleDateString("tr-TR", {
    month: "short",
    year: "2-digit",
  });
}

function yuzdeFormatla(deger) {
  return `%${Number(deger || 0).toLocaleString("tr-TR", { maximumFractionDigits: 1 })}`;
}

// Doluluk % -> renkli Tailwind rozet sinifi (2 Ekim 2026, Ege'nin Gemini'de
// hazirlattigi "BI panosu" Master Prompt'u: "%75 ve uzeri icin Yesil,
// %40-%74 arasi icin Sari/Turuncu, %40 alti icin Kirmizi" - esik 30
// Eylul'deki %80'den %75'e indirildi, rozet renk siniflari zaten
// aynisiydi) - Sefer Karlilik Analizi tablosunda kullanilir.
function dolulukRozetSinifi(oran) {
  if (oran >= 75) return "bg-emerald-100 text-emerald-700";
  if (oran >= 40) return "bg-amber-100 text-amber-700";
  return "bg-rose-100 text-rose-700";
}

// 2 Ekim 2026 (Ege, "Hat Karlilik Analizi" Master Prompt'u, 2. madde -
// "KESINLIKLE" Tailwind Badge yapisina cevir istegi): Doluluk yuzdesini
// gosteren ortak rozet bireseni - hem yeni "Hat Karlilik Analizi" ana
// tablosundaki Ortalama Doluluk sutununda, hem genisleyen alt tablodaki
// bireysel sefer Doluluk sutununda kullaniliyor (eskiden sadece sefer
// satirinda inline yazilmisti, istenen tam sinif dizisiyle - px-2 py-1
// rounded-full text-xs font-medium - burada tek yerden uygulaniyor).
function DolulukRozeti({ oran }) {
  if (oran == null) return <span className="text-slate-400">—</span>;
  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-1 text-xs font-medium ${dolulukRozetSinifi(oran)}`}
    >
      %{oran}
    </span>
  );
}

// --- Finansal Ozet'in global tarih filtresi (eskiden ayri /raporlar/genel-
// bakis sayfasindaydi, 2. tur revizyonda buraya tasindi - bkz. dosya basi
// notu) ---

const TARIH_SECENEKLERI = [
  { deger: "bugun", etiket: "Bugün" },
  { deger: "dun", etiket: "Dün" },
  { deger: "bu_hafta", etiket: "Bu Hafta" },
  { deger: "bu_ay", etiket: "Bu Ay" },
  { deger: "tum_zamanlar", etiket: "Tüm Zamanlar" },
];

function gunBaslangici(tarih) {
  const kopya = new Date(tarih);
  kopya.setHours(0, 0, 0, 0);
  return kopya;
}

function gunSonu(tarih) {
  const kopya = new Date(tarih);
  kopya.setHours(23, 59, 59, 999);
  return kopya;
}

// Pazartesi baslangicli hafta (TR takvim geleneği).
function haftaBaslangici(tarih) {
  const kopya = gunBaslangici(tarih);
  const gun = kopya.getDay(); // 0=Pazar, 1=Pazartesi, ...
  const pazartesiyeFark = gun === 0 ? 6 : gun - 1;
  kopya.setDate(kopya.getDate() - pazartesiyeFark);
  return kopya;
}

function ayBaslangici(tarih) {
  const kopya = gunBaslangici(tarih);
  kopya.setDate(1);
  return kopya;
}

function tarihAraligiHesapla(seciliTarih) {
  const simdi = new Date();
  switch (seciliTarih) {
    case "bugun":
      return { baslangic: gunBaslangici(simdi), bitis: gunSonu(simdi) };
    case "dun": {
      const dun = new Date(simdi);
      dun.setDate(dun.getDate() - 1);
      return { baslangic: gunBaslangici(dun), bitis: gunSonu(dun) };
    }
    case "bu_hafta":
      return { baslangic: haftaBaslangici(simdi), bitis: gunSonu(simdi) };
    case "bu_ay":
      return { baslangic: ayBaslangici(simdi), bitis: gunSonu(simdi) };
    case "tum_zamanlar":
    default:
      return { baslangic: null, bitis: null };
  }
}

function donemIcindeMi(isoTarih, aralik) {
  if (!aralik.baslangic) return true;
  const zaman = new Date(isoTarih).getTime();
  return zaman >= aralik.baslangic.getTime() && zaman <= aralik.bitis.getTime();
}

// Tepe KPI karti - hepsi ayni beyaz kart kalibi.
function KpiKarti({ Ikon, renkSinifi, etiket, deger, altBilgi }) {
  return (
    <div className="rounded-xl border border-gray-100 bg-white p-5 shadow-sm">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">{etiket}</span>
        <span className={`flex h-8 w-8 items-center justify-center rounded-lg ${renkSinifi}`}>
          <Ikon size={16} strokeWidth={2.2} />
        </span>
      </div>
      <div className="mt-3 text-2xl font-bold text-slate-900">{deger}</div>
      {altBilgi && <div className="mt-1 text-xs text-slate-400">{altBilgi}</div>}
    </div>
  );
}

// Finansal Kirilimlar kartlarindaki tek satirlik yatay ilerleme cubugu.
function KirilimCubugu({ etiket, tutar, yuzde, renkSinifi }) {
  return (
    <div>
      <div className="flex items-baseline justify-between text-sm">
        <span className="font-medium text-slate-700">{etiket}</span>
        <span className="text-slate-500">
          {paraFormatla(tutar)} <span className="text-slate-400">({yuzdeFormatla(yuzde)})</span>
        </span>
      </div>
      <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
        <div className={`h-full rounded-full ${renkSinifi}`} style={{ width: `${Math.min(100, yuzde)}%` }} />
      </div>
    </div>
  );
}

// 30 Eylul 2026, 3. tur (Ege, "3 ince Cila" istegi - Resmi Bildirim Durumu
// kartinin geri donusu): U-ETDS icin GERCEK backend kaynagi var (GET
// /uetds/bildirimler?durum=hata, app/models/uetds_bildirim.py - her otomatik
// sefer/personel/bilet bildirim denemesinin kalici kaydi). E-Bilet icin de
// GERCEK bir kaynak var (GET /efatura/faturalar?durum=hata,
// app/models/fatura.py) - AMA entegrator (Foriba/NES/Uyumsoft) henuz
// secilmedigi icin (app/efatura_client.py bilinctli STUB, bkz. proje
// hafizasi) bu sayi BUGUN itibariyla hep >0 cikacak, bu beklenen/bilinen bir
// durum, hata degil (bkz. proje hafizasi).
// ONEMLI: HER IKI UC de backend'de rol_gerekli("sahip") ILE KISITLI (Raporlar
// sayfasinin sidebar'i sahip+operasyon+muhasebe'ye acik, daha genis) - bu
// yuzden bu kart SADECE sahip rolu icin veri cekiyor, digerlerinde sessizce
// "yalnizca Sahip" notu gosteriyor (403'e dusmeden).
function ResmiBildirimSatiri({ etiket, sayi, altBilgi }) {
  const uyariVar = sayi > 0;
  return (
    <div
      className={`flex items-center justify-between rounded-lg px-3 py-2.5 ${
        uyariVar ? "bg-rose-50" : "bg-slate-50"
      }`}
    >
      <div>
        <div className="text-xs font-medium text-slate-600">{etiket}</div>
        {altBilgi && <div className="mt-0.5 text-[11px] text-slate-400">{altBilgi}</div>}
      </div>
      <span className={`text-lg font-bold ${uyariVar ? "text-rose-600" : "text-slate-400"}`}>{sayi}</span>
    </div>
  );
}

function ResmiBildirimDurumuKarti({ aralik }) {
  const { user } = useAuth();
  const sahipMi = user?.rol === "sahip";
  const [uetdsHata, setUetdsHata] = useState(0);
  const [ebiletHata, setEbiletHata] = useState(0);
  const [yukleniyor, setYukleniyor] = useState(sahipMi);
  const [hata, setHata] = useState("");

  useEffect(() => {
    if (!sahipMi) return;
    setYukleniyor(true);
    setHata("");
    // 2 Ekim 2026 (Ege, "BI panosu" Master Prompt'u, 3. madde - KESIN bug
    // fix): bu kart eskiden sayfanin ustundeki Bugun/Dun/Bu Hafta/Bu Ay
    // tarih filtresinden BAGIMSIZ, hep TUM ZAMANLARIN hata sayisini
    // gosteriyordu. Artik GenelBakisSekmesi'nin ayni `aralik` state'i
    // (useMemo(tarihAraligiHesapla)) buraya prop olarak geliyor ve
    // baslangic/bitis olarak uclara geciliyor - uetds.py::bildirimleri_listele
    // ve efatura.py::faturalari_listele'ye eklenen AYNI opsiyonel
    // baslangic/bitis destegi (raporlar.py'deki mevcut desenle ayni).
    const parametreler = new URLSearchParams({ durum: "hata" });
    if (aralik?.baslangic) parametreler.set("baslangic", aralik.baslangic.toISOString());
    if (aralik?.bitis) parametreler.set("bitis", aralik.bitis.toISOString());
    const sorguDizesi = parametreler.toString();
    Promise.all([
      apiFetch(`/uetds/bildirimler?${sorguDizesi}`),
      apiFetch(`/efatura/faturalar?${sorguDizesi}`),
    ]).then(async ([uetdsYaniti, efaturaYaniti]) => {
      if (uetdsYaniti.ok) {
        setUetdsHata((await uetdsYaniti.json()).length);
      } else {
        setHata("Resmi bildirim durumu yuklenemedi.");
      }
      if (efaturaYaniti.ok) {
        setEbiletHata((await efaturaYaniti.json()).length);
      } else {
        setHata("Resmi bildirim durumu yuklenemedi.");
      }
      setYukleniyor(false);
    });
  }, [sahipMi, aralik]);

  return (
    <div className="rounded-xl border border-gray-100 bg-white p-5 shadow-sm">
      <div className="flex items-center gap-2">
        <Bell size={15} strokeWidth={2.2} className="text-slate-400" />
        <h2 className="text-sm font-semibold text-slate-700">Resmi Bildirim Durumu</h2>
      </div>
      {!sahipMi ? (
        <p className="mt-4 text-xs text-slate-400">Bu bilgiye yalnızca Sahip rolü erişebilir.</p>
      ) : yukleniyor ? (
        <p className="mt-4 text-xs text-slate-400">Yükleniyor…</p>
      ) : hata ? (
        <p className="hata-mesaji mt-4">{hata}</p>
      ) : (
        <div className="mt-4 flex flex-col gap-2.5">
          <ResmiBildirimSatiri etiket="U-ETDS" sayi={uetdsHata} />
          <ResmiBildirimSatiri etiket="E-Bilet" sayi={ebiletHata} />
        </div>
      )}
    </div>
  );
}

// Genel amaçlı dikey bar grafik - tek seri/tek renk, magnitude gösterimi
// için (dataviz ilkeleri: <=24px kalinlik, 4px yuvarlatilmis tepe/duz taban,
// hover/focus'ta pozisyonlu tooltip - native `title` degil). Satış Trendi
// ve Hat Bazında Doluluk arasında paylaşılıyor. Tek seri oldugu icin ayrica
// bir legend gerekmiyor (baslik zaten neyin cizildigini soyluyor).
function DikeyBarGrafik({ veriler, degerAl, etiketAl, renk, birim = "" }) {
  const enYuksek = Math.max(1, ...veriler.map(degerAl));
  return (
    <div className="flex h-40 items-end gap-3 border-b border-slate-100 pt-4">
      {veriler.map((v, i) => {
        const deger = degerAl(v);
        const yukseklikYuzde = Math.max(3, (deger / enYuksek) * 100);
        return (
          <div key={i} className="group relative flex flex-1 flex-col items-center gap-2">
            <div className="relative flex h-32 w-full items-end justify-center">
              <div
                tabIndex={0}
                className="w-full max-w-[22px] rounded-t-[4px] outline-none transition-opacity duration-150 group-hover:opacity-80 group-focus-visible:opacity-80"
                style={{ height: `${yukseklikYuzde}%`, backgroundColor: renk }}
              />
              <div className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-2 -translate-x-1/2 whitespace-nowrap rounded-md bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-white opacity-0 shadow-lg transition-opacity duration-150 group-hover:opacity-100 group-focus-within:opacity-100">
                {deger.toLocaleString("tr-TR")}
                {birim}
              </div>
            </div>
            <span className="max-w-full truncate text-[11px] text-slate-500">{etiketAl(v)}</span>
          </div>
        );
      })}
    </div>
  );
}

function PeriyotSecici({ deger, degistir }) {
  return (
    <div className="periyot-secici">
      <button type="button" className={deger === "aylik" ? "aktif" : ""} onClick={() => degistir("aylik")}>
        Aylık
      </button>
      <button type="button" className={deger === "gunluk" ? "aktif" : ""} onClick={() => degistir("gunluk")}>
        Günlük
      </button>
    </div>
  );
}

function GenelBakisSekmesi() {
  const { seferler, araclar, biletler, kasaIslemleri, kargolar, raporVerileriYukleniyor, raporVerileriniYukle } =
    useVeri();
  const [seciliTarih, setSeciliTarih] = useState("bugun");

  useEffect(() => {
    raporVerileriniYukle();
  }, [raporVerileriniYukle]);

  const aralik = useMemo(() => tarihAraligiHesapla(seciliTarih), [seciliTarih]);

  // Ciro: kasaIslemleri (GelirGider) - tur="gelir", donemin ICINDE olan
  // `tarih` alanina gore (dis kanal/obilet-turna satislarini da kapsar).
  const donemGelirleri = useMemo(
    () => kasaIslemleri.filter((k) => k.tur === "gelir" && donemIcindeMi(k.tarih, aralik)),
    [kasaIslemleri, aralik]
  );
  const toplamCiro = useMemo(
    () => donemGelirleri.reduce((toplam, k) => toplam + Number(k.tutar), 0),
    [donemGelirleri]
  );

  // Islem Hacmi: donemde OLUSTURULMUS biletler + kargolar.
  const donemBiletleri = useMemo(
    () => biletler.filter((b) => donemIcindeMi(b.olusturulma_tarihi, aralik)),
    [biletler, aralik]
  );
  const donemKargolari = useMemo(
    () => kargolar.filter((k) => donemIcindeMi(k.olusturulma_tarihi, aralik)),
    [kargolar, aralik]
  );
  const islemHacmi = donemBiletleri.length + donemKargolari.length;

  // Ortalama Doluluk: donemde KALKAN seferlerin toplam kapasitesi / o
  // seferlere kesilmis AKTIF bilet sayisi (agirlikli/toplu oran).
  const donemSeferleri = useMemo(
    () => seferler.filter((s) => donemIcindeMi(s.kalkis_zamani, aralik)),
    [seferler, aralik]
  );
  const ortalamaDoluluk = useMemo(() => {
    if (donemSeferleri.length === 0) return 0;
    const aracMapById = new Map(araclar.map((a) => [a.id, a]));
    const donemSeferIdSeti = new Set(donemSeferleri.map((s) => s.id));
    const toplamKapasite = donemSeferleri.reduce((toplam, s) => {
      const arac = s.arac_id ? aracMapById.get(s.arac_id) : null;
      return toplam + (arac?.koltuk_sayisi || 0);
    }, 0);
    if (toplamKapasite === 0) return 0;
    const toplamSatilan = biletler.filter(
      (b) => b.durum === "aktif" && donemSeferIdSeti.has(b.sefer_id)
    ).length;
    return Math.round((toplamSatilan / toplamKapasite) * 1000) / 10;
  }, [donemSeferleri, araclar, biletler]);

  // Iptal Orani: donemde OLUSTURULMUS biletler arasinda durum="iptal" olanlarin orani.
  const iptalOrani = useMemo(() => {
    if (donemBiletleri.length === 0) return 0;
    const iptalSayisi = donemBiletleri.filter((b) => b.durum === "iptal").length;
    return Math.round((iptalSayisi / donemBiletleri.length) * 1000) / 10;
  }, [donemBiletleri]);

  // Odeme Kirilimi: SADECE biletler'de var (kasaIslemleri'nde bu alan yok).
  const odemeKirilimi = useMemo(() => {
    const aktifBiletler = donemBiletleri.filter((b) => b.durum === "aktif");
    const nakit = aktifBiletler
      .filter((b) => b.odeme_yontemi === "nakit")
      .reduce((t, b) => t + Number(b.fiyat), 0);
    const pos = aktifBiletler
      .filter((b) => b.odeme_yontemi === "pos")
      .reduce((t, b) => t + Number(b.fiyat), 0);
    const toplam = nakit + pos;
    return {
      nakit,
      pos,
      nakitYuzde: toplam > 0 ? (nakit / toplam) * 100 : 0,
      posYuzde: toplam > 0 ? (pos / toplam) * 100 : 0,
    };
  }, [donemBiletleri]);

  // Satis Kanali: kasaIslemleri.kaynak uzerinden (Bilet.kanal DEGIL - dis
  // kanal satislarinin Bilet satiri yok, bkz. dosya basindaki not).
  const satisKanali = useMemo(() => {
    const gise = donemGelirleri
      .filter((k) => k.kaynak === "gise" || k.kaynak === "kargo")
      .reduce((t, k) => t + Number(k.tutar), 0);
    const web = donemGelirleri
      .filter((k) => k.kaynak === "obilet" || k.kaynak === "turna")
      .reduce((t, k) => t + Number(k.tutar), 0);
    const toplam = gise + web;
    return {
      gise,
      web,
      giseYuzde: toplam > 0 ? (gise / toplam) * 100 : 0,
      webYuzde: toplam > 0 ? (web / toplam) * 100 : 0,
    };
  }, [donemGelirleri]);

  return (
    <div className="raporlar-finansal-ozet flex flex-col gap-4">
      {/* 1. BÖLÜM: Tarih Filtresi */}
      <div className="rounded-xl border border-gray-100 bg-white p-5 shadow-sm">
        <div className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white p-1">
          {TARIH_SECENEKLERI.map((secenek) => (
            <button
              key={secenek.deger}
              type="button"
              onClick={() => setSeciliTarih(secenek.deger)}
              className={`rounded-md px-3.5 py-1.5 text-sm font-medium transition-colors ${
                seciliTarih === secenek.deger
                  ? "bg-indigo-600 text-white shadow-sm"
                  : "text-slate-500 hover:bg-slate-50 hover:text-slate-700"
              }`}
            >
              {secenek.etiket}
            </button>
          ))}
        </div>
      </div>

      {raporVerileriYukleniyor ? (
        <p className="bilgi-notu">Rapor verileri yükleniyor…</p>
      ) : (
        <>
          {/* 2. BÖLÜM: Tepe KPI Kartlari */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <KpiKarti
              Ikon={TrendingUp}
              renkSinifi="bg-emerald-50 text-emerald-600"
              etiket="Toplam Ciro"
              deger={paraFormatla(toplamCiro)}
              altBilgi={`${donemGelirleri.length} gelir kaydı`}
            />
            <KpiKarti
              Ikon={BarChart3}
              renkSinifi="bg-indigo-50 text-indigo-600"
              etiket="İşlem Hacmi"
              deger={islemHacmi.toLocaleString("tr-TR")}
              altBilgi={`${donemBiletleri.length} bilet, ${donemKargolari.length} kargo`}
            />
            <KpiKarti
              Ikon={PieChart}
              renkSinifi="bg-amber-50 text-amber-600"
              etiket="Ortalama Doluluk"
              deger={yuzdeFormatla(ortalamaDoluluk)}
              altBilgi={`${donemSeferleri.length} sefer`}
            />
            <KpiKarti
              Ikon={Ticket}
              renkSinifi="bg-rose-50 text-rose-600"
              etiket="İptal Oranı"
              deger={yuzdeFormatla(iptalOrani)}
              altBilgi={`${donemBiletleri.filter((b) => b.durum === "iptal").length} iptal/iade`}
            />
          </div>

          {/* 3. BÖLÜM: Finansal Kırılımlar */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <div className="rounded-xl border border-gray-100 bg-white p-5 shadow-sm">
              <div className="flex items-center gap-2">
                <CreditCard size={15} strokeWidth={2.2} className="text-slate-400" />
                <h2 className="text-sm font-semibold text-slate-700">Ödeme Kırılımı</h2>
              </div>
              <div className="mt-4 flex flex-col gap-4">
                <KirilimCubugu
                  etiket="Nakit"
                  tutar={odemeKirilimi.nakit}
                  yuzde={odemeKirilimi.nakitYuzde}
                  renkSinifi="bg-emerald-500"
                />
                <KirilimCubugu
                  etiket="Kredi Kartı (POS)"
                  tutar={odemeKirilimi.pos}
                  yuzde={odemeKirilimi.posYuzde}
                  renkSinifi="bg-indigo-500"
                />
              </div>
            </div>
            <div className="rounded-xl border border-gray-100 bg-white p-5 shadow-sm">
              <div className="flex items-center gap-2">
                <PieChart size={15} strokeWidth={2.2} className="text-slate-400" />
                <h2 className="text-sm font-semibold text-slate-700">Satış Kanalı</h2>
              </div>
              <div className="mt-4 flex flex-col gap-4">
                <KirilimCubugu
                  etiket="Gişe / Şube"
                  tutar={satisKanali.gise}
                  yuzde={satisKanali.giseYuzde}
                  renkSinifi="bg-amber-500"
                />
                <KirilimCubugu
                  etiket="Web (Dış Kanal)"
                  tutar={satisKanali.web}
                  yuzde={satisKanali.webYuzde}
                  renkSinifi="bg-sky-500"
                />
              </div>
            </div>
            <ResmiBildirimDurumuKarti aralik={aralik} />
          </div>

          {/* 4. BÖLÜM: Grafikler */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <SatisTrendi />
            <DolulukIsiHaritasi />
          </div>

          {/* 5. BÖLÜM: Performans Tablosu (tam genişlik) */}
          <PerformansSiralamasi />
        </>
      )}
    </div>
  );
}

function SatisTrendi() {
  const [periyot, setPeriyot] = useState("aylik");
  const [veri, setVeri] = useState([]);
  const [yukleniyor, setYukleniyor] = useState(true);
  const [hata, setHata] = useState("");

  useEffect(() => {
    setYukleniyor(true);
    setHata("");
    apiFetch(`/dashboard/satis-trendi?periyot=${periyot}`).then(async (yanit) => {
      if (yanit.ok) {
        setVeri(await yanit.json());
      } else {
        const detay = await yanit.json().catch(() => null);
        setHata(detay?.detail || "Satis trendi yuklenemedi.");
      }
      setYukleniyor(false);
    });
  }, [periyot]);

  const gunlukOzet =
    periyot === "gunluk" && veri.length > 0
      ? veri.reduce(
          (ozet, g) => ({
            toplamBilet: ozet.toplamBilet + g.bilet_sayisi,
            toplamGelir: ozet.toplamGelir + Number(g.gelir),
            enYuksekGun: Number(g.gelir) > ozet.enYuksekGelir ? g.tarih : ozet.enYuksekGun,
            enYuksekGelir: Math.max(ozet.enYuksekGelir, Number(g.gelir)),
          }),
          { toplamBilet: 0, toplamGelir: 0, enYuksekGun: null, enYuksekGelir: -1 }
        )
      : null;

  return (
    <div className="rounded-xl border border-gray-100 bg-white p-5 shadow-sm">
      <div className="panel-baslik-satiri">
        <h2 className="text-sm font-semibold text-slate-700">Satış Trendi</h2>
        <PeriyotSecici deger={periyot} degistir={setPeriyot} />
      </div>
      {hata && <p className="hata-mesaji">{hata}</p>}
      {yukleniyor && <p>Yukleniyor...</p>}
      {!yukleniyor && veri.length === 0 && (
        <p className="bilgi-notu">Bu donemde satis yok.</p>
      )}
      {!yukleniyor && veri.length > 0 && (
        <>
          {gunlukOzet && (
            <div className="gunluk-ozet-satiri">
              <span>
                <strong>{gunlukOzet.toplamBilet}</strong> bilet
              </span>
              <span>
                <strong>{paraFormatla(gunlukOzet.toplamGelir)}</strong> toplam
              </span>
              {gunlukOzet.enYuksekGun && (
                <span>
                  En yüksek gün: <strong>{gunTarihiKisaFormatla(gunlukOzet.enYuksekGun)}</strong>
                </span>
              )}
            </div>
          )}
          <DikeyBarGrafik
            veriler={veri}
            degerAl={(g) => Number(g.gelir)}
            etiketAl={(g) => (periyot === "aylik" ? ayiKisaFormatla(g.tarih) : gunTarihiKisaFormatla(g.tarih))}
            renk="#1f4e78"
            birim=" TL"
          />
        </>
      )}
    </div>
  );
}

function DolulukIsiHaritasi() {
  const [satirlar, setSatirlar] = useState([]);
  const [yukleniyor, setYukleniyor] = useState(true);
  const [hata, setHata] = useState("");

  useEffect(() => {
    apiFetch("/dashboard/doluluk-isi-haritasi").then(async (yanit) => {
      if (yanit.ok) {
        setSatirlar(await yanit.json());
      } else {
        const detay = await yanit.json().catch(() => null);
        setHata(detay?.detail || "Doluluk isi haritasi yuklenemedi.");
      }
      setYukleniyor(false);
    });
  }, []);

  return (
    <div className="rounded-xl border border-gray-100 bg-white p-5 shadow-sm">
      <h2 className="text-sm font-semibold text-slate-700">Hat Bazında Doluluk (son 30 gün)</h2>
      {hata && <p className="hata-mesaji">{hata}</p>}
      {yukleniyor && <p>Yukleniyor...</p>}
      {!yukleniyor && satirlar.length === 0 && (
        <p className="bilgi-notu">Bu donemde tamamlanmis sefer yok.</p>
      )}
      {!yukleniyor && satirlar.length > 0 && (
        <DikeyBarGrafik
          veriler={satirlar}
          degerAl={(s) => s.ortalama_doluluk_orani}
          etiketAl={(s) => s.hat_adi}
          renk="#2f855a"
          birim="%"
        />
      )}
    </div>
  );
}

function PerformansSiralamasi() {
  const [satirlar, setSatirlar] = useState([]);
  const [yukleniyor, setYukleniyor] = useState(true);
  const [hata, setHata] = useState("");

  useEffect(() => {
    apiFetch("/dashboard/performans-siralamasi").then(async (yanit) => {
      if (yanit.ok) {
        setSatirlar(await yanit.json());
      } else {
        const detay = await yanit.json().catch(() => null);
        setHata(detay?.detail || "Performans siralamasi yuklenemedi.");
      }
      setYukleniyor(false);
    });
  }, []);

  return (
    <div className="rounded-xl border border-gray-100 bg-white p-5 shadow-sm">
      <h2 className="text-sm font-semibold text-slate-700">Gişe/Kullanıcı Performansı (son 30 gün)</h2>
      {hata && <p className="hata-mesaji">{hata}</p>}
      {yukleniyor && <p>Yukleniyor...</p>}
      {!yukleniyor && satirlar.length === 0 && (
        <p className="bilgi-notu">Bu donemde satis kaydi yok.</p>
      )}
      {!yukleniyor && satirlar.length > 0 && (
        <div className="tablo-sarici mt-3">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-100 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">
                <th className="py-2 pr-3">Kullanıcı</th>
                <th className="py-2 pr-3 text-right">Satılan Bilet</th>
                <th className="py-2 text-right">Toplam Gelir</th>
              </tr>
            </thead>
            <tbody>
              {satirlar.map((s) => (
                <tr key={s.kullanici_id} className="border-b border-slate-50 last:border-0 hover:bg-gray-50">
                  <td className="py-2.5 pr-3 text-slate-700">{s.ad_soyad}</td>
                  <td className="py-2.5 pr-3 text-right text-slate-700">{s.satilan_bilet_sayisi}</td>
                  <td className="py-2.5 text-right font-medium text-slate-900">
                    {paraFormatla(s.toplam_gelir)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function tarihiFormatla(iso) {
  const tarih = new Date(iso);
  return tarih.toLocaleString("tr-TR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

// 4 Ekim 2026 (Ege, "Raporlar'da karisiklik var, kategorilere ayir" istegi):
// bu sabit, Layout.jsx MENU_GRUPLARI'ndaki Raporlar altOgeler'inin "?view="
// degerleriyle BIREBIR ayni olmak zorunda - Yonetim.jsx'teki GORUNUMLER
// deseniyle AYNI yaklasim (gecersiz/eksik bir view varsa ilk degere -
// Finansal Ozet'e - dusuluyor, ornegin Bildirimler panelindeki "Tumunu Gor"
// linki hic "?view=" tasimiyor).
const GORUNUMLER = ["genel-bakis", "sefer-karlilik", "sube-bazinda"];

export default function Raporlar() {
  const [parametreler] = useSearchParams();
  const istenenGorunum = parametreler.get("view");
  const gorunum = GORUNUMLER.includes(istenenGorunum) ? istenenGorunum : "genel-bakis";

  // 4 Ekim 2026 (Ege istegi, yukaridaki not): eskiden buradaki ic
  // sekme-cubugu (Finansal Ozet/Sefer Karlilik Analizi) artik YOK -
  // kategoriler sidebar'a (Layout.jsx > Raporlar > altOgeler) tasindi,
  // Yonetim.jsx'teki her alt-sayfanin kendi sidebar linkiyle gezilmesiyle
  // AYNI desen. Sayfa basligi da secili kategoriye gore degisiyor.
  const BASLIKLAR = {
    "genel-bakis": "Finansal Özet",
    "sefer-karlilik": "Sefer Karlılık Analizi",
    "sube-bazinda": "Şube Bazında",
  };

  return (
    <div className="h-full overflow-y-auto">
      <h1>{BASLIKLAR[gorunum]}</h1>

      {gorunum === "genel-bakis" && <GenelBakisSekmesi />}
      {gorunum === "sefer-karlilik" && <SeferOzetiSekmesi />}
      {gorunum === "sube-bazinda" && <SubeBazindaSekmesi />}
    </div>
  );
}

function SeferOzetiSekmesi() {
  const [hatlar, setHatlar] = useState([]);
  const [ozetler, setOzetler] = useState([]);
  const [yukleniyor, setYukleniyor] = useState(true);
  const [hata, setHata] = useState("");

  // Hafta 13: opsiyonel tarih araligi filtresi (bos birakilirsa tum seferler gelir)
  const [baslangic, setBaslangic] = useState("");
  const [bitis, setBitis] = useState("");

  // 2 Ekim 2026 (Ege, Gemini'de hazirlattigi "BI panosu" Master Prompt'u,
  // 2. madde): hic bilet satilmamis (%0 doluluk) seferler tabloda kalabalik
  // yaratiyordu - bu anahtar acildiginda satilan_koltuk_sayisi === 0 olan
  // satirlar listeden (ve asagidaki ozet kartlarindan) dinamik olarak
  // cikiyor. Backend'e gitmiyor, client-side filtre (sunucudan gelen
  // `ozetler` degismiyor, sadece goruntulenen alt kume degisiyor).
  const [bosSeferleriGizle, setBosSeferleriGizle] = useState(false);

  function hatAdi(hatId) {
    return hatlar.find((h) => h.id === hatId)?.ad || `Hat #${hatId}`;
  }

  async function raporuYukle() {
    setYukleniyor(true);
    setHata("");

    const parametreler = new URLSearchParams();
    if (baslangic) parametreler.set("baslangic", new Date(baslangic).toISOString());
    if (bitis) parametreler.set("bitis", new Date(bitis).toISOString());
    const sorguDizesi = parametreler.toString();

    const [hatYaniti, ozetYaniti] = await Promise.all([
      apiFetch("/hatlar"),
      apiFetch(`/raporlar/sefer-ozeti${sorguDizesi ? `?${sorguDizesi}` : ""}`),
    ]);

    if (hatYaniti.ok) setHatlar(await hatYaniti.json());

    if (ozetYaniti.ok) {
      setOzetler(await ozetYaniti.json());
    } else {
      const detay = await ozetYaniti.json().catch(() => null);
      setHata(detay?.detail || "Rapor yuklenemedi.");
      setOzetler([]);
    }
    setYukleniyor(false);
  }

  useEffect(() => {
    raporuYukle();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function filtreyiTemizle() {
    setBaslangic("");
    setBitis("");
  }

  const gorunenOzetler = useMemo(
    () => (bosSeferleriGizle ? ozetler.filter((o) => o.satilan_koltuk_sayisi > 0) : ozetler),
    [ozetler, bosSeferleriGizle]
  );

  const toplamGelir = gorunenOzetler.reduce((toplam, o) => toplam + Number(o.toplam_gelir), 0);
  const toplamSatilan = gorunenOzetler.reduce((toplam, o) => toplam + o.satilan_koltuk_sayisi, 0);

  // 2 Ekim 2026 (Ege, "Hat Karlilik Analizi" Master Prompt'u, 1. madde -
  // KESIN OLARAK): tablo artik yuzlerce bireysel sefer yerine HAT bazinda
  // gruplaniyor (Drill-down/Accordion). gorunenOzetler (zaten "Bos
  // Seferleri Gizle" filtresinden gecmis bireysel sefer listesi) hat_id'ye
  // gore gruplanip her hat icin Toplam Sefer/Toplam Satilan/Ortalama
  // Doluluk/Toplam Gelir hesaplaniyor - bireysel seferler ise hat satirina
  // tiklaninca acilan alt tabloda (eski tek-tabloyla AYNI kolonlar: Kalkis/
  // Arac/Satilan/Doluluk/Gelir) listeleniyor. Ortalama Doluluk SADECE arac
  // atanmis (koltuk_sayisi != null) seferlerin ortalamasi - atanmamis
  // seferler zaten tekil satirda "atanmadi"/"-" gosteriyordu, ortalamaya
  // katilmiyor. Varsayilan siralama: Toplam Gelir'e gore azalan (en karli
  // hat en ustte) - Ege siralama belirtmedi, "Karlilik Analizi" adiyla en
  // tutarli varsayilan bu.
  const hatOzetleri = useMemo(() => {
    const gruplar = new Map();
    for (const ozet of gorunenOzetler) {
      if (!gruplar.has(ozet.hat_id)) gruplar.set(ozet.hat_id, []);
      gruplar.get(ozet.hat_id).push(ozet);
    }
    return Array.from(gruplar.entries())
      .map(([hatId, seferlerHam]) => {
        const seferler = [...seferlerHam].sort(
          (a, b) => new Date(a.kalkis_zamani) - new Date(b.kalkis_zamani)
        );
        const dolulukluSeferler = seferler.filter((s) => s.koltuk_sayisi != null);
        const ortalamaDoluluk =
          dolulukluSeferler.length > 0
            ? Math.round(
                (dolulukluSeferler.reduce((t, s) => t + s.doluluk_orani, 0) / dolulukluSeferler.length) * 10
              ) / 10
            : null;
        return {
          hatId,
          seferler,
          toplamSefer: seferler.length,
          toplamSatilan: seferler.reduce((t, s) => t + s.satilan_koltuk_sayisi, 0),
          ortalamaDoluluk,
          toplamGelir: seferler.reduce((t, s) => t + Number(s.toplam_gelir), 0),
        };
      })
      .sort((a, b) => b.toplamGelir - a.toplamGelir);
  }, [gorunenOzetler]);

  const [acikHatlar, setAcikHatlar] = useState(() => new Set());
  function hatiAcKapat(hatId) {
    setAcikHatlar((onceki) => {
      const yeni = new Set(onceki);
      if (yeni.has(hatId)) yeni.delete(hatId);
      else yeni.add(hatId);
      return yeni;
    });
  }

  return (
    <div>
      <div className="rapor-filtre">
        <label>
          Başlangıç
          <TarihGirisi value={baslangic} onChange={(yeniDeger) => setBaslangic(yeniDeger)} />
        </label>
        <label>
          Bitiş
          <TarihGirisi value={bitis} onChange={(yeniDeger) => setBitis(yeniDeger)} />
        </label>
        <button onClick={raporuYukle}>Filtrele</button>
        <button onClick={filtreyiTemizle}>Temizle</button>
        {/* 2 Ekim 2026 (Ege: bu anahtar yandaki Filtrele/Temizle butonlarinin
            agir/koseli CSS'ini (.rapor-filtre button - koyu lacivert kutu)
            MIRAS ALIYORDU, cunku .rapor-filtre button secicisi (0,1,1
            ozguculuk) herhangi bir Tailwind tek-sinif utility'sinden (0,1,0)
            daha spesifikti ve arka plan/kenarlik/padding'i eziyordu. Ayni
            sebeple <label> da kullanilamaz (.rapor-filtre label flex-
            direction'i column'a zorluyor). Cozum: hem disaridaki kapsayici
            hem anahtarin kendisi duz <div> - ne button ne label - boylece
            sayfanin global CSS'i hic eslesmiyor, sadece asagidaki Tailwind
            siniflari gecerli oluyor. Standart iOS-stili pill/knob anahtar:
            disarida flex kapsayici, pill (w-11 h-6 rounded-full), icinde
            mutlak-konumlu daire (w-5 h-5, kapali: left-[2px], acik:
            translate-x-5).*/}
        <div
          role="switch"
          aria-checked={bosSeferleriGizle}
          tabIndex={0}
          onClick={() => setBosSeferleriGizle((v) => !v)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              setBosSeferleriGizle((v) => !v);
            }
          }}
          className="flex cursor-pointer items-center gap-2 pb-1.5 text-sm font-medium text-gray-600"
        >
          <span
            className={`relative h-6 w-11 rounded-full transition-colors duration-200 ${
              bosSeferleriGizle ? "bg-emerald-500" : "bg-gray-300"
            }`}
          >
            <span
              className={`absolute left-[2px] top-[2px] h-5 w-5 transform rounded-full bg-white shadow-sm transition-transform duration-200 ${
                bosSeferleriGizle ? "translate-x-5" : ""
              }`}
            />
          </span>
          Boş Seferleri Gizle
        </div>
      </div>

      {yukleniyor && <p>Yukleniyor...</p>}
      {hata && <p className="hata-mesaji">{hata}</p>}

      {!yukleniyor && !hata && ozetler.length === 0 && (
        <p className="bilgi-notu">Bu aralıkta sefer bulunamadı.</p>
      )}

      {!yukleniyor && ozetler.length > 0 && gorunenOzetler.length === 0 && (
        <p className="bilgi-notu">"Boş Seferleri Gizle" açık - bu aralıkta bilet satılmış sefer yok.</p>
      )}

      {!yukleniyor && gorunenOzetler.length > 0 && (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="rounded-xl border border-gray-100 bg-white p-5 shadow-sm">
              <div className="flex items-center gap-3">
                <span className="flex items-center justify-center rounded-full bg-blue-50 p-2 text-blue-500">
                  <Bus size={20} strokeWidth={2.2} />
                </span>
                <div>
                  <div className="text-xs font-medium text-slate-500">Toplam Sefer</div>
                  <strong className="text-2xl font-bold text-slate-900">{gorunenOzetler.length}</strong>
                </div>
              </div>
            </div>
            <div className="rounded-xl border border-gray-100 bg-white p-5 shadow-sm">
              <div className="flex items-center gap-3">
                <span className="flex items-center justify-center rounded-full bg-violet-50 p-2 text-violet-500">
                  <Ticket size={20} strokeWidth={2.2} />
                </span>
                <div>
                  <div className="text-xs font-medium text-slate-500">Satılan Bilet</div>
                  <strong className="text-2xl font-bold text-slate-900">{toplamSatilan}</strong>
                </div>
              </div>
            </div>
            <div className="rounded-xl border border-gray-100 bg-white p-5 shadow-sm">
              <div className="flex items-center gap-3">
                <span className="flex items-center justify-center rounded-full bg-emerald-50 p-2 text-emerald-500">
                  <Wallet size={20} strokeWidth={2.2} />
                </span>
                <div>
                  <div className="text-xs font-medium text-slate-500">Toplam Gelir</div>
                  <strong className="text-2xl font-bold text-emerald-600">
                    {toplamGelir.toLocaleString("tr-TR", { minimumFractionDigits: 2 })} TL
                  </strong>
                </div>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-gray-100 bg-white p-5 shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-100 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">
                    <th className="py-2 pr-3">Hat Adı</th>
                    <th className="py-2 pr-3 text-right">Toplam Sefer</th>
                    <th className="py-2 pr-3 text-right">Toplam Satılan Bilet</th>
                    <th className="py-2 pr-3 text-right">Ortalama Doluluk</th>
                    <th className="py-2 text-right">Toplam Gelir</th>
                  </tr>
                </thead>
                <tbody>
                  {hatOzetleri.map((hat) => {
                    const acikMi = acikHatlar.has(hat.hatId);
                    return (
                      <Fragment key={hat.hatId}>
                        <tr
                          onClick={() => hatiAcKapat(hat.hatId)}
                          className="cursor-pointer border-b border-slate-50 hover:bg-slate-50"
                        >
                          <td className="py-2.5 pr-3">
                            <span className="flex items-center gap-1.5 font-medium text-slate-800">
                              {acikMi ? (
                                <ChevronDown size={15} strokeWidth={2.2} className="shrink-0 text-slate-400" />
                              ) : (
                                <ChevronRight size={15} strokeWidth={2.2} className="shrink-0 text-slate-400" />
                              )}
                              {hatAdi(hat.hatId)}
                            </span>
                          </td>
                          <td className="py-2.5 pr-3 text-right text-slate-700">{hat.toplamSefer}</td>
                          <td className="py-2.5 pr-3 text-right text-slate-700">{hat.toplamSatilan}</td>
                          <td className="py-2.5 pr-3 text-right">
                            <DolulukRozeti oran={hat.ortalamaDoluluk} />
                          </td>
                          <td className="py-2.5 text-right font-semibold text-emerald-700">
                            {hat.toplamGelir.toLocaleString("tr-TR", { minimumFractionDigits: 2 })} TL
                          </td>
                        </tr>
                        {acikMi && (
                          <tr>
                            <td colSpan={5} className="bg-slate-50 px-3 py-3">
                              <table className="w-full border-collapse text-left text-xs">
                                <thead>
                                  <tr className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                                    <th className="py-1.5 pr-3">Kalkış</th>
                                    <th className="py-1.5 pr-3">Araç</th>
                                    <th className="py-1.5 pr-3 text-right">Satılan</th>
                                    <th className="py-1.5 pr-3 text-right">Doluluk</th>
                                    <th className="py-1.5 text-right">Gelir</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {hat.seferler.map((ozet) => (
                                    <tr key={ozet.sefer_id} className="border-t border-slate-100">
                                      <td className="py-1.5 pr-3 text-slate-600">
                                        {tarihiFormatla(ozet.kalkis_zamani)}
                                      </td>
                                      <td className="py-1.5 pr-3 text-slate-600">
                                        {ozet.koltuk_sayisi != null ? `${ozet.koltuk_sayisi} koltuk` : "atanmadı"}
                                      </td>
                                      <td className="py-1.5 pr-3 text-right text-slate-600">
                                        {ozet.satilan_koltuk_sayisi}
                                      </td>
                                      <td className="py-1.5 pr-3 text-right">
                                        <DolulukRozeti
                                          oran={ozet.koltuk_sayisi != null ? ozet.doluluk_orani : null}
                                        />
                                      </td>
                                      <td className="py-1.5 text-right font-medium text-emerald-700">
                                        {Number(ozet.toplam_gelir).toLocaleString("tr-TR", {
                                          minimumFractionDigits: 2,
                                        })}{" "}
                                        TL
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

// 4 Ekim 2026 (Ege, "firma sahibi subelere gore satis analizlerini de
// gormek istiyor, Raporlar'a ekle" istegi): Kullanici.sube_id artik
// Kullanici Ekle'de zorunlu oldugu icin (bkz. Yonetim.jsx + backend
// KullaniciOlustur.sube_id) her satisi SATAN/OLUSTURAN kullanicinin
// subesine kadar geri izlemek mumkun - backend (GET /raporlar/sube-ozeti)
// bunu Bilet.satan_kullanici_id + Kargo.olusturan_kullanici_id uzerinden
// User.sube_id'ye JOIN ederek hesapliyor (bilet.py::biletleri_ara'daki
// "Satis Yeri" turetme deseniyle AYNI). SeferOzetiSekmesi'ndeki KPI karti +
// tablo kalibiyla AYNI gorsel dil - ama sube sayisi kucuk oldugu icin
// (hat'larin aksine) drill-down/accordion GEREKMIYOR, duz bir tablo
// yeterli. sube_id=null (henuz bir subeye atanmamis / eski kullanicilar)
// "Atanmamış" satiri olarak AYRICA gosteriliyor - veriyi sessizce
// kaybetmemek icin (projedeki "atanmadi"/"-" gosterme desenleriyle ayni
// felsefe).
function SubeBazindaSekmesi() {
  const [ozetler, setOzetler] = useState([]);
  const [yukleniyor, setYukleniyor] = useState(true);
  const [hata, setHata] = useState("");

  const [baslangic, setBaslangic] = useState("");
  const [bitis, setBitis] = useState("");

  async function raporuYukle() {
    setYukleniyor(true);
    setHata("");

    const parametreler = new URLSearchParams();
    if (baslangic) parametreler.set("baslangic", new Date(baslangic).toISOString());
    if (bitis) parametreler.set("bitis", new Date(bitis).toISOString());
    const sorguDizesi = parametreler.toString();

    const yanit = await apiFetch(`/raporlar/sube-ozeti${sorguDizesi ? `?${sorguDizesi}` : ""}`);
    if (yanit.ok) {
      setOzetler(await yanit.json());
    } else {
      const detay = await yanit.json().catch(() => null);
      setHata(detay?.detail || "Rapor yuklenemedi.");
      setOzetler([]);
    }
    setYukleniyor(false);
  }

  useEffect(() => {
    raporuYukle();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function filtreyiTemizle() {
    setBaslangic("");
    setBitis("");
  }

  const toplamGelir = ozetler.reduce((t, o) => t + Number(o.toplam_gelir), 0);
  const toplamBilet = ozetler.reduce((t, o) => t + o.bilet_sayisi, 0);
  const toplamKargo = ozetler.reduce((t, o) => t + o.kargo_sayisi, 0);
  // 4 Ekim 2026 (Ege, ekran goruntusu uzerinden 2. tur geri bildirim - "ilk
  // ss'deki kismi tablo seklinde de ekle"): yukaridaki 3 KPI karti artik
  // asagidaki tablonun sonuna bir "Toplam" satiri olarak da ekleniyor - ayni
  // bilgiyi iki farkli bicimde (kart + tablo) gosteriyor, Ege'nin istegi.
  const toplamKullanici = ozetler.reduce((t, o) => t + o.kullanici_sayisi, 0);
  const toplamBiletGeliri = ozetler.reduce((t, o) => t + Number(o.bilet_geliri), 0);
  const toplamKargoGeliri = ozetler.reduce((t, o) => t + Number(o.kargo_geliri), 0);

  return (
    <div>
      <div className="rapor-filtre">
        <label>
          Başlangıç
          <TarihGirisi value={baslangic} onChange={(yeniDeger) => setBaslangic(yeniDeger)} />
        </label>
        <label>
          Bitiş
          <TarihGirisi value={bitis} onChange={(yeniDeger) => setBitis(yeniDeger)} />
        </label>
        <button onClick={raporuYukle}>Filtrele</button>
        <button onClick={filtreyiTemizle}>Temizle</button>
      </div>

      {yukleniyor && <p>Yükleniyor...</p>}
      {hata && <p className="hata-mesaji">{hata}</p>}

      {!yukleniyor && !hata && ozetler.length === 0 && (
        <p className="bilgi-notu">Bu aralıkta satış bulunamadı.</p>
      )}

      {!yukleniyor && ozetler.length > 0 && (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="rounded-xl border border-gray-100 bg-white p-5 shadow-sm">
              <div className="flex items-center gap-3">
                <span className="flex items-center justify-center rounded-full bg-emerald-50 p-2 text-emerald-500">
                  <Wallet size={20} strokeWidth={2.2} />
                </span>
                <div>
                  <div className="text-xs font-medium text-slate-500">Toplam Gelir</div>
                  <strong className="text-2xl font-bold text-emerald-600">
                    {toplamGelir.toLocaleString("tr-TR", { minimumFractionDigits: 2 })} TL
                  </strong>
                </div>
              </div>
            </div>
            <div className="rounded-xl border border-gray-100 bg-white p-5 shadow-sm">
              <div className="flex items-center gap-3">
                <span className="flex items-center justify-center rounded-full bg-blue-50 p-2 text-blue-500">
                  <Ticket size={20} strokeWidth={2.2} />
                </span>
                <div>
                  <div className="text-xs font-medium text-slate-500">Toplam Bilet</div>
                  <strong className="text-2xl font-bold text-slate-900">{toplamBilet}</strong>
                </div>
              </div>
            </div>
            <div className="rounded-xl border border-gray-100 bg-white p-5 shadow-sm">
              <div className="flex items-center gap-3">
                <span className="flex items-center justify-center rounded-full bg-violet-50 p-2 text-violet-500">
                  <Bus size={20} strokeWidth={2.2} />
                </span>
                <div>
                  <div className="text-xs font-medium text-slate-500">Toplam Kargo</div>
                  <strong className="text-2xl font-bold text-slate-900">{toplamKargo}</strong>
                </div>
              </div>
            </div>
          </div>

          <div className="mt-4 rounded-xl border border-gray-100 bg-white p-5 shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-100 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">
                    <th className="py-2 pr-3">Şube</th>
                    <th className="py-2 pr-3 text-right">Kullanıcı Sayısı</th>
                    <th className="py-2 pr-3 text-right">Bilet Sayısı</th>
                    <th className="py-2 pr-3 text-right">Bilet Geliri</th>
                    <th className="py-2 pr-3 text-right">Kargo Sayısı</th>
                    <th className="py-2 pr-3 text-right">Kargo Geliri</th>
                    <th className="py-2 text-right">Toplam Gelir</th>
                  </tr>
                </thead>
                <tbody>
                  {ozetler.map((o) => (
                    <tr key={o.sube_id ?? "atanmamis"} className="border-b border-slate-50 last:border-b-0">
                      <td className="py-2.5 pr-3">
                        <span className="flex items-center gap-1.5 font-medium text-slate-800">
                          <Building2 size={15} strokeWidth={2.2} className="shrink-0 text-slate-400" />
                          {o.sube_adi}
                        </span>
                      </td>
                      <td className="py-2.5 pr-3 text-right text-slate-700">{o.kullanici_sayisi}</td>
                      <td className="py-2.5 pr-3 text-right text-slate-700">{o.bilet_sayisi}</td>
                      <td className="py-2.5 pr-3 text-right text-slate-700">
                        {Number(o.bilet_geliri).toLocaleString("tr-TR", { minimumFractionDigits: 2 })} TL
                      </td>
                      <td className="py-2.5 pr-3 text-right text-slate-700">{o.kargo_sayisi}</td>
                      <td className="py-2.5 pr-3 text-right text-slate-700">
                        {Number(o.kargo_geliri).toLocaleString("tr-TR", { minimumFractionDigits: 2 })} TL
                      </td>
                      <td className="py-2.5 text-right font-semibold text-emerald-700">
                        {Number(o.toplam_gelir).toLocaleString("tr-TR", { minimumFractionDigits: 2 })} TL
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t border-slate-200 font-semibold text-slate-800">
                    <td className="py-2.5 pr-3">Toplam</td>
                    <td className="py-2.5 pr-3 text-right">{toplamKullanici}</td>
                    <td className="py-2.5 pr-3 text-right">{toplamBilet}</td>
                    <td className="py-2.5 pr-3 text-right">
                      {toplamBiletGeliri.toLocaleString("tr-TR", { minimumFractionDigits: 2 })} TL
                    </td>
                    <td className="py-2.5 pr-3 text-right">{toplamKargo}</td>
                    <td className="py-2.5 pr-3 text-right">
                      {toplamKargoGeliri.toLocaleString("tr-TR", { minimumFractionDigits: 2 })} TL
                    </td>
                    <td className="py-2.5 text-right text-emerald-700">
                      {toplamGelir.toLocaleString("tr-TR", { minimumFractionDigits: 2 })} TL
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

