import { useEffect, useMemo, useState } from "react";
import { Search, ShieldAlert, ShieldOff } from "lucide-react";
import { apiFetch } from "../api.js";
import { useAuth } from "../auth/AuthContext.jsx";
import { useVeri } from "../context/VeriContext.jsx";
import Modal from "../components/Modal.jsx";
import BilgiKutusu from "../components/ui/BilgiKutusu.jsx";

// 28 Eylul 2026 (Ege, "Müşteri modülü" istegi, madde 1 ve 4): bu sayfa
// MusteriProgramlari.jsx icindeki ESKI "Kara Liste" SEKMESINDEN (bkz. o
// dosyadaki KaraListeSekmesi - AYNEN kaldirildi) cikarilip ayri, kendi
// rotasina (/musteri/karaliste) yukseltildi - AYNI GERCEK backend'i
// kullaniyor (/kara-liste CRUD + /kara-liste/{id}/denemeler), bu taraf
// Ege'nin bu maddesi icin ZATEN dogru/tam calisan bir sistemdi, sadece
// yeri/gorunumu tasindi (bkz. app/kara_liste_kontrolu.py - bilet.py VE
// rezervasyon.py'de ZATEN gercekten enforce ediliyor).
//
// "Ad Soyad" sutunu: KaraListeKaydi modeli isim TUTMUYOR (sadece tip+kimlik+
// neden) - bu yuzden burada UYDURULMUYOR, VeriContext'teki `aboneler`
// (gercek bilet gecmisinden TC->ad eslemesi) ile ESLESTIRILIYOR. Eslesme
// yoksa (henuz bilet kesilmemis bir TC ya da "telefon" tipli kayit) acikca
// "—" gosteriliyor.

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

function DurumRozeti({ durum }) {
  if (durum === "aktif") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-red-50 px-2.5 py-1 text-xs font-semibold text-red-700">
        <span className="h-1.5 w-1.5 rounded-full bg-red-500" /> Aktif
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-500">
      <span className="h-1.5 w-1.5 rounded-full bg-slate-400" /> Pasif
    </span>
  );
}

const girdiSinifi =
  "rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-700 shadow-sm focus:border-indigo-400 focus:outline-none";

// 28 Eylul 2026 (Ege, "Kara Liste Modalı Revizyonu" istegi, madde 1 birebir):
// "Yeni Kara Liste Kaydı" modalina ozel, daha dolgun/belirgin girdi stili -
// p-3 padding, daha koyu border-gray-300, odaklaninca kirmizi ring (islem
// yikici/destructive oldugu icin kirmizi vurgu bilinerek secildi).
const modalGirdiSinifi =
  "rounded-md border border-gray-300 bg-white p-3 text-sm text-slate-700 shadow-sm focus:border-red-500 focus:outline-none focus:ring-2 focus:ring-red-500";

