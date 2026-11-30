import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Columns3, Download, Printer, Search, X } from "lucide-react";
import { apiFetch } from "../api.js";
import { hataMesajiCikar, useDebouncedEffect } from "../utils.js";
import { useVeri } from "../context/VeriContext.jsx";
import TarihAraligiSecici from "../components/TarihAraligiSecici.jsx";

// 28 Eylul 2026 (Ege, "Satış modülü - Biletler & Kargolar" istegi, birebir
// alinti): "Gişeden (Ana Sayfa) kesilen biletlerin listeleneceği ana sayfa
// burasıdır." Statik/mock veri YOK - GET /biletler/ara (23 Eylul 2026'da
// BiletBulModal.jsx icin yazilmisti, bu turda pages/Biletler.jsx'in tam
// sayfa listesi icin ad/soyad/sefer_id/limit parametreleriyle genisletildi,
// bkz. backend/app/routers/bilet.py) uzerinden GERCEK backend'e bagli.
//
// Genel "Arama Çubuğu" (Ege'nin istedigi 2. filtre satirinin genis kutusu):
// backend'de tek bir "her yerde ara" ucu YOK, bu yuzden satir 1'deki alan-
// bazli filtrelerle SUNUCUDAN daraltilmis sonuc uzerinde, CLIENT tarafinda
// (pnr/yolcu/telefon/tc/hat adi) ek bir metin filtresi olarak calisiyor -
// boylece kullanici tek kutuya yazip zaten ekrandaki listeyi hizlica
// daraltabiliyor, ayrica sunucuya gitmiyor.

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

function fiyatiFormatla(fiyat) {
  return Number(fiyat).toLocaleString("tr-TR", { style: "currency", currency: "TRY" });
}

const BOS_FILTRE = {
  pnr: "",
  telefon: "",
  ad: "",
  soyad: "",
  tc: "",
  seferNo: "",
  durum: "",
};

const SUTUNLAR = [
  { anahtar: "pnr", etiket: "PNR" },
  { anahtar: "yolcu", etiket: "Yolcu" },
  { anahtar: "telefon", etiket: "Telefon" },
  { anahtar: "biletDetayi", etiket: "Bilet Detayı" },
  { anahtar: "tutar", etiket: "Tutar" },
  { anahtar: "durum", etiket: "Durum" },
  { anahtar: "satisTipi", etiket: "Satış Tipi" },
  { anahtar: "satisYeri", etiket: "Satış Yeri" },
  { anahtar: "kesimTarihi", etiket: "Bilet Kesim Tarihi" },
];

function localStorageOku(anahtar, varsayilan) {
  try {
    const ham = window.localStorage.getItem(anahtar);
    return ham ? { ...varsayilan, ...JSON.parse(ham) } : varsayilan;
  } catch {
    return varsayilan;
  }
}

function DurumBadge({ durum }) {
  if (durum === "iptal") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-700">
        <span className="h-1.5 w-1.5 rounded-full bg-rose-500" /> İptal
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">
      <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" /> Aktif
    </span>
  );
}

