import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Search, Wallet, X } from "lucide-react";
import { apiFetch } from "../api.js";
import { hataMesajiCikar } from "../utils.js";
import { useVeri } from "../context/VeriContext.jsx";
import { useAuth } from "../auth/AuthContext.jsx";
import GelirGiderModal from "../components/GelirGiderModal.jsx";
import ConfirmDialog from "../components/ui/ConfirmDialog.jsx";

// 28 Eylul 2026 (Ege, "Kasa (Finans) modülü" istegi, madde 4 - "Kasam
// (Dashboard) Sayfası"): eskiden pages/Kasa.jsx içindeki KasamSekmesi'ydi
// (?view=kasam) - Ege'nin istedigi ayrı /kasa/kasam rotasına, asimetrik
// grid (sol col-span-3 özet / sağ col-span-9 tablo) tasarımına yükseltildi.
//
// `kasam` (bakiye + hareketler) BİLEREK VeriContext'e taşınmadı - gerçek
// backend'de bu, ŞİRKET GENELİ düz bir liste değil, GİRİŞ YAPMIŞ
// KULLANICININ KENDİ açık kasa dönemine özel bir veri (bkz.
// backend/app/routers/kasa.py::kasami_getir - açık dönem yoksa 404 döner).
// Bu yüzden Biletler.jsx/Kargolar.jsx ile AYNI desende, bu sayfaya özel
// state olarak kaldı - kasaKategorileri ise (birden fazla yerde kullanıldığı
// için) VeriContext'te.

