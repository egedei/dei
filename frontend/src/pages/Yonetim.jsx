import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Search, UserPlus } from "lucide-react";
import { apiFetch } from "../api.js";
import { useAuth } from "../auth/AuthContext.jsx";
import Modal from "../components/Modal.jsx";
import TarihAraligiSecici from "../components/TarihAraligiSecici.jsx";
import TarihSaatGirisi from "../components/TarihSaatGirisi.jsx";

// 16 Eylul 2026 (konsolide frontend fazi, 5. modul): Yonetim - Kullanicilar /
// Subeler / Giris Denemeleri / Duyurular. Kullanicilar ve Giris Denemeleri
// backend'de BILINCLI olarak yetki_gerekli() DEGIL rol_gerekli("sahip")
// kullaniyor (bkz. app/routers/kullanici.py docstring'i - bu ekranin kendisi
// butun diger yetkilendirmenin kaynagi) - bu yuzden bu iki sekme
// user.yetkiler'e DEGIL dogrudan user.rol === "sahip"e gore gosteriliyor.
// Subeler/Duyurular ise diger yeni modullerdeki gibi yetki_gerekli() kullaniyor.
//
// 17 Eylul 2026: "+ Yeni ..." olusturma formlari Modal'a tasindi (yerlesen
// desen). Var olan kaydi duzenleme akordiyonlari (Kullanicilar/Subeler/
// Duyurular'da tablonun altinda acilan blok) bilerek degistirilmedi. Durum
// sutunlari (Aktif/Pasif, Okudu mu) rozete cevrildi.
//
// 21 Eylul 2026 (Oasis sentezi, Yonetim/UETDS/e-Bilet buyuk genislemesi):
// ic sekme cubugu KALDIRILDI - Kasa/Seferler'de kurulan ?view= deseniyle
// degistirildi (bkz. Layout.jsx MENU_GRUPLARI'ndaki yeni "Yonetim" flyout
// grubu, artik her biri kendi sidebar linkine sahip: Kullanicilar/Giris
// Denemeleri/Yetki Gruplari/Subeler/Duyurular). Sayfa artik URL'deki
// ?view= parametresine gore TEK bir alt-ekran gosteriyor.

const GORUNUMLER = ["kullanicilar", "subeler", "giris-denemeleri", "duyurular"];

const GORUNUM_BASLIKLARI = {
  kullanicilar: "Kullanıcılar",
  subeler: "Şubeler",
  "giris-denemeleri": "Giriş Denemeleri",
  duyurular: "Duyurular",
};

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

const ROL_ETIKETLERI = { sahip: "Sahip", gise: "Gise", operasyon: "Operasyon", muhasebe: "Muhasebe" };

// 2 Ekim 2026 (Ege, Yonetim > Kullanicilar ekraninin Oasis'teki gibi yeniden
// tasarimi istegi): eskiden legacy `.durum-etiketi` CSS sinifi kullaniyordu -
// artik Raporlar.jsx'teki DolulukRozeti ile AYNI Tailwind rozet kalibi
// (rounded-full px-2 py-1 text-xs font-medium). Bu bilesen KullanicilarSekmesi
// VE SubelerSekmesi arasinda PAYLASILIYOR - Subeler henuz yeniden tasarlanmadi
// ama ayni aktif_mi -> rozet semantigini paylastigi icin degisiklik orada da
// sadece gorsel bir iyilestirme, davranis degismiyor.
function AktifPasifRozeti({ aktifMi }) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-1 text-xs font-medium ${
        aktifMi ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-500"
      }`}
    >
      {aktifMi ? "Aktif" : "Pasif"}
    </span>
  );
}

// 2 Ekim 2026 (Ege, ayni istek): Rol rozeti - Kullanicilar tablosundaki Rol
// sutununu duz metinden rozete cevirir, ROL_ETIKETLERI'ndeki 4 rolun her
// birine ayri bir kategorik renk atar (sabit sira, hicbiri "Durum" rozetiyle
// (emerald/slate) cakismiyor).
const ROL_ROZET_SINIFLARI = {
  sahip: "bg-violet-100 text-violet-700",
  operasyon: "bg-indigo-100 text-indigo-700",
  muhasebe: "bg-amber-100 text-amber-700",
  gise: "bg-sky-100 text-sky-700",
};

function RolRozeti({ rol }) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-1 text-xs font-medium ${
        ROL_ROZET_SINIFLARI[rol] || "bg-slate-100 text-slate-600"
      }`}
    >
      {ROL_ETIKETLERI[rol] || rol}
    </span>
  );
}

export default function Yonetim() {
  const { user } = useAuth();
  const yetkilerim = user?.yetkiler || [];
  const yetkiVar = (k) => yetkilerim.includes(k);
  const sahipMi = user?.rol === "sahip";

  const [parametreler] = useSearchParams();
  const istenenGorunum = parametreler.get("view");
  const gorunum = GORUNUMLER.includes(istenenGorunum) ? istenenGorunum : "kullanicilar";

  const [subeler, setSubeler] = useState([]);

  useEffect(() => {
    apiFetch("/subeler")
      .then((r) => (r.ok ? r.json() : []))
      .then(setSubeler);
  }, []);

  function subeAdi(subeId) {
    if (!subeId) return "-";
    return subeler.find((s) => s.id === subeId)?.ad || `#${subeId}`;
  }

  return (
    <div className="h-full overflow-y-auto">
      <h1>{GORUNUM_BASLIKLARI[gorunum]}</h1>
      <p className="bilgi-notu">
        {gorunum === "kullanicilar" && "Kullanıcı hesapları ve yetkilendirme."}
        {gorunum === "subeler" && "Şube hiyerarşisi, satış modları ve iletişim bilgileri."}
        {gorunum === "giris-denemeleri" && "Panel kullanıcılarının başarılı ve başarısız giriş kayıtları."}
        {gorunum === "duyurular" && "Firma içi duyurular ve okuma teyitleri."}
      </p>

      {gorunum === "kullanicilar" && (
        <KullanicilarSekmesi subeler={subeler} subeAdi={subeAdi} />
      )}
      {gorunum === "subeler" && (
        <SubelerSekmesi
          subeler={subeler}
          setSubeler={setSubeler}
          yazabilir={yetkiVar("sube.yonet")}
        />
      )}
      {gorunum === "giris-denemeleri" && <GirisDenemeleriSekmesi />}
      {gorunum === "duyurular" && (
        <DuyurularSekmesi subeler={subeler} yazabilir={yetkiVar("duyuru.yonet")} />
      )}
    </div>
  );
}

