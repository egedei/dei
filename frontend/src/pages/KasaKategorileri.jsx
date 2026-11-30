import { useState } from "react";
import { Plus, Pencil, Trash2 } from "lucide-react";
import { useVeri } from "../context/VeriContext.jsx";
import { useAuth } from "../auth/AuthContext.jsx";
import Modal from "../components/Modal.jsx";
import ConfirmDialog from "../components/ui/ConfirmDialog.jsx";

// 28 Eylul 2026 (Ege, "Kasa (Finans) modülü" istegi, madde 2): eskiden
// pages/Kasa.jsx içinde bir "sekme" idi (?view=kategoriler) - Ege'nin
// istedigi Oasis-tarzi ayri /kasa/kategoriler rotasina yukseltildi. Veri
// KESINLIKLE mock DEGIL - VeriContext'teki `kasaKategorileri` (gercek
// /kasa/kategoriler ucundan) uzerinden .map() ile olusuyor, "KATI MIMARI
// KURAL" geregi bos durumlar acikca gosteriliyor.

const girdiSinifi =
  "rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-700 shadow-sm focus:border-indigo-400 focus:outline-none";

function KategoriTablosu({ liste, duzenleyebilir, onSatiraTikla, onSilTikla }) {
  if (liste.length === 0) {
    return <p className="p-4 text-sm text-slate-500">Henüz kayıt bulunamadı.</p>;
  }
  return (
    <div className="overflow-x-auto">
      <table className="rapor-tablosu">
        <thead>
          <tr>
            <th>Ad</th>
            <th>Durum</th>
            {/* 28 Eylul 2026 (Ege, "Enterprise son dokunuşlar" istegi, madde
                3): sadece duzenleme yetkisi olanlarda gorunen aksiyon
                sutunu - Duzenle/Sil ikon butonlari. */}
            {duzenleyebilir && <th className="text-right">İşlemler</th>}
          </tr>
        </thead>
        <tbody>
          {liste.map((k) => (
            <tr
              key={k.id}
              onClick={duzenleyebilir ? () => onSatiraTikla(k) : undefined}
              className={`transition-colors ${duzenleyebilir ? "cursor-pointer hover:bg-slate-50" : ""}`}
            >
              <td>{k.ad}</td>
              <td>
                {k.aktif_mi ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" /> Aktif
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-500">
                    <span className="h-1.5 w-1.5 rounded-full bg-slate-400" /> Pasif
                  </span>
                )}
              </td>
              {duzenleyebilir && (
                <td className="text-right">
                  <div className="flex items-center justify-end gap-1">
                    <button
                      type="button"
                      title="Düzenle"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSatiraTikla(k);
                      }}
                      className="appearance-none rounded-md border-0 bg-transparent p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600"
                    >
                      <Pencil size={15} strokeWidth={2} />
                    </button>
                    <button
                      type="button"
                      title="Sil"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSilTikla(k);
                      }}
                      className="appearance-none rounded-md border-0 bg-transparent p-1.5 text-slate-400 transition-colors hover:bg-rose-50 hover:text-rose-600"
                    >
                      <Trash2 size={15} strokeWidth={2} />
                    </button>
                  </div>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function KategoriKolonu({ baslik, tur, liste, duzenleyebilir, onYeniKategori, onSatiraTikla, onSilTikla }) {
  return (
    <div className="overflow-hidden rounded-xl border border-slate-100 bg-white shadow-sm">
      <div className="flex items-center justify-between border-b border-slate-100 p-4">
        <h2 className="text-base font-bold text-slate-900">{baslik}</h2>
        {duzenleyebilir && (
          <button
            type="button"
            onClick={() => onYeniKategori(tur)}
            className="flex items-center gap-1 rounded-md bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-indigo-700"
          >
            <Plus size={14} strokeWidth={2.4} /> Yeni Kategori
          </button>
        )}
      </div>
      <KategoriTablosu
        liste={liste}
        duzenleyebilir={duzenleyebilir}
        onSatiraTikla={onSatiraTikla}
        onSilTikla={onSilTikla}
      />
    </div>
  );
}

export default function KasaKategorileri() {
  const {
    kasaKategorileri,
    kasaKategorileriYukleniyor,
    addKasaKategori,
    updateKasaKategori,
    deleteKasaKategori,
  } = useVeri();
  // 28 Eylul 2026: duzenleme/olusturma yetkisi eskiden Kasa.jsx'teki
  // KategorilerSekmesi'nde `yetkiVar("kasa.kategori_yonet")` ile kontrol
  // ediliyordu - AYNI kontrol korundu (backend zaten bunu ayrica dogruluyor,
  // burasi sadece UI'i gostermeme/gizleme icin).
  const { user } = useAuth();
  const duzenleyebilir = (user?.yetkiler || []).includes("kasa.kategori_yonet");

  const [yeniModalTur, setYeniModalTur] = useState(null); // null | "gelir" | "gider"
  const [yeniAd, setYeniAd] = useState("");
  const [yeniTur, setYeniTur] = useState("gelir");
  const [yeniMesaj, setYeniMesaj] = useState("");
  const [yeniGonderiliyor, setYeniGonderiliyor] = useState(false);

  const [duzenlenenKategori, setDuzenlenenKategori] = useState(null);
  const [duzenlemeTaslagi, setDuzenlemeTaslagi] = useState({ ad: "", aktif_mi: true });
  const [duzenlemeMesaji, setDuzenlemeMesaji] = useState("");
  const [duzenlemeGonderiliyor, setDuzenlemeGonderiliyor] = useState(false);

  // 28 Eylul 2026 (Ege, "Enterprise son dokunuşlar" istegi, madde 3): Sil
  // butonu icin - HatYonetimi.jsx'teki "Seçilenleri Sil" ile AYNI desen
  // (global <ConfirmDialog/>, window.confirm() DEGIL). silmeHata dolu
  // olunca ConfirmDialog kapanmiyor, mesaji hata metnine donusturuyor -
  // ozellikle backend'in 409 (kategori kullanimda) cevabini kullaniciya
  // gostermek icin (bkz. deleteKasaKategori / routers/kasa.py::kategori_sil).
  const [silinecekKategori, setSilinecekKategori] = useState(null);
  const [silmeHata, setSilmeHata] = useState("");
  const [silmeIsleniyor, setSilmeIsleniyor] = useState(false);

  function yeniKategoriModaliniAc(tur) {
    setYeniTur(tur);
    setYeniAd("");
    setYeniMesaj("");
    setYeniModalTur(tur);
  }

  async function yeniKategoriKaydet(e) {
    e.preventDefault();
    setYeniMesaj("");
    if (!yeniAd.trim()) {
      setYeniMesaj("Kategori adı zorunlu.");
      return;
    }
    setYeniGonderiliyor(true);
    try {
      await addKasaKategori({ ad: yeniAd.trim(), tur: yeniTur });
      setYeniModalTur(null);
    } catch (hataNesnesi) {
      setYeniMesaj(hataNesnesi.message);
    }
    setYeniGonderiliyor(false);
  }

  function duzenlemeyiAc(kategori) {
    setDuzenlenenKategori(kategori);
    setDuzenlemeTaslagi({ ad: kategori.ad, aktif_mi: kategori.aktif_mi });
    setDuzenlemeMesaji("");
  }

  async function duzenlemeyiKaydet(e) {
    e.preventDefault();
    setDuzenlemeMesaji("");
    if (!duzenlemeTaslagi.ad.trim()) {
      setDuzenlemeMesaji("Kategori adı zorunlu.");
      return;
    }
    setDuzenlemeGonderiliyor(true);
    try {
      await updateKasaKategori(duzenlenenKategori.id, duzenlemeTaslagi);
      setDuzenlenenKategori(null);
    } catch (hataNesnesi) {
      setDuzenlemeMesaji(hataNesnesi.message);
    }
    setDuzenlemeGonderiliyor(false);
  }

  function silmeyiTetikle(kategori) {
    setSilmeHata("");
    setSilinecekKategori(kategori);
  }

  async function silmeyiOnayla() {
    setSilmeIsleniyor(true);
    setSilmeHata("");
    try {
      await deleteKasaKategori(silinecekKategori.id);
      setSilinecekKategori(null);
    } catch (hataNesnesi) {
      setSilmeHata(hataNesnesi.message);
    }
    setSilmeIsleniyor(false);
  }

  const gelirListe = kasaKategorileri.filter((k) => k.tur === "gelir");
  const giderListe = kasaKategorileri.filter((k) => k.tur === "gider");

  return (
    <div className="mx-auto h-full max-w-[1400px] overflow-y-auto px-6 pb-6">
      <h1 className="text-xl font-bold text-slate-900">Kasa Kategorileri</h1>
      <p className="mt-1 text-sm text-slate-500">
        Gelir ve gider kategorilerini yönetin - Gelir/Gider Kaydet modalındaki dropdown'lar buradan beslenir.
      </p>

      {kasaKategorileriYukleniyor ? (
        <p className="mt-5 text-sm text-slate-500">Yükleniyor...</p>
      ) : (
        <div className="mt-5 grid grid-cols-1 gap-5 md:grid-cols-2">
          <KategoriKolonu
            baslik="Gelir Kategorileri"
            tur="gelir"
            liste={gelirListe}
            duzenleyebilir={duzenleyebilir}
            onYeniKategori={yeniKategoriModaliniAc}
            onSatiraTikla={duzenleyebilir ? duzenlemeyiAc : () => {}}
            onSilTikla={silmeyiTetikle}
          />
          <KategoriKolonu
            baslik="Gider Kategorileri"
            tur="gider"
            liste={giderListe}
            duzenleyebilir={duzenleyebilir}
            onYeniKategori={yeniKategoriModaliniAc}
            onSatiraTikla={duzenleyebilir ? duzenlemeyiAc : () => {}}
            onSilTikla={silmeyiTetikle}
          />
        </div>
      )}

      {yeniModalTur && (
        <Modal baslik="Yeni Kategori" onKapat={() => setYeniModalTur(null)}>
          <form className="space-y-3" onSubmit={yeniKategoriKaydet}>
            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-slate-500">Kategori Adı</span>
              <input
                type="text"
                value={yeniAd}
                onChange={(e) => setYeniAd(e.target.value)}
                autoFocus
                className={girdiSinifi}
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-slate-500">Tip</span>
              <select value={yeniTur} onChange={(e) => setYeniTur(e.target.value)} className={girdiSinifi}>
                <option value="gelir">Gelir</option>
                <option value="gider">Gider</option>
              </select>
            </label>
            {yeniMesaj && <p className="hata-mesaji">{yeniMesaj}</p>}
            <div className="mt-2 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setYeniModalTur(null)}
                className="appearance-none rounded-md border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-600 shadow-sm transition-colors hover:bg-slate-50"
              >
                İptal
              </button>
              <button
                type="submit"
                disabled={yeniGonderiliyor}
                className="appearance-none rounded-md border-0 bg-indigo-600 px-3.5 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-indigo-700 disabled:opacity-50"
              >
                Ekle
              </button>
            </div>
          </form>
        </Modal>
      )}

      {duzenlenenKategori && (
        <Modal baslik="Kategoriyi Düzenle" onKapat={() => setDuzenlenenKategori(null)}>
          <form className="space-y-3" onSubmit={duzenlemeyiKaydet}>
            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-slate-500">Kategori Adı</span>
              <input
                type="text"
                value={duzenlemeTaslagi.ad}
                onChange={(e) => setDuzenlemeTaslagi({ ...duzenlemeTaslagi, ad: e.target.value })}
                className={girdiSinifi}
              />
            </label>
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={duzenlemeTaslagi.aktif_mi}
                onChange={(e) => setDuzenlemeTaslagi({ ...duzenlemeTaslagi, aktif_mi: e.target.checked })}
              />
              Aktif
            </label>
            {duzenlemeMesaji && <p className="hata-mesaji">{duzenlemeMesaji}</p>}
            <div className="mt-2 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDuzenlenenKategori(null)}
                className="appearance-none rounded-md border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-600 shadow-sm transition-colors hover:bg-slate-50"
              >
                İptal
              </button>
              <button
                type="submit"
                disabled={duzenlemeGonderiliyor}
                className="appearance-none rounded-md border-0 bg-indigo-600 px-3.5 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-indigo-700 disabled:opacity-50"
              >
                Kaydet
              </button>
            </div>
          </form>
        </Modal>
      )}

      <ConfirmDialog
        isOpen={!!silinecekKategori}
        title="Kategoriyi sil"
        message={
          silmeHata ||
          `"${silinecekKategori?.ad}" kategorisini silmek istediğinize emin misiniz? Bu işlem geri alınamaz.`
        }
        confirmLabel="Evet, Sil"
        isLoading={silmeIsleniyor}
        onConfirm={silmeyiOnayla}
        onCancel={() => {
          setSilinecekKategori(null);
          setSilmeHata("");
        }}
      />
    </div>
  );
}
