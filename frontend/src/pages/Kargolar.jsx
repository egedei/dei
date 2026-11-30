import { useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { apiFetch } from "../api.js";
import { hataMesajiCikar, useDebouncedEffect } from "../utils.js";
import TarihAraligiSecici from "../components/TarihAraligiSecici.jsx";
import Modal from "../components/Modal.jsx";

// 28 Eylul 2026 (Ege, "Satış modülü - Biletler & Kargolar" istegi + ardindan
// AskUserQuestion ile onaylanan "Mevcut Kargo sayfasini yukselt" karari):
// bu dosya eskiden pages/Kargo.jsx idi (rota /kargo), Ege'nin istedigi Oasis
// tarzi filtreli/badge'li tasarima yukseltilip /satis/kargolar'a tasindi.
// TEK KAYNAK ilkesi geregi (bkz. VeriContext.jsx'in kendi notlari) ayni
// veriyi ikinci kez modelleyen ayri bir "Kargolar.jsx" YAZILMADI - var olan
// gercek backend baglantili sayfa dogrudan buraya tasindi/yukseltildi.
// Veri GERCEK backend'den (/kargolar, /seferler, /hatlar) geliyor, statik/
// mock veri yok.

function tarihiFormatla(iso) {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("tr-TR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

function tutariFormatla(tutar) {
  return Number(tutar).toLocaleString("tr-TR", { style: "currency", currency: "TRY" });
}

const BOS_FILTRE = {
  gonderenAd: "",
  aliciAd: "",
  takipNo: "",
  durum: "",
};

const BOS_FORM = {
  sefer_id: "",
  gonderen_ad_soyad: "",
  gonderen_telefon: "",
  alici_ad_soyad: "",
  alici_telefon: "",
  icerik_aciklamasi: "",
  agirlik_desi: "",
  ucret: "",
};

function DurumBadge({ durum }) {
  if (durum === "teslim_edildi") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">
        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" /> Teslim Edildi
      </span>
    );
  }
  if (durum === "yolda") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-700">
        <span className="h-1.5 w-1.5 rounded-full bg-blue-500" /> Yolda
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-700">
      <span className="h-1.5 w-1.5 rounded-full bg-amber-500" /> Alındı
    </span>
  );
}

