import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { apiFetch } from "../api.js";
import Modal from "../components/Modal.jsx";

// 21 Eylul 2026 (Oasis sentezi, Yonetim/UETDS/e-Bilet buyuk genislemesi):
// Oasis'te ayri bir "UETDS" sidebar bolumu olarak gorulen 4 ekranin
// karsiligi - Sorgulamalar (bakanlik bildirim gecmisi + baglanti testi),
// UETDS Hatlari, UETDS Duraklari, Fiyat Tarifeleri. Hepsi Kasa/Seferler/
// Yonetim'deki ayni ?view= URL deseniyle tek dosyada. "Senkronize et"
// butonlari GERCEK bir bakanlik cagrisi YAPMAZ - bkz. app/models/
// uetds_referans.py'nin modul docstring'i (kendi Hat/Durak/Ucret
// verimizden otomatik "beklemede" kayit uretir).

const GORUNUMLER = ["sorgulamalar", "hatlar", "duraklar", "tarifeler"];

const GORUNUM_BASLIKLARI = {
  sorgulamalar: "Sorgulamalar",
  hatlar: "UETDS Hatları",
  duraklar: "UETDS Durakları",
  tarifeler: "Fiyat Tarifeleri",
};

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

function DurumRozeti({ durum }) {
  const sinif =
    durum === "bildirildi" || durum === "basarili"
      ? "durum-onaylandi"
      : durum === "hata"
        ? "durum-reddedildi"
        : "durum-bekliyor";
  const etiket = durum === "bildirildi" ? "Bildirildi" : durum === "basarili" ? "Başarılı" : durum === "hata" ? "Hata" : "Beklemede";
  return <span className={`durum-etiketi ${sinif}`}>{etiket}</span>;
}

export default function Uetds() {
  const [parametreler] = useSearchParams();
  const istenenGorunum = parametreler.get("view");
  const gorunum = GORUNUMLER.includes(istenenGorunum) ? istenenGorunum : "sorgulamalar";

  return (
    <div className="h-full overflow-y-auto">
      <h1>{GORUNUM_BASLIKLARI[gorunum]}</h1>
      <p className="bilgi-notu">
        {gorunum === "sorgulamalar" &&
          "Bakanlığa gönderilen sefer/personel/yolcu/araç bildirimlerinin sonuçları."}
        {gorunum === "hatlar" && "Kendi hatlarımızın bakanlığa bildirim (senkronizasyon) durumu."}
        {gorunum === "duraklar" && "Kendi duraklarımızın bakanlığa bildirim (senkronizasyon) durumu."}
        {gorunum === "tarifeler" && "Bakanlığa bildirilecek fiyat tarifeleri."}
      </p>

      {gorunum === "sorgulamalar" && <SorgulamalarSekmesi />}
      {gorunum === "hatlar" && <HatlarSekmesi />}
      {gorunum === "duraklar" && <DuraklarSekmesi />}
      {gorunum === "tarifeler" && <TarifelerSekmesi />}
    </div>
  );
}

const SORGULAMA_ALT_SEKMELERI = [
  { anahtar: "sefer", etiket: "Sefer Bildirimleri", turler: ["sefer", "sefer_iptal"] },
  { anahtar: "arac", etiket: "Araç", turler: ["plaka_degisikligi"] },
  { anahtar: "personel", etiket: "Personel", turler: ["personel", "personel_iptal"] },
  { anahtar: "yolcu", etiket: "Yolcu", turler: ["bilet", "bilet_iptal", "yolcu_gelmedi"] },
];

const TUR_ETIKETLERI = {
  sefer: "Sefer eklendi",
  personel: "Personel eklendi",
  bilet: "Bilet eklendi",
  bilet_iptal: "Bilet iptali",
  plaka_degisikligi: "Plaka değişikliği",
  personel_iptal: "Personel iptali",
  sefer_iptal: "Sefer iptali",
  yolcu_gelmedi: "Yolcu gelmedi",
};

