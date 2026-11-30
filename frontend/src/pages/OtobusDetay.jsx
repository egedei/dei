import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Cpu, Fuel, Gauge, MapPin, ShieldCheck, Wrench } from "lucide-react";
import { useVeri } from "../context/VeriContext.jsx";
import {
  ARAC_TAKIP_META,
  OTOBUS_DURUM_META,
  OTOBUS_DURUM_SIRASI,
  OTOBUS_MODEL_SECENEKLERI,
} from "../services/filoYardimcilari.js";
import { telemetriAkisiBaslat } from "../services/telemetriServisi.js";

// 25 Eylul 2026, 3. tur (Ege, "Filo Yönetimi modülü" istegi, madde 4 -
// "Otobüs Detay ve Düzenleme Kokpiti"): Filo.jsx'teki OtobuslerListesi'nden
// bir satira tiklaninca acilan, projenin ilk gercek ":id" route'lu sayfasi
// (bkz. App.jsx'teki not).
//
// 27 Eylul 2026 (Ege, "Filo Modulleri Mimari Entegrasyonu" istegi - "Single
// Source of Truth" ilkesi): `otobusGuncelle` mock CRUD helper'i YERINE
// GERCEK `updateOtobus` (PATCH /araclar/{id}, bkz. VeriContext.jsx) - her
// alan degisikligi (Model/Kilometre/Durum/Mürettebat/Donanım) ANINDA GERCEK
// backend'e yaziliyor. Mürettebat dropdown'lari ZATEN gercek `personel`
// state'ini kullaniyordu (bu turda degismedi, bkz. soforler/muavinler
// filtreleri). Konum/Hız/Motor Sıcaklığı/Bağlantı Durumu ise
// services/telemetriServisi.js'teki simulasyondan (madde 5) - Context'e
// YAZILMIYOR.
export default function OtobusDetay() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { araclar, updateOtobus, personel } = useVeri();
  const otobus = araclar.find((o) => String(o.id) === String(id));

  const [uetdsDurum, setUetdsDurum] = useState("bos"); // "bos" | "sorgulaniyor" | "tamam"

  // Konum/Hız/Motor Sıcaklığı/Yakıt/Bağlantı Durumu - GERCEK `araclar`'dan
  // DEGIL, servis katmanindan (bkz. dosya basindaki not). `otobus` henuz
  // bulunmamis olabilecegi icin (asagidaki "bulunamadi" erken donusu) hook
  // her zaman cagrilmali - guard useEffect govdesinde.
  const [telemetryData, setTelemetryData] = useState({});
  useEffect(() => {
    if (!otobus) return undefined;
    const aboneligiIptalEt = telemetriAkisiBaslat([otobus.id], setTelemetryData);
    return aboneligiIptalEt;
  }, [otobus]);

  function geriDon() {
    navigate("/filo?view=otobusler");
  }

  if (!otobus) {
    return (
      <div className="mx-auto h-full max-w-6xl overflow-y-auto px-6 pb-6">
        <button
          type="button"
          onClick={geriDon}
          className="appearance-none border-0 bg-transparent inline-flex items-center gap-1.5 text-sm font-semibold text-slate-500 transition-colors hover:text-slate-700"
        >
          <ArrowLeft size={14} strokeWidth={2.4} />
          Otobüs Listesi
        </button>
        <p className="mt-4 bilgi-notu">Bu otobüs bulunamadı - silinmiş ya da hiç var olmamış olabilir.</p>
      </div>
    );
  }

  // 27 Eylul 2026: artik GERCEK PATCH /araclar/{id} (updateOtobus, async) -
  // hata olursa sessizce yutmuyor, konsola loglayip kullaniciyi eski
  // degerle birakiyor (temelVerileriYukle() zaten sadece basarili PATCH'ten
  // sonra cagriliyor, bkz. VeriContext.jsx::updateOtobus).
  function alanGuncelle(alan, deger) {
    updateOtobus(otobus.id, { [alan]: deger }).catch((err) => {
      console.error("Otobüs güncellenemedi:", err);
    });
  }

  // "Yetki Belgesi Kontrol" - GERCEK bir U-ETDS sorgusu YOK (bu proje
  // kapsaminda U-ETDS entegrasyonu sefer/personel bildirimleri icin var,
  // bkz. app/uetds_client.py - arac yetki belgesi sorgusu ayri, henuz
  // baglanmamis bir ozellik), bu yuzden SIMULE ediyor.
  function yetkiBelgesiKontrolEt() {
    setUetdsDurum("sorgulaniyor");
    setTimeout(() => setUetdsDurum("tamam"), 800);
  }

  // 1 Ekim 2026 (Ege: "murettebat kisminda sadece kaptan kalsin, yanindaki
  // seferde kullan da kalksin"): 2. Sofor/Host-Muavin alanlari ve "Seferde
  // Kullan" anahtarlari kaldirildi - Arac.ikinci_sofor_id/host_muavin_id
  // (+ *_seferde_kullan) alanlari backend'de DURUYOR (veri modeli
  // bozulmadi, bkz. standing "uydurma veri EKLEME degil GERCEK alan"
  // ilkesinin simetrigi: gercek ama artik bu ekrandan DUZENLENMEYEN bir
  // alani SILMIYORUZ) ama bu ekrandan artik duzenlenemiyor. `muavinler`
  // listesi bu yuzden artik gereksiz.
  const soforler = personel.filter((p) => p.gorev === "sofor" && p.aktif_mi);
  const telemetri = telemetryData[otobus.id];
  const durumMeta = OTOBUS_DURUM_META[otobus.durum] || OTOBUS_DURUM_META.aktif;
  const aracTakipMeta = ARAC_TAKIP_META[telemetri?.baglantiDurumu] || ARAC_TAKIP_META.baglanti_yok;
  const calisiyorMu = otobus.durum === "aktif";

  return (
    <div className="mx-auto h-full max-w-6xl overflow-y-auto px-6 pb-6">
      <button
        type="button"
        onClick={geriDon}
        className="appearance-none border-0 bg-transparent inline-flex items-center gap-1.5 text-sm font-semibold text-slate-500 transition-colors hover:text-slate-700"
      >
        <ArrowLeft size={14} strokeWidth={2.4} />
        Otobüs Listesi
      </button>

      <div className="mt-2 flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-bold text-slate-900">{otobus.plaka}</h1>
        <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${durumMeta.rozet}`}>
          <span className={`h-1.5 w-1.5 rounded-full ${durumMeta.nokta}`} />
          {durumMeta.etiket}
        </span>
        <span className="text-sm text-slate-400">{otobus.model || "—"}</span>
      </div>

      <div className="mt-4 grid grid-cols-12 gap-5">
        {/* Sol Sütun */}
        <div className="col-span-12 flex flex-col gap-4 lg:col-span-4">
          <div className="rounded-xl border border-slate-100 bg-white p-4 shadow-sm">
            <label className="flex flex-col gap-1">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">Plaka</span>
              <input
                type="text"
                value={otobus.plaka}
                disabled
                className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-500"
              />
            </label>

            <label className="mt-3 flex flex-col gap-1">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">Model</span>
              <select
                value={otobus.model || ""}
                onChange={(e) => alanGuncelle("model", e.target.value)}
                className="rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 shadow-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
              >
                {OTOBUS_MODEL_SECENEKLERI.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </label>

            <label className="mt-3 flex flex-col gap-1">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">Kilometre</span>
              <input
                type="number"
                min="0"
                value={otobus.km ?? 0}
                onChange={(e) => alanGuncelle("km", Number(e.target.value))}
                className="rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 shadow-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
              />
            </label>

            <div className="mt-3 flex flex-col gap-1">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">Durum</span>
              <div className="flex flex-wrap gap-1 rounded-lg bg-slate-100 p-1">
                {OTOBUS_DURUM_SIRASI.map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => alanGuncelle("durum", d)}
                    className={
                      otobus.durum === d
                        ? "flex-1 whitespace-nowrap rounded-md bg-white px-2 py-1.5 text-xs font-semibold text-indigo-600 shadow-sm transition-all"
                        : "flex-1 whitespace-nowrap rounded-md bg-transparent px-2 py-1.5 text-xs font-medium text-slate-500 transition-all hover:bg-slate-200/50 hover:text-slate-700"
                    }
                  >
                    {OTOBUS_DURUM_META[d].etiket}
                  </button>
                ))}
              </div>
            </div>
          </div>

        </div>

        {/* Sağ Sütun */}
        <div className="col-span-12 flex flex-col gap-4 lg:col-span-8">
          {/* a) UETDS Paneli */}
          <div className="rounded-xl border border-slate-100 bg-white p-4 shadow-sm">
            <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <ShieldCheck size={15} strokeWidth={2.2} className="text-slate-400" />
              UETDS
            </h3>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-slate-50 px-3 py-2.5">
              <div>
                <p className="text-sm font-semibold text-slate-700">{otobus.plaka}</p>
                <p className="text-xs text-slate-400">
                  {uetdsDurum === "tamam"
                    ? "Yetki belgesi geçerli ✓ (simüle)"
                    : uetdsDurum === "sorgulaniyor"
                      ? "Sorgulanıyor…"
                      : "Henüz sorgulanmadı"}
                </p>
              </div>
              <button
                type="button"
                onClick={yetkiBelgesiKontrolEt}
                disabled={uetdsDurum === "sorgulaniyor"}
                className="appearance-none rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-sm transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
              >
                Yetki Belgesi Kontrol
              </button>
            </div>
          </div>

          {/* b) Mürettebat Atamaları - 1 Ekim 2026 (Ege: "sadece kaptan
              kalsin, yanindaki seferde kullan da kalksin"): 2. Sofor/Host-
              Muavin secicileri + 3 "Seferde Kullan" anahtari kaldirildi,
              sade tek-alanli bir kart oldu (bkz. dosya basindaki
              `soforler` yorumu - backend alanlari DURUYOR, sadece bu
              ekrandan artik duzenlenmiyor). Ayrica: bu `kaptan_id` artik
              SeferOperasyonMerkezi.jsx'teki atama formunda plaka
              secildiginde Kaptan alanini OTOMATIK dolduran "varsayilan
              kaptan" olarak da kullaniliyor (bkz. o dosyadaki
              `aracSeciminiGuncelle` notu). */}
          <div className="rounded-xl border border-slate-100 bg-white p-4 shadow-sm">
            <h3 className="text-sm font-bold text-slate-900">Mürettebat Atamaları</h3>
            <label className="mt-3 flex flex-col gap-1">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">Kaptan</span>
              <select
                value={otobus.kaptan_id ?? ""}
                onChange={(e) => alanGuncelle("kaptan_id", e.target.value ? Number(e.target.value) : null)}
                className="rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 shadow-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
              >
                <option value="">Seçilmedi</option>
                {soforler.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.ad_soyad}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {/* c) Canlı Sistem Paneli - 1 Ekim 2026, 2. tur (Ege: "ustteki
              degisiklik istedigim gibi olmadi, sayfanin ust tarafi cok
              bos kaldi, Donanim Ozelliklerini tamamen kaldir, boylece
              eski haliyle yatay sigar"): Donanim Ozellikleri kaldirilinca
              sag sutunda acilan bosluga bu panel geri tasindi (eskiden
              buradaydi, ayni gun icinde bir onceki turda sol sutuna
              tasinmisti - o tasima burayi bosaltip sol sutunu tasirmisti,
              simdi Donanim'in yokluguyla burasi dogal yeri). Telemetri
              grid'i de genis sutuna uygun `sm:grid-cols-4`'e geri dondu. */}
          <div className="rounded-xl border border-slate-800 bg-gradient-to-br from-slate-900 to-slate-800 p-4 text-white shadow-lg">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 text-sm font-bold">
                <Cpu size={15} strokeWidth={2.2} />
                Canlı Sistem Paneli
              </h3>
              <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${aracTakipMeta.rozet}`}>
                <span className={`h-1.5 w-1.5 rounded-full ${aracTakipMeta.nokta}`} />
                {aracTakipMeta.etiket}
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-400">
              Simüle edilmiş telemetri önizlemesi - gerçek GPS/bakım entegrasyonu bağlandığında canlı veriye döner.
            </p>
            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <TelemetriKarti
                Ikon={Gauge}
                etiket="Anlık Hız"
                deger={calisiyorMu && telemetri ? `${telemetri.hiz} km/s` : "0 km/s"}
              />
              <TelemetriKarti Ikon={Fuel} etiket="Yakıt Seviyesi" deger={telemetri ? `%${telemetri.yakitYuzdesi}` : "—"} />
              <TelemetriKarti
                Ikon={Wrench}
                etiket="Motor Sıcaklığı"
                deger={telemetri ? `${telemetri.motorSicakligi}°C` : "—"}
              />
              <TelemetriKarti
                Ikon={MapPin}
                etiket="Son Konum"
                deger={telemetri ? `${telemetri.sonKonumDakika} dk önce` : "—"}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function TelemetriKarti({ Ikon, etiket, deger }) {
  return (
    <div className="rounded-lg bg-white/10 p-3">
      <div className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-slate-400">
        <Ikon size={12} strokeWidth={2.2} />
        {etiket}
      </div>
      <p className="mt-1 text-base font-bold text-white">{deger}</p>
    </div>
  );
}
