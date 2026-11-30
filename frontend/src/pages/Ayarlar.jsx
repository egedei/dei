import { useEffect, useState } from "react";
import { Sparkles } from "lucide-react";
import { apiFetch } from "../api.js";
import { useAuth } from "../auth/AuthContext.jsx";
import { useAiAyarlari } from "../context/AiAyarlariContext.jsx";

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

export default function Ayarlar() {
  const { user } = useAuth();
  const yetkilerim = user?.yetkiler || [];
  const yetkiVar = (k) => yetkilerim.includes(k);

  // 21 Eylul 2026 (Oasis sentezi, Yonetim/UETDS/e-Bilet buyuk genislemesi):
  // U-ETDS baglanti testi/bildirim gecmisi ve e-Fatura/e-Bilet kesim
  // gecmisi buradan tasindi - artik Oasis'teki gibi sidebar'da kendi
  // ayri UETDS ve e-Bilet bolumlerinde (bkz. Uetds.jsx, EBilet.jsx).
  // Ayarlar artik SADECE genel amacli Ayar Modulleri katalogunu barindiriyor.
  return (
    <div className="h-full overflow-y-auto">
      <h1>Ayarlar</h1>
      <p className="bilgi-notu">
        Ayar Modülleri - firma, satış ve entegrasyon ile ilgili serbest
        biçimli yapılandırma modülleri.
      </p>

      <YapayZekaAyarlariKarti />

      {yetkiVar("ayarlar.goruntule") && (
        <AyarModulleriSekmesi yazabilir={yetkiVar("ayarlar.yonet")} />
      )}
    </div>
  );
}

// 25 Eylul 2026 (Ege, "Insan Onayli Yapay Zeka" mimarisi istegi): AI
// asistan ozelliklerinin opt-in salterleri - AiAyarlariContext'teki
// global (localStorage'a yazan) state'i okuyup degistiriyor;
// KomutaMerkezi.jsx'teki "Yapay Zeka Onerileri" karti bu ayni context'i
// okuyarak hangi oneri turlerinin gosterilecegine karar veriyor.
const AI_SALTER_TANIMLARI = [
  {
    anahtar: "dinamikFiyatlama",
    baslik: "Dinamik Fiyatlama (Yield Management)",
    aciklama: "Kalkışa az kalmış, doluluğu çok yüksek veya çok düşük seferler için fiyat/kampanya önerileri üretir.",
  },
  {
    anahtar: "kayipMusteriAnalizi",
    baslik: "Kayıp Müşteri (Churn) Analizi",
    aciklama: "Uzun süredir bilet almayan VIP müşterileri tespit edip geri kazanım aksiyonu önerir.",
  },
  {
    anahtar: "zincirlemeRotarTahmini",
    baslik: "Zincirleme Rötar Tahmini",
    aciklama: "Bir araçtaki gecikmenin, aynı aracın bir sonraki seferine sıçrayıp sıçramayacağını hesaplar.",
  },
];