function tarihiFormatla(iso) {
  return new Date(iso).toLocaleString("tr-TR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

function paraFormatla(deger) {
  return Number(deger).toLocaleString("tr-TR", { minimumFractionDigits: 2 }) + " TL";
}

const GIREN_TURLER = new Set(["gelir", "devir_giren", "tahsilat_giren"]);

// 28 Eylul 2026: Ege "Tür (Bilet/Manuel - rozet tasarımlı)" istedi. Gerçek
// backend'de tur alanı sadece gelir/gider/devir_*/tahsilat_* olabiliyor -
// "bilet" diye ayrı bir tur YOK, bilet/kargo satışları kasa_entegrasyon.py
// tarafından OTOMATİK olarak belirli kategori adlarıyla (bkz. sabitler
// orada) işleniyor. Bu yüzden rozet, tur + kategori adının kombinasyonundan
// türetiliyor - Ege'nin istediği "otomatik mi/elle mi girildi" ayrımını
// KARGO gelirini de yanlışlıkla "Bilet" diye etiketlemeden koruyor.
const OTOMATIK_KATEGORI_ETIKETLERI = {
  "Bilet Satisi": "Bilet",
  "Bilet Iptali/Iade": "Bilet",
  "Kargo Geliri": "Kargo",
};

function hareketTuruEtiketi(hareket, kategoriAdi) {
  if (hareket.tur === "devir_giren" || hareket.tur === "devir_cikan") return "Devir";
  if (hareket.tur === "tahsilat_giren" || hareket.tur === "tahsilat_cikan") return "Tahsilat";
  return OTOMATIK_KATEGORI_ETIKETLERI[kategoriAdi] || "Manuel";
}

function TurRozeti({ etiket }) {
  const renkler = {
    Bilet: "bg-blue-50 text-blue-700",
    Kargo: "bg-purple-50 text-purple-700",
    Devir: "bg-amber-50 text-amber-700",
    Tahsilat: "bg-amber-50 text-amber-700",
    Manuel: "bg-slate-100 text-slate-600",
  };
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold ${renkler[etiket]}`}>
      {etiket}
    </span>
  );
}

// 28 Eylul 2026 (Ege, "Enterprise son dokunuşlar" istegi, madde 1 - "Kasam
// Tablosu Detay Çekmecesi (Slide-over)"): bir satira tiklaninca acilan sag
// panelde tek bir kucuk label/deger bloğu - "alt alta şık listeler halinde"
// istegi geregi YAN YANA (justify-between) degil, ustte etiket/altta deger
// olarak DIKEY istifleniyor (uzun Aciklama metinleri de rahat sigsin diye).
function DetaySatiri({ etiket, children }) {
  return (
    <div>
      <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">{etiket}</p>
      <p className="mt-0.5 whitespace-pre-wrap text-sm text-slate-700">{children}</p>
    </div>
  );
}

function seferMetni(sefer) {
  if (!sefer) return "—";
  return `#${sefer.id} · ${new Date(sefer.kalkis_zamani).toLocaleString("tr-TR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  })}`;
}

// Ege'nin verdigi ornekler ("Biletse PNR, Yolcu Adı; Manuel işlemse Açıklama
// tam metni, İlgili Araç, Ekleyen Kişi vs.") tur+kategori kombinasyonundan
// turetilen `etiket`e (bkz. hareketTuruEtiketi, yukarida) gore dallaniyor -
// KasaHareket'te GERCEKTEN olmayan hicbir alan (mock/uydurma) YOK: PNR =
// belge_no (=Bilet.bilet_no, kasa_entegrasyon.py), Yolcu Adı backend'de
// /kasa/kasam ucunun AYRICA yaptigi bilet_no eslesmesinden geliyor (bkz.
// routers/kasa.py::kasami_getir, model_validate sonrasi yolcu_adi atamasi).
// İlgili Araç/Sefer VeriContext'teki gercek araclar/seferler listelerinden
// id eslesmesiyle cozuluyor - GelirGiderModal'daki ayni dropdown verisi.
// "Ekleyen Kişi" backend'de ayrica tutulmuyor (KasaHareket'te bir
// "olusturan_kullanici_id" YOK) - ama Kasam SADECE giris yapmis kullanicinin
// KENDI acik kasa donemine ait hareketleri gosterdigi icin (bkz. dosya
// basindaki 28 Eylul yorumu), "ekleyen kisi" HER ZAMAN o an ekrani goren
// kullanicinin kendisi - AuthContext'ten dogrudan okunuyor, uydurma degil.
function detayBlogu(hareket, etiket, kategoriAd, araclar, seferler, kullaniciAdi) {
  if (etiket === "Bilet") {
    return (
      <>
        <DetaySatiri etiket="PNR / Bilet No">{hareket.belge_no || "—"}</DetaySatiri>
        <DetaySatiri etiket="Yolcu Adı">{hareket.yolcu_adi || "—"}</DetaySatiri>
      </>
    );
  }
  if (etiket === "Kargo") {
    return <DetaySatiri etiket="Kargo No">{hareket.belge_no || "—"}</DetaySatiri>;
  }
  if (etiket === "Devir" || etiket === "Tahsilat") {
    return <DetaySatiri etiket="Açıklama">{hareket.aciklama || kategoriAd}</DetaySatiri>;
  }
  // Manuel
  const arac = araclar.find((a) => a.id === hareket.plaka_id);
  const sefer = seferler.find((s) => s.id === hareket.sefer_id);
  return (
    <>
      <DetaySatiri etiket="Açıklama">{hareket.aciklama || "—"}</DetaySatiri>
      <DetaySatiri etiket="İlgili Araç">{arac ? arac.plaka : "—"}</DetaySatiri>
      <DetaySatiri etiket="İlgili Sefer">{seferMetni(sefer)}</DetaySatiri>
      <DetaySatiri etiket="Ekleyen Kişi">{kullaniciAdi || "—"}</DetaySatiri>
    </>
  );
}

export default function Kasam() {
  const { kasaKategorileri, araclar, seferler } = useVeri();
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const aksiyon = searchParams.get("aksiyon"); // "gelir" | "gider" | null - sidebar kısayolları

  const [kasam, setKasam] = useState(null);
  const [yukleniyor, setYukleniyor] = useState(true);
  const [hata, setHata] = useState("");
  const [islemMesaji, setIslemMesaji] = useState("");
  const [acikModal, setAcikModal] = useState(null); // null | "gelir" | "gider"

  // 1 Ekim 2026 (Ege, "Donemi Kapat cirkin bir native tarayici dialogu
  // aciyor, projede boyle bir yer varsa onlari da duzelt" istegi): eski
  // window.confirm() yerine, projenin geri kalaninda zaten kullanilan
  // global <ConfirmDialog/> (bkz. Seferler.jsx/HatYonetimi.jsx ayni desen).
  const [donemKapatOnayAcik, setDonemKapatOnayAcik] = useState(false);
  const [donemKapatYukleniyor, setDonemKapatYukleniyor] = useState(false);

  // 28 Eylul 2026 (Ege, "İş Zekası (BI) Filtreleme Alanı" istegi): dört
  // filtre TAMAMEN client-side - kasam.hareketler zaten acik donemin TUM
  // hareketlerini iceriyor (ayri bir istek/sayfalama yok), bu yuzden ekstra
  // bir backend ucu gerekmiyor. `tur` filtresi Ege'nin "Tümü/Gelir/Gider"
  // tarifini GIREN_TURLER ile ESLESTIRIYOR (tablo zaten Gelir/Gider
  // sutunlarini boyle ayiriyor) - yani "Gelir" secilince gelir + devir_giren
  // + tahsilat_giren (paranin KASAYA GIRDIGI tum turler) gorunur, "Gider"
  // secilince kalanlar.
  const [filtre, setFiltre] = useState({ arama: "", tur: "", kategoriId: "", aracId: "" });

  // 28 Eylul 2026 (Ege, "Kasam Tablosu Detay Çekmecesi" istegi): secilenHareket
  // KAPANIRKEN bilerek null'lanMIYOR - sadece panelAcik false oluyor, icerik
  // 300ms'lik kapanma animasyonu boyunca ekranda kalmaya devam ediyor (yoksa
  // panel saga kayarken icindeki metin aniden bosalir/flash yapar).
  const [secilenHareket, setSecilenHareket] = useState(null);
  const [panelAcik, setPanelAcik] = useState(false);

  function detayiAc(hareket) {
    setSecilenHareket(hareket);
    setPanelAcik(true);
  }

  function detayiKapat() {
    setPanelAcik(false);
  }

  useEffect(() => {
    if (!panelAcik) return undefined;
    function tusDinleyici(e) {
      if (e.key === "Escape") setPanelAcik(false);
    }
    window.addEventListener("keydown", tusDinleyici);
    return () => window.removeEventListener("keydown", tusDinleyici);
  }, [panelAcik]);

  async function kasamiYukle() {
    setYukleniyor(true);
    setHata("");
    const yanit = await apiFetch("/kasa/kasam");
    if (yanit.ok) {
      setKasam(await yanit.json());
    } else if (yanit.status === 404) {
      setKasam(null);
    } else {
      const detay = await yanit.json().catch(() => null);
      setHata(hataMesajiCikar(detay, "Kasa bilgisi yüklenemedi."));
    }
    setYukleniyor(false);
  }

  useEffect(() => {
    kasamiYukle();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sidebar'daki "Gelir Ekle"/"Gider Ekle" kısayollarından geldiyse
  // (?aksiyon=gelir|gider) ilgili modalı otomatik aç, sonra parametreyi
  // URL'den temizle - eski Kasa.jsx'teki otoAcilacakModal deseniyle AYNI.
  useEffect(() => {
    if (aksiyon === "gelir" || aksiyon === "gider") {
      setAcikModal(aksiyon);
      setSearchParams({}, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aksiyon]);

  async function donemAc() {
    setIslemMesaji("");
    const yanit = await apiFetch("/kasa/donem-ac", { method: "POST" });
    if (yanit.ok) {
      kasamiYukle();
    } else {
      const detay = await yanit.json().catch(() => null);
      setIslemMesaji(hataMesajiCikar(detay, "Dönem açılamadı."));
    }
  }

  function donemKapatOnayiniAc() {
    setIslemMesaji("");
    setDonemKapatOnayAcik(true);
  }

  async function donemKapat() {
    setDonemKapatYukleniyor(true);
    setIslemMesaji("");
    const yanit = await apiFetch("/kasa/donem-kapat", { method: "POST" });
    if (yanit.ok) {
      kasamiYukle();
    } else {
      const detay = await yanit.json().catch(() => null);
      setIslemMesaji(hataMesajiCikar(detay, "Dönem kapatılamadı."));
    }
    setDonemKapatYukleniyor(false);
    setDonemKapatOnayAcik(false);
  }

  function kategoriAdi(kategoriId) {
    return kasaKategorileri.find((k) => k.id === kategoriId)?.ad || "Diğer";
  }

  // 28 Eylul 2026 (Ege: "Altında Nakit, Bilet Geliri gibi dinamik
  // kırılımlar göster" - KATI MİMARİ KURAL geregi "Nakit"/"Bilet Geliri"
  // diye SABİT satırlar YAZILMADI, çünkü bu isimler tenant'ın GERÇEKTEN
  // tanımladığı/kullandığı kategorilere göre değişir. Bunun yerine
  // hareketler kategoriye göre GRUPLANIP toplam mutlak değere göre
  // büyükten küçüğe sıralanıyor - hangi kategoriler varsa, gerçek
  // tutarlarıyla dinamik olarak listeleniyor.
  const kirilimlar = useMemo(() => {
    if (!kasam) return [];
    const toplamlar = new Map();
    for (const h of kasam.hareketler) {
      if (h.tur !== "gelir" && h.tur !== "gider") continue;
      const ad = kategoriAdi(h.kategori_id);
      const isaretliTutar = h.tur === "gelir" ? Number(h.tutar) : -Number(h.tutar);
      toplamlar.set(ad, (toplamlar.get(ad) || 0) + isaretliTutar);
    }
    return [...toplamlar.entries()].sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kasam, kasaKategorileri]);

  // 28 Eylul 2026 (Ege, "Dinamik Veri Süzme (Real-time Filtering)" istegi):
  // sayfa yenilenmeden, sadece filtreden gecen sonuclar .map() ile
  // gosteriliyor - ayri bir "Filtrele" butonu YOK, her degisiklik ANINDA
  // uygulanir.
  const filtrelenmisHareketler = useMemo(() => {
    if (!kasam) return [];
    const arananMetin = filtre.arama.trim().toLowerCase();
    return kasam.hareketler.filter((h) => {
      if (filtre.tur === "gelir" && !GIREN_TURLER.has(h.tur)) return false;
      if (filtre.tur === "gider" && GIREN_TURLER.has(h.tur)) return false;
      if (filtre.kategoriId && String(h.kategori_id) !== filtre.kategoriId) return false;
      if (filtre.aracId && String(h.plaka_id) !== filtre.aracId) return false;
      if (arananMetin) {
        const hedef = `${h.aciklama || ""} ${h.belge_no || ""}`.toLowerCase();
        if (!hedef.includes(arananMetin)) return false;
      }
      return true;
    });
  }, [kasam, filtre]);

  if (yukleniyor) {
    return (
      <div className="mx-auto max-w-[1400px] p-6">
        <p className="text-sm text-slate-500">Yükleniyor...</p>
      </div>
    );
  }

  if (hata) {
    return (
      <div className="mx-auto max-w-[1400px] p-6">
        <p className="hata-mesaji">{hata}</p>
      </div>
    );
  }

  if (!kasam) {
    return (
      <div className="mx-auto max-w-[1400px] p-6">
        <h1 className="text-xl font-bold text-slate-900">Kasam</h1>
        <div className="mt-5 rounded-xl border border-slate-100 bg-white p-6 text-center shadow-sm">
          <p className="text-sm text-slate-500">Şu an açık bir kasa döneminiz yok.</p>
          <button
            type="button"
            onClick={donemAc}
            className="mt-3 rounded-md bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-indigo-700"
          >
            Kasa Dönemi Aç
          </button>
          {islemMesaji && <p className="mt-2 text-sm text-slate-500">{islemMesaji}</p>}
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[1400px] p-6">
      <h1 className="text-xl font-bold text-slate-900">Kasam</h1>
      <p className="mt-1 text-sm text-slate-500">
        Açılış: {tarihiFormatla(kasam.donem.acilis_zamani)}
      </p>

      {/* 28 Eylul 2026 (Ege, "Overflow (Kaydırma) Düzeltmesi" istegi -
          kritik arayuz hatasi raporu: cok veri dolunca sayfanin TAMAMI
          asagi kayip sol Ozet Paneli gozden kayboluyordu): o turde sag
          karta `h-[calc(100vh-200px)]` ile sabit yukseklik + kendi icinde
          `overflow-y-auto` verilerek "sabit baslik + kendi icinde kayan
          govde" yapisina getirilmisti, sol Ozet Paneli de `sticky top-6`
          yapilmisti.

          2 Ekim 2026 (Ege, "Butun bu tarz tablolu sayfalarda scroll kismi
          butun sayfada olsun, filtreler kaybolsun" istegi - 28 Eylul'deki
          kararin DOGRUDAN TERSI): sag kartin sabit yuksekligi + kendi ic
          scroll'u KALDIRILDI - artik butun sayfa (bu kartin ustundeki
          basliklar DAHIL) global `.sayfa-icerigi` katmaniyla birlikte
          kayiyor, Hareketler basligi/filtreler de asagi kayinca gorunumden
          cikiyor (istenen tam olarak buydu). Sol Ozet Panelindeki
          `sticky top-6` KORUNDU - artik "nadiren devreye giren guvenlik
          agi" degil, sayfa kaydikca Kasa Bakiyesi kartini surekli gorunur
          tutan asil mekanizma. */}
      <div className="mt-5 grid grid-cols-12 gap-5">
        {/* Sol - Özet Paneli (col-span-3) */}
        <div className="col-span-12 lg:col-span-3">
          <div className="sticky top-6 rounded-xl border border-slate-100 bg-white p-4 shadow-sm">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
              <Wallet size={14} strokeWidth={2.4} />
              Kasa Bakiyesi
            </div>
            <p
              className={`mt-1.5 text-2xl font-bold ${
                Number(kasam.bakiye) < 0 ? "text-rose-600" : "text-emerald-700"
              }`}
            >
              {paraFormatla(kasam.bakiye)}
            </p>

            {kirilimlar.length > 0 && (
              <div className="mt-4 space-y-2 border-t border-slate-100 pt-3">
                {kirilimlar.map(([ad, tutar]) => (
                  <div key={ad} className="flex items-center justify-between text-sm">
                    <span className="truncate text-slate-500">{ad}</span>
                    <span className={`shrink-0 font-semibold ${tutar < 0 ? "text-rose-600" : "text-slate-700"}`}>
                      {tutar < 0 ? "-" : ""}
                      {paraFormatla(Math.abs(tutar))}
                    </span>
                  </div>
                ))}
              </div>
            )}

            <button
              type="button"
              onClick={donemKapatOnayiniAc}
              className="mt-4 w-full rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-500 shadow-sm transition-colors hover:bg-slate-50"
            >
              Dönemi Kapat
            </button>
            {islemMesaji && <p className="mt-2 text-xs text-slate-500">{islemMesaji}</p>}
          </div>
        </div>

        {/* Sağ - İşlem Tablosu (col-span-9) */}
        {/* 2 Ekim 2026, 2. tur (Ege: "bir sikim degismemis, soldakiyle hizali
            olmasina gerek yok, baya yukari al" - onceki turdeki ic-hizalama
            duzeltmesi yeterli degildi, kutunun KENDISI yukari kaymaliydi):
            grid'de iki kolon ayni satirda oldugu icin normalde ayni
            yukseklikte baslarlar - bu kolona ozel negatif ust-bosluk (-mt-16)
            ile sol karttan bagimsiz, net sekilde yukari tasindi. Canli
            Safari'de computer-use ile olculup "Kasam" basligiyla cakismadigi
            (araya girmedigi) dogrulandi. */}
        <div className="col-span-12 lg:col-span-9 lg:-mt-16">
          <div className="overflow-hidden rounded-xl border border-slate-100 bg-white shadow-sm">
            {/* 2 Ekim 2026 (Ege: "sag kutu sol bakiye kartina gore daha
                asagidan basliyor, biraz yukari tasi" geri bildirimi): kok
                sebep - bu basligin yaninda Gelir/Gider butonlari oldugu
                icin satir sol karttaki ince etiket satirindan daha
                YUKSEKTI, "items-center" da metni o fazla yuksekligin
                ORTASINA indiriyordu. "items-start" + p-4->py-3 ile metin
                artik satirin TEPESINE yapisiyor, sol karttaki ayni p-4
                dolgusuyla hizalaniyor. */}
            <div className="flex flex-shrink-0 items-start justify-between border-b border-slate-100 px-4 py-3">
              <h2 className="text-base font-bold text-slate-900">Hareketler</h2>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setAcikModal("gider")}
                  className="rounded-md border border-rose-200 bg-white px-3.5 py-1.5 text-sm font-semibold text-rose-600 shadow-sm transition-colors hover:bg-rose-50"
                >
                  Gider Kaydet
                </button>
                <button
                  type="button"
                  onClick={() => setAcikModal("gelir")}
                  className="rounded-md border-0 bg-emerald-600 px-3.5 py-1.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-emerald-700"
                >
                  Gelir Kaydet
                </button>
              </div>
            </div>

            {/* 28 Eylul 2026 (Ege, "Kasam Ekranı - İş Zekası (BI) Filtreleme
                Alanı" istegi birebir 4 filtre): flex-shrink-0 - kendi satiri
                sabit kalir, sadece asagidaki tablo govdesi kayar. */}
            <div className="flex flex-shrink-0 flex-wrap items-center gap-2 border-b border-slate-100 p-3">
              <div className="relative min-w-[220px] flex-1">
                <Search
                  size={15}
                  strokeWidth={2.2}
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                />
                <input
                  value={filtre.arama}
                  onChange={(e) => setFiltre((onceki) => ({ ...onceki, arama: e.target.value }))}
                  placeholder="Açıklama, PNR veya belge no ara..."
                  className="w-full rounded-md border border-slate-200 bg-white py-1.5 pl-9 pr-3 text-sm text-slate-700 shadow-sm focus:border-indigo-400 focus:outline-none"
                />
              </div>
              <select
                value={filtre.tur}
                onChange={(e) => setFiltre((onceki) => ({ ...onceki, tur: e.target.value }))}
                className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-700 shadow-sm focus:border-indigo-400 focus:outline-none"
              >
                <option value="">Tümü</option>
                <option value="gelir">Gelir</option>
                <option value="gider">Gider</option>
              </select>
              <select
                value={filtre.kategoriId}
                onChange={(e) => setFiltre((onceki) => ({ ...onceki, kategoriId: e.target.value }))}
                className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-700 shadow-sm focus:border-indigo-400 focus:outline-none"
              >
                <option value="">Tüm Kategoriler</option>
                {kasaKategorileri.map((k) => (
                  <option key={k.id} value={String(k.id)}>
                    {k.ad}
                  </option>
                ))}
              </select>
              <select
                value={filtre.aracId}
                onChange={(e) => setFiltre((onceki) => ({ ...onceki, aracId: e.target.value }))}
                className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-700 shadow-sm focus:border-indigo-400 focus:outline-none"
              >
                <option value="">Tüm Araçlar</option>
                {araclar.map((a) => (
                  <option key={a.id} value={String(a.id)}>
                    {a.plaka}
                  </option>
                ))}
              </select>
            </div>

            {kasam.hareketler.length === 0 ? (
              <p className="p-4 text-sm text-slate-500">Henüz kayıt bulunamadı.</p>
            ) : filtrelenmisHareketler.length === 0 ? (
              <p className="p-4 text-sm text-slate-500">Bu kriterlere uygun kasa hareketi bulunamadı.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="rapor-tablosu">
                  {/* Uzun listelerde sutun basliklari gorunur kalsin diye
                      sticky - th'lerin zaten opak (#f3f4f6) arka plani var
                      (bkz. index.css .rapor-tablosu th), altindaki satirlar
                      seffaflik sizdirmadan kaybolur. */}
                  <thead>
                    <tr>
                      <th>Tarih</th>
                      <th>Tür</th>
                      <th>Açıklama</th>
                      <th>Belge No</th>
                      <th>Gelir</th>
                      <th>Gider</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtrelenmisHareketler
                      .slice()
                      .reverse()
                      .map((h) => {
                        const ad = kategoriAdi(h.kategori_id);
                        const giren = GIREN_TURLER.has(h.tur);
                        return (
                          <tr
                            key={h.id}
                            onClick={() => detayiAc(h)}
                            className="cursor-pointer transition-colors hover:bg-gray-50"
                          >
                            <td>{tarihiFormatla(h.olusturulma_tarihi)}</td>
                            <td>
                              <TurRozeti etiket={hareketTuruEtiketi(h, ad)} />
                            </td>
                            <td>{h.aciklama || ad}</td>
                            <td>{h.belge_no || "—"}</td>
                            <td className="font-semibold text-emerald-700">
                              {giren ? paraFormatla(h.tutar) : "—"}
                            </td>
                            <td className="font-semibold text-rose-600">
                              {!giren ? paraFormatla(h.tutar) : "—"}
                            </td>
                          </tr>
                        );
                      })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>

      {acikModal && (
        <GelirGiderModal
          tur={acikModal}
          onKapat={() => setAcikModal(null)}
          onKaydedildi={kasamiYukle}
        />
      )}

      <ConfirmDialog
        isOpen={donemKapatOnayAcik}
        title="Dönemi kapat"
        message="Kasa döneminizi kapatmak istediğinize emin misiniz? Bu dönem kapandıktan sonra yeni hareketler bir sonraki döneme kaydedilir."
        confirmLabel="Evet, Kapat"
        isLoading={donemKapatYukleniyor}
        onConfirm={donemKapat}
        onCancel={() => setDonemKapatOnayAcik(false)}
      />

      {/* 28 Eylul 2026 (Ege, "Kasam Tablosu Detay Çekmecesi (Slide-over)"
          istegi): backdrop + panel HER ZAMAN DOM'da (conditional unmount
          DEGIL) - transform/opacity ile animasyon icin, bkz. panelAcik
          state'i ve detayiAc/detayiKapat yukarida. secilenHareket kapanirken
          bilerek null'lanmiyor, bu yuzden `secilenHareket &&` yerine sadece
          onun icerigi kullanilabiliyor (kapanma animasyonu boyunca icerik
          ekranda kalmaya devam ediyor). */}
      <div
        className={`fixed inset-0 z-40 bg-slate-900/40 transition-opacity duration-300 ${
          panelAcik ? "opacity-100" : "pointer-events-none opacity-0"
        }`}
        onClick={detayiKapat}
      />
      <div
        className={`fixed inset-y-0 right-0 z-50 flex w-full max-w-md transform flex-col bg-white shadow-2xl transition-transform duration-300 ease-in-out ${
          panelAcik ? "translate-x-0" : "translate-x-full"
        }`}
      >
        {secilenHareket && (
          <>
            <div className="flex items-center justify-between border-b border-slate-100 p-4">
              <h2 className="text-base font-bold text-slate-900">İşlem Detayı</h2>
              <button
                type="button"
                onClick={detayiKapat}
                className="appearance-none rounded-md border-0 bg-transparent p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600"
              >
                <X size={18} strokeWidth={2} />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-5">
              <div className="flex items-center justify-between">
                <TurRozeti
                  etiket={hareketTuruEtiketi(secilenHareket, kategoriAdi(secilenHareket.kategori_id))}
                />
                <span
                  className={`text-lg font-bold ${
                    GIREN_TURLER.has(secilenHareket.tur) ? "text-emerald-700" : "text-rose-600"
                  }`}
                >
                  {GIREN_TURLER.has(secilenHareket.tur) ? "+" : "-"}
                  {paraFormatla(secilenHareket.tutar)}
                </span>
              </div>

              <div className="mt-5 space-y-4">
                <DetaySatiri etiket="Tarih">{tarihiFormatla(secilenHareket.olusturulma_tarihi)}</DetaySatiri>
                <DetaySatiri etiket="Kategori">{kategoriAdi(secilenHareket.kategori_id)}</DetaySatiri>
                {detayBlogu(
                  secilenHareket,
                  hareketTuruEtiketi(secilenHareket, kategoriAdi(secilenHareket.kategori_id)),
                  kategoriAdi(secilenHareket.kategori_id),
                  araclar,
                  seferler,
                  user?.ad_soyad
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