export default function KaraListe() {
  const { user } = useAuth();
  const yetkilerim = user?.yetkiler || [];
  const yazabilir = yetkilerim.includes("kara_liste.yonet");
  const { aboneler, karaListeyeEkle } = useVeri();

  const [kayitlar, setKayitlar] = useState([]);
  const [yukleniyor, setYukleniyor] = useState(true);
  const [hata, setHata] = useState("");
  const [mesaj, setMesaj] = useState("");

  const [arama, setArama] = useState("");

  const [formAcikMi, setFormAcikMi] = useState(false);
  const [yeniForm, setYeniForm] = useState({ tip: "tc", kimlik: "", neden: "" });
  const [yeniGonderiliyor, setYeniGonderiliyor] = useState(false);
  const [yeniMesaj, setYeniMesaj] = useState("");

  const [acikKayitId, setAcikKayitId] = useState(null);
  const [taslaklar, setTaslaklar] = useState({});
  const [denemeler, setDenemeler] = useState({});

  // Gercek bilet gecmisinden TC -> ad soyad eslemesi (bkz. dosya basi notu).
  const tcAdSoyadHaritasi = useMemo(() => {
    const harita = {};
    for (const a of aboneler) harita[a.tc_kimlik_no] = a.yolcu_ad_soyad;
    return harita;
  }, [aboneler]);

  async function listeyiYukle() {
    setYukleniyor(true);
    setHata("");
    const yanit = await apiFetch("/kara-liste");
    if (yanit.ok) {
      setKayitlar(await yanit.json());
    } else {
      const detay = await yanit.json().catch(() => null);
      setHata(detay?.detail || "Kara liste yüklenemedi.");
    }
    setYukleniyor(false);
  }

  useEffect(() => {
    listeyiYukle();
  }, []);

  const filtrelenmis = kayitlar.filter((k) => {
    if (!arama.trim()) return true;
    const d = arama.trim().toLowerCase();
    const adSoyad = tcAdSoyadHaritasi[k.kimlik] || "";
    return (
      k.kimlik.toLowerCase().includes(d) ||
      k.neden.toLowerCase().includes(d) ||
      adSoyad.toLowerCase().includes(d)
    );
  });

  async function kayitOlustur(e) {
    e.preventDefault();
    setYeniMesaj("");
    if (!yeniForm.kimlik.trim() || !yeniForm.neden.trim()) {
      setYeniMesaj("Kimlik ve neden zorunlu.");
      return;
    }
    setYeniGonderiliyor(true);
    try {
      await karaListeyeEkle(yeniForm);
      setYeniForm({ tip: "tc", kimlik: "", neden: "" });
      setMesaj("Kayıt eklendi.");
      setFormAcikMi(false);
      listeyiYukle();
    } catch (hataNesnesi) {
      setYeniMesaj(hataNesnesi.message);
    }
    setYeniGonderiliyor(false);
  }

  async function detayiAc(kayit) {
    if (acikKayitId === kayit.id) {
      setAcikKayitId(null);
      return;
    }
    setTaslaklar({ ...taslaklar, [kayit.id]: { durum: kayit.durum, neden: kayit.neden } });
    setAcikKayitId(kayit.id);
    if (!denemeler[kayit.id]) {
      const yanit = await apiFetch(`/kara-liste/${kayit.id}/denemeler`);
      if (yanit.ok) setDenemeler({ ...denemeler, [kayit.id]: await yanit.json() });
    }
  }

  async function kayitKaydet(kayitId) {
    const taslak = taslaklar[kayitId];
    const yanit = await apiFetch(`/kara-liste/${kayitId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ durum: taslak.durum, neden: taslak.neden }),
    });
    if (yanit.ok) {
      setMesaj("Kaydedildi.");
      listeyiYukle();
    } else {
      const detay = await yanit.json().catch(() => null);
      setMesaj(detay?.detail || "Kaydedilemedi.");
    }
  }

  // 2 Ekim 2026 (Ege, "Butun bu tarz tablolu sayfalarda scroll kismi
  // butun sayfada olsun, filtreler kaybolsun" istegi): sayfa koku
  // eskiden sabit yukseklik (`h-[calc(100vh-130px)]`) + `overflow-
  // hidden` ile HICBIR ZAMAN kaymiyordu, sadece asagidaki tablo
  // kutusu kendi icinde kayiyordu - bu yuzden ustteki baslik/arama
  // kaydirinca gorunumden hic cikmiyordu. Artik normal akan bir blok,
  // global `.sayfa-icerigi` katmaniyla butun sayfa birlikte kayiyor.
  return (
    <div className="mx-auto max-w-[1400px] p-6">
      <div className="flex shrink-0 items-start justify-between gap-3">
        <div className="flex-1">
          <h1 className="text-xl font-bold text-slate-900">Kara Liste</h1>
          <BilgiKutusu>
            Buraya eklenen TC kimlik numaraları Gişe'de bilet satışında{" "}
            <strong>otomatik olarak engellenir.</strong>
          </BilgiKutusu>
        </div>
        {yazabilir && (
          <button
            type="button"
            onClick={() => setFormAcikMi(true)}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-md border-0 bg-red-600 px-3.5 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-red-700"
          >
            <ShieldAlert size={15} strokeWidth={2.2} /> Kara Listeye Ekle
          </button>
        )}
      </div>

      <div className="mt-5 flex shrink-0 flex-wrap items-center gap-2">
        <div className="relative max-w-sm flex-1">
          <Search
            size={15}
            strokeWidth={2.2}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
          />
          <input
            value={arama}
            onChange={(e) => setArama(e.target.value)}
            placeholder="TC kimlik, ad soyad veya neden ile ara..."
            className="w-full rounded-md border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-700 shadow-sm focus:border-indigo-400 focus:outline-none"
          />
        </div>
      </div>

      {mesaj && <p className="mt-3 shrink-0 text-sm font-medium text-emerald-600">{mesaj}</p>}
      {hata && <p className="mt-3 shrink-0 text-sm font-medium text-red-600">{hata}</p>}

      <div className="mt-4 flex flex-col gap-4">
      <div className="overflow-hidden rounded-xl border border-slate-100 bg-white shadow-sm">
        {yukleniyor ? (
          <p className="p-4 text-sm text-slate-500">Yükleniyor...</p>
        ) : filtrelenmis.length === 0 ? (
          // 28 Eylul 2026 (Ege, "Boş Durum (Empty State) Estetiği" istegi,
          // madde 3 birebir): duz tek satirlik metin yerine ortalanmis,
          // buyuk ikonlu, ferah boslukli (py-12) profesyonel bir bos durum -
          // gercekten hic kayit yoksa (ShieldOff) vs sadece arama/filtre
          // sonucu bossa (Search) iki farkli, dogru mesaj.
          <div className="flex flex-col items-center justify-center py-12 text-center">
            {kayitlar.length === 0 ? (
              <>
                <ShieldOff size={44} strokeWidth={1.5} className="text-slate-300" />
                <p className="mt-3 text-base font-semibold text-slate-600">
                  Kara Listede Kayıt Bulunmuyor
                </p>
                <p className="mt-1 text-sm text-slate-400">
                  Henüz kara listeye eklenmiş bir TC kimlik ya da telefon numarası yok.
                </p>
              </>
            ) : (
              <>
                <Search size={44} strokeWidth={1.5} className="text-slate-300" />
                <p className="mt-3 text-base font-semibold text-slate-600">Sonuç Bulunamadı</p>
                <p className="mt-1 text-sm text-slate-400">
                  Aramanızla veya filtrenizle eşleşen bir kayıt yok.
                </p>
              </>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="rapor-tablosu">
              <thead>
                <tr>
                  <th>Tip</th>
                  <th>TC Kimlik / Telefon</th>
                  <th>Ad Soyad</th>
                  <th>Engellenme Nedeni</th>
                  <th>Durum</th>
                  <th>Tarih</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {filtrelenmis.map((k) => (
                  <tr key={k.id}>
                    <td>{k.tip === "tc" ? "TC Kimlik No" : "Telefon"}</td>
                    <td>{k.kimlik}</td>
                    <td>{tcAdSoyadHaritasi[k.kimlik] || "—"}</td>
                    <td>{k.neden}</td>
                    <td>
                      <DurumRozeti durum={k.durum} />
                    </td>
                    <td>{tarihiFormatla(k.olusturulma_tarihi)}</td>
                    <td>
                      <button
                        type="button"
                        onClick={() => detayiAc(k)}
                        className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 shadow-sm transition-colors hover:bg-slate-50"
                      >
                        {acikKayitId === k.id ? "Kapat" : "Detay"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {acikKayitId !== null && taslaklar[acikKayitId] && (
        <div className="rounded-xl border border-slate-100 bg-white p-4 shadow-sm">
          {yazabilir && (
            <div className="flex flex-wrap items-end gap-3 border-b border-slate-100 pb-4">
              <label className="flex flex-col gap-1.5">
                <span className="text-xs font-medium text-slate-500">Durum</span>
                <select
                  value={taslaklar[acikKayitId].durum}
                  onChange={(e) =>
                    setTaslaklar({
                      ...taslaklar,
                      [acikKayitId]: { ...taslaklar[acikKayitId], durum: e.target.value },
                    })
                  }
                  className={girdiSinifi}
                >
                  <option value="aktif">Aktif</option>
                  <option value="pasif">Pasif</option>
                </select>
              </label>
              <label className="flex flex-1 flex-col gap-1.5">
                <span className="text-xs font-medium text-slate-500">Neden</span>
                <input
                  type="text"
                  value={taslaklar[acikKayitId].neden}
                  onChange={(e) =>
                    setTaslaklar({
                      ...taslaklar,
                      [acikKayitId]: { ...taslaklar[acikKayitId], neden: e.target.value },
                    })
                  }
                  className={girdiSinifi}
                />
              </label>
              <button
                onClick={() => kayitKaydet(acikKayitId)}
                className="rounded-md border-0 bg-blue-600 px-3.5 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-blue-700"
              >
                Kaydet
              </button>
            </div>
          )}

          <h3 className="mt-4 text-sm font-bold text-slate-900">Engellenen Denemeler</h3>
          {!denemeler[acikKayitId] && <p className="mt-2 text-sm text-slate-500">Yükleniyor...</p>}
          {denemeler[acikKayitId] && denemeler[acikKayitId].length === 0 && (
            <p className="mt-2 text-sm text-slate-500">Bu kayıt için henüz engellenen bir deneme yok.</p>
          )}
          {denemeler[acikKayitId] && denemeler[acikKayitId].length > 0 && (
            <div className="mt-2 overflow-x-auto">
              <table className="rapor-tablosu">
                <thead>
                  <tr>
                    <th>Tarih</th>
                    <th>Sefer</th>
                    <th>Koltuk</th>
                    <th>Detay</th>
                  </tr>
                </thead>
                <tbody>
                  {denemeler[acikKayitId].map((d) => (
                    <tr key={d.id}>
                      <td>{tarihiFormatla(d.olusturulma_tarihi)}</td>
                      <td>{d.sefer_id ?? "-"}</td>
                      <td>{d.koltuk_no ?? "-"}</td>
                      <td>{d.detay || "-"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
      </div>

      {formAcikMi && (
        <Modal baslik="Yeni Kara Liste Kaydı" onKapat={() => setFormAcikMi(false)}>
          {/* 28 Eylul 2026 (Ege, "Kara Liste Modalı Revizyonu" istegi, madde
              1 birebir): bu form artik sayfanin geri kalanindaki (filtre/
              duzenleme) ince `girdiSinifi`'ni DEGIL, kendi dolgun/kirmizi-
              temali `modalGirdiSinifi`'ni kullaniyor - "kara listeye ekleme"
              yikici (destructive) bir eylem oldugu icin bilinerek daha
              belirgin/agir bir gorsel dil secildi. */}
          <form className="space-y-4" onSubmit={kayitOlustur}>
            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-slate-500">TC Kimlik No</span>
              <input
                type="text"
                value={yeniForm.kimlik}
                onChange={(e) => setYeniForm({ ...yeniForm, kimlik: e.target.value })}
                className={modalGirdiSinifi}
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-slate-500">Neden</span>
              <textarea
                rows={4}
                value={yeniForm.neden}
                onChange={(e) => setYeniForm({ ...yeniForm, neden: e.target.value })}
                className={`${modalGirdiSinifi} resize-none`}
              />
            </label>
            {yeniMesaj && <p className="text-sm font-medium text-red-600">{yeniMesaj}</p>}
            <button
              type="submit"
              disabled={yeniGonderiliyor}
              className="w-full rounded-md border-0 bg-red-600 px-3.5 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {yeniGonderiliyor ? "Ekleniyor..." : "Ekle"}
            </button>
          </form>
        </Modal>
      )}
    </div>
  );
}
