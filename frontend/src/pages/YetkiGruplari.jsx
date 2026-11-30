import { useEffect, useMemo, useState } from "react";
import { ChevronRight, Plus, Search } from "lucide-react";
import { apiFetch } from "../api.js";
import Modal from "../components/Modal.jsx";

// 16 Eylul 2026 (konsolide frontend fazi, 1. modul): app/yetkiler.py'deki
// TUM_YETKILER kaydinin frontend tarafindaki INSAN-OKUNABILIR yansimasi -
// checkbox'larda anlamli baslik/etiket gosterebilmek icin. rapor_katalogu.py
// gibi backend'de bir "registry" deseni var ama frontend'in kendi API'si
// olmadigi icin bu liste burada ELLE tutuluyor: app/yetkiler.py'ye yeni bir
// yetki eklenirse burasi da guncellenmeli (TUM_YETKILER'deki anahtarlarla
// birebir ayni string'ler).
const YETKI_KATALOGU = [
  {
    grup: "Musteri (CRM)",
    yetkiler: [
      ["musteri.olustur", "Musteri olustur"],
      ["musteri.guncelle", "Musteri guncelle"],
      ["musteri.goruntule", "Musterileri goruntule"],
    ],
  },
  {
    grup: "Bilet / Sefer / Hat",
    yetkiler: [
      ["bilet.sat", "Bilet sat"],
      ["bilet.iptal_et", "Bilet iptal et"],
      ["bilet.goruntule", "Biletleri goruntule"],
      ["sefer.yonet", "Sefer yonet (olustur/iptal/atama)"],
      ["sefer.goruntule", "Seferleri goruntule"],
      ["hat.yonet", "Hat yonet"],
    ],
  },
  {
    grup: "Mali Isler",
    yetkiler: [
      ["gelir_gider.kaydet", "Gelir/gider kaydet"],
      ["gelir_gider.goruntule", "Gelir/gideri goruntule"],
    ],
  },
  {
    grup: "Kargo",
    yetkiler: [
      ["kargo.yonet", "Kargo yonet"],
      ["kargo.goruntule", "Kargoyu goruntule"],
    ],
  },
  {
    grup: "Raporlama",
    yetkiler: [["rapor.goruntule", "Rapor katalogunu goruntule"]],
  },
  {
    grup: "Resmi Entegrasyonlar",
    yetkiler: [
      ["uetds.yonet", "U-ETDS yonet"],
      ["efatura.yonet", "e-Fatura yonet"],
    ],
  },
  {
    grup: "Rezervasyon",
    yetkiler: [["rezervasyon.yonet", "Rezervasyon yonet (olustur/iptal/satisa donustur)"]],
  },
  {
    grup: "Kasa",
    yetkiler: [
      ["kasa.kendi_yonet", "Kendi kasasini yonet"],
      ["kasa.tum_goruntule", "Tum kullanicilarin kasasini goruntule"],
      ["kasa.kategori_yonet", "Kasa kategorilerini yonet"],
    ],
  },
  {
    grup: "Abonelik",
    yetkiler: [
      ["abone.yonet", "Abone yonet"],
      ["abone.goruntule", "Aboneleri goruntule"],
    ],
  },
  {
    grup: "Kara Liste",
    yetkiler: [
      ["kara_liste.yonet", "Kara liste yonet"],
      ["kara_liste.goruntule", "Kara listeyi goruntule"],
    ],
  },
  {
    grup: "Sadakat",
    yetkiler: [
      ["sadakat.yonet", "Sadakat puanini elle yonet"],
      ["sadakat.goruntule", "Sadakat bakiye/gecmisini goruntule"],
    ],
  },
  {
    grup: "Subeler",
    yetkiler: [
      ["sube.yonet", "Sube yonet"],
      ["sube.goruntule", "Subeleri goruntule"],
    ],
  },
  {
    grup: "Duyurular",
    yetkiler: [
      ["duyuru.yonet", "Duyuru yonet (yayinla/duzenle)"],
      ["duyuru.goruntule", "Duyurulari goruntule"],
    ],
  },
  {
    grup: "Genel Bakis (Dashboard)",
    yetkiler: [["dashboard.goruntule", "Genel Bakis panosunu goruntule"]],
  },
  {
    grup: "Ayarlar Merkezi",
    yetkiler: [
      ["ayarlar.yonet", "Herhangi bir ayar modulunu guncelle (sadece sahip'e onerilir)"],
      ["ayarlar.goruntule", "Ayarlari goruntule"],
    ],
  },
  {
    grup: "Yonetim",
    yetkiler: [["yetki_grubu.yonet", "Yetki Gruplarini yonet"]],
  },
];

