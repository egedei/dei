import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { AlertTriangle, Plus, RefreshCw, Search, Truck, X } from "lucide-react";
import { useVeri } from "../context/VeriContext.jsx";
import TarihGirisi from "../components/TarihGirisi.jsx";
import {
  ARAC_TAKIP_META,
  CINSIYET_SECENEKLERI,
  OTOBUS_DURUM_META,
  OTOBUS_DURUM_SIRASI,
  OTOBUS_MODEL_SECENEKLERI,
  OTOBUS_MODEL_VARYANTLARI,
  OTOBUS_MULKIYET_SECENEKLERI,
  PERSONEL_GOREV_SECENEKLERI,
  tarihiKisaFormatla,
  tarihiYaklasiyorMu,
} from "../services/filoYardimcilari.js";
import { telemetriAkisiBaslat } from "../services/telemetriServisi.js";

// 25 Eylul 2026, 3. tur (Ege, "Filo Yönetimi modülü" istegi): eskiden bu
// dosya SADECE arac ekleme/duzenleme yapan tek bir sayfaydi (gercek
// backend'e bagli, bkz. dosyanin eski notu). Artik Kasa.jsx/Seferler.jsx
// gibi ayni route'u `?view=` sorgu parametresiyle 3 sekmeye (Otobüsler/
// Personeller/Araç Takip) bolen bir "kapı" sayfası - navigasyon Layout.jsx'
// teki yeni "Filo" altOgeler akordeonundan geliyor.
//
// 27 Eylul 2026 (Ege, "Filo Modulleri Mimari Entegrasyonu" istegi - "Single
// Source of Truth" ilkesi): onceki turun mock `otobusler` state'i ve
// izole/salt-okunur Personeller sekmesi SILINDI. Otobüsler artik GERCEK
// `araclar` state'ine (migration 0038) `addOtobus`/`updateOtobus` ile
// yaziyor - Gişe/Seferler/İade'nin "Otobüs Seç" dropdown'lariyla AYNI
// kaynak, yeni eklenen bir arac o ekranlarda ANINDA cikiyor (VeriContext'teki
// tek `temelVerileriYukle()` tazelemesi sayesinde). Personeller de artik
// gercek CRUD alabiliyor (`addPersonel`). Araç Takip sekmesindeki Konum/
// Hız/Son Güncelleme ise BILINCLI OLARAK Context'e YAZILMADI - ayri bir
// "servis katmani" simulasyonundan (services/telemetriServisi.js) geliyor,
// yarin gercek GPS/telemetri baglaninca sadece o dosyanin ici degisecek.
export default function Filo() {
  const [searchParams] = useSearchParams();
  const view = searchParams.get("view") || "otobusler";

  if (view === "personeller") return <PersonellerListesi />;
  if (view === "arac-takip") return <AracTakipOnizleme />;
  return <OtobuslerListesi />;
}

const FILTRE_SELECT_SINIFI =
  "rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 shadow-sm transition-shadow focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/50";

const GIRIS_SINIFI =
  "rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 shadow-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/50";

function DurumRozeti({ durum }) {
  const meta = OTOBUS_DURUM_META[durum] || OTOBUS_DURUM_META.aktif;
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${meta.rozet}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${meta.nokta}`} />
      {meta.etiket}
    </span>
  );
}

function AracTakipRozeti({ durum }) {
  const meta = ARAC_TAKIP_META[durum] || ARAC_TAKIP_META.baglanti_yok;
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${meta.rozet}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${meta.nokta}`} />
      {meta.etiket}
    </span>
  );
}