export default function Kargolar() {
  const [filtre, setFiltre] = useState(BOS_FILTRE);
  const [tarihAraligi, setTarihAraligi] = useState({ baslangicTarihi: "", bitisTarihi: "" });
  const [kargolar, setKargolar] = useState([]);
  const [yukleniyor, setYukleniyor] = useState(true);
  const [hata, setHata] = useState("");
  const [detayKargo, setDetayKargo] = useState(null);
  const [detayIslemYukleniyor, setDetayIslemYukleniyor] = useState(false);

  const [seferler, setSeferler] = useState([]);
  const [hatlar, setHatlar] = useState([]);
  const [yeniKargoAcik, setYeniKargoAcik] = useState(false);
  const [form, setForm] = useState(BOS_FORM);
  const [formMesaji, setFormMesaji] = useState("");
  const [formGonderiliyor, setFormGonderiliyor] = useState(false);

  function hatAdi(hatId) {
    return hatlar.find((h) => h.id === hatId)?.ad || `Hat #${hatId}`;
  }

  function seferEtiketi(sefer) {
    return `${hatAdi(sefer.hat_id)} — ${tarihiFormatla(sefer.kalkis_zamani)}`;
  }

  function alanGuncelle(alan, deger) {
    setFiltre((onceki) => ({ ...onceki, [alan]: deger }));
  }

  async function kargolariYukle() {
    setYukleniyor(true);
    setHata("");

    const p = new URLSearchParams();
    if (filtre.gonderenAd) p.set("gonderen_ad_soyad", filtre.gonderenAd);
    if (filtre.aliciAd) p.set("alici_ad_soyad", filtre.aliciAd);
    if (filtre.takipNo) p.set("kargo_no", filtre.takipNo);
    if (filtre.durum) p.set("durum", filtre.durum);
    if (tarihAraligi.baslangicTarihi) p.set("baslangic_tarihi", tarihAraligi.baslangicTarihi);
    if (tarihAraligi.bitisTarihi) p.set("bitis_tarihi", tarihAraligi.bitisTarihi);
    const sorguDizesi = p.toString();

    const yanit = await apiFetch(`/kargolar${sorguDizesi ? `?${sorguDizesi}` : ""}`);
    if (yanit.ok) {
      setKargolar(await yanit.json());
    } else {
      const detay = await yanit.json().catch(() => null);
      setHata(hataMesajiCikar(detay, "Kargo listesi yüklenemedi."));
      setKargolar([]);
    }
    setYukleniyor(false);
  }

  useDebouncedEffect(
    () => {
      kargolariYukle();
    },
    [filtre, tarihAraligi],
    350
  );

  useEffect(() => {
    async function seferVeHatlariYukle() {
      const [seferYaniti, hatYaniti] = await Promise.all([
        apiFetch("/seferler"),
        apiFetch("/hatlar"),
      ]);
      if (seferYaniti.ok) setSeferler(await seferYaniti.json());
      if (hatYaniti.ok) setHatlar(await hatYaniti.json());
    }
    seferVeHatlariYukle();
  }, []);

  async function kargoOlustur(e) {
    e.preventDefault();
    setFormMesaji("");
    if (
      !form.sefer_id ||
      !form.gonderen_ad_soyad ||
      !form.gonderen_telefon ||
      !form.alici_ad_soyad ||
      !form.alici_telefon ||
      !form.icerik_aciklamasi ||
      !form.ucret
    ) {
      setFormMesaji("Tüm alanlar (Ağırlık/Desi hariç) zorunlu.");
      return;
    }
    setFormGonderiliyor(true);
    const govde = {
      ...form,
      sefer_id: Number(form.sefer_id),
      agirlik_desi: form.agirlik_desi ? Number(form.agirlik_desi) : null,
    };
    const yanit = await apiFetch("/kargolar", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(govde),
    });
    if (yanit.ok) {
      setForm(BOS_FORM);
      setYeniKargoAcik(false);
      setFormMesaji("");
      kargolariYukle();
    } else {
      const detay = await yanit.json().catch(() => null);
      setFormMesaji(hataMesajiCikar(detay, "Kargo oluşturulamadı."));
    }
    setFormGonderiliyor(false);
  }

  async function yoldaIsaretle(kargoId) {
    setDetayIslemYukleniyor(true);
    const yanit = await apiFetch(`/kargolar/${kargoId}/yolda-isaretle`, { method: "PATCH" });
    if (yanit.ok) {
      setDetayKargo(null);
      kargolariYukle();
    } else {
      const detay = await yanit.json().catch(() => null);
      setHata(hataMesajiCikar(detay, "İşlem başarısız."));
    }
    setDetayIslemYukleniyor(false);
  }

  async function teslimEt(kargoId) {
    setDetayIslemYukleniyor(true);
    const yanit = await apiFetch(`/kargolar/${kargoId}/teslim-et`, { method: "PATCH" });
    if (yanit.ok) {
      setDetayKargo(null);
      kargolariYukle();
    } else {
      const detay = await yanit.json().catch(() => null);
      setHata(hataMesajiCikar(detay, "İşlem başarısız."));
    }
    setDetayIslemYukleniyor(false);
  }

  return (
    <div className="mx-auto h-full max-w-[1400px] overflow-y-auto px-6 pb-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Kargolar</h1>
          <p className="mt-1 text-sm text-slate-500">
            Kargo kayıtlarını filtreleyin, satırdan detay ve durum güncelleme modalını açın.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setYeniKargoAcik(true)}
          className="flex shrink-0 items-center gap-1.5 rounded-md border-0 bg-blue-600 px-3.5 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-blue-700"
        >
          <Plus size={16} strokeWidth={2.4} /> Yeni Kargo Ekle
        </button>
      </div>

      {/* Filtreleme alani - Ege'nin istedigi: Tarih Secici, Durum, Gonderici
          Adi, Alici Adi, Takip No. */}
      <div className="mt-5 grid grid-cols-2 gap-3 rounded-xl border border-slate-100 bg-white p-4 shadow-sm sm:grid-cols-3 lg:grid-cols-5">
        <TarihAraligiSecici deger={tarihAraligi} onDegistir={setTarihAraligi} />
        <label className="flex flex-col gap-1.5">
          <span className="text-xs font-medium text-slate-500">Durum</span>
          <select
            value={filtre.durum}
            onChange={(e) => alanGuncelle("durum", e.target.value)}
            className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-700 shadow-sm focus:border-indigo-400 focus:outline-none"
          >
            <option value="">Tümü</option>
            <option value="beklemede">Alındı</option>
            <option value="yolda">Yolda</option>
            <option value="teslim_edildi">Teslim Edildi</option>
          </select>
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="text-xs font-medium text-slate-500">Gönderici Adı</span>
          <input
            value={filtre.gonderenAd}
            onChange={(e) => alanGuncelle("gonderenAd", e.target.value)}
            className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-700 shadow-sm focus:border-indigo-400 focus:outline-none"
          />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="text-xs font-medium text-slate-500">Alıcı Adı</span>
          <input
            value={filtre.aliciAd}
            onChange={(e) => alanGuncelle("aliciAd", e.target.value)}
            className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-700 shadow-sm focus:border-indigo-400 focus:outline-none"
          />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="text-xs font-medium text-slate-500">Takip No</span>
          <input
            value={filtre.takipNo}
            onChange={(e) => alanGuncelle("takipNo", e.target.value)}
            placeholder="KRG-000123"
            className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-700 shadow-sm focus:border-indigo-400 focus:outline-none"
          />
        </label>
      </div>

      {hata && <p className="hata-mesaji mt-3">{hata}</p>}

      <div className="mt-4 overflow-hidden rounded-xl border border-slate-100 bg-white shadow-sm">
        {yukleniyor && <p className="p-4 text-sm text-slate-500">Yükleniyor...</p>}
        {!yukleniyor && kargolar.length === 0 && (
          <p className="p-4 text-sm text-slate-500">Bu kriterlere uyan kargo kaydı bulunamadı.</p>
        )}
        {!yukleniyor && kargolar.length > 0 && (
          <div className="overflow-x-auto">
            <table className="rapor-tablosu">
              <thead>
                <tr>
                  <th>Takip No</th>
                  <th>Gönderici</th>
                  <th>Alıcı</th>
                  <th>İçerik/Tip</th>
                  <th>Ağırlık/Desi</th>
                  <th>Tutar</th>
                  <th>Durum</th>
                  <th>Kayıt Tarihi</th>
                </tr>
              </thead>
              <tbody>
                {kargolar.map((kargo) => (
                  <tr
                    key={kargo.id}
                    onClick={() => setDetayKargo(kargo)}
                    className="cursor-pointer transition-colors hover:bg-slate-50"
                  >
                    <td>{kargo.kargo_no}</td>
                    <td>
                      {kargo.gonderen_ad_soyad}
                      <br />
                      <span className="text-xs text-slate-400">{kargo.gonderen_telefon}</span>
                    </td>
                    <td>
                      {kargo.alici_ad_soyad}
                      <br />
                      <span className="text-xs text-slate-400">{kargo.alici_telefon}</span>
                    </td>
                    <td>{kargo.icerik_aciklamasi}</td>
                    <td>{kargo.agirlik_desi != null ? kargo.agirlik_desi : "—"}</td>
                    <td>{tutariFormatla(kargo.ucret)}</td>
                    <td>
                      <DurumBadge durum={kargo.durum} />
                    </td>
                    <td>{tarihiFormatla(kargo.olusturulma_tarihi)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {detayKargo && (
        <Modal baslik="Kargo Detayı" onKapat={() => setDetayKargo(null)}>
          <div className="space-y-2 text-sm text-slate-700">
            <div className="flex items-center justify-between">
              <span className="text-slate-400">Takip No</span>
              <span className="font-semibold">{detayKargo.kargo_no}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-400">Gönderici</span>
              <span>
                {detayKargo.gonderen_ad_soyad} — {detayKargo.gonderen_telefon}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-400">Alıcı</span>
              <span>
                {detayKargo.alici_ad_soyad} — {detayKargo.alici_telefon}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-400">İçerik/Tip</span>
              <span>{detayKargo.icerik_aciklamasi}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-400">Ağırlık/Desi</span>
              <span>{detayKargo.agirlik_desi != null ? detayKargo.agirlik_desi : "—"}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-400">Tutar</span>
              <span>{tutariFormatla(detayKargo.ucret)}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-400">Durum</span>
              <DurumBadge durum={detayKargo.durum} />
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-400">Kayıt Tarihi</span>
              <span>{tarihiFormatla(detayKargo.olusturulma_tarihi)}</span>
            </div>
            {detayKargo.teslim_tarihi && (
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Teslim Tarihi</span>
                <span>{tarihiFormatla(detayKargo.teslim_tarihi)}</span>
              </div>
            )}
          </div>
          <div className="mt-4 flex justify-end gap-2">
            {detayKargo.durum === "beklemede" && (
              <button
                type="button"
                disabled={detayIslemYukleniyor}
                onClick={() => yoldaIsaretle(detayKargo.id)}
                className="appearance-none rounded-md border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-600 shadow-sm transition-colors hover:bg-slate-50 disabled:opacity-50"
              >
                Yolda İşaretle
              </button>
            )}
            {detayKargo.durum !== "teslim_edildi" && (
              <button
                type="button"
                disabled={detayIslemYukleniyor}
                onClick={() => teslimEt(detayKargo.id)}
                className="appearance-none rounded-md border-0 bg-emerald-600 px-3.5 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-emerald-700 disabled:opacity-50"
              >
                Teslim Et
              </button>
            )}
            <button
              type="button"
              onClick={() => setDetayKargo(null)}
              className="appearance-none rounded-md border-0 bg-blue-600 px-3.5 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-blue-700"
            >
              Kapat
            </button>
          </div>
        </Modal>
      )}

      {yeniKargoAcik && (
        <Modal
          baslik="Yeni Kargo Kaydı"
          aciklama="Sefer seçip gönderici/alıcı bilgilerini girin."
          onKapat={() => {
            setYeniKargoAcik(false);
            setFormMesaji("");
          }}
        >
          <form className="space-y-3" onSubmit={kargoOlustur}>
            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-slate-500">Sefer</span>
              <select
                value={form.sefer_id}
                onChange={(e) => setForm({ ...form, sefer_id: e.target.value })}
                className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-700 shadow-sm focus:border-indigo-400 focus:outline-none"
              >
                <option value="">Sefer seçin</option>
                {seferler.map((sefer) => (
                  <option key={sefer.id} value={sefer.id}>
                    {seferEtiketi(sefer)}
                  </option>
                ))}
              </select>
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="flex flex-col gap-1.5">
                <span className="text-xs font-medium text-slate-500">Gönderen Ad Soyad</span>
                <input
                  value={form.gonderen_ad_soyad}
                  onChange={(e) => setForm({ ...form, gonderen_ad_soyad: e.target.value })}
                  className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-700 shadow-sm focus:border-indigo-400 focus:outline-none"
                />
              </label>
              <label className="flex flex-col gap-1.5">
                <span className="text-xs font-medium text-slate-500">Gönderen Telefon</span>
                <input
                  value={form.gonderen_telefon}
                  onChange={(e) => setForm({ ...form, gonderen_telefon: e.target.value })}
                  className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-700 shadow-sm focus:border-indigo-400 focus:outline-none"
                />
              </label>
              <label className="flex flex-col gap-1.5">
                <span className="text-xs font-medium text-slate-500">Alıcı Ad Soyad</span>
                <input
                  value={form.alici_ad_soyad}
                  onChange={(e) => setForm({ ...form, alici_ad_soyad: e.target.value })}
                  className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-700 shadow-sm focus:border-indigo-400 focus:outline-none"
                />
              </label>
              <label className="flex flex-col gap-1.5">
                <span className="text-xs font-medium text-slate-500">Alıcı Telefon</span>
                <input
                  value={form.alici_telefon}
                  onChange={(e) => setForm({ ...form, alici_telefon: e.target.value })}
                  className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-700 shadow-sm focus:border-indigo-400 focus:outline-none"
                />
              </label>
            </div>
            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-slate-500">İçerik/Tip</span>
              <input
                value={form.icerik_aciklamasi}
                onChange={(e) => setForm({ ...form, icerik_aciklamasi: e.target.value })}
                placeholder="örn. 1 koli - kitap"
                className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-700 shadow-sm focus:border-indigo-400 focus:outline-none"
              />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="flex flex-col gap-1.5">
                <span className="text-xs font-medium text-slate-500">Ağırlık/Desi (opsiyonel)</span>
                <input
                  type="number"
                  step="0.01"
                  value={form.agirlik_desi}
                  onChange={(e) => setForm({ ...form, agirlik_desi: e.target.value })}
                  className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-700 shadow-sm focus:border-indigo-400 focus:outline-none"
                />
              </label>
              <label className="flex flex-col gap-1.5">
                <span className="text-xs font-medium text-slate-500">Ücret (TL)</span>
                <input
                  type="number"
                  step="0.01"
                  value={form.ucret}
                  onChange={(e) => setForm({ ...form, ucret: e.target.value })}
                  className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-700 shadow-sm focus:border-indigo-400 focus:outline-none"
                />
              </label>
            </div>
            {formMesaji && <p className="hata-mesaji">{formMesaji}</p>}
            <div className="mt-2 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setYeniKargoAcik(false);
                  setFormMesaji("");
                }}
                className="appearance-none rounded-md border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-600 shadow-sm transition-colors hover:bg-slate-50"
              >
                Vazgeç
              </button>
              <button
                type="submit"
                disabled={formGonderiliyor}
                className="appearance-none rounded-md border-0 bg-blue-600 px-3.5 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-blue-700 disabled:opacity-50"
              >
                Kargoyu Kaydet
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
