import { useState } from "react";
import { Search, Send } from "lucide-react";
import { useVeri } from "../context/VeriContext.jsx";
import ConfirmDialog from "../components/ui/ConfirmDialog.jsx";
import BilgiKutusu from "../components/ui/BilgiKutusu.jsx";

// 28 Eylul 2026 (Ege, "Müşteri modülü" istegi, madde 2-3 - AskUserQuestion
// sonrasi netlesen karar: "eski Abonelik sistemini tamamen kaldır, yerine
// yenisini koy"): bu sayfa MusteriProgramlari.jsx'teki ESKI AbonelikSekmesi'nin
// (elle uyelik defteri, Abone modeli) YERINE geldi - TAMAMEN FARKLI bir
// kavram: TC kimlik numarasina gore GERCEK bilet gecmisinden (routers/
// musteri_analiz.py, Bilet+Sefer uzerinden CANLI SQL agregasyonu) OTOMATIK
// hesaplanan bir "musteri kaybi riski" (churn) tablosu. Statik/mock veri
// YOK - Kasa/Biletler'deki gibi VeriContext'teki GERCEK `aboneler` state'i
// kullaniliyor. Abone modeli/eski Abonelik ekrani backend'de/koddan
// SILINMEDI (bkz. routers/musteri_analiz.py dosya basi notu) - sadece bu
// YENI kavram icin ayri, dogru bir yer acildi.
//
// "SMS Gönder" butonu (SADECE Riskli satirlarda gorunur): sistemde HICBIR
// GERCEK SMS/telekom saglayici entegrasyonu yok (backend'de grep ile
// dogrulandi) - bu yuzden bu buton bir SMS GONDEREMEZ. Ege'nin "sistem
// otomatik SMS ATMAMALI, sadece yonetici onayiyla" kuralina ZATEN uyuyor
// (asagidaki ConfirmDialog, tam istenen metinle) - AYRICA sahte bir
// "gonderildi" durumu UYDURMUYOR: onay sonrasi backend'e SADECE bir TALEP
// KAYDI dusuyor (musteri_sms_talepleri tablosu), kullaniciya acikca "Talep
// Kaydedildi" deniyor, "SMS Gonderildi" DENMIYOR.