function SorgulamalarSekmesi() {
  const [altSekme, setAltSekme] = useState("sefer");
  const [durumFiltresi, setDurumFiltresi] = useState("");
  const [bildirimler, setBildirimler] = useState([]);
  const [yukleniyor, setYukleniyor] = useState(true);
  const [hata, setHata] = useState("");

  const [baglantiSonucu, setBaglantiSonucu] = useState(null);
  const [baglantiTestEdiliyor, setBaglantiTestEdiliyor] = useState(false);

  const aktifTurler = SORGULAMA_ALT_SEKMELERI.find((s) => s.anahtar === altSekme).turler;

  async function bildirimleriYukle() {
    setYukleniyor(true);
    setHata("");
    // Backend tek bir "tur" filtresi alıyor - bu sekmenin birden fazla
    // türü olabildiği için (örn. Sefer Bildirimleri = sefer + sefer_iptal)
    // her türü ayrı çağırıp tek listede birleştiriyoruz.
    const sonuclar = await Promise.all(
      aktifTurler.map((tur) => {
        const parametreler = new URLSearchParams({ tur });
        if (durumFiltresi) parametreler.set("durum", durumFiltresi);
        return apiFetch(`/uetds/bildirimler?${parametreler.toString()}`).then((r) =>
          r.ok ? r.json() : [],
        );
      }),
    );
    const birlesik = sonuclar
      .flat()
      .sort((a, b) => new Date(b.olusturulma_tarihi) - new Date(a.olusturulma_tarihi));
    setBildirimler(birlesik);
    setYukleniyor(false);
  }

  useEffect(() => {
    bildirimleriYukle();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [altSekme, durumFiltresi]);

  async function baglantiyiTestEt() {
    setBaglantiTestEdiliyor(true);
    setBaglantiSonucu(null);
    const yanit = await apiFetch("/uetds/baglanti-testi");
    if (yanit.ok) {
      setBaglantiSonucu(await yanit.json());
    } else {
      setBaglantiSonucu({ basarili: false, mesaj: "Bağlantı testi çalıştırılamadı." });
    }
    setBaglantiTestEdiliyor(false);
  }

  return (
    <div className="ayarlar-paneli">
      <div className="panel-baslik-satiri">
        <h2>Bağlantı Durumu</h2>
        <button type="button" onClick={baglantiyiTestEt} disabled={baglantiTestEdiliyor}>
          {baglantiTestEdiliyor ? "Test ediliyor..." : "Bağlantıyı Test Et"}
        </button>
      </div>
      {baglantiSonucu && (
        <p className={baglantiSonucu.basarili ? "basari-mesaji" : "hata-mesaji"}>
          {baglantiSonucu.basarili ? "Bağlantı başarılı. " : "Bağlantı başarısız. "}
          {baglantiSonucu.mesaj}
        </p>
      )}

      <div className="sekme-cubugu">
        {SORGULAMA_ALT_SEKMELERI.map((s) => (
          <button
            key={s.anahtar}
            className={`sekme-butonu ${altSekme === s.anahtar ? "aktif" : ""}`}
            onClick={() => setAltSekme(s.anahtar)}
          >
            {s.etiket}
          </button>
        ))}
        <select
          value={durumFiltresi}
          onChange={(e) => setDurumFiltresi(e.target.value)}
          className="yenile-butonu"
        >
          <option value="">Tüm durumlar</option>
          <option value="basarili">Başarılı</option>
          <option value="hata">Hata</option>
        </select>
      </div>

      {yukleniyor && <p>Yükleniyor...</p>}
      {hata && <p className="hata-mesaji">{hata}</p>}
      {!yukleniyor && bildirimler.length === 0 && (
        <p className="bilgi-notu">Bu filtreyle eşleşen bir bildirim yok.</p>
      )}

      {bildirimler.length > 0 && (
        <div className="tablo-sarici">
          <table className="rapor-tablosu">
            <thead>
              <tr>
                <th>Tarih</th>
                <th>Tür</th>
                <th>Sefer</th>
                <th>Durum</th>
                <th>Referans No</th>
                <th>Hata Mesajı</th>
              </tr>
            </thead>
            <tbody>
              {bildirimler.map((b) => (
                <tr key={b.id}>
                  <td>{tarihiFormatla(b.olusturulma_tarihi)}</td>
                  <td>{TUR_ETIKETLERI[b.tur] || b.tur}</td>
                  <td>#{b.sefer_id}</td>
                  <td>
                    <DurumRozeti durum={b.durum} />
                  </td>
                  <td>{b.uetds_referans_no || "—"}</td>
                  <td>{b.hata_mesaji || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function HatlarSekmesi() {
  const [hatlar, setHatlar] = useState([]);
  const [yukleniyor, setYukleniyor] = useState(true);
  const [hata, setHata] = useState("");
  const [senkronizeEdiliyor, setSenkronizeEdiliyor] = useState(false);

  async function yukle() {
    setYukleniyor(true);
    setHata("");
    const yanit = await apiFetch("/uetds/hatlar");
    if (yanit.ok) {
      setHatlar(await yanit.json());
    } else {
      setHata("UETDS hatları yüklenemedi.");
    }
    setYukleniyor(false);
  }

  useEffect(() => {
    yukle();
  }, []);

  async function senkronizeEt() {
    setSenkronizeEdiliyor(true);
    const yanit = await apiFetch("/uetds/hatlar/senkronize-et", { method: "POST" });
    if (yanit.ok) setHatlar(await yanit.json());
    setSenkronizeEdiliyor(false);
  }

  return (
    <div className="ayarlar-paneli">
      <div className="panel-baslik-satiri">
        <h2>UETDS Hatları</h2>
        <button type="button" onClick={senkronizeEt} disabled={senkronizeEdiliyor}>
          {senkronizeEdiliyor ? "Senkronize ediliyor..." : "Senkronize Et"}
        </button>
      </div>

      {yukleniyor && <p>Yükleniyor...</p>}
      {hata && <p className="hata-mesaji">{hata}</p>}
      {!yukleniyor && hatlar.length === 0 && (
        <p className="bilgi-notu">
          UETDS hattı bulunamadı. Kendi Hatlar modülünüzdeki güzergahları buraya getirmek için
          "Senkronize Et"e basın.
        </p>
      )}

      {hatlar.length > 0 && (
        <div className="tablo-sarici">
          <table className="rapor-tablosu">
            <thead>
              <tr>
                <th>Hat</th>
                <th>Güzergah Kodu</th>
                <th>Durum</th>
                <th>Son Senkronizasyon</th>
              </tr>
            </thead>
            <tbody>
              {hatlar.map((h) => (
                <tr key={h.id}>
                  <td>{h.hat_adi}</td>
                  <td>{h.unet_guzergah_kodu || "—"}</td>
                  <td>
                    <DurumRozeti durum={h.durum} />
                  </td>
                  <td>{tarihiFormatla(h.son_senkron_tarihi)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function DuraklarSekmesi() {
  const [duraklar, setDuraklar] = useState([]);
  const [yukleniyor, setYukleniyor] = useState(true);
  const [hata, setHata] = useState("");
  const [senkronizeEdiliyor, setSenkronizeEdiliyor] = useState(false);

  async function yukle() {
    setYukleniyor(true);
    setHata("");
    const yanit = await apiFetch("/uetds/duraklar");
    if (yanit.ok) {
      setDuraklar(await yanit.json());
    } else {
      setHata("UETDS durakları yüklenemedi.");
    }
    setYukleniyor(false);
  }

  useEffect(() => {
    yukle();
  }, []);

  async function senkronizeEt() {
    setSenkronizeEdiliyor(true);
    const yanit = await apiFetch("/uetds/duraklar/senkronize-et", { method: "POST" });
    if (yanit.ok) setDuraklar(await yanit.json());
    setSenkronizeEdiliyor(false);
  }

  return (
    <div className="ayarlar-paneli">
      <div className="panel-baslik-satiri">
        <h2>UETDS Durakları</h2>
        <button type="button" onClick={senkronizeEt} disabled={senkronizeEdiliyor}>
          {senkronizeEdiliyor ? "Senkronize ediliyor..." : "Senkronize Et"}
        </button>
      </div>

      {yukleniyor && <p>Yükleniyor...</p>}
      {hata && <p className="hata-mesaji">{hata}</p>}
      {!yukleniyor && duraklar.length === 0 && (
        <p className="bilgi-notu">
          UETDS durağı bulunamadı. Kendi hatlarınızdaki durakları buraya getirmek için
          "Senkronize Et"e basın.
        </p>
      )}

      {duraklar.length > 0 && (
        <div className="tablo-sarici">
          <table className="rapor-tablosu">
            <thead>
              <tr>
                <th>Durak</th>
                <th>Hat</th>
                <th>Yer Kodu</th>
                <th>Durum</th>
                <th>Son Senkronizasyon</th>
              </tr>
            </thead>
            <tbody>
              {duraklar.map((d) => (
                <tr key={d.id}>
                  <td>{d.durak_adi}</td>
                  <td>{d.hat_adi}</td>
                  <td>{d.uetds_yer_kodu || "—"}</td>
                  <td>
                    <DurumRozeti durum={d.durum} />
                  </td>
                  <td>{tarihiFormatla(d.son_senkron_tarihi)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function TarifelerSekmesi() {
  const [tarifeler, setTarifeler] = useState([]);
  const [yukleniyor, setYukleniyor] = useState(true);
  const [hata, setHata] = useState("");
  const [senkronizeEdiliyor, setSenkronizeEdiliyor] = useState(false);

  const [ekleAcikMi, setEkleAcikMi] = useState(false);
  const [secilebilirUcretler, setSecilebilirUcretler] = useState([]);
  const [seciliUcretId, setSeciliUcretId] = useState("");
  const [ekleMesaji, setEkleMesaji] = useState("");

  async function yukle() {
    setYukleniyor(true);
    setHata("");
    const yanit = await apiFetch("/uetds/fiyat-tarifeleri");
    if (yanit.ok) {
      setTarifeler(await yanit.json());
    } else {
      setHata("Fiyat tarifeleri yüklenemedi.");
    }
    setYukleniyor(false);
  }

  useEffect(() => {
    yukle();
  }, []);

  async function senkronizeEt() {
    setSenkronizeEdiliyor(true);
    const yanit = await apiFetch("/uetds/fiyat-tarifeleri/senkronize-et", { method: "POST" });
    if (yanit.ok) setTarifeler(await yanit.json());
    setSenkronizeEdiliyor(false);
  }

  async function ekleModaliniAc() {
    setEkleMesaji("");
    setSeciliUcretId("");
    setEkleAcikMi(true);
    const yanit = await apiFetch("/uetds/fiyat-tarifeleri/secilebilir-ucretler");
    if (yanit.ok) setSecilebilirUcretler(await yanit.json());
  }

  async function tarifeEkle(e) {
    e.preventDefault();
    setEkleMesaji("");
    if (!seciliUcretId) {
      setEkleMesaji("Bir ücret seçin.");
      return;
    }
    const yanit = await apiFetch("/uetds/fiyat-tarifeleri", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ucret_id: Number(seciliUcretId) }),
    });
    if (yanit.ok) {
      setEkleAcikMi(false);
      yukle();
    } else {
      const detay = await yanit.json().catch(() => null);
      setEkleMesaji(detay?.detail || "Eklenemedi.");
    }
  }

  return (
    <div className="ayarlar-paneli">
      <div className="panel-baslik-satiri">
        <h2>Fiyat Tarifeleri</h2>
        <div className="form-butonlari">
          <button type="button" onClick={ekleModaliniAc}>
            + Ekle
          </button>
          <button type="button" onClick={senkronizeEt} disabled={senkronizeEdiliyor}>
            {senkronizeEdiliyor ? "Senkronize ediliyor..." : "Senkronize Et"}
          </button>
        </div>
      </div>

      {yukleniyor && <p>Yükleniyor...</p>}
      {hata && <p className="hata-mesaji">{hata}</p>}
      {!yukleniyor && tarifeler.length === 0 && (
        <p className="bilgi-notu">
          UETDS fiyat tarifesi bulunamadı. Yeni tarife ekleyin veya senkronize ederek tekrar
          deneyin.
        </p>
      )}

      {tarifeler.length > 0 && (
        <div className="tablo-sarici">
          <table className="rapor-tablosu">
            <thead>
              <tr>
                <th>Hat</th>
                <th>Biniş</th>
                <th>İniş</th>
                <th>Kanal</th>
                <th>Fiyat</th>
                <th>Durum</th>
                <th>Son Senkronizasyon</th>
              </tr>
            </thead>
            <tbody>
              {tarifeler.map((t) => (
                <tr key={t.id}>
                  <td>{t.hat_adi}</td>
                  <td>{t.binis_durak_adi}</td>
                  <td>{t.inis_durak_adi}</td>
                  <td>{t.kanal === "gise" ? "Gişe" : "Online"}</td>
                  <td>{Number(t.fiyat).toLocaleString("tr-TR", { minimumFractionDigits: 2 })} TL</td>
                  <td>
                    <DurumRozeti durum={t.durum} />
                  </td>
                  <td>{tarihiFormatla(t.son_senkron_tarihi)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {ekleAcikMi && (
        <Modal baslik="Fiyat Tarifesi Ekle" onKapat={() => setEkleAcikMi(false)}>
          <form onSubmit={tarifeEkle}>
            <label>
              Ücret
              <select value={seciliUcretId} onChange={(e) => setSeciliUcretId(e.target.value)}>
                <option value="">Seçin...</option>
                {secilebilirUcretler.map((u) => (
                  <option key={u.ucret_id} value={u.ucret_id}>
                    {u.hat_adi} — {u.binis_durak_adi} → {u.inis_durak_adi} (
                    {u.kanal === "gise" ? "Gişe" : "Online"}) — {u.fiyat} TL
                  </option>
                ))}
              </select>
            </label>
            {secilebilirUcretler.length === 0 && (
              <p className="bilgi-notu">Eklenebilecek yeni bir ücret bulunamadı.</p>
            )}
            <button type="submit">Ekle</button>
            {ekleMesaji && <p className="bilgi-notu">{ekleMesaji}</p>}
          </form>
        </Modal>
      )}
    </div>
  );
}