function OtobuslerListesi() {
  const { araclar, addOtobus } = useVeri();
  const navigate = useNavigate();

  // 27 Eylul 2026 (Filo Mimari Entegrasyonu, madde 5): Konum/Hız/Bağlantı
  // durumu artik GERCEK `araclar`'dan DEGIL, simule edilmis "servis
  // katmani"ndan (bkz. dosya basindaki not) - `araclar` degistikce (yeni
  // arac eklenince) abonelik yenilenir.
  const [telemetryData, setTelemetryData] = useState({});
  useEffect(() => {
    const aboneligiIptalEt = telemetriAkisiBaslat(
      araclar.map((a) => a.id),
      setTelemetryData
    );
    return aboneligiIptalEt;
  }, [araclar]);

  const [filtreDurum, setFiltreDurum] = useState("");
  const [filtreModel, setFiltreModel] = useState("");
  const [filtreMulkiyet, setFiltreMulkiyet] = useState("");
  const [filtreAracTakip, setFiltreAracTakip] = useState("");
  const [arama, setArama] = useState("");

  const [senkronDurumu, setSenkronDurumu] = useState(""); // "" | "senkronize-ediliyor" | "tamamlandi"

  const [eklemeModalAcik, setEklemeModalAcik] = useState(false);
  const [eklemeForm, setEklemeForm] = useState({
    plaka: "",
    modelVaryantId: OTOBUS_MODEL_VARYANTLARI[0].id,
    model: `${OTOBUS_MODEL_VARYANTLARI[0].marka} ${OTOBUS_MODEL_VARYANTLARI[0].model}`,
    koltukDuzeni: OTOBUS_MODEL_VARYANTLARI[0].koltukDuzeni,
    koltukSayisi: String(OTOBUS_MODEL_VARYANTLARI[0].koltukSayisi),
    mulkiyet: OTOBUS_MULKIYET_SECENEKLERI[0],
    km: "",
  });
  const [eklemeHata, setEklemeHata] = useState("");
  const [kaydediliyor, setKaydediliyor] = useState(false);

  // 1 Ekim 2026 (Ege: "model eklenince koltuk duzeni de degissin"): Model
  // dropdown'u artik katalogdan (OTOBUS_MODEL_VARYANTLARI) tek bir
  // marka+model+duzen+kapasite VARYANTI seciyor - secim yapildiginda
  // Model/Koltuk Duzeni/Koltuk Sayisi UCU DE otomatik doluyor.
  // 2 Ekim 2026, 2. tur (Ege: "model secilirse koltuk duzeni/sayisi
  // degistirilebilir olmamali"): eskiden ucu de "varsayilan + ustune
  // yazilabilir" idi - artik SADECE Model alani boyle davraniyor, Koltuk
  // Duzeni/Sayisi gercek bir model secili oldugu surece KILITLI (bkz. JSX'teki
  // disabled={modelVaryantId !== "ozel"}). "ozel" secilirse (listede olmayan
  // bir otobus) alanlar BOSALTILIR/acilir, kullanici hepsini elle girer.
  function modelSeciminiGuncelle(varyantId) {
    if (varyantId === "ozel") {
      setEklemeForm((onceki) => ({ ...onceki, modelVaryantId: "ozel", model: "", koltukDuzeni: "2+1" }));
      return;
    }
    const varyant = OTOBUS_MODEL_VARYANTLARI.find((v) => v.id === varyantId);
    if (!varyant) return;
    setEklemeForm((onceki) => ({
      ...onceki,
      modelVaryantId: varyantId,
      model: `${varyant.marka} ${varyant.model}`,
      koltukDuzeni: varyant.koltukDuzeni,
      koltukSayisi: String(varyant.koltukSayisi),
    }));
  }

  // "Araç Takiplerini Senkronize Et" - GERCEK bir GPS/telemetri
  // entegrasyonu YOK (proje kapsaminda mevcut government-mandated
  // telemetriye ileride baglanacak), bu yuzden veriyi DEGISTIRMIYOR - sadece
  // bir senkronizasyon akisini simule eden kisa bir durum gecisi (servis
  // katmani zaten kendi basina 4 saniyede bir tazeleniyor).
  function senkronizeEt() {
    setSenkronDurumu("senkronize-ediliyor");
    setTimeout(() => setSenkronDurumu("tamamlandi"), 700);
  }

  function eklemeFormunuGuncelle(alan, deger) {
    setEklemeForm((onceki) => ({ ...onceki, [alan]: deger }));
  }

  // 27 Eylul 2026 (Filo Mimari Entegrasyonu, madde 1+3): artik GERCEK POST
  // /araclar cagrisi (addOtobus, bkz. VeriContext.jsx) - camelCase form
  // alanlari burada backend'in snake_case AracOlustur semasina cevriliyor.
  async function otobusuEkle(e) {
    e.preventDefault();
    setEklemeHata("");
    if (!eklemeForm.plaka.trim() || !eklemeForm.model.trim() || !eklemeForm.koltukSayisi) {
      setEklemeHata("Plaka, model ve koltuk sayısı zorunlu.");
      return;
    }
    setKaydediliyor(true);
    try {
      await addOtobus({
        plaka: eklemeForm.plaka.trim(),
        model: eklemeForm.model.trim(),
        // 1 Ekim 2026: eskiden koltuk_duzeni BURADA HIC GONDERILMIYORDU -
        // AracOlustur semasinin "2+1" varsayilanina duseyordu, secilen
        // model/koltuk sayisi 2+2 olsa bile (bkz. filoYardimcilari.js'teki
        // katalog yorumu) - artik formdaki gercek deger gonderiliyor.
        koltuk_duzeni: eklemeForm.koltukDuzeni,
        koltuk_sayisi: Number(eklemeForm.koltukSayisi),
        mulkiyet: eklemeForm.mulkiyet,
        km: eklemeForm.km ? Number(eklemeForm.km) : 0,
      });
      setEklemeModalAcik(false);
      setEklemeForm({
        plaka: "",
        modelVaryantId: OTOBUS_MODEL_VARYANTLARI[0].id,
        model: `${OTOBUS_MODEL_VARYANTLARI[0].marka} ${OTOBUS_MODEL_VARYANTLARI[0].model}`,
        koltukDuzeni: OTOBUS_MODEL_VARYANTLARI[0].koltukDuzeni,
        koltukSayisi: String(OTOBUS_MODEL_VARYANTLARI[0].koltukSayisi),
        mulkiyet: OTOBUS_MULKIYET_SECENEKLERI[0],
        km: "",
      });
    } catch (err) {
      setEklemeHata(err.message || "Otobüs eklenemedi.");
    } finally {
      setKaydediliyor(false);
    }
  }

  const aramaMetni = arama.trim().toLowerCase();
  const filtrelenmisOtobusler = araclar.filter((o) => {
    if (filtreDurum && o.durum !== filtreDurum) return false;
    if (filtreModel && o.model !== filtreModel) return false;
    if (filtreMulkiyet && o.mulkiyet !== filtreMulkiyet) return false;
    if (filtreAracTakip && telemetryData[o.id]?.baglantiDurumu !== filtreAracTakip) return false;
    if (aramaMetni && !`${o.plaka} ${o.model || ""}`.toLowerCase().includes(aramaMetni)) return false;
    return true;
  });

  return (
    <div className="mx-auto h-full max-w-6xl overflow-y-auto px-6 pb-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-bold text-slate-900">Otobüsler</h1>
        <div className="flex flex-wrap items-center gap-2">
          {senkronDurumu && (
            <span className="text-xs font-medium text-slate-400">
              {senkronDurumu === "senkronize-ediliyor" ? "Senkronize ediliyor…" : "Son senkronizasyon: az önce ✓"}
            </span>
          )}
          <button
            type="button"
            onClick={senkronizeEt}
            disabled={senkronDurumu === "senkronize-ediliyor"}
            className="inline-flex items-center gap-1.5 appearance-none rounded-md border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700 shadow-sm transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <RefreshCw
              size={14}
              strokeWidth={2.2}
              className={senkronDurumu === "senkronize-ediliyor" ? "animate-spin" : ""}
            />
            Araç Takiplerini Senkronize Et
          </button>
          <button
            type="button"
            onClick={() => setEklemeModalAcik(true)}
            className="inline-flex items-center gap-1.5 appearance-none rounded-md border-0 bg-blue-600 px-3 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-blue-700"
          >
            <Plus size={14} strokeWidth={2.4} />
            Yeni Otobüs Ekle
          </button>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-3 rounded-xl bg-white p-4 shadow-sm">
        <select value={filtreDurum} onChange={(e) => setFiltreDurum(e.target.value)} className={FILTRE_SELECT_SINIFI}>
          <option value="">Tüm durumlar</option>
          {OTOBUS_DURUM_SIRASI.map((d) => (
            <option key={d} value={d}>
              {OTOBUS_DURUM_META[d].etiket}
            </option>
          ))}
        </select>
        <select value={filtreModel} onChange={(e) => setFiltreModel(e.target.value)} className={FILTRE_SELECT_SINIFI}>
          <option value="">Tüm modeller</option>
          {OTOBUS_MODEL_SECENEKLERI.map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </select>
        <select
          value={filtreMulkiyet}
          onChange={(e) => setFiltreMulkiyet(e.target.value)}
          className={FILTRE_SELECT_SINIFI}
        >
          <option value="">Tüm sahipler</option>
          {OTOBUS_MULKIYET_SECENEKLERI.map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </select>
        <select
          value={filtreAracTakip}
          onChange={(e) => setFiltreAracTakip(e.target.value)}
          className={FILTRE_SELECT_SINIFI}
        >
          <option value="">Tüm araç takip durumları</option>
          {Object.entries(ARAC_TAKIP_META).map(([anahtar, meta]) => (
            <option key={anahtar} value={anahtar}>
              {meta.etiket}
            </option>
          ))}
        </select>
        <div className="relative ml-auto">
          <Search
            size={15}
            strokeWidth={2}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
          />
          <input
            type="text"
            placeholder="Plaka veya model ara…"
            value={arama}
            onChange={(e) => setArama(e.target.value)}
            className="rounded-md border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-700 shadow-sm transition-shadow focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
          />
        </div>
      </div>

      <div className="mt-4 overflow-hidden rounded-xl border border-slate-100 bg-white shadow-sm">
        <table className="rapor-tablosu">
          <thead>
            <tr>
              <th>Plaka</th>
              <th>Araç Takip</th>
              <th>Durum</th>
              <th>Model</th>
              <th>Koltuk</th>
              <th>Mülkiyet</th>
              <th>Son Bakım</th>
              <th>Gelecek Bakım</th>
            </tr>
          </thead>
          <tbody>
            {filtrelenmisOtobusler.length === 0 && (
              <tr>
                <td colSpan={8} className="bilgi-notu text-center">
                  Filtrelere uyan otobüs bulunamadı.
                </td>
              </tr>
            )}
            {filtrelenmisOtobusler.map((o) => {
              const uyariVar = tarihiYaklasiyorMu(o.gelecek_bakim_tarihi);
              return (
                <tr
                  key={o.id}
                  onClick={() => navigate(`/filo/otobus/${o.id}`)}
                  className="cursor-pointer border-b border-slate-200 transition-colors last:border-b-0 hover:bg-slate-50"
                >
                  <td className="font-semibold text-slate-800">{o.plaka}</td>
                  <td>
                    <AracTakipRozeti durum={telemetryData[o.id]?.baglantiDurumu} />
                  </td>
                  <td>
                    <DurumRozeti durum={o.durum} />
                  </td>
                  <td>{o.model || "—"}</td>
                  <td>{o.koltuk_sayisi}</td>
                  <td>{o.mulkiyet || "—"}</td>
                  <td>{tarihiKisaFormatla(o.son_bakim_tarihi)}</td>
                  <td className={uyariVar ? "font-bold text-red-600" : ""}>
                    {uyariVar && <AlertTriangle size={13} strokeWidth={2.4} className="mr-1 inline-block" />}
                    {tarihiKisaFormatla(o.gelecek_bakim_tarihi)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {eklemeModalAcik && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          onClick={() => setEklemeModalAcik(false)}
        >
          <div className="w-full max-w-md rounded-xl bg-white p-5 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between gap-3">
              <h3 className="text-sm font-bold text-slate-900">Yeni Otobüs Ekle</h3>
              <button
                type="button"
                onClick={() => setEklemeModalAcik(false)}
                className="appearance-none border-0 bg-transparent shrink-0 rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X size={16} />
              </button>
            </div>
            <form onSubmit={otobusuEkle} className="mt-4 flex flex-col gap-3">
              <label className="flex flex-col gap-1">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">Plaka</span>
                <input
                  type="text"
                  value={eklemeForm.plaka}
                  onChange={(e) => eklemeFormunuGuncelle("plaka", e.target.value)}
                  placeholder="34 ES 011"
                  className={GIRIS_SINIFI}
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">Model</span>
                <select
                  value={eklemeForm.modelVaryantId}
                  onChange={(e) => modelSeciminiGuncelle(e.target.value)}
                  className={GIRIS_SINIFI}
                >
                  {Object.entries(
                    OTOBUS_MODEL_VARYANTLARI.reduce((gruplar, v) => {
                      if (!gruplar[v.marka]) gruplar[v.marka] = [];
                      gruplar[v.marka].push(v);
                      return gruplar;
                    }, {})
                  ).map(([marka, varyantlar]) => (
                    <optgroup key={marka} label={marka}>
                      {varyantlar.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.etiket}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                  <option value="ozel">Diğer (Elle Gir)</option>
                </select>
              </label>
              {eklemeForm.modelVaryantId === "ozel" && (
                <label className="flex flex-col gap-1">
                  <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">Model Adı</span>
                  <input
                    type="text"
                    value={eklemeForm.model}
                    onChange={(e) => eklemeFormunuGuncelle("model", e.target.value)}
                    placeholder="Örn. Scania Touring"
                    className={GIRIS_SINIFI}
                  />
                </label>
              )}
              {/* 2 Ekim 2026 (Ege: "model secilirse koltuk duzeni/sayisi
                  degistirilebilir olmamali, bu kutular sadece Diger
                  secenegi secilirse kullanilir olmali"): eskiden "varsayilan
                  + ustune yazilabilir" deseniydi (kaptan otomatik doldurma
                  ile ayni yaklasim) - artik katalogdan gercek bir model
                  secili oldugu surece bu iki alan KILITLI, sadece
                  modelVaryantId === "ozel" iken acik. */}
              <div className="grid grid-cols-2 gap-3">
                <label className="flex flex-col gap-1">
                  <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">Koltuk Düzeni</span>
                  <div
                    className={`flex gap-1 rounded-lg bg-slate-100 p-1 ${
                      eklemeForm.modelVaryantId !== "ozel" ? "opacity-60" : ""
                    }`}
                  >
                    {["2+1", "2+2"].map((d) => (
                      <button
                        key={d}
                        type="button"
                        disabled={eklemeForm.modelVaryantId !== "ozel"}
                        onClick={() => eklemeFormunuGuncelle("koltukDuzeni", d)}
                        className={
                          (eklemeForm.koltukDuzeni === d
                            ? "flex-1 appearance-none border-0 rounded-md bg-white px-2 py-1.5 text-xs font-semibold text-indigo-600 shadow-sm transition-all"
                            : "flex-1 appearance-none border-0 rounded-md bg-transparent px-2 py-1.5 text-xs font-medium text-slate-500 transition-all hover:bg-slate-200/50 hover:text-slate-700") +
                          " disabled:cursor-not-allowed disabled:hover:bg-transparent"
                        }
                      >
                        {d}
                      </button>
                    ))}
                  </div>
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">Koltuk Sayısı</span>
                  <input
                    type="number"
                    min="1"
                    disabled={eklemeForm.modelVaryantId !== "ozel"}
                    value={eklemeForm.koltukSayisi}
                    onChange={(e) => eklemeFormunuGuncelle("koltukSayisi", e.target.value)}
                    className={`${GIRIS_SINIFI} disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500`}
                  />
                </label>
              </div>
              <label className="flex flex-col gap-1">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">Kilometre</span>
                <input
                  type="number"
                  min="0"
                  value={eklemeForm.km}
                  onChange={(e) => eklemeFormunuGuncelle("km", e.target.value)}
                  placeholder="0"
                  className={GIRIS_SINIFI}
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">Mülkiyet</span>
                <select
                  value={eklemeForm.mulkiyet}
                  onChange={(e) => eklemeFormunuGuncelle("mulkiyet", e.target.value)}
                  className={GIRIS_SINIFI}
                >
                  {OTOBUS_MULKIYET_SECENEKLERI.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </label>
              {eklemeHata && <p className="hata-mesaji">{eklemeHata}</p>}
              <div className="mt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEklemeModalAcik(false)}
                  className="appearance-none rounded-md border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-600 shadow-sm transition-colors hover:bg-slate-50"
                >
                  Vazgeç
                </button>
                <button
                  type="submit"
                  disabled={kaydediliyor}
                  className="appearance-none rounded-md border-0 bg-blue-600 px-3.5 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {kaydediliyor ? "Ekleniyor…" : "Ekle"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

// 27 Eylul 2026 (Ege, "Filo Modulleri Mimari Entegrasyonu" istegi, madde 2):
// Personeller sekmesi zaten GERCEK `personel` verisiyle calisiyordu (bkz.
// Hafta 8'den beri POST/GET/PATCH /personel), sadece ekleme formu yoktu -
// artik "+ Yeni Personel Ekle" GERCEK POST /personel'e yaziyor.
function PersonellerListesi() {
  const { personel, addPersonel } = useVeri();
  const navigate = useNavigate();

  // 1 Ekim 2026 (Ege: "sirkete giris tarihi" bilgi olarak gosterilsin, ama
  // zorunlu alan listesinde degildi): yeni personel BUGUN ise basliyor
  // varsayimi makul bir on-dolum - "varsayilan + ustune yazilabilir" deseni
  // (model/kaptan otomatik doldurma ile AYNI yaklasim), Kaydet'e kadar
  // serbestce degistirilebilir.
  const bugununTarihi = new Date().toISOString().slice(0, 10);

  const [eklemeModalAcik, setEklemeModalAcik] = useState(false);
  const [eklemeForm, setEklemeForm] = useState({
    adSoyad: "",
    gorevEtiketi: PERSONEL_GOREV_SECENEKLERI[0].etiket,
    telefon: "",
    tcKimlik: "",
    cinsiyet: CINSIYET_SECENEKLERI[0].kod,
    dogumTarihi: "",
    girisTarihi: bugununTarihi,
    belgeGecerlilik: "",
  });
  const [eklemeHata, setEklemeHata] = useState("");
  const [kaydediliyor, setKaydediliyor] = useState(false);

  function eklemeFormunuGuncelle(alan, deger) {
    setEklemeForm((onceki) => ({ ...onceki, [alan]: deger }));
  }

  // "Kaptan" ve "2. Şoför" ikisi de gercek `gorev: "sofor"`e yaziyor (bkz.
  // filoYardimcilari.js::PERSONEL_GOREV_SECENEKLERI notu - OtobusDetay'in
  // Mürettebat Atamaları paneli zaten AYNI havuzdan ikisini de dolduruyor).
  async function personeliEkle(e) {
    e.preventDefault();
    setEklemeHata("");
    // 1 Ekim 2026 (Ege: "kayit esnasinda Telefon no, Tc, son gecerlilik
    // tarihi, dogum tarihi zorunlu olmali"): Sirkete Giris Tarihi bu listede
    // YOK (varsayilani zaten bugun, zorunlu tutulmadi).
    if (
      !eklemeForm.adSoyad.trim() ||
      !eklemeForm.telefon.trim() ||
      !eklemeForm.tcKimlik.trim() ||
      !eklemeForm.belgeGecerlilik ||
      !eklemeForm.dogumTarihi
    ) {
      setEklemeHata("Ad Soyad, Telefon, TC Kimlik, Belge Geçerlilik Tarihi ve Doğum Tarihi zorunlu.");
      return;
    }
    const secilenGorev = PERSONEL_GOREV_SECENEKLERI.find((g) => g.etiket === eklemeForm.gorevEtiketi);
    setKaydediliyor(true);
    try {
      await addPersonel({
        ad_soyad: eklemeForm.adSoyad.trim(),
        gorev: secilenGorev?.gorev || "sofor",
        telefon: eklemeForm.telefon.trim(),
        tc_kimlik_no: eklemeForm.tcKimlik.trim(),
        cinsiyet: eklemeForm.cinsiyet,
        dogum_tarihi: eklemeForm.dogumTarihi,
        ise_baslama_tarihi: eklemeForm.girisTarihi || undefined,
        belge_gecerlilik_tarihi: eklemeForm.belgeGecerlilik,
      });
      setEklemeModalAcik(false);
      setEklemeForm({
        adSoyad: "",
        gorevEtiketi: PERSONEL_GOREV_SECENEKLERI[0].etiket,
        telefon: "",
        tcKimlik: "",
        cinsiyet: CINSIYET_SECENEKLERI[0].kod,
        dogumTarihi: "",
        girisTarihi: bugununTarihi,
        belgeGecerlilik: "",
      });
    } catch (err) {
      setEklemeHata(err.message || "Personel eklenemedi.");
    } finally {
      setKaydediliyor(false);
    }
  }

  return (
    <div className="mx-auto h-full max-w-6xl overflow-y-auto px-6 pb-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Personeller</h1>
          <p className="mt-1 text-sm text-slate-500">
            Şoför ve muavin kadrosu - gerçek personel kayıtları. Belge geçerlilik tarihine 7 günden az kalmış veya
            geçmiş personel kırmızı işaretlenir.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setEklemeModalAcik(true)}
          className="inline-flex shrink-0 items-center gap-1.5 appearance-none rounded-md border-0 bg-blue-600 px-3 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-blue-700"
        >
          <Plus size={14} strokeWidth={2.4} />
          Yeni Personel Ekle
        </button>
      </div>

      <div className="mt-4 overflow-hidden rounded-xl border border-slate-100 bg-white shadow-sm">
        <table className="rapor-tablosu">
          <thead>
            <tr>
              <th>Ad Soyad</th>
              <th>Görev</th>
              <th>Telefon</th>
              <th>TC Kimlik No</th>
              <th>Belge Geçerlilik Tarihi</th>
              <th>Durum</th>
            </tr>
          </thead>
          <tbody>
            {personel.length === 0 && (
              <tr>
                <td colSpan={6} className="bilgi-notu text-center">
                  Henüz kayıtlı personel yok.
                </td>
              </tr>
            )}
            {personel.map((p) => {
              const uyariVar = tarihiYaklasiyorMu(p.belge_gecerlilik_tarihi);
              return (
                <tr
                  key={p.id}
                  onClick={() => navigate(`/filo/personel/${p.id}`)}
                  className="cursor-pointer border-b border-slate-200 transition-colors last:border-b-0 hover:bg-slate-50"
                >
                  <td className="font-semibold text-slate-800">{p.ad_soyad}</td>
                  <td>
                    <span
                      className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold ${
                        p.gorev === "sofor" ? "bg-indigo-50 text-indigo-700" : "bg-teal-50 text-teal-700"
                      }`}
                    >
                      {p.gorev === "sofor" ? "Şoför" : "Muavin"}
                    </span>
                  </td>
                  <td>{p.telefon}</td>
                  <td>{p.tc_kimlik_no || "—"}</td>
                  <td className={uyariVar ? "font-bold text-red-600" : ""}>
                    {uyariVar && <AlertTriangle size={13} strokeWidth={2.4} className="mr-1 inline-block" />}
                    {tarihiKisaFormatla(p.belge_gecerlilik_tarihi)}
                  </td>
                  <td>
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${
                        p.aktif_mi ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"
                      }`}
                    >
                      <span className={`h-1.5 w-1.5 rounded-full ${p.aktif_mi ? "bg-emerald-500" : "bg-slate-400"}`} />
                      {p.aktif_mi ? "Aktif" : "Pasif"}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {eklemeModalAcik && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          onClick={() => setEklemeModalAcik(false)}
        >
          <div className="w-full max-w-md rounded-xl bg-white p-5 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between gap-3">
              <h3 className="text-sm font-bold text-slate-900">Yeni Personel Ekle</h3>
              <button
                type="button"
                onClick={() => setEklemeModalAcik(false)}
                className="appearance-none border-0 bg-transparent shrink-0 rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X size={16} />
              </button>
            </div>
            <form onSubmit={personeliEkle} className="mt-4 flex flex-col gap-3">
              <label className="flex flex-col gap-1">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">Ad Soyad</span>
                <input
                  type="text"
                  value={eklemeForm.adSoyad}
                  onChange={(e) => eklemeFormunuGuncelle("adSoyad", e.target.value)}
                  placeholder="Ahmet Yılmaz"
                  className={GIRIS_SINIFI}
                />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="flex flex-col gap-1">
                  <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">Görev</span>
                  <select
                    value={eklemeForm.gorevEtiketi}
                    onChange={(e) => eklemeFormunuGuncelle("gorevEtiketi", e.target.value)}
                    className={GIRIS_SINIFI}
                  >
                    {PERSONEL_GOREV_SECENEKLERI.map((g) => (
                      <option key={g.etiket} value={g.etiket}>
                        {g.etiket}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">Cinsiyet</span>
                  <select
                    value={eklemeForm.cinsiyet}
                    onChange={(e) => eklemeFormunuGuncelle("cinsiyet", e.target.value)}
                    className={GIRIS_SINIFI}
                  >
                    {CINSIYET_SECENEKLERI.map((c) => (
                      <option key={c.kod} value={c.kod}>
                        {c.etiket}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <label className="flex flex-col gap-1">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">Telefon</span>
                <input
                  type="text"
                  value={eklemeForm.telefon}
                  onChange={(e) => eklemeFormunuGuncelle("telefon", e.target.value)}
                  placeholder="0555 123 45 67"
                  className={GIRIS_SINIFI}
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">TC Kimlik No</span>
                <input
                  type="text"
                  value={eklemeForm.tcKimlik}
                  onChange={(e) => eklemeFormunuGuncelle("tcKimlik", e.target.value)}
                  maxLength={11}
                  className={GIRIS_SINIFI}
                />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="flex flex-col gap-1">
                  <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">Doğum Tarihi</span>
                  <TarihGirisi
                    value={eklemeForm.dogumTarihi}
                    onChange={(yeniDeger) => eklemeFormunuGuncelle("dogumTarihi", yeniDeger)}
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Şirkete Giriş Tarihi
                  </span>
                  <TarihGirisi
                    value={eklemeForm.girisTarihi}
                    onChange={(yeniDeger) => eklemeFormunuGuncelle("girisTarihi", yeniDeger)}
                  />
                </label>
              </div>
              <label className="flex flex-col gap-1">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Belge Geçerlilik Tarihi
                </span>
                <TarihGirisi
                  value={eklemeForm.belgeGecerlilik}
                  onChange={(yeniDeger) => eklemeFormunuGuncelle("belgeGecerlilik", yeniDeger)}
                />
              </label>
              {eklemeHata && <p className="hata-mesaji">{eklemeHata}</p>}
              <div className="mt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEklemeModalAcik(false)}
                  className="appearance-none rounded-md border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-600 shadow-sm transition-colors hover:bg-slate-50"
                >
                  Vazgeç
                </button>
                <button
                  type="submit"
                  disabled={kaydediliyor}
                  className="appearance-none rounded-md border-0 bg-blue-600 px-3.5 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {kaydediliyor ? "Ekleniyor…" : "Ekle"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

// 25 Eylul 2026, 3. tur: Araç Takip sekmesi - gercek GPS/telemetri
// entegrasyonu (proje notlarindaki "mevcut government-mandated telemetri"
// ile) ayri, gelecekteki bir istek. Plaka/Durum GERCEK `araclar`'dan,
// Konum/Hız/Bağlantı ise services/telemetriServisi.js'teki simulasyondan.
function AracTakipOnizleme() {
  const { araclar } = useVeri();

  const [telemetryData, setTelemetryData] = useState({});
  useEffect(() => {
    const aboneligiIptalEt = telemetriAkisiBaslat(
      araclar.map((a) => a.id),
      setTelemetryData
    );
    return aboneligiIptalEt;
  }, [araclar]);

  return (
    <div className="mx-auto h-full max-w-6xl overflow-y-auto px-6 pb-6">
      <h1 className="text-xl font-bold text-slate-900">Araç Takip</h1>
      <div className="mt-3 flex items-start gap-2 rounded-lg border border-indigo-100 bg-indigo-50 px-4 py-3 text-sm text-indigo-700">
        <Truck size={16} strokeWidth={2.2} className="mt-0.5 shrink-0" />
        <span>
          Bu panel, filonun mevcut zorunlu telemetri sistemine gerçek zamanlı bağlandığında canlı konum/hız verisi
          gösterecek. Şimdilik bağlantı durumunu (simüle edilmiş servis katmanı) önizliyor.
        </span>
      </div>

      <div className="mt-4 overflow-hidden rounded-xl border border-slate-100 bg-white shadow-sm">
        <table className="rapor-tablosu">
          <thead>
            <tr>
              <th>Plaka</th>
              <th>Durum</th>
              <th>Araç Takip</th>
              <th>Son Konum Güncellemesi</th>
            </tr>
          </thead>
          <tbody>
            {araclar.map((arac) => {
              const telemetri = telemetryData[arac.id];
              return (
                <tr key={arac.id} className="border-b border-slate-200 transition-colors last:border-b-0 hover:bg-slate-50">
                  <td className="font-semibold text-slate-800">{arac.plaka}</td>
                  <td>
                    <DurumRozeti durum={arac.durum} />
                  </td>
                  <td>
                    <AracTakipRozeti durum={telemetri?.baglantiDurumu} />
                  </td>
                  <td>
                    {!telemetri
                      ? "—"
                      : telemetri.baglantiDurumu === "baglanti_yok"
                        ? "—"
                        : `${telemetri.sonKonumDakika} dakika önce`}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
