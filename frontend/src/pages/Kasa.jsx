import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { apiFetch } from "../api.js";
import { useAuth } from "../auth/AuthContext.jsx";

// 16 Eylul 2026 (konsolide frontend fazi, 2. modul): Kasa - kisi+donem bazli
// kasa, Kullanici Kasalari (yonetici gorunumu), Devir/Tahsilat talep-onay
// akislari, Kasa Kategorileri. Gorunur sekmeler kullanicinin GERCEK
// yetkilerine (bkz. /auth/me::yetkiler, 16 Eylul'de eklendi) gore
// filtreleniyor - orn. muhasebe'de kasa.kendi_yonet olmadigi icin "Kasam" /
// "Devir Talepleri" / "Tahsilat Talepleri" sekmelerini hic gormuyor.
//
// 17 Eylul 2026: Oasis'in kasa ekranlarindan (Ege'nin gonderdigi 8 ekran
// goruntusu) esinlenerek Kasam sekmesindeki her zaman acik Gelir/Gider
// formlari Modal'a tasindi, bakiye bir istatistik kartina donustu ve hareket
// tablosu Gelir/Gider olarak iki ayri sutuna bolundu. Kategoriler sekmesi de
// tek karisik tablo yerine Gelir/Gider icin iki ayri panele bolundu.
//
// 17 Eylul 2026 (gece, Ege'nin Oasis'in kendi Gelir Kaydet ekran goruntusunu
// paylasmasi uzerine): Gelir/Gider Ekle modallari Oasis'inkiyle birebir
// eslesecek sekilde zenginlestirildi - aciklama alt basligi, Tutar alaninda
// ₺ oneki, "Belge No (opsiyonel)" alani (backend KasaGelirGiderEkle semasinda
// zaten vardi, sadece frontend'e hic baglanmamisti), ve alt kisimda
// Iptal/Kaydet buton satiri (yeni .modal-eylem-satiri deseni).
//
// 17 Eylul 2026 (gece, devami): Ege ust sekme-cubugu yerine Oasis tarzi bir
// duzen istedi - ana bolumler (Kasam/Kullanici Kasalari/Devir Talepleri/
// Tahsilat Talepleri/Kategoriler) artik solda dikey bir liste (satir satir),
// secilen bolumun icerigi sagda gosteriliyor. Yeni genel-amacli (Kasa'ya ozel
// olmayan, ileride baska ekranlarda da kullanilabilecek) CSS deseni:
// .yan-menu-govde (iki kolonlu grid) + .yan-menu-listesi/.yan-menu-ogesi
// (sol liste) + .yan-menu-icerik (sag icerik).
//
// 19 Eylul 2026 (Ege, Oasis'in sidebar'inda Kasa'nin kendi acilir alt menusu
// oldugunu gorunce): yukaridaki sol liste artik BURADA degil, ANA sidebar'da
// (bkz. Layout.jsx MENU_GRUPLARI'ndeki Kasa maddesinin altOgeler'i) - bu
// sayfa artik hangi bolumun gosterilecegini kendi state'i yerine URL sorgu
// parametresinden (`?view=...`) okuyor, boylece sidebar'daki bir alt maddeye
// tiklamak doğrudan bu sayfayi doğru bolumde acar. "Gelir Ekle"/"Gider Ekle"
// alt maddeleri de ayni sekilde `?view=kasam&aksiyon=gelir|gider` ile Kasam
// bolumunu ilgili modal ACIK halde getiriyor (bkz. KasamSekmesi'ndeki
// `otoAcilacakModal` prop'u).

// 28 Eylul 2026 (Ege, "Kasa (Finans) modülü" istegi): "Kasam" ve
// "Kategoriler" burada birer SEKME idi (?view=kasam / ?view=kategoriler) -
// artik kendi ayri rotalarina (pages/Kasam.jsx -> /kasa/kasam,
// pages/KasaKategorileri.jsx -> /kasa/kategoriler) yukseltildiler, bu
// yuzden buradan KALDIRILDILAR - bu sayfa artik sadece Kullanici
// Kasalari/Devir Talepleri/Tahsilat Talepleri icin (hala ?view= ile).
const TUM_SEKMELER = [
  { anahtar: "kullanici-kasalari", etiket: "Kullanici Kasalari", yetki: "kasa.tum_goruntule" },
  { anahtar: "devir-talepleri", etiket: "Devir Talepleri", yetki: "kasa.kendi_yonet" },
  { anahtar: "tahsilat-talepleri", etiket: "Tahsilat Talepleri", yetki: "kasa.kendi_yonet" },
];