function BosGrupForm() {
  return { ad: "", aciklama: "", yetkiler: [], aktif_mi: true };
}

// 4 Ekim 2026 (Ege, Oasis "Yetki Gruplari" ekran goruntusu referansiyla
// liste sayfasini yeniden tasarlama istegi): Yonetim.jsx'teki
// AktifPasifRozeti ile AYNI gorsel dil - ayri dosyalarda yasadiklari icin
// (Raporlar.jsx'teki DolulukRozeti'nin de kendi dosyasinda kalmasiyla AYNI
// mevcut proje kalibi) paylasilan bir bilesene CIKARILMADI, burada yerel.
function DurumRozeti({ aktifMi }) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold ${
        aktifMi ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"
      }`}
    >
      {aktifMi ? "Aktif" : "Pasif"}
    </span>
  );
}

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

// 4 Ekim 2026 (Ege, "yetkileri verebilecegim bir ekran istiyorum" istegi):
// eskiden duz, tek sutunlu bir checkbox listesiydi - artik kategori basina
// bir kart (2 sutunlu grid) + her kartin kendi "Tumunu sec/Hicbirini secme"
// kisayolu. Davranis (secili/onDegis) HIC degismedi, sadece gorsel/kullanim
// kolayligi.
function YetkiSecici({ secili, onDegis }) {
  function yetkiyiDegistir(anahtar, isaretli) {
    if (isaretli) {
      onDegis([...secili, anahtar]);
    } else {
      onDegis(secili.filter((y) => y !== anahtar));
    }
  }

  function kategoriTumunuSecKaldir(anahtarlar, hepsiSecilsin) {
    if (hepsiSecilsin) {
      onDegis([...new Set([...secili, ...anahtarlar])]);
    } else {
      onDegis(secili.filter((y) => !anahtarlar.includes(y)));
    }
  }

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      {YETKI_KATALOGU.map((kategori) => {
        const anahtarlar = kategori.yetkiler.map(([anahtar]) => anahtar);
        const hepsiSecili = anahtarlar.every((a) => secili.includes(a));
        return (
          <div key={kategori.grup} className="rounded-lg border border-slate-200 p-3">
            <div className="mb-2 flex items-center justify-between gap-2">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                {kategori.grup}
              </h4>
              <button
                type="button"
                onClick={() => kategoriTumunuSecKaldir(anahtarlar, !hepsiSecili)}
                className="shrink-0 appearance-none border-0 bg-transparent p-0 text-xs font-medium text-blue-600 hover:text-blue-700"
              >
                {hepsiSecili ? "Hiçbirini seçme" : "Tümünü seç"}
              </button>
            </div>
            <div className="flex flex-col gap-1.5">
              {kategori.yetkiler.map(([anahtar, etiket]) => (
                <label key={anahtar} className="flex items-center gap-2 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    checked={secili.includes(anahtar)}
                    onChange={(e) => yetkiyiDegistir(anahtar, e.target.checked)}
                    className="h-4 w-4 shrink-0 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                  />
                  {etiket}
                </label>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}

const girisSinifi =
  "rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 shadow-sm transition-shadow focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/50";

// 4 Ekim 2026 (Ege, "yetki gruplarinin uzerine basinca bu ekran cikmali"
// istegi): hem "+ Yeni Yetki Grubu" (grup=null) hem satira tiklayinca acilan
// duzenleme (grup=secili grup) AYNI modali paylasiyor - eskiden ayri bir
// "Yeni Yetki Grubu" formu + ayri bir "Duzenle" paneli vardi, simdi Yonetim.
// jsx'teki Kullanici/Sube Ekle modalleriyle AYNI kalipta tek bir ekran.
function GrupDetayModal({ grup, onKapat, onKaydedildi }) {
  const duzenlemeMi = grup !== null;
  const [form, setForm] = useState(
    duzenlemeMi
      ? { ad: grup.ad, aciklama: grup.aciklama || "", yetkiler: grup.yetkiler, aktif_mi: grup.aktif_mi }
      : BosGrupForm()
  );
  const [kaydediliyor, setKaydediliyor] = useState(false);
  const [mesaj, setMesaj] = useState("");

  async function kaydet(e) {
    e.preventDefault();
    setMesaj("");
    if (!form.ad.trim()) {
      setMesaj("Grup adı zorunlu.");
      return;
    }
    setKaydediliyor(true);
    const yol = duzenlemeMi ? `/yetki-gruplari/${grup.id}` : "/yetki-gruplari";
    const govde = duzenlemeMi
      ? { ad: form.ad, aciklama: form.aciklama || null, yetkiler: form.yetkiler, aktif_mi: form.aktif_mi }
      : { ad: form.ad, aciklama: form.aciklama || null, yetkiler: form.yetkiler };
    const yanit = await apiFetch(yol, {
      method: duzenlemeMi ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(govde),
    });
    setKaydediliyor(false);
    if (yanit.ok) {
      onKaydedildi();
    } else {
      const detay = await yanit.json().catch(() => null);
      setMesaj(detay?.detail || (duzenlemeMi ? "Kaydedilemedi." : "Oluşturulamadı."));
    }
  }

  return (
    <Modal
      baslik={duzenlemeMi ? `Düzenle: ${grup.ad}` : "Yeni Yetki Grubu"}
      aciklama="Bu gruba atanan kullanıcıların hangi yetkilere sahip olacağını seçin."
      onKapat={onKapat}
      genis
    >
      <form onSubmit={kaydet} className="flex flex-col gap-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-600">
            Ad
            <input
              type="text"
              value={form.ad}
              onChange={(e) => setForm({ ...form, ad: e.target.value })}
              className={girisSinifi}
            />
          </label>
          <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-600">
            Açıklama
            <input
              type="text"
              value={form.aciklama}
              onChange={(e) => setForm({ ...form, aciklama: e.target.value })}
              className={girisSinifi}
            />
          </label>
        </div>

        {duzenlemeMi && (
          <label className="flex items-center gap-2 text-sm font-medium text-slate-600">
            <input
              type="checkbox"
              checked={form.aktif_mi}
              onChange={(e) => setForm({ ...form, aktif_mi: e.target.checked })}
              className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
            />
            Aktif
          </label>
        )}

        <div>
          <h4 className="mb-2 text-sm font-semibold text-slate-700">
            Yetkiler{" "}
            <span className="font-normal text-slate-400">({form.yetkiler.length} seçili)</span>
          </h4>
          <YetkiSecici secili={form.yetkiler} onDegis={(yeni) => setForm({ ...form, yetkiler: yeni })} />
        </div>

        {mesaj && <p className="hata-mesaji">{mesaj}</p>}

        <div className="flex items-center gap-3">
          <button
            type="submit"
            disabled={kaydediliyor}
            className="inline-flex appearance-none items-center rounded-md border-0 bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-blue-700 disabled:opacity-60"
          >
            {kaydediliyor ? "Kaydediliyor..." : duzenlemeMi ? "Kaydet" : "Oluştur"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export default function YetkiGruplari() {
  const [gruplar, setGruplar] = useState([]);
  const [kullanicilar, setKullanicilar] = useState([]);
  const [yukleniyor, setYukleniyor] = useState(true);
  const [hata, setHata] = useState("");

  // 4 Ekim 2026 (Ege, Oasis ekran goruntusu referansi): arama + durum
  // filtresi - Yonetim.jsx > Kullanicilar sekmesindeki AYNI client-side
  // yaklasim (zaten yuklenmis listeyi filtreliyor).
  const [aramaMetni, setAramaMetni] = useState("");
  const [filtreDurum, setFiltreDurum] = useState("tumu");

  // null: kapali, "yeni": olusturma modu, bir grup objesi: o grubu duzenleme.
  const [acikModal, setAcikModal] = useState(null);

  const [ataGrupId, setAtaGrupId] = useState("");
  const [ataKullaniciIdleri, setAtaKullaniciIdleri] = useState([]);
  const [ataMesaji, setAtaMesaji] = useState("");

  async function verileriYukle() {
    setYukleniyor(true);
    setHata("");
    const [grupYaniti, kullaniciYaniti] = await Promise.all([
      apiFetch("/yetki-gruplari"),
      apiFetch("/kullanicilar"),
    ]);
    if (grupYaniti.ok && kullaniciYaniti.ok) {
      setGruplar(await grupYaniti.json());
      setKullanicilar(await kullaniciYaniti.json());
    } else {
      const basarisiz = grupYaniti.ok ? kullaniciYaniti : grupYaniti;
      const detay = await basarisiz.json().catch(() => null);
      setHata(detay?.detail || "Yetki grupları/kullanıcılar yüklenemedi.");
    }
    setYukleniyor(false);
  }

  useEffect(() => {
    verileriYukle();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const filtrelenmisGruplar = useMemo(() => {
    const sorgu = aramaMetni.trim().toLowerCase();
    return gruplar.filter((g) => {
      if (filtreDurum === "aktif" && !g.aktif_mi) return false;
      if (filtreDurum === "pasif" && g.aktif_mi) return false;
      if (
        sorgu &&
        !g.ad.toLowerCase().includes(sorgu) &&
        !(g.aciklama || "").toLowerCase().includes(sorgu)
      ) {
        return false;
      }
      return true;
    });
  }, [gruplar, aramaMetni, filtreDurum]);

  function modalKaydedildi() {
    setAcikModal(null);
    verileriYukle();
  }

  function kullaniciSeciminiDegistir(kullaniciId, secili) {
    if (secili) {
      setAtaKullaniciIdleri([...ataKullaniciIdleri, kullaniciId]);
    } else {
      setAtaKullaniciIdleri(ataKullaniciIdleri.filter((id) => id !== kullaniciId));
    }
  }

  async function topluAta(e) {
    e.preventDefault();
    setAtaMesaji("");
    if (!ataGrupId) {
      setAtaMesaji("Bir yetki grubu seç.");
      return;
    }
    if (ataKullaniciIdleri.length === 0) {
      setAtaMesaji("En az bir kullanıcı seç.");
      return;
    }
    const yanit = await apiFetch("/yetki-gruplari/toplu-ata", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        yetki_grubu_id: Number(ataGrupId),
        kullanici_idleri: ataKullaniciIdleri,
      }),
    });
    if (yanit.ok) {
      const veri = await yanit.json();
      setAtaMesaji(`${veri.guncellenen_kullanici_sayisi} kullanıcıya atandı.`);
      setAtaKullaniciIdleri([]);
    } else {
      const detay = await yanit.json().catch(() => null);
      setAtaMesaji(detay?.detail || "Atanamadı.");
    }
  }

  return (
    <div className="h-full overflow-y-auto">
      {/* 4 Ekim 2026 (Ege, Oasis "Yetki Gruplari" ekran goruntusu referansi
          verip "bu sekilde gorebilcegim bir ekran istiyorum" istegi): liste
          artik HatYonetimi.jsx/Yonetim.jsx > Kullanicilar ile AYNI
          "Enterprise SaaS" kalibinda - baslik + aksiyon butonu satiri, beyaz
          filtre karti, beyaz Tailwind tablo karti, satira tiklayinca acilan
          detay/duzenleme modali (asagida GrupDetayModal). */}
      <div className="mb-1 flex items-start justify-between gap-4">
        <div>
          <h1>Yetki Grupları</h1>
          <p className="bilgi-notu">
            Sık kullanılan izin setlerini hızlı seçim şablonu olarak yönetin - bir gruba
            tıklayarak hangi yetkilere sahip olduğunu görebilir ve değiştirebilirsiniz.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setAcikModal("yeni")}
          className="inline-flex shrink-0 appearance-none items-center gap-1.5 rounded-md border-0 bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-blue-700"
        >
          <Plus size={16} strokeWidth={2.4} /> Yeni Yetki Grubu
        </button>
      </div>

      {hata && <p className="hata-mesaji">{hata}</p>}

      <div className="mt-4 flex flex-wrap items-center gap-3 rounded-xl bg-white p-4 shadow-sm">
        <select
          value={filtreDurum}
          onChange={(e) => setFiltreDurum(e.target.value)}
          className={girisSinifi}
        >
          <option value="tumu">Tüm Durumlar</option>
          <option value="aktif">Aktif</option>
          <option value="pasif">Pasif</option>
        </select>
        <div className="relative min-w-[220px] flex-1">
          <Search
            size={15}
            strokeWidth={2}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
          />
          <input
            type="text"
            value={aramaMetni}
            onChange={(e) => setAramaMetni(e.target.value)}
            placeholder="Yetki grubu adı veya açıklama ile ara..."
            className="w-full rounded-md border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-700 shadow-sm transition-shadow focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
          />
        </div>
        <span className="text-xs font-medium text-slate-400">{filtrelenmisGruplar.length} sonuç</span>
      </div>

      {yukleniyor ? (
        <p className="mt-4 bilgi-notu">Yükleniyor...</p>
      ) : filtrelenmisGruplar.length === 0 ? (
        <p className="mt-4 bilgi-notu">Eşleşen yetki grubu yok.</p>
      ) : (
        <div className="mt-4 overflow-hidden rounded-xl bg-white shadow-sm">
          <table className="w-full border-collapse text-left text-sm">
            <thead className="bg-slate-50">
              <tr className="border-b border-slate-200">
                <th className="whitespace-nowrap px-4 py-2.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Yetki Grubu
                </th>
                <th className="whitespace-nowrap px-4 py-2.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Durum
                </th>
                <th className="whitespace-nowrap px-4 py-2.5 text-right text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Yetki
                </th>
                <th className="whitespace-nowrap px-4 py-2.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Güncelleme
                </th>
                <th className="w-10 px-4 py-2.5">
                  <span className="sr-only">Aç</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {filtrelenmisGruplar.map((g) => (
                <tr
                  key={g.id}
                  onClick={() => setAcikModal(g)}
                  className="cursor-pointer border-b border-slate-100 transition-colors last:border-b-0 hover:bg-slate-50"
                >
                  <td className="px-4 py-2.5">
                    <div className="font-medium text-slate-800">{g.ad}</div>
                    {g.aciklama && <div className="text-xs text-slate-500">{g.aciklama}</div>}
                  </td>
                  <td className="whitespace-nowrap px-4 py-2.5">
                    <DurumRozeti aktifMi={g.aktif_mi} />
                  </td>
                  <td className="whitespace-nowrap px-4 py-2.5 text-right text-slate-700">
                    {g.yetkiler.length}
                  </td>
                  <td className="whitespace-nowrap px-4 py-2.5 text-slate-500">
                    {tarihiFormatla(g.guncelleme_tarihi)}
                  </td>
                  <td className="whitespace-nowrap px-4 py-2.5 text-right text-slate-400">
                    <ChevronRight size={16} strokeWidth={2} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {acikModal !== null && (
        <GrupDetayModal
          grup={acikModal === "yeni" ? null : acikModal}
          onKapat={() => setAcikModal(null)}
          onKaydedildi={modalKaydedildi}
        />
      )}

      <div className="mt-6 rounded-xl bg-white p-5 shadow-sm">
        <h2 className="text-base font-semibold text-slate-800">Toplu Yetki Ata</h2>
        <p className="bilgi-notu">Birden fazla kullanıcıya aynı yetki grubunu tek seferde atayın.</p>
        <form onSubmit={topluAta} className="mt-3 flex flex-col gap-3">
          <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-600 sm:max-w-xs">
            Yetki Grubu
            <select value={ataGrupId} onChange={(e) => setAtaGrupId(e.target.value)} className={girisSinifi}>
              <option value="">Seç...</option>
              {gruplar.map((grup) => (
                <option key={grup.id} value={grup.id}>
                  {grup.ad}
                </option>
              ))}
            </select>
          </label>
          <div>
            <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
              Kullanıcılar
            </h4>
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
              {kullanicilar.map((kullanici) => (
                <label key={kullanici.id} className="flex items-center gap-2 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    checked={ataKullaniciIdleri.includes(kullanici.id)}
                    onChange={(e) => kullaniciSeciminiDegistir(kullanici.id, e.target.checked)}
                    className="h-4 w-4 shrink-0 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                  />
                  {kullanici.ad_soyad} ({kullanici.email}) - {kullanici.rol}
                </label>
              ))}
            </div>
          </div>
          <div>
            <button
              type="submit"
              className="inline-flex appearance-none items-center rounded-md border-0 bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-blue-700"
            >
              Ata
            </button>
          </div>
          {ataMesaji && <p className="bilgi-notu">{ataMesaji}</p>}
        </form>
      </div>
    </div>
  );
}
