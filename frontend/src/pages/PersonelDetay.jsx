import { useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Calendar, IdCard, Phone } from "lucide-react";
import { useVeri } from "../context/VeriContext.jsx";
import TarihGirisi from "../components/TarihGirisi.jsx";
import {
  CINSIYET_SECENEKLERI,
  PERSONEL_GOREV_SECENEKLERI,
  tarihiYaklasiyorMu,
  yasHesapla,
} from "../services/filoYardimcilari.js";

// 1 Ekim 2026 (Ege, "Personeller" istegi): OtobusDetay.jsx'in ikinci ":id"
// route'lu kardesi - Personeller.jsx'teki satira tiklaninca acilan detay
// sayfasi. "Üzerine tıklanabilir olmalı aynı otobüslerde olduğu gibi ...
// yaş tc telefon no şirkete giriş tarihi vs" istegi dogrultusunda
// OtobusDetay ile AYNI desenler: gercek PATCH (updatePersonel, VeriContext'te
// zaten vardi ama bu turdan once HIC kullanilmiyordu), `alanGuncelle`
// sarmalayicisi, geri-don butonu, Durum 2-durumlu toggle.
export default function PersonelDetay() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { personel, updatePersonel } = useVeri();
  const kisi = personel.find((p) => String(p.id) === String(id));

  const [kaydetHatasi, setKaydetHatasi] = useState("");

  function geriDon() {
    navigate("/filo?view=personeller");
  }

  if (!kisi) {
    return (
      <div className="mx-auto h-full max-w-6xl overflow-y-auto px-6 pb-6">
        <button
          type="button"
          onClick={geriDon}
          className="appearance-none border-0 bg-transparent inline-flex items-center gap-1.5 text-sm font-semibold text-slate-500 transition-colors hover:text-slate-700"
        >
          <ArrowLeft size={14} strokeWidth={2.4} />
          Personeller
        </button>
        <p className="mt-4 bilgi-notu">Bu personel bulunamadı - silinmiş ya da hiç var olmamış olabilir.</p>
      </div>
    );
  }

  // OtobusDetay.jsx::alanGuncelle ile AYNI desen - gercek PATCH
  // /personel/{id} (updatePersonel, VeriContext.jsx'te zaten vardi ama bu
  // turdan once UI'da HIC cagrilmiyordu).
  function alanGuncelle(alan, deger) {
    setKaydetHatasi("");
    updatePersonel(kisi.id, { [alan]: deger }).catch((err) => {
      setKaydetHatasi(err.message || "Personel güncellenemedi.");
    });
  }

  const yas = yasHesapla(kisi.dogum_tarihi);
  const belgeUyariVar = tarihiYaklasiyorMu(kisi.belge_gecerlilik_tarihi);
  const gorevEtiketi = kisi.gorev === "sofor" ? "Şoför" : "Muavin";

  return (
    <div className="mx-auto h-full max-w-6xl overflow-y-auto px-6 pb-6">
      <button
        type="button"
        onClick={geriDon}
        className="appearance-none border-0 bg-transparent inline-flex items-center gap-1.5 text-sm font-semibold text-slate-500 transition-colors hover:text-slate-700"
      >
        <ArrowLeft size={14} strokeWidth={2.4} />
        Personeller
      </button>

      <div className="mt-2 flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-bold text-slate-900">{kisi.ad_soyad}</h1>
        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${
            kisi.aktif_mi ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"
          }`}
        >
          <span className={`h-1.5 w-1.5 rounded-full ${kisi.aktif_mi ? "bg-emerald-500" : "bg-slate-400"}`} />
          {kisi.aktif_mi ? "Aktif" : "Pasif"}
        </span>
        <span
          className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold ${
            kisi.gorev === "sofor" ? "bg-indigo-50 text-indigo-700" : "bg-teal-50 text-teal-700"
          }`}
        >
          {gorevEtiketi}
        </span>
      </div>

      {kaydetHatasi && <p className="hata-mesaji mt-2">{kaydetHatasi}</p>}

      <div className="mt-4 grid grid-cols-12 gap-5">
        {/* Sol Sütun */}
        <div className="col-span-12 flex flex-col gap-4 lg:col-span-4">
          <div className="rounded-xl border border-slate-100 bg-white p-4 shadow-sm">
            <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <IdCard size={15} strokeWidth={2.2} className="text-slate-400" />
              Kimlik Bilgileri
            </h3>

            <label className="mt-3 flex flex-col gap-1">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">Ad Soyad</span>
              <input
                type="text"
                value={kisi.ad_soyad}
                onChange={(e) => alanGuncelle("ad_soyad", e.target.value)}
                className="rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 shadow-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
              />
            </label>

            <label className="mt-3 flex flex-col gap-1">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">TC Kimlik No</span>
              <input
                type="text"
                value={kisi.tc_kimlik_no || ""}
                onChange={(e) => alanGuncelle("tc_kimlik_no", e.target.value)}
                maxLength={11}
                className="rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 shadow-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
              />
            </label>

            <div className="mt-3 grid grid-cols-2 gap-3">
              <label className="flex flex-col gap-1">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">Doğum Tarihi</span>
                <TarihGirisi
                  value={kisi.dogum_tarihi ? kisi.dogum_tarihi.slice(0, 10) : ""}
                  onChange={(yeniDeger) => alanGuncelle("dogum_tarihi", yeniDeger)}
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">Yaş</span>
                <div className="flex h-[38px] items-center rounded-md border border-slate-200 bg-slate-50 px-3 text-sm text-slate-500">
                  {yas !== null ? `${yas}` : "—"}
                </div>
              </label>
            </div>

            <label className="mt-3 flex flex-col gap-1">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">Cinsiyet</span>
              <select
                value={kisi.cinsiyet || ""}
                onChange={(e) => alanGuncelle("cinsiyet", e.target.value)}
                className="rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 shadow-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
              >
                {CINSIYET_SECENEKLERI.map((c) => (
                  <option key={c.kod} value={c.kod}>
                    {c.etiket}
                  </option>
                ))}
              </select>
            </label>

            <div className="mt-3 flex flex-col gap-1">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">Durum</span>
              <div className="flex gap-1 rounded-lg bg-slate-100 p-1">
                <button
                  type="button"
                  onClick={() => alanGuncelle("aktif_mi", true)}
                  className={
                    kisi.aktif_mi
                      ? "flex-1 appearance-none border-0 rounded-md bg-white px-2 py-1.5 text-xs font-semibold text-indigo-600 shadow-sm transition-all"
                      : "flex-1 appearance-none border-0 rounded-md bg-transparent px-2 py-1.5 text-xs font-medium text-slate-500 transition-all hover:bg-slate-200/50 hover:text-slate-700"
                  }
                >
                  Aktif
                </button>
                <button
                  type="button"
                  onClick={() => alanGuncelle("aktif_mi", false)}
                  className={
                    !kisi.aktif_mi
                      ? "flex-1 appearance-none border-0 rounded-md bg-white px-2 py-1.5 text-xs font-semibold text-indigo-600 shadow-sm transition-all"
                      : "flex-1 appearance-none border-0 rounded-md bg-transparent px-2 py-1.5 text-xs font-medium text-slate-500 transition-all hover:bg-slate-200/50 hover:text-slate-700"
                  }
                >
                  Pasif
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Sağ Sütun */}
        <div className="col-span-12 flex flex-col gap-4 lg:col-span-8">
          <div className="rounded-xl border border-slate-100 bg-white p-4 shadow-sm">
            <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Phone size={15} strokeWidth={2.2} className="text-slate-400" />
              Görev &amp; İletişim
            </h3>

            <div className="mt-3 grid grid-cols-2 gap-3">
              <label className="flex flex-col gap-1">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">Görev</span>
                <select
                  value={kisi.gorev}
                  onChange={(e) => alanGuncelle("gorev", e.target.value)}
                  className="rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 shadow-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
                >
                  {PERSONEL_GOREV_SECENEKLERI.map((g) => (
                    <option key={g.etiket} value={g.gorev}>
                      {g.etiket}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">Telefon</span>
                <input
                  type="text"
                  value={kisi.telefon}
                  onChange={(e) => alanGuncelle("telefon", e.target.value)}
                  className="rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 shadow-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
                />
              </label>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-3">
              <label className="flex flex-col gap-1">
                <span className="flex items-center gap-1 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  <Calendar size={12} strokeWidth={2.2} />
                  Şirkete Giriş Tarihi
                </span>
                <TarihGirisi
                  value={kisi.ise_baslama_tarihi ? kisi.ise_baslama_tarihi.slice(0, 10) : ""}
                  onChange={(yeniDeger) => alanGuncelle("ise_baslama_tarihi", yeniDeger)}
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Belge Geçerlilik Tarihi
                </span>
                <TarihGirisi
                  value={kisi.belge_gecerlilik_tarihi ? kisi.belge_gecerlilik_tarihi.slice(0, 10) : ""}
                  onChange={(yeniDeger) => alanGuncelle("belge_gecerlilik_tarihi", yeniDeger)}
                  className={belgeUyariVar ? "border-red-200 bg-red-50 focus-within:border-red-400" : ""}
                />
              </label>
            </div>
            {belgeUyariVar && (
              <p className="mt-1.5 text-xs font-medium text-red-600">
                Belge geçerlilik tarihi yaklaşıyor veya geçmiş - yenilenmesi gerekiyor.
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