function tarihiFormatla(iso) {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("tr-TR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

const DURUM_ETIKETLERI = { aktif: "Aktif", riskli: "Riskli (Kayıp)" };

// 28 Eylul 2026 (Ege, "Müşteri modülü - UI/UX kritik estetik düzenlemeler"
// istegi, madde 4 birebir): eskiden nokta + acik kirmizi/emerald zemindi -
// artik duz, dolgun Tailwind rozetleri (yesil/sari), noktasiz.
function DurumRozeti({ durum }) {
  if (durum === "riskli") {
    return (
      <span className="inline-flex items-center rounded-full bg-yellow-100 px-2.5 py-1 text-xs font-semibold text-yellow-800">
        {DURUM_ETIKETLERI.riskli}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-full bg-green-100 px-2.5 py-1 text-xs font-semibold text-green-800">
      {DURUM_ETIKETLERI.aktif}
    </span>
  );
}

export default function Aboneler() {
  const { aboneler, abonelerYukleniyor, smsTalebiGonder } = useVeri();
  const [arama, setArama] = useState("");
  const [smsHedefi, setSmsHedefi] = useState(null);
  const [smsGonderiliyor, setSmsGonderiliyor] = useState(false);
  const [smsHata, setSmsHata] = useState("");
  const [mesaj, setMesaj] = useState("");

  const filtrelenmis = aboneler.filter((a) => {
    if (!arama.trim()) return true;
    const d = arama.trim().toLowerCase();
    return (
      (a.yolcu_ad_soyad || "").toLowerCase().includes(d) || (a.tc_kimlik_no || "").includes(d)
    );
  });

  function smsBaslat(abone) {
    setMesaj("");
    setSmsHata("");
    setSmsHedefi(abone);
  }

  async function smsOnayla() {
    if (!smsHedefi) return;
    setSmsGonderiliyor(true);
    setSmsHata("");
    try {
      await smsTalebiGonder(smsHedefi.tc_kimlik_no, smsHedefi.yolcu_ad_soyad);
      setMesaj(`${smsHedefi.yolcu_ad_soyad} için indirim SMS talebi kaydedildi.`);
      setSmsHedefi(null);
    } catch (hataNesnesi) {
      setSmsHata(hataNesnesi.message);
    }
    setSmsGonderiliyor(false);
  }

  // 2 Ekim 2026 (Ege, "Butun bu tarz tablolu sayfalarda scroll kismi
  // butun sayfada olsun, filtreler kaybolsun" istegi): KaraListe.jsx'
  // teki AYNI duzeltme - sabit yukseklik/overflow-hidden koku +
  // kendi icinde kayan tablo kaldirildi, sayfa artik butunuyle
  // birlikte kayiyor.
  return (
    <div className="mx-auto max-w-[1400px] px-6 pb-6">
      <h1 className="shrink-0 text-xl font-bold text-slate-900">Aboneler</h1>
      <BilgiKutusu>
        Bu tablo gerçek bilet geçmişinizden otomatik hesaplanır: en az 3 kez bilet almış ama son
        30 gündür hiç seyahat etmemiş yolcular "Riskli (Kayıp)" olarak işaretlenir.
      </BilgiKutusu>

      <div className="relative mt-5 max-w-sm shrink-0">
        <Search
          size={15}
          strokeWidth={2.2}
          className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
        />
        <input
          value={arama}
          onChange={(e) => setArama(e.target.value)}
          placeholder="Ad soyad veya TC kimlik ile ara..."
          className="w-full rounded-md border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-700 shadow-sm focus:border-indigo-400 focus:outline-none"
        />
      </div>

      {mesaj && <p className="mt-3 shrink-0 text-sm font-medium text-emerald-600">{mesaj}</p>}

      <div className="mt-4 overflow-hidden rounded-xl border border-slate-100 bg-white shadow-sm">
        {abonelerYukleniyor ? (
          <p className="p-4 text-sm text-slate-500">Yükleniyor...</p>
        ) : filtrelenmis.length === 0 ? (
          <p className="p-4 text-sm text-slate-500">
            {aboneler.length === 0
              ? "Henüz TC kimlik numarasıyla kesilmiş bir bilet yok - bu tablo bilet satışları biriktikçe dolacak."
              : "Aramayla eşleşen müşteri bulunamadı."}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="rapor-tablosu">
              <thead className="bg-white">
                <tr>
                  <th>TC Kimlik</th>
                  <th>Ad Soyad</th>
                  <th>Toplam Biniş</th>
                  <th>Son Seyahat</th>
                  <th>Durum</th>
                  <th>Son SMS Talebi</th>
                  <th className="text-right">İşlem</th>
                </tr>
              </thead>
              <tbody>
                {filtrelenmis.map((a) => (
                  <tr key={a.tc_kimlik_no}>
                    <td>{a.tc_kimlik_no}</td>
                    <td>{a.yolcu_ad_soyad}</td>
                    <td>{a.toplam_binis}</td>
                    <td>{tarihiFormatla(a.son_seyahat_tarihi)}</td>
                    <td>
                      <DurumRozeti durum={a.durum} />
                    </td>
                    <td className="text-slate-500">{tarihiFormatla(a.son_sms_talebi_tarihi)}</td>
                    <td className="text-right">
                      {a.durum === "riskli" && (
                        <button
                          type="button"
                          onClick={() => smsBaslat(a)}
                          className="inline-flex items-center gap-1.5 rounded-md border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-semibold text-indigo-700 shadow-sm transition-colors hover:bg-indigo-100"
                        >
                          <Send size={13} strokeWidth={2.2} /> SMS Gönder
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <ConfirmDialog
        isOpen={!!smsHedefi}
        title="İndirim SMS'i Gönder"
        message={
          smsHata || "Müşteriyi geri kazanmak için indirim SMS'i gönderilecek, onaylıyor musunuz?"
        }
        confirmLabel="Evet, Gönder"
        destructive={false}
        isLoading={smsGonderiliyor}
        onConfirm={smsOnayla}
        onCancel={() => {
          setSmsHedefi(null);
          setSmsHata("");
        }}
      />
    </div>
  );
}
