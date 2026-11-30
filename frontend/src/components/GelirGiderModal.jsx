import { useState } from "react";
import { apiFetch } from "../api.js";
import { hataMesajiCikar } from "../utils.js";
import { useVeri } from "../context/VeriContext.jsx";
import Modal from "./Modal.jsx";

// 28 Eylul 2026 (Ege, "Kasa (Finans) modulu" istegi, madde 3 - "Gelir /
// Gider Kaydet Modali (Global Component)"): Kasam.jsx'teki "Gelir Kaydet"/
// "Gider Kaydet" butonlarindan acilan, PAYLASILAN tek bir modal - `tur`
// prop'una gore (gelir/gider) baslik + kategori listesi + hedef uc
// (/kasa/gelir-ekle veya /kasa/gider-ekle) degisiyor, govde AYNI.
//
// Kategoriler VeriContext'ten (`kasaKategorileri`, gercek /kasa/kategoriler
// ucundan) geliyor - mock YOK. "Ilgili Arac" (VeriContext.araclar) ve
// "Ilgili Sefer" (VeriContext.seferler) alanlari Ege'nin istedigi "EKSTRA
// (Is Zekasi)" bolumu - backend'de zaten var olan plaka_id + YENI eklenen
// sefer_id (migration 0041, bkz. app/models/kasa.py) alanlarina baglaniyor.
// Ikisi de opsiyonel, bos birakilabilir.
export default function GelirGiderModal({ tur, onKapat, onKaydedildi }) {
  const { kasaKategorileri, araclar, seferler } = useVeri();
  const [form, setForm] = useState({
    tutar: "",
    kategori_id: "",
    belge_no: "",
    aciklama: "",
    arac_id: "",
    sefer_id: "",
  });
  const [gonderiliyor, setGonderiliyor] = useState(false);
  const [hata, setHata] = useState("");

  const kategoriler = kasaKategorileri.filter((k) => k.tur === tur && k.aktif_mi);
  const baslik = tur === "gelir" ? "Gelir Kaydet" : "Gider Kaydet";
  const uc = tur === "gelir" ? "/kasa/gelir-ekle" : "/kasa/gider-ekle";

  function alanGuncelle(alan, deger) {
    setForm((onceki) => ({ ...onceki, [alan]: deger }));
  }

  async function kaydet(e) {
    e.preventDefault();
    setHata("");
    if (!form.tutar || !form.kategori_id) {
      setHata("Tutar ve kategori zorunlu.");
      return;
    }
    setGonderiliyor(true);
    const yanit = await apiFetch(uc, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        tutar: form.tutar,
        kategori_id: Number(form.kategori_id),
        belge_no: form.belge_no || null,
        aciklama: form.aciklama || null,
        plaka_id: form.arac_id ? Number(form.arac_id) : null,
        sefer_id: form.sefer_id ? Number(form.sefer_id) : null,
      }),
    });
    if (yanit.ok) {
      onKaydedildi();
      onKapat();
    } else {
      const detay = await yanit.json().catch(() => null);
      setHata(hataMesajiCikar(detay, "Hareket kaydedilemedi."));
    }
    setGonderiliyor(false);
  }

  const girdiSinifi =
    "rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-700 shadow-sm focus:border-indigo-400 focus:outline-none";
  const etiketSinifi = "flex flex-col gap-1.5";
  const baslikSinifi = "text-xs font-medium text-slate-500";

  return (
    <Modal baslik={baslik} onKapat={onKapat}>
      <form className="space-y-3" onSubmit={kaydet}>
        <label className={etiketSinifi}>
          <span className={baslikSinifi}>Tutar</span>
          {/* 1 Ekim 2026, 3. tur (Ege: "tekrar saga almani istiyorum") -
              sembol tekrar SAGA alindi, buyuk/kalin font (text-lg
              font-semibold) ve spin-button gizleme korundu, metin de
              sag-hizali oldu ki rakam sembolun hemen soluna otursun. */}
          <div className="relative">
            <input
              type="number"
              step="0.01"
              value={form.tutar}
              onChange={(e) => alanGuncelle("tutar", e.target.value)}
              className={`${girdiSinifi} w-full pr-8 text-right text-lg font-semibold [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none`}
            />
            <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-base font-medium text-slate-400">
              ₺
            </span>
          </div>
        </label>

        <label className={etiketSinifi}>
          <span className={baslikSinifi}>Kategori</span>
          <select
            value={form.kategori_id}
            onChange={(e) => alanGuncelle("kategori_id", e.target.value)}
            className={girdiSinifi}
          >
            <option value="">Kategori seçin</option>
            {kategoriler.length === 0 && (
              <option value="" disabled>
                Henüz {tur === "gelir" ? "gelir" : "gider"} kategorisi tanımlanmamış
              </option>
            )}
            {kategoriler.map((k) => (
              <option key={k.id} value={k.id}>
                {k.ad}
              </option>
            ))}
          </select>
        </label>

        <label className={etiketSinifi}>
          <span className="flex w-full justify-between">
            <span className={baslikSinifi}>Belge No</span>
            <span className="text-xs font-normal text-gray-400">opsiyonel</span>
          </span>
          <input
            type="text"
            placeholder="Fatura, makbuz no..."
            value={form.belge_no}
            onChange={(e) => alanGuncelle("belge_no", e.target.value)}
            className={girdiSinifi}
          />
        </label>

        {/* 28 Eylul 2026 (Ege, "Enterprise son dokunuşlar" istegi, madde 2):
            eskiden Belge No ile yan yana dar bir input'tu - artik tek basina
            tam genislik, en az 3 satirlik bir textarea (uzun aciklamalar
            icin okunakli). resize-none: Modal'in sabit genisligini bozacak
            yatay resize'i engelliyor, dikey serbest. */}
        <label className={etiketSinifi}>
          <span className="flex w-full justify-between">
            <span className={baslikSinifi}>Açıklama</span>
            <span className="text-xs font-normal text-gray-400">opsiyonel</span>
          </span>
          <textarea
            rows={3}
            placeholder="İşlem açıklaması..."
            value={form.aciklama}
            onChange={(e) => alanGuncelle("aciklama", e.target.value)}
            className={`${girdiSinifi} resize-none`}
          />
        </label>

        {/* 1 Ekim 2026, 2. tur (Ege, "on muhasebe SaaS standardi" istegi,
            madde 4 - "Form Kalabaligi Temizligi"): eski kaba gri kutu +
            buyuk harfli "İLGİLİ KAYITLAR (OPSİYONEL)" basligi tamamen
            kaldirildi, yerine ince/zarif bir ayirici kondu.
            4. tur (Ege: "ayirici cizgi hic gorunmuyor" bug raporu): ilk
            denemede <hr className="border-t ..."/> kullanilmisti ama bu
            projede Tailwind Preflight KAPALI (bkz. tailwind.config.js) -
            yani <hr>'in native tarayici stili (border-style: inset, TUM
            kenarlarda varsayilan genislik/renk) hic sifirlanmiyor,
            Tailwind'in sadece border-top'u hedefleyen sinifi geri kalan
            kenarlari/stili degistiremiyordu. bg-* tabanli ince bir cizgiye
            gecildi - UA varsayilanindan tamamen bagimsiz, garanti gorunur. */}
        <hr className="my-4 h-px w-full border-0 bg-gray-100" />
        <div className="grid grid-cols-2 gap-3">
          <label className={etiketSinifi}>
            <span className={baslikSinifi}>İlgili Araç</span>
            <select
              value={form.arac_id}
              onChange={(e) => alanGuncelle("arac_id", e.target.value)}
              className={girdiSinifi}
            >
              <option value="">— seçilmedi —</option>
              {araclar.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.plaka}
                </option>
              ))}
            </select>
          </label>
          <label className={etiketSinifi}>
            <span className={baslikSinifi}>İlgili Sefer</span>
            <select
              value={form.sefer_id}
              onChange={(e) => alanGuncelle("sefer_id", e.target.value)}
              className={girdiSinifi}
            >
              <option value="">— seçilmedi —</option>
              {seferler.map((s) => (
                <option key={s.id} value={s.id}>
                  #{s.id} ·{" "}
                  {new Date(s.kalkis_zamani).toLocaleString("tr-TR", {
                    day: "2-digit",
                    month: "2-digit",
                    hour: "2-digit",
                    minute: "2-digit",
                    hour12: false,
                  })}
                </option>
              ))}
            </select>
          </label>
        </div>

        {hata && <p className="hata-mesaji">{hata}</p>}

        <div className="mt-2 flex justify-end gap-2">
          <button
            type="button"
            onClick={onKapat}
            className="appearance-none rounded-md border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-600 shadow-sm transition-colors hover:bg-slate-50"
          >
            İptal
          </button>
          <button
            type="submit"
            disabled={gonderiliyor}
            className={`appearance-none rounded-md border-0 px-3.5 py-2 text-sm font-semibold text-white shadow-sm transition-colors disabled:opacity-50 ${
              tur === "gelir" ? "bg-emerald-600 hover:bg-emerald-700" : "bg-rose-600 hover:bg-rose-700"
            }`}
          >
            Kaydet
          </button>
        </div>
      </form>
    </Modal>
  );
}