export default function Biletler() {
  const navigate = useNavigate();
  const { tcKaraListedeMi, karaListeyeEkle } = useVeri();
  const [filtre, setFiltre] = useState(BOS_FILTRE);
  const [tarihAraligi, setTarihAraligi] = useState({ baslangicTarihi: "", bitisTarihi: "" });
  const [serbestArama, setSerbestArama] = useState("");
  const [biletler, setBiletler] = useState([]);
  const [yukleniyor, setYukleniyor] = useState(true);
  const [hata, setHata] = useState("");
  const [sutunlarAcik, setSutunlarAcik] = useState(false);
  const [gorunurSutunlar, setGorunurSutunlar] = useState(() =>
    localStorageOku(
      "biletler-gorunur-sutunlar",
      Object.fromEntries(SUTUNLAR.map((s) => [s.anahtar, true]))
    )
  );
  // 28 Eylul 2026 (Ege, "Musteri modulu" istegi, madde 4 - "sağdan açılan
  // çekmece" birebir): eskiden burasi ortada acilan bir <Modal> idi -
  // Kasam.jsx'teki "Detay Çekmecesi" (Slide-over) ile AYNI desen: panel
  // KAPANIRKEN detayBileti bilerek null'lanMIYOR, sadece panelAcik false
  // oluyor (300ms'lik kapanma animasyonu boyunca icerik ekranda kalsin diye
  // - bkz. Kasam.jsx'teki ayni tarihli yorum).
  const [detayBileti, setDetayBileti] = useState(null);
  const [panelAcik, setPanelAcik] = useState(false);
  const [karaListeFormAcik, setKaraListeFormAcik] = useState(false);
  const [karaListeNeden, setKaraListeNeden] = useState("");
  const [karaListeMesaj, setKaraListeMesaj] = useState("");
  const [karaListeGonderiliyor, setKaraListeGonderiliyor] = useState(false);

  function detayiAc(bilet) {
    setDetayBileti(bilet);
    setPanelAcik(true);
  }

  function detayiKapat() {
    setPanelAcik(false);
    setKaraListeFormAcik(false);
    setKaraListeNeden("");
    setKaraListeMesaj("");
  }

  useEffect(() => {
    if (!panelAcik) return undefined;
    function tusDinleyici(e) {
      if (e.key === "Escape") setPanelAcik(false);
    }
    window.addEventListener("keydown", tusDinleyici);
    return () => window.removeEventListener("keydown", tusDinleyici);
  }, [panelAcik]);

  async function karaListeyeEkleyiOnayla() {
    if (!detayBileti?.yolcu_tc_kimlik_no) return;
    if (!karaListeNeden.trim()) {
      setKaraListeMesaj("Sebep zorunlu.");
      return;
    }
    setKaraListeGonderiliyor(true);
    setKaraListeMesaj("");
    try {
      await karaListeyeEkle({
        tip: "tc",
        kimlik: detayBileti.yolcu_tc_kimlik_no,
        neden: karaListeNeden.trim(),
      });
      setKaraListeFormAcik(false);
      setKaraListeNeden("");
    } catch (hataNesnesi) {
      setKaraListeMesaj(hataNesnesi.message);
    }
    setKaraListeGonderiliyor(false);
  }

  function alanGuncelle(alan, deger) {
    setFiltre((onceki) => ({ ...onceki, [alan]: deger }));
  }

  function sutunuAcKapat(anahtar) {
    setGorunurSutunlar((onceki) => {
      const yeni = { ...onceki, [anahtar]: !onceki[anahtar] };
      try {
        window.localStorage.setItem("biletler-gorunur-sutunlar", JSON.stringify(yeni));
      } catch {
        // localStorage yoksa (gizli sekme vb.) sessizce yut - sadece bu
        // oturumluk bir tercih kaybolur, kritik bir sey degil.
      }
      return yeni;
    });
  }

  async function listeyiYukle() {
    setYukleniyor(true);
    setHata("");

    const p = new URLSearchParams();
    if (filtre.pnr) p.set("bilet_no", filtre.pnr);
    if (filtre.telefon) p.set("yolcu_telefon", filtre.telefon);
    if (filtre.ad) p.set("ad", filtre.ad);
    if (filtre.soyad) p.set("soyad", filtre.soyad);
    if (filtre.tc) p.set("yolcu_tc_kimlik_no", filtre.tc);
    if (filtre.durum) p.set("durum", filtre.durum);
    if (filtre.seferNo && Number.isInteger(Number(filtre.seferNo))) {
      p.set("sefer_id", filtre.seferNo);
    }
    if (tarihAraligi.baslangicTarihi) p.set("baslangic_tarihi", tarihAraligi.baslangicTarihi);
    if (tarihAraligi.bitisTarihi) p.set("bitis_tarihi", tarihAraligi.bitisTarihi);
    p.set("limit", "200");

    const yanit = await apiFetch(`/biletler/ara?${p.toString()}`);
    if (yanit.ok) {
      setBiletler(await yanit.json());
    } else {
      const detay = await yanit.json().catch(() => null);
      setHata(hataMesajiCikar(detay, "Bilet listesi yüklenemedi."));
      setBiletler([]);
    }
    setYukleniyor(false);
  }

  // Satir 1'deki her alan-bazli filtre degisiminde 350ms sonra otomatik
  // yeniden yukle - BiletBulModal.jsx ile AYNI desen (bkz. o dosyanin notu).
  useDebouncedEffect(
    () => {
      listeyiYukle();
    },
    [filtre, tarihAraligi],
    350
  );

  const gosterilecekBiletler = useMemo(() => {
    if (!serbestArama.trim()) return biletler;
    const arananMetin = serbestArama.trim().toLowerCase();
    return biletler.filter((b) =>
      [b.bilet_no, b.yolcu_ad_soyad, b.yolcu_telefon, b.yolcu_tc_kimlik_no, b.hat_adi]
        .filter(Boolean)
        .some((deger) => String(deger).toLowerCase().includes(arananMetin))
    );
  }, [biletler, serbestArama]);

  function disaAktar() {
    const aktifSutunlar = SUTUNLAR.filter((s) => gorunurSutunlar[s.anahtar]);
    const basliklar = aktifSutunlar.map((s) => s.etiket);
    const satirlar = gosterilecekBiletler.map((b) =>
      aktifSutunlar.map((s) => {
        if (s.anahtar === "pnr") return b.bilet_no || "";
        if (s.anahtar === "yolcu") return b.yolcu_ad_soyad;
        if (s.anahtar === "telefon") return b.yolcu_telefon || "";
        if (s.anahtar === "biletDetayi") return `Koltuk ${b.koltuk_no}`;
        if (s.anahtar === "tutar") return b.fiyat;
        if (s.anahtar === "durum") return b.durum === "iptal" ? "İptal" : "Aktif";
        if (s.anahtar === "satisTipi") return b.kanal === "online" ? "Web" : "Şube";
        if (s.anahtar === "satisYeri") return b.satis_yeri || "";
        if (s.anahtar === "kesimTarihi") return tarihiFormatla(b.olusturulma_tarihi);
        return "";
      })
    );
    const csvIcerik = [basliklar, ...satirlar]
      .map((satir) => satir.map((deger) => `"${String(deger).replaceAll('"', '""')}"`).join(","))
      .join("\r\n");
    // Excel'in Turkce karakterleri dogru okumasi icin UTF-8 BOM ekleniyor.
    const blob = new Blob(["﻿" + csvIcerik], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const baglanti = document.createElement("a");
    baglanti.href = url;
    baglanti.download = `biletler-${new Date().toISOString().slice(0, 10)}.csv`;
    baglanti.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="mx-auto h-full max-w-[1400px] overflow-y-auto px-6 pb-6">
      <div className="yazdirilirken-gizli">
        <h1 className="text-xl font-bold text-slate-900">Biletler</h1>
        <p className="mt-1 text-sm text-slate-500">
          Bilet kayıtlarını filtreleyin, satırdan detay modalını açın.
        </p>

        {/* Filtre satiri 1 - Ege'nin istedigi sekilde tarih/durum/pnr/
            telefon/ad/soyad/tc/sefer no, yan yana kutular. */}
        <div className="mt-5 grid grid-cols-2 gap-3 rounded-xl border border-slate-100 bg-white p-4 shadow-sm sm:grid-cols-4 lg:grid-cols-8">
          <TarihAraligiSecici deger={tarihAraligi} onDegistir={setTarihAraligi} />
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-slate-500">Durum</span>
            <select
              value={filtre.durum}
              onChange={(e) => alanGuncelle("durum", e.target.value)}
              className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-700 shadow-sm focus:border-indigo-400 focus:outline-none"
            >
              <option value="">Tümü</option>
              <option value="aktif">Aktif</option>
              <option value="iptal">İptal Edildi</option>
            </select>
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-slate-500">PNR Kodu</span>
            <input
              value={filtre.pnr}
              onChange={(e) => alanGuncelle("pnr", e.target.value)}
              placeholder="BLT-000123"
              className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-700 shadow-sm focus:border-indigo-400 focus:outline-none"
            />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-slate-500">Telefon</span>
            <input
              value={filtre.telefon}
              onChange={(e) => alanGuncelle("telefon", e.target.value)}
              className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-700 shadow-sm focus:border-indigo-400 focus:outline-none"
            />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-slate-500">Ad</span>
            <input
              value={filtre.ad}
              onChange={(e) => alanGuncelle("ad", e.target.value)}
              className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-700 shadow-sm focus:border-indigo-400 focus:outline-none"
            />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-slate-500">Soyad</span>
            <input
              value={filtre.soyad}
              onChange={(e) => alanGuncelle("soyad", e.target.value)}
              className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-700 shadow-sm focus:border-indigo-400 focus:outline-none"
            />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-slate-500">TC Kimlik</span>
            <input
              value={filtre.tc}
              onChange={(e) => alanGuncelle("tc", e.target.value)}
              className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-700 shadow-sm focus:border-indigo-400 focus:outline-none"
            />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-slate-500">Sefer No</span>
            <input
              value={filtre.seferNo}
              onChange={(e) => alanGuncelle("seferNo", e.target.value)}
              placeholder="örn. 214"
              className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-700 shadow-sm focus:border-indigo-400 focus:outline-none"
            />
          </label>
        </div>

        {/* Filtre satiri 2 - genis arama cubugu + Sutunlar/Disa Aktar/Yazdir. */}
        <div className="mt-3 flex items-center gap-2">
          <div className="relative flex-1">
            <Search size={15} strokeWidth={2.2} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              value={serbestArama}
              onChange={(e) => setSerbestArama(e.target.value)}
              placeholder="Listedeki sonuçlarda ara (PNR, yolcu, telefon, TC, hat)..."
              className="w-full rounded-md border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-700 shadow-sm focus:border-indigo-400 focus:outline-none"
            />
          </div>
          <div className="relative">
            <button
              type="button"
              onClick={() => setSutunlarAcik((onceki) => !onceki)}
              title="Sütunlar"
              className="flex h-[38px] w-[38px] items-center justify-center rounded-md border border-slate-200 bg-white text-slate-500 shadow-sm transition-colors hover:bg-slate-50"
            >
              <Columns3 size={16} strokeWidth={2.2} />
            </button>
            {sutunlarAcik && (
              <>
                <div className="fixed inset-0 z-10" onClick={() => setSutunlarAcik(false)} />
                <div className="absolute right-0 z-20 mt-1.5 w-56 rounded-lg border border-slate-100 bg-white p-2 shadow-lg">
                  <p className="px-2 py-1 text-xs font-semibold text-slate-400">Görünür Sütunlar</p>
                  {SUTUNLAR.map((s) => (
                    <label
                      key={s.anahtar}
                      className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm text-slate-700 hover:bg-slate-50"
                    >
                      <input
                        type="checkbox"
                        checked={gorunurSutunlar[s.anahtar]}
                        onChange={() => sutunuAcKapat(s.anahtar)}
                      />
                      {s.etiket}
                    </label>
                  ))}
                </div>
              </>
            )}
          </div>
          <button
            type="button"
            onClick={disaAktar}
            title="Dışa Aktar (CSV)"
            className="flex h-[38px] w-[38px] items-center justify-center rounded-md border border-slate-200 bg-white text-slate-500 shadow-sm transition-colors hover:bg-slate-50"
          >
            <Download size={16} strokeWidth={2.2} />
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            title="Yazdır"
            className="flex h-[38px] w-[38px] items-center justify-center rounded-md border border-slate-200 bg-white text-slate-500 shadow-sm transition-colors hover:bg-slate-50"
          >
            <Printer size={16} strokeWidth={2.2} />
          </button>
        </div>

        {hata && <p className="hata-mesaji mt-3">{hata}</p>}
      </div>

      <div className="mt-4 overflow-hidden rounded-xl border border-slate-100 bg-white shadow-sm">
        {yukleniyor && <p className="p-4 text-sm text-slate-500">Yükleniyor...</p>}
        {!yukleniyor && gosterilecekBiletler.length === 0 && (
          <p className="p-4 text-sm text-slate-500">Bu kriterlere uyan bilet bulunamadı.</p>
        )}
        {!yukleniyor && gosterilecekBiletler.length > 0 && (
          <div className="overflow-x-auto">
            <table className="rapor-tablosu">
              <thead>
                <tr>
                  {gorunurSutunlar.pnr && <th>PNR</th>}
                  {gorunurSutunlar.yolcu && <th>Yolcu</th>}
                  {gorunurSutunlar.telefon && <th>Telefon</th>}
                  {gorunurSutunlar.biletDetayi && <th>Bilet Detayı</th>}
                  {gorunurSutunlar.tutar && <th>Tutar</th>}
                  {gorunurSutunlar.durum && <th>Durum</th>}
                  {gorunurSutunlar.satisTipi && <th>Satış Tipi</th>}
                  {gorunurSutunlar.satisYeri && <th>Satış Yeri</th>}
                  {gorunurSutunlar.kesimTarihi && <th>Bilet Kesim Tarihi</th>}
                </tr>
              </thead>
              <tbody>
                {gosterilecekBiletler.map((bilet) => (
                  <tr
                    key={bilet.id}
                    onClick={() => detayiAc(bilet)}
                    className="cursor-pointer transition-colors hover:bg-slate-50"
                  >
                    {gorunurSutunlar.pnr && <td>{bilet.bilet_no || "—"}</td>}
                    {gorunurSutunlar.yolcu && <td>{bilet.yolcu_ad_soyad}</td>}
                    {gorunurSutunlar.telefon && <td>{bilet.yolcu_telefon || "—"}</td>}
                    {gorunurSutunlar.biletDetayi && <td>Koltuk {bilet.koltuk_no}</td>}
                    {gorunurSutunlar.tutar && <td>{fiyatiFormatla(bilet.fiyat)}</td>}
                    {gorunurSutunlar.durum && (
                      <td>
                        <DurumBadge durum={bilet.durum} />
                      </td>
                    )}
                    {gorunurSutunlar.satisTipi && <td>{bilet.kanal === "online" ? "Web" : "Şube"}</td>}
                    {gorunurSutunlar.satisYeri && <td>{bilet.satis_yeri || "—"}</td>}
                    {gorunurSutunlar.kesimTarihi && <td>{tarihiFormatla(bilet.olusturulma_tarihi)}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {!yukleniyor && biletler.length === 200 && (
          <p className="border-t border-slate-100 p-3 text-xs text-slate-400">
            İlk 200 sonuç gösteriliyor — daha kesin bulmak için filtreleri daraltın.
          </p>
        )}
      </div>

      {/* 28 Eylul 2026 (Ege, "Musteri modulu" istegi, madde 4 - "sağdan
          açılan çekmece" birebir): Kasam.jsx'teki "Detay Çekmecesi" ile AYNI
          desen - backdrop + panel HER ZAMAN DOM'da (conditional unmount
          DEGIL), transform/opacity ile animasyon; detayBileti kapanirken
          bilerek null'lanmiyor (bkz. detayiKapat() yukarida). */}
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
        {detayBileti && (
          <>
            <div className="flex items-center justify-between border-b border-slate-100 p-4">
              <h2 className="text-base font-bold text-slate-900">Bilet Detayı</h2>
              <button
                type="button"
                onClick={detayiKapat}
                className="appearance-none rounded-md border-0 bg-transparent p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600"
              >
                <X size={18} strokeWidth={2} />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-5">
              <div className="space-y-2 text-sm text-slate-700">
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">PNR</span>
                  <span className="font-semibold">{detayBileti.bilet_no || "—"}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Yolcu</span>
                  <span>{detayBileti.yolcu_ad_soyad}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Telefon</span>
                  <span>{detayBileti.yolcu_telefon || "—"}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">TC Kimlik</span>
                  <span>{detayBileti.yolcu_tc_kimlik_no || "—"}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Hat / Sefer</span>
                  <span>
                    {detayBileti.hat_adi} — {tarihiFormatla(detayBileti.sefer_kalkis_zamani)}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Koltuk No</span>
                  <span>{detayBileti.koltuk_no}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Tutar</span>
                  <span>{fiyatiFormatla(detayBileti.fiyat)}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Ödeme Yöntemi</span>
                  <span>{detayBileti.odeme_yontemi === "pos" ? "POS" : "Nakit"}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Satış Tipi</span>
                  <span>{detayBileti.kanal === "online" ? "Web" : "Şube"}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Satış Yeri</span>
                  <span>{detayBileti.satis_yeri || "—"}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Durum</span>
                  <DurumBadge durum={detayBileti.durum} />
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Kesim Tarihi</span>
                  <span>{tarihiFormatla(detayBileti.olusturulma_tarihi)}</span>
                </div>
              </div>

              {/* 28 Eylul 2026 (Ege, "Musteri modulu" istegi, madde 4 - global
                  "Kara Listeye Ekle" butonu birebir): SeferOperasyonMerkezi.
                  jsx'teki gosterilenBilet Modal'indaki AYNI ozellik - sadece
                  TC bilgisi olan VE henuz aktif kara listede OLMAYAN
                  biletlerde gorunur. */}
              {detayBileti.yolcu_tc_kimlik_no && !tcKaraListedeMi(detayBileti.yolcu_tc_kimlik_no) && (
                <div className="mt-5 border-t border-slate-100 pt-4">
                  {!karaListeFormAcik ? (
                    <button
                      type="button"
                      onClick={() => setKaraListeFormAcik(true)}
                      className="w-full rounded-md border border-red-500 px-3.5 py-2 text-sm font-semibold text-red-600 transition-colors hover:bg-red-50"
                    >
                      ⛔ Kara Listeye Ekle
                    </button>
                  ) : (
                    <div className="space-y-2">
                      <label className="flex flex-col gap-1.5">
                        <span className="text-xs font-medium text-slate-500">
                          Kara Listeye Ekleme Sebebi
                        </span>
                        <textarea
                          rows={2}
                          value={karaListeNeden}
                          onChange={(e) => setKaraListeNeden(e.target.value)}
                          placeholder="örn. sahte kimlikle bilet aldı"
                          className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-700 shadow-sm focus:border-indigo-400 focus:outline-none"
                        />
                      </label>
                      {karaListeMesaj && <p className="text-xs font-semibold text-red-600">{karaListeMesaj}</p>}
                      <div className="flex gap-2">
                        <button
                          type="button"
                          disabled={karaListeGonderiliyor}
                          onClick={karaListeyeEkleyiOnayla}
                          className="flex-1 rounded-md border-0 bg-red-600 px-3.5 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-60"
                        >
                          {karaListeGonderiliyor ? "Ekleniyor..." : "Onayla ve Ekle"}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setKaraListeFormAcik(false);
                            setKaraListeNeden("");
                            setKaraListeMesaj("");
                          }}
                          className="rounded-md border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-600 shadow-sm transition-colors hover:bg-slate-50"
                        >
                          Vazgeç
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div className="mt-5 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    detayiKapat();
                    navigate(`/gise?sefer_id=${detayBileti.sefer_id}`);
                  }}
                  className="appearance-none rounded-md border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-600 shadow-sm transition-colors hover:bg-slate-50"
                >
                  Sefer Operasyon Merkezi'ne Git
                </button>
                <button
                  type="button"
                  onClick={detayiKapat}
                  className="appearance-none rounded-md border-0 bg-blue-600 px-3.5 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-blue-700"
                >
                  Kapat
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