function YapayZekaAyarlariKarti() {
  const { ayarlar, toggleAyar } = useAiAyarlari();

  if (!ayarlar) return null;

  return (
    <div className="mt-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex items-center gap-2">
        <Sparkles size={18} strokeWidth={2.2} className="text-violet-600" />
        <h2 className="text-sm font-bold text-slate-800">Yapay Zeka (AI) Asistan Ayarları</h2>
      </div>
      <p className="mt-1 text-sm text-slate-500">
        Aşağıdaki özellikler kapalıyken hiçbir AI önerisi hesaplanmaz/gösterilmez - insan onayı
        olmadan hiçbir aksiyon otomatik alınmaz, öneriler Komuta Merkezi'nde sadece "önerilir".
      </p>
      <div className="mt-4 flex flex-col divide-y divide-slate-100">
        {AI_SALTER_TANIMLARI.map((salter) => {
          const acikMi = Boolean(ayarlar[salter.anahtar]);
          return (
            <div key={salter.anahtar} className="flex items-center justify-between gap-4 py-3">
              <div>
                <p className="text-sm font-semibold text-slate-800">{salter.baslik}</p>
                <p className="mt-0.5 text-xs text-slate-500">{salter.aciklama}</p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={acikMi}
                onClick={() => toggleAyar(salter.anahtar)}
                className={`relative inline-flex h-6 w-11 shrink-0 appearance-none items-center rounded-full transition-colors ${
                  acikMi ? "bg-violet-600" : "bg-slate-300"
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                    acikMi ? "translate-x-6" : "translate-x-1"
                  }`}
                />
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function AyarModulleriSekmesi({ yazabilir }) {
  const [katalog, setKatalog] = useState([]);
  const [yukleniyor, setYukleniyor] = useState(true);
  const [hata, setHata] = useState("");

  const [acikAnahtar, setAcikAnahtar] = useState(null);
  const [taslakMetinler, setTaslakMetinler] = useState({});
  const [modulMesajlari, setModulMesajlari] = useState({});
  const [modulYukleniyor, setModulYukleniyor] = useState(false);

  async function katalogYukle() {
    setYukleniyor(true);
    setHata("");
    const yanit = await apiFetch("/ayarlar/katalog");
    if (yanit.ok) {
      setKatalog(await yanit.json());
    } else {
      const detay = await yanit.json().catch(() => null);
      setHata(detay?.detail || "Ayar katalogu yuklenemedi.");
    }
    setYukleniyor(false);
  }

  useEffect(() => {
    katalogYukle();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function detayiAc(anahtar) {
    if (acikAnahtar === anahtar) {
      setAcikAnahtar(null);
      return;
    }
    setAcikAnahtar(anahtar);
    setModulMesajlari({ ...modulMesajlari, [anahtar]: "" });
    if (taslakMetinler[anahtar] === undefined) {
      setModulYukleniyor(true);
      const yanit = await apiFetch(`/ayarlar/${anahtar}`);
      if (yanit.ok) {
        const modul = await yanit.json();
        setTaslakMetinler({
          ...taslakMetinler,
          [anahtar]: JSON.stringify(modul.ayar_json || {}, null, 2),
        });
      } else {
        setModulMesajlari({ ...modulMesajlari, [anahtar]: "Modul yuklenemedi." });
      }
      setModulYukleniyor(false);
    }
  }

  async function modulKaydet(anahtar) {
    setModulMesajlari({ ...modulMesajlari, [anahtar]: "" });
    let ayarJson;
    try {
      ayarJson = JSON.parse(taslakMetinler[anahtar]);
    } catch {
      setModulMesajlari({ ...modulMesajlari, [anahtar]: "Gecerli bir JSON degil." });
      return;
    }
    const yanit = await apiFetch(`/ayarlar/${anahtar}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ayar_json: ayarJson }),
    });
    if (yanit.ok) {
      setModulMesajlari({ ...modulMesajlari, [anahtar]: "Kaydedildi." });
      katalogYukle();
    } else {
      const detay = await yanit.json().catch(() => null);
      setModulMesajlari({ ...modulMesajlari, [anahtar]: detay?.detail || "Kaydedilemedi." });
    }
  }

  return (
    <div className="ayarlar-paneli">
      <h2>Ayar Modülleri</h2>
      <p className="bilgi-notu">
        Her modül serbest biçimli bir JSON yapılandırması tutuyor - gerçek
        alan şemaları henüz netleşmedi (bkz. app/ayarlar_katalogu.py'nin
        kasıtlı kapsam kararı), bu yüzden şimdilik ham JSON olarak
        düzenleniyor.
      </p>
      {hata && <p className="hata-mesaji">{hata}</p>}
      {yukleniyor && <p>Yukleniyor...</p>}

      <div className="tablo-sarici">
        <table className="rapor-tablosu">
          <thead>
            <tr>
              <th>Modül</th>
              <th>Açıklama</th>
              <th>Durum</th>
              <th>Son Güncelleme</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {katalog.map((g) => (
              <tr key={g.anahtar}>
                <td>{g.ad}</td>
                <td>{g.aciklama}</td>
                <td>
                  <span
                    className={`durum-etiketi ${g.yapilandirildi_mi ? "durum-onaylandi" : "durum-bekliyor"}`}
                  >
                    {g.yapilandirildi_mi ? "Yapılandırıldı" : "Yapılandırılmadı"}
                  </span>
                </td>
                <td>{g.guncelleme_tarihi ? tarihiFormatla(g.guncelleme_tarihi) : "-"}</td>
                <td>
                  <button type="button" onClick={() => detayiAc(g.anahtar)}>
                    {acikAnahtar === g.anahtar ? "Kapat" : yazabilir ? "Duzenle" : "Goruntule"}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {acikAnahtar !== null && (
        <div className="yetki-grubu-karti yetki-grubu-duzenleme-alani">
          <h3>{katalog.find((g) => g.anahtar === acikAnahtar)?.ad}</h3>
          {modulYukleniyor && <p>Yukleniyor...</p>}
          {!modulYukleniyor && taslakMetinler[acikAnahtar] !== undefined && (
            <>
              <label>
                Ayar JSON
                <textarea
                  rows={10}
                  style={{ fontFamily: "monospace", width: "100%" }}
                  value={taslakMetinler[acikAnahtar]}
                  readOnly={!yazabilir}
                  onChange={(e) =>
                    setTaslakMetinler({ ...taslakMetinler, [acikAnahtar]: e.target.value })
                  }
                />
              </label>
              {yazabilir && (
                <button onClick={() => modulKaydet(acikAnahtar)}>Kaydet</button>
              )}
              {modulMesajlari[acikAnahtar] && (
                <p className="bilgi-notu">{modulMesajlari[acikAnahtar]}</p>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