function DurumEtiketi({ durum }) {
  const sinif =
    durum === "onaylandi"
      ? "durum-etiketi durum-onaylandi"
      : durum === "reddedildi"
        ? "durum-etiketi durum-reddedildi"
        : "durum-etiketi durum-bekliyor";
  return <span className={sinif}>{durum}</span>;
}

export default function Kasa() {
  const { user } = useAuth();
  const yetkilerim = user?.yetkiler || [];
  const yetkiVar = (k) => yetkilerim.includes(k);

  const gorulebilirSekmeler = TUM_SEKMELER.filter((s) => !s.yetki || yetkiVar(s.yetki));

  const [searchParams] = useSearchParams();
  const istenenGorunum = searchParams.get("view");
  const gorunum = gorulebilirSekmeler.some((s) => s.anahtar === istenenGorunum)
    ? istenenGorunum
    : gorulebilirSekmeler[0]?.anahtar || "";

  const [hedefKullanicilar, setHedefKullanicilar] = useState([]);

  useEffect(() => {
    if (yetkiVar("kasa.kendi_yonet")) {
      apiFetch("/kasa/hedef-kullanicilar")
        .then((r) => (r.ok ? r.json() : []))
        .then(setHedefKullanicilar);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function adSoyadBul(kullaniciId) {
    const bulunan = hedefKullanicilar.find((k) => k.id === kullaniciId);
    return bulunan ? bulunan.ad_soyad : `#${kullaniciId}`;
  }

  return (
    <div className="h-full overflow-y-auto">
      <h1>Kasa</h1>
      <p className="bilgi-notu">
        Kisi ve donem bazli kasa - her kullanicinin kendi acik/kapali donemleri,
        istersen baska bir kullaniciya "devir" (elden ele nakit teslimi) ya da
        ondan "tahsilat" talep edebilirsin. ("Kasam" ve "Kasa Kategorileri"
        artik kendi ayri sayfalarinda - bkz. sol menu.)
      </p>

      {gorunum === "kullanici-kasalari" && <KullaniciKasalariSekmesi />}
      {gorunum === "devir-talepleri" && (
        <DevirTalepleriSekmesi
          user={user}
          hedefKullanicilar={hedefKullanicilar}
          adSoyadBul={adSoyadBul}
        />
      )}
      {gorunum === "tahsilat-talepleri" && (
        <TahsilatTalepleriSekmesi
          user={user}
          hedefKullanicilar={hedefKullanicilar}
          adSoyadBul={adSoyadBul}
        />
      )}
    </div>
  );
}

function KullaniciKasalariSekmesi() {
  const [ozetler, setOzetler] = useState([]);
  const [yukleniyor, setYukleniyor] = useState(true);
  const [hata, setHata] = useState("");

  useEffect(() => {
    apiFetch("/kasa/kullanici-kasalari").then(async (yanit) => {
      if (yanit.ok) {
        setOzetler(await yanit.json());
      } else {
        const detay = await yanit.json().catch(() => null);
        setHata(detay?.detail || "Kullanici kasalari yuklenemedi.");
      }
      setYukleniyor(false);
    });
  }, []);

  if (yukleniyor) return <p>Yukleniyor...</p>;
  if (hata) return <p className="hata-mesaji">{hata}</p>;

  return (
    <div className="tablo-sarici">
      <table className="rapor-tablosu">
        <thead>
          <tr>
            <th>Ad Soyad</th>
            <th>E-posta</th>
            <th>Donem</th>
            <th>Bakiye</th>
          </tr>
        </thead>
        <tbody>
          {ozetler.map((o) => (
            <tr key={o.user_id}>
              <td>{o.ad_soyad}</td>
              <td>{o.email}</td>
              <td>{o.aktif_donem ? "Acik" : "Kapali/Yok"}</td>
              <td>{o.bakiye} TL</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function DevirTalepleriSekmesi({ user, hedefKullanicilar, adSoyadBul }) {
  const [talepler, setTalepler] = useState([]);
  const [yukleniyor, setYukleniyor] = useState(true);
  const [hata, setHata] = useState("");

  const [formAcikMi, setFormAcikMi] = useState(false);
  const [aliciId, setAliciId] = useState("");
  const [tutar, setTutar] = useState("");
  const [aciklama, setAciklama] = useState("");
  const [mesaj, setMesaj] = useState("");

  async function listeyiYukle() {
    setYukleniyor(true);
    const yanit = await apiFetch("/kasa/devir-talepleri");
    if (yanit.ok) {
      setTalepler(await yanit.json());
    } else {
      const detay = await yanit.json().catch(() => null);
      setHata(detay?.detail || "Devir talepleri yuklenemedi.");
    }
    setYukleniyor(false);
  }

  useEffect(() => {
    listeyiYukle();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function talepOlustur(e) {
    e.preventDefault();
    setMesaj("");
    if (!aliciId || !tutar) {
      setMesaj("Alici ve tutar zorunlu.");
      return;
    }
    const yanit = await apiFetch("/kasa/devir-talepleri", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        alici_user_id: Number(aliciId),
        tutar,
        aciklama: aciklama || null,
      }),
    });
    if (yanit.ok) {
      setMesaj("Devir talebi olusturuldu.");
      setAliciId("");
      setTutar("");
      setAciklama("");
      setFormAcikMi(false);
      listeyiYukle();
    } else {
      const detay = await yanit.json().catch(() => null);
      setMesaj(detay?.detail || "Olusturulamadi.");
    }
  }

  async function kararVer(talepId, durum) {
    const yanit = await apiFetch(`/kasa/devir-talepleri/${talepId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ durum }),
    });
    if (yanit.ok) {
      listeyiYukle();
    } else {
      const detay = await yanit.json().catch(() => null);
      setMesaj(detay?.detail || "Karar kaydedilemedi.");
    }
  }

  if (yukleniyor) return <p>Yukleniyor...</p>;
  if (hata) return <p className="hata-mesaji">{hata}</p>;

  return (
    <div className="ayarlar-paneli">
      <div className="panel-baslik-satiri">
        <h2>Devir Talepleri</h2>
        <button type="button" onClick={() => setFormAcikMi(!formAcikMi)}>
          {formAcikMi ? "Iptal" : "+ Yeni Devir Talebi"}
        </button>
      </div>

      {formAcikMi && (
        <form className="gg-form" onSubmit={talepOlustur}>
          <label>
            Kime
            <select value={aliciId} onChange={(e) => setAliciId(e.target.value)}>
              <option value="">Sec...</option>
              {hedefKullanicilar
                .filter((k) => k.id !== user?.id)
                .map((k) => (
                  <option key={k.id} value={k.id}>
                    {k.ad_soyad}
                  </option>
                ))}
            </select>
          </label>
          <label>
            Tutar
            <input
              type="number"
              step="0.01"
              value={tutar}
              onChange={(e) => setTutar(e.target.value)}
            />
          </label>
          <label>
            Aciklama
            <input
              type="text"
              value={aciklama}
              onChange={(e) => setAciklama(e.target.value)}
            />
          </label>
          <button type="submit">Talep Olustur</button>
        </form>
      )}
      {mesaj && <p className="bilgi-notu">{mesaj}</p>}

      <div className="tablo-sarici">
        <table className="rapor-tablosu">
          <thead>
            <tr>
              <th>Gonderen</th>
              <th>Alici</th>
              <th>Tutar</th>
              <th>Durum</th>
              <th>Tarih</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {talepler.length === 0 && (
              <tr>
                <td colSpan={6}>Henuz devir talebi yok.</td>
              </tr>
            )}
            {talepler.map((t) => (
              <tr key={t.id}>
                <td>{adSoyadBul(t.gonderen_user_id)}</td>
                <td>{adSoyadBul(t.alici_user_id)}</td>
                <td>{t.tutar} TL</td>
                <td>
                  <DurumEtiketi durum={t.durum} />
                </td>
                <td>{new Date(t.olusturulma_tarihi).toLocaleString("tr-TR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false })}</td>
                <td>
                  {t.durum === "bekliyor" &&
                    (t.alici_user_id === user?.id || user?.rol === "sahip") && (
                      <div className="bilet-islem-butonlari">
                        <button type="button" onClick={() => kararVer(t.id, "onaylandi")}>
                          Onayla
                        </button>
                        <button
                          type="button"
                          className="tehlike-butonu"
                          onClick={() => kararVer(t.id, "reddedildi")}
                        >
                          Reddet
                        </button>
                      </div>
                    )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function TahsilatTalepleriSekmesi({ user, hedefKullanicilar, adSoyadBul }) {
  const [talepler, setTalepler] = useState([]);
  const [yukleniyor, setYukleniyor] = useState(true);
  const [hata, setHata] = useState("");

  const [formAcikMi, setFormAcikMi] = useState(false);
  const [hedefId, setHedefId] = useState("");
  const [tutar, setTutar] = useState("");
  const [aciklama, setAciklama] = useState("");
  const [mesaj, setMesaj] = useState("");

  async function listeyiYukle() {
    setYukleniyor(true);
    const yanit = await apiFetch("/kasa/tahsilat-talepleri");
    if (yanit.ok) {
      setTalepler(await yanit.json());
    } else {
      const detay = await yanit.json().catch(() => null);
      setHata(detay?.detail || "Tahsilat talepleri yuklenemedi.");
    }
    setYukleniyor(false);
  }

  useEffect(() => {
    listeyiYukle();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function talepOlustur(e) {
    e.preventDefault();
    setMesaj("");
    if (!hedefId || !tutar) {
      setMesaj("Hedef ve tutar zorunlu.");
      return;
    }
    const yanit = await apiFetch("/kasa/tahsilat-talepleri", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        hedef_user_id: Number(hedefId),
        tutar,
        aciklama: aciklama || null,
      }),
    });
    if (yanit.ok) {
      setMesaj("Tahsilat talebi olusturuldu.");
      setHedefId("");
      setTutar("");
      setAciklama("");
      setFormAcikMi(false);
      listeyiYukle();
    } else {
      const detay = await yanit.json().catch(() => null);
      setMesaj(detay?.detail || "Olusturulamadi.");
    }
  }

  async function kararVer(talepId, durum) {
    const yanit = await apiFetch(`/kasa/tahsilat-talepleri/${talepId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ durum }),
    });
    if (yanit.ok) {
      listeyiYukle();
    } else {
      const detay = await yanit.json().catch(() => null);
      setMesaj(detay?.detail || "Karar kaydedilemedi.");
    }
  }

  if (yukleniyor) return <p>Yukleniyor...</p>;
  if (hata) return <p className="hata-mesaji">{hata}</p>;

  return (
    <div className="ayarlar-paneli">
      <div className="panel-baslik-satiri">
        <h2>Tahsilat Talepleri</h2>
        <button type="button" onClick={() => setFormAcikMi(!formAcikMi)}>
          {formAcikMi ? "Iptal" : "+ Yeni Tahsilat Talebi"}
        </button>
      </div>

      {formAcikMi && (
        <form className="gg-form" onSubmit={talepOlustur}>
          <label>
            Kimden
            <select value={hedefId} onChange={(e) => setHedefId(e.target.value)}>
              <option value="">Sec...</option>
              {hedefKullanicilar
                .filter((k) => k.id !== user?.id)
                .map((k) => (
                  <option key={k.id} value={k.id}>
                    {k.ad_soyad}
                  </option>
                ))}
            </select>
          </label>
          <label>
            Tutar
            <input
              type="number"
              step="0.01"
              value={tutar}
              onChange={(e) => setTutar(e.target.value)}
            />
          </label>
          <label>
            Aciklama
            <input
              type="text"
              value={aciklama}
              onChange={(e) => setAciklama(e.target.value)}
            />
          </label>
          <button type="submit">Talep Olustur</button>
        </form>
      )}
      {mesaj && <p className="bilgi-notu">{mesaj}</p>}

      <div className="tablo-sarici">
        <table className="rapor-tablosu">
          <thead>
            <tr>
              <th>Talep Eden</th>
              <th>Hedef</th>
              <th>Tutar</th>
              <th>Durum</th>
              <th>Tarih</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {talepler.length === 0 && (
              <tr>
                <td colSpan={6}>Henuz tahsilat talebi yok.</td>
              </tr>
            )}
            {talepler.map((t) => (
              <tr key={t.id}>
                <td>{adSoyadBul(t.talep_eden_user_id)}</td>
                <td>{adSoyadBul(t.hedef_user_id)}</td>
                <td>{t.tutar} TL</td>
                <td>
                  <DurumEtiketi durum={t.durum} />
                </td>
                <td>{new Date(t.olusturulma_tarihi).toLocaleString("tr-TR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false })}</td>
                <td>
                  {t.durum === "bekliyor" &&
                    (t.hedef_user_id === user?.id || user?.rol === "sahip") && (
                      <div className="bilet-islem-butonlari">
                        <button type="button" onClick={() => kararVer(t.id, "onaylandi")}>
                          Onayla
                        </button>
                        <button
                          type="button"
                          className="tehlike-butonu"
                          onClick={() => kararVer(t.id, "reddedildi")}
                        >
                          Reddet
                        </button>
                      </div>
                    )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