function KullanicilarSekmesi({ subeler, subeAdi }) {
  const [kullanicilar, setKullanicilar] = useState([]);
  const [yetkiGruplari, setYetkiGruplari] = useState([]);
  const [yukleniyor, setYukleniyor] = useState(true);
  const [hata, setHata] = useState("");
  const [mesaj, setMesaj] = useState("");

  const [formAcikMi, setFormAcikMi] = useState(false);
  const bosForm = { email: "", sifre: "", ad_soyad: "", rol: "gise", sube_id: "" };
  const [yeniForm, setYeniForm] = useState(bosForm);

  const [acikKullaniciId, setAcikKullaniciId] = useState(null);
  const [taslaklar, setTaslaklar] = useState({});

  // 2 Ekim 2026 (Ege, Yonetim > Kullanicilar ekraninin Oasis'teki gibi
  // yeniden tasarimi istegi, 1. adim - "yetkili kisiler kac kullanici var
  // isimleri ne gibi detaylar gorebilecek"): arama/durum/sube filtreleri -
  // backend'e gitmiyor, zaten yuklenmis `kullanicilar` listesi uzerinde
  // client-side (Raporlar.jsx'teki "Bos Seferleri Gizle" ile ayni yaklasim).
  const [aramaMetni, setAramaMetni] = useState("");
  const [filtreDurum, setFiltreDurum] = useState("tumu");
  const [filtreSube, setFiltreSube] = useState("");

  const filtrelenmisKullanicilar = useMemo(() => {
    const sorgu = aramaMetni.trim().toLowerCase();
    return kullanicilar.filter((k) => {
      if (filtreDurum === "aktif" && !k.aktif_mi) return false;
      if (filtreDurum === "pasif" && k.aktif_mi) return false;
      if (filtreSube && String(k.sube_id) !== filtreSube) return false;
      if (sorgu && !k.ad_soyad.toLowerCase().includes(sorgu) && !k.email.toLowerCase().includes(sorgu)) {
        return false;
      }
      return true;
    });
  }, [kullanicilar, aramaMetni, filtreDurum, filtreSube]);

  async function listeyiYukle() {
    setYukleniyor(true);
    setHata("");
    const yanit = await apiFetch("/kullanicilar");
    if (yanit.ok) {
      setKullanicilar(await yanit.json());
    } else {
      const detay = await yanit.json().catch(() => null);
      setHata(detay?.detail || "Kullanici listesi yuklenemedi.");
    }
    setYukleniyor(false);
  }

  useEffect(() => {
    listeyiYukle();
    apiFetch("/yetki-gruplari")
      .then((r) => (r.ok ? r.json() : []))
      .then(setYetkiGruplari);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function yetkiGrubuAdi(id) {
    if (!id) return "-";
    return yetkiGruplari.find((g) => g.id === id)?.ad || `#${id}`;
  }

  async function kullaniciOlustur(e) {
    e.preventDefault();
    setMesaj("");
    if (!yeniForm.email.trim() || !yeniForm.sifre.trim() || !yeniForm.ad_soyad.trim()) {
      setMesaj("Email, sifre ve ad soyad zorunlu.");
      return;
    }
    // 4 Ekim 2026 (Ege, "Yonetim > Kullanicilar - yetki grubu kaldirilsin,
    // sube zorunlu olsun" istegi): Sube artik ZORUNLU - rol zaten atandigi
    // icin Yetki Grubu alani buradan tamamen kaldirildi (asagidaki not,
    // Modal JSX'inde de). Yetki Grubu atamasi hala YetkiGruplari.jsx'teki
    // "Toplu Ata" ucundan yapilabiliyor - o mekanizma/model/backend alani
    // HICBIR SEKILDE degismedi, sadece bu formdan kaldirildi.
    if (!yeniForm.sube_id) {
      setMesaj("Sube zorunlu - once Subeler kismindan bir sube eklemelisiniz.");
      return;
    }
    const yanit = await apiFetch("/kullanicilar", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: yeniForm.email,
        sifre: yeniForm.sifre,
        ad_soyad: yeniForm.ad_soyad,
        rol: yeniForm.rol,
        sube_id: Number(yeniForm.sube_id),
      }),
    });
    if (yanit.ok) {
      setYeniForm(bosForm);
      setMesaj("Kullanici olusturuldu.");
      setFormAcikMi(false);
      listeyiYukle();
    } else {
      const detay = await yanit.json().catch(() => null);
      setMesaj(detay?.detail || "Kullanici olusturulamadi.");
    }
  }

  function duzenlemeyiAc(k) {
    setTaslaklar({
      ...taslaklar,
      [k.id]: {
        rol: k.rol,
        yetki_grubu_id: k.yetki_grubu_id || "",
        sube_id: k.sube_id || "",
        aktif_mi: k.aktif_mi,
      },
    });
    setAcikKullaniciId(acikKullaniciId === k.id ? null : k.id);
  }

  async function kaydet(kullaniciId) {
    const taslak = taslaklar[kullaniciId];
    const yanit = await apiFetch(`/kullanicilar/${kullaniciId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        rol: taslak.rol,
        yetki_grubu_id: taslak.yetki_grubu_id ? Number(taslak.yetki_grubu_id) : null,
        sube_id: taslak.sube_id ? Number(taslak.sube_id) : null,
        aktif_mi: taslak.aktif_mi,
      }),
    });
    if (yanit.ok) {
      setMesaj("Kaydedildi.");
      listeyiYukle();
    } else {
      const detay = await yanit.json().catch(() => null);
      setMesaj(detay?.detail || "Kaydedilemedi.");
    }
  }

  async function oturumSonlandir(kullaniciId) {
    setMesaj("");
    const yanit = await apiFetch(`/kullanicilar/${kullaniciId}/oturum-sonlandir`, {
      method: "POST",
    });
    if (yanit.ok) {
      setMesaj("Oturum sonlandirildi (hesap pasife alindi).");
      listeyiYukle();
    } else {
      const detay = await yanit.json().catch(() => null);
      setMesaj(detay?.detail || "Sonlandirilamadi.");
    }
  }

  const secimSinifi =
    "rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 shadow-sm transition-shadow focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/50";

  return (
    <div>
      {/* 2 Ekim 2026 (Ege, Yonetim > Kullanicilar ekraninin Oasis'teki gibi
          yeniden tasarimi istegi, 1. adim): bu sekme artik HatYonetimi.jsx
          "Tum Hatlar" listesiyle AYNI "Enterprise SaaS" kalibinda (baslik +
          aksiyon butonu satiri, beyaz filtre karti, beyaz Tailwind tablo
          karti). Oasis referansindaki Telefon/Guvenlik (OTP) sutunlari ve
          Toplu Yetki Ata/Sutunlar/disa aktar butonlari BILINCLI OLARAK
          eklenmedi - backend'de telefon alani ya da OTP kavrami hic yok,
          olmayan veriyi uydurmak yerine Ege'ye raporlandi (istenirse ayri
          bir adimda eklenir). Son Giris sutunu ise GERCEK veri -
          GirisDenemesi tablosundan (bkz. kullanici.py::kullanicilari_listele
          - backend'e bu turda eklendi). Arama + Durum/Sube filtreleri
          client-side (zaten yuklenmis listeyi filtreliyor, Raporlar.jsx'teki
          "Bos Seferleri Gizle" ile ayni yaklasim). */}
      {/* 2 Ekim 2026 (Ege: ciskaride Yonetim() bilesenin kendi <h1>/<p>'i
          (GORUNUM_BASLIKLARI) zaten "Kullanicilar" basligini ve aciklamasini
          gosteriyor - buradaki IKINCI ic baslik/aciklama "cift baslik" gorsel
          hatasiydi, KALDIRILDI. Aksiyon butonu satiri artik tek basina, dar
          bir alt bosluguyla (mb-3) hemen altindaki filtre cubuguna
          yaklastirildi.) */}
      <div className="mb-3 flex items-center justify-end">
        <button
          type="button"
          onClick={() => setFormAcikMi(true)}
          className="inline-flex appearance-none items-center gap-1.5 rounded-md border-0 bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-blue-700"
        >
          <UserPlus size={16} strokeWidth={2.4} /> Yeni Kullanıcı Ekle
        </button>
      </div>

      {mesaj && <p className="bilgi-notu">{mesaj}</p>}
      {hata && <p className="hata-mesaji">{hata}</p>}

      <div className="flex flex-wrap items-center gap-3 rounded-xl bg-white p-4 shadow-sm">
        <select value={filtreDurum} onChange={(e) => setFiltreDurum(e.target.value)} className={secimSinifi}>
          <option value="tumu">Tüm Durumlar</option>
          <option value="aktif">Aktif</option>
          <option value="pasif">Pasif</option>
        </select>
        <select value={filtreSube} onChange={(e) => setFiltreSube(e.target.value)} className={secimSinifi}>
          <option value="">Tüm Şubeler</option>
          {subeler.map((s) => (
            <option key={s.id} value={s.id}>
              {s.ad}
            </option>
          ))}
        </select>
        <div className="relative min-w-[220px] flex-1">
          <Search size={15} strokeWidth={2} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={aramaMetni}
            onChange={(e) => setAramaMetni(e.target.value)}
            placeholder="Ad soyad veya e-posta ara..."
            className="w-full rounded-md border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-700 shadow-sm transition-shadow focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
          />
        </div>
        <span className="text-xs font-medium text-slate-400">{filtrelenmisKullanicilar.length} sonuç</span>
      </div>

      {yukleniyor ? (
        <p className="mt-4 bilgi-notu">Yükleniyor...</p>
      ) : filtrelenmisKullanicilar.length === 0 ? (
        <p className="mt-4 bilgi-notu">Eşleşen kullanıcı yok.</p>
      ) : (
        <div className="mt-4 overflow-hidden rounded-xl bg-white shadow-sm">
          <table className="w-full border-collapse text-left text-sm">
            <thead className="bg-slate-50">
              <tr className="border-b border-slate-200">
                <th className="whitespace-nowrap px-4 py-2.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Ad Soyad
                </th>
                <th className="whitespace-nowrap px-4 py-2.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  E-posta
                </th>
                <th className="whitespace-nowrap px-4 py-2.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Rol
                </th>
                <th className="whitespace-nowrap px-4 py-2.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Şube
                </th>
                <th className="whitespace-nowrap px-4 py-2.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Yetki Grubu
                </th>
                <th className="whitespace-nowrap px-4 py-2.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Son Giriş
                </th>
                <th className="whitespace-nowrap px-4 py-2.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Durum
                </th>
                <th className="w-10 px-4 py-2.5">
                  <span className="sr-only">Düzenle</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {filtrelenmisKullanicilar.map((k) => (
                <tr key={k.id} className="border-b border-slate-100 transition-colors last:border-b-0 hover:bg-slate-50">
                  <td className="whitespace-nowrap px-4 py-2.5 font-medium text-slate-800">{k.ad_soyad}</td>
                  <td className="whitespace-nowrap px-4 py-2.5 text-slate-600">{k.email}</td>
                  <td className="whitespace-nowrap px-4 py-2.5">
                    <RolRozeti rol={k.rol} />
                  </td>
                  <td className="whitespace-nowrap px-4 py-2.5 text-slate-600">{subeAdi(k.sube_id)}</td>
                  <td className="whitespace-nowrap px-4 py-2.5 text-slate-600">{yetkiGrubuAdi(k.yetki_grubu_id)}</td>
                  <td className="whitespace-nowrap px-4 py-2.5 text-slate-500">
                    {k.son_giris_tarihi ? tarihiFormatla(k.son_giris_tarihi) : "Hiç giriş yapmadı"}
                  </td>
                  <td className="whitespace-nowrap px-4 py-2.5">
                    <AktifPasifRozeti aktifMi={k.aktif_mi} />
                  </td>
                  <td className="whitespace-nowrap px-4 py-2.5 text-right">
                    <button
                      type="button"
                      onClick={() => duzenlemeyiAc(k)}
                      className="rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 shadow-sm transition-colors hover:bg-slate-50"
                    >
                      {acikKullaniciId === k.id ? "Kapat" : "Düzenle"}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {acikKullaniciId !== null && taslaklar[acikKullaniciId] && (
        <div className="mt-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-600">
              Rol
              <select
                value={taslaklar[acikKullaniciId].rol}
                onChange={(e) =>
                  setTaslaklar({
                    ...taslaklar,
                    [acikKullaniciId]: { ...taslaklar[acikKullaniciId], rol: e.target.value },
                  })
                }
                className={secimSinifi}
              >
                <option value="sahip">Sahip</option>
                <option value="gise">Gise</option>
                <option value="operasyon">Operasyon</option>
                <option value="muhasebe">Muhasebe</option>
              </select>
            </label>
            <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-600">
              Yetki Grubu
              <select
                value={taslaklar[acikKullaniciId].yetki_grubu_id}
                onChange={(e) =>
                  setTaslaklar({
                    ...taslaklar,
                    [acikKullaniciId]: {
                      ...taslaklar[acikKullaniciId],
                      yetki_grubu_id: e.target.value,
                    },
                  })
                }
                className={secimSinifi}
              >
                <option value="">Yok</option>
                {yetkiGruplari.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.ad}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-600">
              Şube
              <select
                value={taslaklar[acikKullaniciId].sube_id}
                onChange={(e) =>
                  setTaslaklar({
                    ...taslaklar,
                    [acikKullaniciId]: { ...taslaklar[acikKullaniciId], sube_id: e.target.value },
                  })
                }
                className={secimSinifi}
              >
                <option value="">Yok</option>
                {subeler.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.ad}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label className="mt-4 flex items-center gap-2 text-sm font-medium text-slate-600">
            <input
              type="checkbox"
              checked={taslaklar[acikKullaniciId].aktif_mi}
              onChange={(e) =>
                setTaslaklar({
                  ...taslaklar,
                  [acikKullaniciId]: {
                    ...taslaklar[acikKullaniciId],
                    aktif_mi: e.target.checked,
                  },
                })
              }
              className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
            />
            Aktif
          </label>
          <div className="mt-4 flex items-center gap-3">
            <button
              type="button"
              onClick={() => kaydet(acikKullaniciId)}
              className="inline-flex appearance-none items-center rounded-md border-0 bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-blue-700"
            >
              Kaydet
            </button>
            <button
              type="button"
              onClick={() => oturumSonlandir(acikKullaniciId)}
              className="inline-flex appearance-none items-center rounded-md border border-red-300 bg-white px-4 py-2 text-sm font-medium text-red-600 shadow-sm transition-colors hover:bg-red-50"
            >
              Oturumu Sonlandır
            </button>
          </div>
        </div>
      )}

      {formAcikMi && (
        <Modal baslik="Yeni Kullanici" onKapat={() => setFormAcikMi(false)}>
          <form onSubmit={kullaniciOlustur}>
            <label>
              Email
              <input
                type="email"
                value={yeniForm.email}
                onChange={(e) => setYeniForm({ ...yeniForm, email: e.target.value })}
              />
            </label>
            <label>
              Sifre
              <input
                type="password"
                value={yeniForm.sifre}
                onChange={(e) => setYeniForm({ ...yeniForm, sifre: e.target.value })}
              />
            </label>
            <label>
              Ad Soyad
              <input
                type="text"
                value={yeniForm.ad_soyad}
                onChange={(e) => setYeniForm({ ...yeniForm, ad_soyad: e.target.value })}
              />
            </label>
            <label>
              Rol
              <select
                value={yeniForm.rol}
                onChange={(e) => setYeniForm({ ...yeniForm, rol: e.target.value })}
              >
                <option value="sahip">Sahip</option>
                <option value="gise">Gise</option>
                <option value="operasyon">Operasyon</option>
                <option value="muhasebe">Muhasebe</option>
              </select>
            </label>
            <label>
              Sube
              <select
                value={yeniForm.sube_id}
                onChange={(e) => setYeniForm({ ...yeniForm, sube_id: e.target.value })}
                required
              >
                <option value="">Sube secin...</option>
                {subeler.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.ad}
                  </option>
                ))}
              </select>
            </label>
            <button type="submit">Olustur</button>
          </form>
        </Modal>
      )}
    </div>
  );
}

const SATIS_MODU_ETIKETLERI = {
  sadece_online: "Sadece Online",
  sadece_gise: "Sadece Gise",
  karma: "Karma",
};

function SubelerSekmesi({ subeler, setSubeler, yazabilir }) {
  const [yukleniyor, setYukleniyor] = useState(true);
  const [hata, setHata] = useState("");
  const [mesaj, setMesaj] = useState("");

  const [formAcikMi, setFormAcikMi] = useState(false);
  const bosForm = { ad: "", satis_modu: "karma", adres: "", telefon: "" };
  const [yeniForm, setYeniForm] = useState(bosForm);

  const [acikSubeId, setAcikSubeId] = useState(null);
  const [taslaklar, setTaslaklar] = useState({});

  async function listeyiYukle() {
    setYukleniyor(true);
    setHata("");
    const yanit = await apiFetch("/subeler");
    if (yanit.ok) {
      setSubeler(await yanit.json());
    } else {
      const detay = await yanit.json().catch(() => null);
      setHata(detay?.detail || "Sube listesi yuklenemedi.");
    }
    setYukleniyor(false);
  }

  useEffect(() => {
    setYukleniyor(false);
    // ust bilesende (Yonetim) zaten bir kez cekiliyor - burada sadece ilk
    // yukleniyor durumunu kapatiyoruz, listeyiYukle sadece degisiklik
    // sonrasi tekrar cekmek icin kullaniliyor.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function subeAdiYerel(subeId) {
    if (!subeId) return "-";
    return subeler.find((s) => s.id === subeId)?.ad || `#${subeId}`;
  }

  async function subeOlustur(e) {
    e.preventDefault();
    setMesaj("");
    if (!yeniForm.ad.trim()) {
      setMesaj("Sube adi zorunlu.");
      return;
    }
    const yanit = await apiFetch("/subeler", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ad: yeniForm.ad,
        satis_modu: yeniForm.satis_modu,
        adres: yeniForm.adres || null,
        telefon: yeniForm.telefon || null,
      }),
    });
    if (yanit.ok) {
      setYeniForm(bosForm);
      setMesaj("Sube eklendi.");
      setFormAcikMi(false);
      listeyiYukle();
    } else {
      const detay = await yanit.json().catch(() => null);
      setMesaj(detay?.detail || "Sube eklenemedi.");
    }
  }

  function duzenlemeyiAc(s) {
    setTaslaklar({
      ...taslaklar,
      [s.id]: {
        ad: s.ad,
        ust_sube_id: s.ust_sube_id || "",
        satis_modu: s.satis_modu,
        adres: s.adres || "",
        telefon: s.telefon || "",
        aktif_mi: s.aktif_mi,
      },
    });
    setAcikSubeId(acikSubeId === s.id ? null : s.id);
  }

  async function subeKaydet(subeId) {
    const taslak = taslaklar[subeId];
    const yanit = await apiFetch(`/subeler/${subeId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ad: taslak.ad,
        ust_sube_id: taslak.ust_sube_id ? Number(taslak.ust_sube_id) : null,
        satis_modu: taslak.satis_modu,
        adres: taslak.adres || null,
        telefon: taslak.telefon || null,
        aktif_mi: taslak.aktif_mi,
      }),
    });
    if (yanit.ok) {
      setMesaj("Kaydedildi.");
      listeyiYukle();
    } else {
      const detay = await yanit.json().catch(() => null);
      setMesaj(detay?.detail || "Kaydedilemedi.");
    }
  }

  return (
    <div className="ayarlar-paneli">
      <div className="panel-baslik-satiri">
        <h2>Subeler</h2>
        {yazabilir && (
          <button type="button" onClick={() => setFormAcikMi(true)}>
            + Yeni Sube
          </button>
        )}
      </div>

      {mesaj && <p className="bilgi-notu">{mesaj}</p>}
      {hata && <p className="hata-mesaji">{hata}</p>}
      {yukleniyor && <p>Yukleniyor...</p>}

      <div className="tablo-sarici">
        <table className="rapor-tablosu">
          <thead>
            <tr>
              <th>Ad</th>
              <th>Ust Sube</th>
              <th>Satis Modu</th>
              <th>Durum</th>
              {yazabilir && <th></th>}
            </tr>
          </thead>
          <tbody>
            {subeler.map((s) => (
              <tr key={s.id}>
                <td>{s.ad}</td>
                <td>{subeAdiYerel(s.ust_sube_id)}</td>
                <td>{SATIS_MODU_ETIKETLERI[s.satis_modu] || s.satis_modu}</td>
                <td>
                  <AktifPasifRozeti aktifMi={s.aktif_mi} />
                </td>
                {yazabilir && (
                  <td>
                    <button type="button" onClick={() => duzenlemeyiAc(s)}>
                      {acikSubeId === s.id ? "Kapat" : "Duzenle"}
                    </button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {acikSubeId !== null && taslaklar[acikSubeId] && (
        <div className="yetki-grubu-karti yetki-grubu-duzenleme-alani">
          <label>
            Ad
            <input
              type="text"
              value={taslaklar[acikSubeId].ad}
              onChange={(e) =>
                setTaslaklar({
                  ...taslaklar,
                  [acikSubeId]: { ...taslaklar[acikSubeId], ad: e.target.value },
                })
              }
            />
          </label>
          <label>
            Ust Sube
            <select
              value={taslaklar[acikSubeId].ust_sube_id}
              onChange={(e) =>
                setTaslaklar({
                  ...taslaklar,
                  [acikSubeId]: { ...taslaklar[acikSubeId], ust_sube_id: e.target.value },
                })
              }
            >
              <option value="">Yok</option>
              {subeler
                .filter((s) => s.id !== acikSubeId)
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.ad}
                  </option>
                ))}
            </select>
          </label>
          <label>
            Satis Modu
            <select
              value={taslaklar[acikSubeId].satis_modu}
              onChange={(e) =>
                setTaslaklar({
                  ...taslaklar,
                  [acikSubeId]: { ...taslaklar[acikSubeId], satis_modu: e.target.value },
                })
              }
            >
              <option value="karma">Karma</option>
              <option value="sadece_online">Sadece Online</option>
              <option value="sadece_gise">Sadece Gise</option>
            </select>
          </label>
          <label>
            Adres
            <input
              type="text"
              value={taslaklar[acikSubeId].adres}
              onChange={(e) =>
                setTaslaklar({
                  ...taslaklar,
                  [acikSubeId]: { ...taslaklar[acikSubeId], adres: e.target.value },
                })
              }
            />
          </label>
          <label>
            Telefon
            <input
              type="text"
              value={taslaklar[acikSubeId].telefon}
              onChange={(e) =>
                setTaslaklar({
                  ...taslaklar,
                  [acikSubeId]: { ...taslaklar[acikSubeId], telefon: e.target.value },
                })
              }
            />
          </label>
          <label className="yetki-checkbox">
            <input
              type="checkbox"
              checked={taslaklar[acikSubeId].aktif_mi}
              onChange={(e) =>
                setTaslaklar({
                  ...taslaklar,
                  [acikSubeId]: { ...taslaklar[acikSubeId], aktif_mi: e.target.checked },
                })
              }
            />
            Aktif
          </label>
          <button onClick={() => subeKaydet(acikSubeId)}>Kaydet</button>
        </div>
      )}

      {formAcikMi && (
        <Modal baslik="Yeni Sube" onKapat={() => setFormAcikMi(false)}>
          <form onSubmit={subeOlustur}>
            <label>
              Ad
              <input
                type="text"
                value={yeniForm.ad}
                onChange={(e) => setYeniForm({ ...yeniForm, ad: e.target.value })}
              />
            </label>
            <label>
              Satis Modu
              <select
                value={yeniForm.satis_modu}
                onChange={(e) => setYeniForm({ ...yeniForm, satis_modu: e.target.value })}
              >
                <option value="karma">Karma</option>
                <option value="sadece_online">Sadece Online</option>
                <option value="sadece_gise">Sadece Gise</option>
              </select>
            </label>
            <label>
              Adres
              <input
                type="text"
                value={yeniForm.adres}
                onChange={(e) => setYeniForm({ ...yeniForm, adres: e.target.value })}
              />
            </label>
            <label>
              Telefon
              <input
                type="text"
                value={yeniForm.telefon}
                onChange={(e) => setYeniForm({ ...yeniForm, telefon: e.target.value })}
              />
            </label>
            <button type="submit">Ekle</button>
          </form>
        </Modal>
      )}
    </div>
  );
}

// 2 Ekim 2026 (Ege, Oasis'teki "Giris Denemeleri" ekraninin referans
// alinmasi istegi): basarisiz bir denemenin olay_tipi'ni okunakli bir
// "Sebep" metnine cevirir - basarili girislerde gosterilecek bir sebep yok.
const OLAY_SEBEP_ETIKETLERI = {
  basarili: "—",
  hatali_sifre: "Hatalı şifre",
  kullanici_yok: "Kullanıcı bulunamadı",
  hesap_pasif: "Hesap pasif",
};

function OlayRozeti({ basariliMi }) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-1 text-xs font-medium ${
        basariliMi ? "bg-emerald-100 text-emerald-700" : "bg-rose-100 text-rose-700"
      }`}
    >
      {basariliMi ? "Başarılı giriş" : "Başarısız giriş"}
    </span>
  );
}

function GirisDenemeleriSekmesi() {
  const [denemeler, setDenemeler] = useState([]);
  const [kullanicilar, setKullanicilar] = useState([]);
  const [yukleniyor, setYukleniyor] = useState(true);
  const [hata, setHata] = useState("");

  // 2 Ekim 2026 (Ege, Oasis'teki "Giris Denemeleri" ekraninin referans
  // alinmasi istegi - "yapilan butun denemeler burada gozuksun"): arama/
  // olay/kullanici/tarih araligi filtreleri - KullanicilarSekmesi'ndeki ile
  // ayni client-side yaklasim (backend zaten son 500 denemeyi tek seferde
  // donduruyor). Kullanici listesi (/kullanicilar) sadece Ad Soyad'i
  // cozumlemek icin ayrica cekiliyor - bu sayfanin kendisi zaten sahip-only
  // oldugu icin (bkz. asagidaki erisim notu) o uca erisim zaten var.
  const [aramaMetni, setAramaMetni] = useState("");
  const [filtreOlay, setFiltreOlay] = useState("tumu");
  const [filtreKullaniciId, setFiltreKullaniciId] = useState("");
  const [tarihAraligi, setTarihAraligi] = useState({ baslangicTarihi: "", bitisTarihi: "" });

  useEffect(() => {
    apiFetch("/auth/giris-denemeleri").then(async (yanit) => {
      if (yanit.ok) {
        setDenemeler(await yanit.json());
      } else {
        const detay = await yanit.json().catch(() => null);
        setHata(detay?.detail || "Giris denemeleri yuklenemedi.");
      }
      setYukleniyor(false);
    });
    apiFetch("/kullanicilar")
      .then((r) => (r.ok ? r.json() : []))
      .then(setKullanicilar);
  }, []);

  function kullaniciAdSoyad(userId) {
    if (!userId) return null;
    return kullanicilar.find((k) => k.id === userId)?.ad_soyad || null;
  }

  const filtrelenmisDenemeler = useMemo(() => {
    const sorgu = aramaMetni.trim().toLowerCase();
    return denemeler.filter((d) => {
      if (filtreOlay === "basarili" && !d.basarili_mi) return false;
      if (filtreOlay === "basarisiz" && d.basarili_mi) return false;
      if (filtreKullaniciId && String(d.user_id) !== filtreKullaniciId) return false;
      const gun = d.tarih.slice(0, 10);
      if (tarihAraligi.baslangicTarihi && gun < tarihAraligi.baslangicTarihi) return false;
      if (tarihAraligi.bitisTarihi && gun > tarihAraligi.bitisTarihi) return false;
      if (sorgu) {
        const adSoyad = (kullaniciAdSoyad(d.user_id) || "").toLowerCase();
        if (!adSoyad.includes(sorgu) && !d.denenen_email.toLowerCase().includes(sorgu)) return false;
      }
      return true;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [denemeler, kullanicilar, aramaMetni, filtreOlay, filtreKullaniciId, tarihAraligi]);

  const secimSinifi =
    "rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 shadow-sm transition-shadow focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/50";

  return (
    <div>
      {/* 2 Ekim 2026 (Ege, Oasis'teki "Giris Denemeleri" ekraninin referans
          alinmasi istegi): KullanicilarSekmesi'ndeki AYNI Enterprise SaaS
          kalibi - disaridaki Yonetim() zaten bu gorunumun baslik/aciklamasini
          gosterdigi icin burada IKINCI bir baslik acilmadi (bir onceki
          turdeki "cift baslik" hatasindan ders). Oasis referansindaki
          Maskeli IP agi / Giris bilgisi turu sutunlari BILINCLI eklenmedi -
          GirisDenemesi modeli KVKK/veri-minimize gerekcesiyle (bkz. modelin
          docstring'i) IP adresi ya da baska bir parmak izi hic TUTMUYOR;
          olmayan veriyi uydurmak yerine Ege'ye raporlandi. Sebep sutunu ise
          GERCEK veri - olay_tipi'nin okunakli karsiligi (OLAY_SEBEP_
          ETIKETLERI), basarisiz denemelerde NEDEN basarisiz oldugunu
          gosteriyor - Oasis'teki hep "—" olan Sebep sutunundan daha
          bilgilendirici. */}
      <div className="flex flex-wrap items-center gap-3 rounded-xl bg-white p-4 shadow-sm">
        <TarihAraligiSecici deger={tarihAraligi} onDegistir={setTarihAraligi} />
        <select
          value={filtreKullaniciId}
          onChange={(e) => setFiltreKullaniciId(e.target.value)}
          className={secimSinifi}
        >
          <option value="">Tüm Kullanıcılar</option>
          {kullanicilar.map((k) => (
            <option key={k.id} value={k.id}>
              {k.ad_soyad}
            </option>
          ))}
        </select>
        <select value={filtreOlay} onChange={(e) => setFiltreOlay(e.target.value)} className={secimSinifi}>
          <option value="tumu">Tüm Olaylar</option>
          <option value="basarili">Başarılı</option>
          <option value="basarisiz">Başarısız</option>
        </select>
        <div className="relative min-w-[220px] flex-1">
          <Search size={15} strokeWidth={2} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={aramaMetni}
            onChange={(e) => setAramaMetni(e.target.value)}
            placeholder="Ad soyad veya e-posta ara..."
            className="w-full rounded-md border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-700 shadow-sm transition-shadow focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
          />
        </div>
        <span className="text-xs font-medium text-slate-400">{filtrelenmisDenemeler.length} sonuç</span>
      </div>

      {hata && <p className="mt-3 hata-mesaji">{hata}</p>}

      {yukleniyor ? (
        <p className="mt-4 bilgi-notu">Yükleniyor...</p>
      ) : filtrelenmisDenemeler.length === 0 ? (
        <p className="mt-4 bilgi-notu">Eşleşen giriş denemesi yok.</p>
      ) : (
        <div className="mt-4 overflow-hidden rounded-xl bg-white shadow-sm">
          <table className="w-full border-collapse text-left text-sm">
            <thead className="bg-slate-50">
              <tr className="border-b border-slate-200">
                <th className="whitespace-nowrap px-4 py-2.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Deneme Tarihi
                </th>
                <th className="whitespace-nowrap px-4 py-2.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Olay
                </th>
                <th className="whitespace-nowrap px-4 py-2.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Ad Soyad
                </th>
                <th className="whitespace-nowrap px-4 py-2.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  E-posta
                </th>
                <th className="whitespace-nowrap px-4 py-2.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Sebep
                </th>
              </tr>
            </thead>
            <tbody>
              {filtrelenmisDenemeler.map((d) => (
                <tr key={d.id} className="border-b border-slate-100 transition-colors last:border-b-0 hover:bg-slate-50">
                  <td className="whitespace-nowrap px-4 py-2.5 text-slate-600">{tarihiFormatla(d.tarih)}</td>
                  <td className="whitespace-nowrap px-4 py-2.5">
                    <OlayRozeti basariliMi={d.basarili_mi} />
                  </td>
                  <td className="whitespace-nowrap px-4 py-2.5 font-medium text-slate-800">
                    {kullaniciAdSoyad(d.user_id) || "—"}
                  </td>
                  <td className="whitespace-nowrap px-4 py-2.5 text-slate-600">{d.denenen_email}</td>
                  <td className="whitespace-nowrap px-4 py-2.5 text-slate-500">
                    {OLAY_SEBEP_ETIKETLERI[d.olay_tipi] || d.olay_tipi}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function DuyurularSekmesi({ subeler, yazabilir }) {
  const [duyurular, setDuyurular] = useState([]);
  const [yukleniyor, setYukleniyor] = useState(true);
  const [hata, setHata] = useState("");
  const [mesaj, setMesaj] = useState("");

  const [formAcikMi, setFormAcikMi] = useState(false);
  const bosForm = { baslik: "", icerik: "", hedef_sube_idleri: [], yayin_tarihi: "" };
  const [yeniForm, setYeniForm] = useState(bosForm);

  const [acikDuyuruId, setAcikDuyuruId] = useState(null);
  const [taslaklar, setTaslaklar] = useState({});
  const [okuyanlar, setOkuyanlar] = useState({});

  async function listeyiYukle() {
    setYukleniyor(true);
    setHata("");
    const yanit = await apiFetch("/duyurular");
    if (yanit.ok) {
      setDuyurular(await yanit.json());
    } else {
      const detay = await yanit.json().catch(() => null);
      setHata(detay?.detail || "Duyurular yuklenemedi.");
    }
    setYukleniyor(false);
  }

  useEffect(() => {
    listeyiYukle();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function hedefMetni(hedefSubeIdleri) {
    if (!hedefSubeIdleri || hedefSubeIdleri.length === 0) return "Genel (tum firma)";
    return hedefSubeIdleri
      .map((id) => subeler.find((s) => s.id === id)?.ad || `#${id}`)
      .join(", ");
  }

  function listeAcKapa(liste, id) {
    return liste.includes(id) ? liste.filter((x) => x !== id) : [...liste, id];
  }

  async function duyuruOlustur(e) {
    e.preventDefault();
    setMesaj("");
    if (!yeniForm.baslik.trim() || !yeniForm.icerik.trim()) {
      setMesaj("Baslik ve icerik zorunlu.");
      return;
    }
    const yanit = await apiFetch("/duyurular", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        baslik: yeniForm.baslik,
        icerik: yeniForm.icerik,
        hedef_sube_idleri: yeniForm.hedef_sube_idleri,
        yayin_tarihi: yeniForm.yayin_tarihi
          ? new Date(yeniForm.yayin_tarihi).toISOString()
          : null,
      }),
    });
    if (yanit.ok) {
      setYeniForm(bosForm);
      setMesaj("Duyuru yayinlandi.");
      setFormAcikMi(false);
      listeyiYukle();
    } else {
      const detay = await yanit.json().catch(() => null);
      setMesaj(detay?.detail || "Duyuru olusturulamadi.");
    }
  }

  function detayiAc(duyuru) {
    setTaslaklar({
      ...taslaklar,
      [duyuru.id]: {
        baslik: duyuru.baslik,
        icerik: duyuru.icerik,
        hedef_sube_idleri: duyuru.hedef_sube_idleri,
      },
    });
    setAcikDuyuruId(acikDuyuruId === duyuru.id ? null : duyuru.id);
  }

  async function okunduIsaretle(duyuruId) {
    await apiFetch(`/duyurular/${duyuruId}/okundu-isaretle`, { method: "POST" });
    listeyiYukle();
  }

  async function duyuruKaydet(duyuruId) {
    const taslak = taslaklar[duyuruId];
    const yanit = await apiFetch(`/duyurular/${duyuruId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        baslik: taslak.baslik,
        icerik: taslak.icerik,
        hedef_sube_idleri: taslak.hedef_sube_idleri,
      }),
    });
    if (yanit.ok) {
      setMesaj("Kaydedildi.");
      listeyiYukle();
    } else {
      const detay = await yanit.json().catch(() => null);
      setMesaj(detay?.detail || "Kaydedilemedi.");
    }
  }

  async function okuyanlariGetir(duyuruId) {
    const yanit = await apiFetch(`/duyurular/${duyuruId}/okuyanlar`);
    if (yanit.ok) setOkuyanlar({ ...okuyanlar, [duyuruId]: await yanit.json() });
  }

  return (
    <div className="ayarlar-paneli">
      <div className="panel-baslik-satiri">
        <h2>Duyurular</h2>
        {yazabilir && (
          <button type="button" onClick={() => setFormAcikMi(true)}>
            + Yeni Duyuru
          </button>
        )}
      </div>

      {mesaj && <p className="bilgi-notu">{mesaj}</p>}
      {hata && <p className="hata-mesaji">{hata}</p>}
      {yukleniyor && <p>Yukleniyor...</p>}

      {!yukleniyor && duyurular.length === 0 && (
        <p className="bilgi-notu">Henuz duyuru yok.</p>
      )}

      <div className="tablo-sarici">
        <table className="rapor-tablosu">
          <thead>
            <tr>
              <th>Baslik</th>
              <th>Yayin Tarihi</th>
              <th>Hedef</th>
              <th>Okudu mu</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {duyurular.map((d) => (
              <tr key={d.id}>
                <td>{d.baslik}</td>
                <td>{tarihiFormatla(d.yayin_tarihi)}</td>
                <td>{hedefMetni(d.hedef_sube_idleri)}</td>
                <td>
                  <span className={`durum-etiketi ${d.okudu_mu ? "durum-onaylandi" : "durum-bekliyor"}`}>
                    {d.okudu_mu ? "Evet" : "Hayir"}
                  </span>
                </td>
                <td>
                  <button type="button" onClick={() => detayiAc(d)}>
                    {acikDuyuruId === d.id ? "Kapat" : "Detay"}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {acikDuyuruId !== null && taslaklar[acikDuyuruId] && (
        <div className="yetki-grubu-karti yetki-grubu-duzenleme-alani">
          <p>{duyurular.find((d) => d.id === acikDuyuruId)?.icerik}</p>
          {!duyurular.find((d) => d.id === acikDuyuruId)?.okudu_mu && (
            <button type="button" onClick={() => okunduIsaretle(acikDuyuruId)}>
              Okundu Isaretle
            </button>
          )}

          {yazabilir && (
            <>
              <h3>Duzenle</h3>
              <label>
                Baslik
                <input
                  type="text"
                  value={taslaklar[acikDuyuruId].baslik}
                  onChange={(e) =>
                    setTaslaklar({
                      ...taslaklar,
                      [acikDuyuruId]: { ...taslaklar[acikDuyuruId], baslik: e.target.value },
                    })
                  }
                />
              </label>
              <label>
                Icerik
                <textarea
                  value={taslaklar[acikDuyuruId].icerik}
                  onChange={(e) =>
                    setTaslaklar({
                      ...taslaklar,
                      [acikDuyuruId]: { ...taslaklar[acikDuyuruId], icerik: e.target.value },
                    })
                  }
                />
              </label>
              <div className="yetki-secici">
                {subeler.map((s) => (
                  <label key={s.id} className="yetki-checkbox">
                    <input
                      type="checkbox"
                      checked={taslaklar[acikDuyuruId].hedef_sube_idleri.includes(s.id)}
                      onChange={() =>
                        setTaslaklar({
                          ...taslaklar,
                          [acikDuyuruId]: {
                            ...taslaklar[acikDuyuruId],
                            hedef_sube_idleri: listeAcKapa(
                              taslaklar[acikDuyuruId].hedef_sube_idleri,
                              s.id,
                            ),
                          },
                        })
                      }
                    />
                    {s.ad}
                  </label>
                ))}
              </div>
              <button onClick={() => duyuruKaydet(acikDuyuruId)}>Kaydet</button>

              <h3>Okuyanlar</h3>
              <button type="button" onClick={() => okuyanlariGetir(acikDuyuruId)}>
                Listele
              </button>
              {okuyanlar[acikDuyuruId] && okuyanlar[acikDuyuruId].length === 0 && (
                <p className="bilgi-notu">Henuz kimse okumamis.</p>
              )}
              {okuyanlar[acikDuyuruId] && okuyanlar[acikDuyuruId].length > 0 && (
                <div className="tablo-sarici">
                  <table className="rapor-tablosu">
                    <thead>
                      <tr>
                        <th>Kullanici</th>
                        <th>Okuma Tarihi</th>
                      </tr>
                    </thead>
                    <tbody>
                      {okuyanlar[acikDuyuruId].map((o) => (
                        <tr key={o.id}>
                          <td>Kullanici #{o.user_id}</td>
                          <td>{tarihiFormatla(o.okuma_tarihi)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {formAcikMi && (
        <Modal baslik="Yeni Duyuru" onKapat={() => setFormAcikMi(false)}>
          <form onSubmit={duyuruOlustur}>
            <label>
              Baslik
              <input
                type="text"
                value={yeniForm.baslik}
                onChange={(e) => setYeniForm({ ...yeniForm, baslik: e.target.value })}
              />
            </label>
            <label>
              Icerik
              <textarea
                value={yeniForm.icerik}
                onChange={(e) => setYeniForm({ ...yeniForm, icerik: e.target.value })}
              />
            </label>
            <label>
              Yayin Tarihi (bos = simdi)
              <TarihSaatGirisi
                value={yeniForm.yayin_tarihi}
                onChange={(deger) => setYeniForm({ ...yeniForm, yayin_tarihi: deger })}
              />
            </label>
            <p className="bilgi-notu">
              Hedef Subeler (hicbiri secilmezse tum firmaya gonderilir):
            </p>
            <div className="yetki-secici">
              {subeler.map((s) => (
                <label key={s.id} className="yetki-checkbox">
                  <input
                    type="checkbox"
                    checked={yeniForm.hedef_sube_idleri.includes(s.id)}
                    onChange={() =>
                      setYeniForm({
                        ...yeniForm,
                        hedef_sube_idleri: listeAcKapa(yeniForm.hedef_sube_idleri, s.id),
                      })
                    }
                  />
                  {s.ad}
                </label>
              ))}
            </div>
            <button type="submit">Yayinla</button>
          </form>
        </Modal>
      )}
    </div>
  );
}
