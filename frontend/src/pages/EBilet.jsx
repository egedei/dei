import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { apiFetch } from "../api.js";

// 21 Eylul 2026 (Oasis sentezi, Yonetim/UETDS/e-Bilet buyuk genislemesi):
// Oasis'teki ayri "e-Bilet" sidebar bolumunun karsiligi - e-Bilet Belgeleri
// (eskiden Ayarlar.jsx'teki EFaturaGecmisi, degismeden buraya tasindi) ve
// e-Bilet Yolcu Listesi (yeni - bir seferin yolcu manifestosu, var olan
// GET /seferler/{id}/biletler ucunu kullanir, yeni bir backend ucu
// GEREKMEDI).

const GORUNUMLER = ["belgeler", "yolcu-listesi"];

const GORUNUM_BASLIKLARI = {
  belgeler: "e-Bilet Belgeleri",
  "yolcu-listesi": "e-Bilet Yolcu Listesi",
};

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

export default function EBilet() {
  const [parametreler] = useSearchParams();
  const istenenGorunum = parametreler.get("view");
  const gorunum = GORUNUMLER.includes(istenenGorunum) ? istenenGorunum : "belgeler";

  return (
    <div className="h-full overflow-y-auto">
      <h1>{GORUNUM_BASLIKLARI[gorunum]}</h1>
      <p className="bilgi-notu">
        {gorunum === "belgeler" &&
          "Her bilet kesiminde otomatik denenen e-Bilet (GİB) kesim kayıtları."}
        {gorunum === "yolcu-listesi" && "Bir seferin yolcu manifestosu - koltuk ve iletişim bilgileriyle."}
      </p>

      {gorunum === "belgeler" && <BelgelerSekmesi />}
      {gorunum === "yolcu-listesi" && <YolcuListesiSekmesi />}
    </div>
  );
}

// 17 Eylul 2026: backend'de (app/models/fatura.py, app/efatura_bildirim.py,
// app/routers/efatura.py) Faz 3 Hafta 19'dan beri hazir olan e-Fatura/e-Bilet
// kesim gecmisi ucu - UetdsBildirimGecmisi ile BIREBIR ayni mimari desen
// (append-log, sahip-only, opsiyonel durum filtresi). Entegrator (NES/
// Uyumsoft/Sovos-Foriba) henuz secilmedigi icin (bkz. efatura_client.py'nin
// bilincli STUB'i) burada goruntulenecek kayitlarin TAMAMI su an icin
// "Hata" durumunda olacak - bu bir arizanin belirtisi degil, entegrator
// secilene kadar beklenen durum.
function BelgelerSekmesi() {
  const [belgeler, setBelgeler] = useState([]);
  const [yukleniyor, setYukleniyor] = useState(true);
  const [durumFiltresi, setDurumFiltresi] = useState("");
  const [hata, setHata] = useState("");

  async function yukle(durum) {
    setYukleniyor(true);
    setHata("");
    const yol = durum ? `/efatura/faturalar?durum=${durum}` : "/efatura/faturalar";
    const yanit = await apiFetch(yol);
    if (yanit.ok) {
      setBelgeler(await yanit.json());
    } else {
      setHata("e-Bilet belgeleri yüklenemedi.");
    }
    setYukleniyor(false);
  }

  useEffect(() => {
    yukle(durumFiltresi);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [durumFiltresi]);

  const basariliSayisi = belgeler.filter((f) => f.durum === "basarili").length;
  const hataSayisi = belgeler.filter((f) => f.durum === "hata").length;

  return (
    <div className="ayarlar-paneli">
      <p className="bilgi-notu">
        Entegrator (NES/Uyumsoft/Sovos-Foriba) henüz seçilmediği için aşağıdaki kayıtların
        tamamı şimdilik "Hata" durumunda - bu beklenen bir durum, entegrator seçilip bağlanınca
        gerçek sonuçlar görünecek.
      </p>

      <div className="sekme-cubugu">
        <button
          className={`sekme-butonu ${durumFiltresi === "" ? "aktif" : ""}`}
          onClick={() => setDurumFiltresi("")}
        >
          Tümü
        </button>
        <button
          className={`sekme-butonu ${durumFiltresi === "basarili" ? "aktif" : ""}`}
          onClick={() => setDurumFiltresi("basarili")}
        >
          Başarılı
        </button>
        <button
          className={`sekme-butonu ${durumFiltresi === "hata" ? "aktif" : ""}`}
          onClick={() => setDurumFiltresi("hata")}
        >
          Hata
        </button>
        <button className="yenile-butonu" onClick={() => yukle(durumFiltresi)}>
          Yenile
        </button>
      </div>

      {!yukleniyor && belgeler.length > 0 && (
        <p className="bilgi-notu">
          Listelenen {belgeler.length} kayıttan {basariliSayisi} başarılı, {hataSayisi} hata.
        </p>
      )}

      {yukleniyor && <p>Yükleniyor...</p>}
      {hata && <p className="hata-mesaji">{hata}</p>}
      {!yukleniyor && belgeler.length === 0 && !hata && (
        <p className="bilgi-notu">Bu filtreyle eşleşen bir kayıt yok.</p>
      )}

      {belgeler.length > 0 && (
        <div className="tablo-sarici">
          <table className="rapor-tablosu">
            <thead>
              <tr>
                <th>Tarih</th>
                <th>Bilet</th>
                <th>Belge Türü</th>
                <th>Durum</th>
                <th>Fatura No</th>
                <th>Hata Mesajı</th>
              </tr>
            </thead>
            <tbody>
              {belgeler.map((f) => (
                <tr key={f.id}>
                  <td>{tarihiFormatla(f.olusturulma_tarihi)}</td>
                  <td>Bilet #{f.bilet_id}</td>
                  <td>{f.belge_turu}</td>
                  <td>
                    <span
                      className={`durum-etiketi ${f.durum === "basarili" ? "durum-onaylandi" : "durum-reddedildi"}`}
                    >
                      {f.durum === "basarili" ? "Başarılı" : "Hata"}
                    </span>
                  </td>
                  <td>{f.fatura_no || "—"}</td>
                  <td>{f.hata_mesaji || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function YolcuListesiSekmesi() {
  const [seferler, setSeferler] = useState([]);
  const [hatlar, setHatlar] = useState([]);
  const [seciliSeferId, setSeciliSeferId] = useState("");
  const [biletler, setBiletler] = useState([]);
  const [yukleniyor, setYukleniyor] = useState(false);
  const [hata, setHata] = useState("");

  useEffect(() => {
    Promise.all([apiFetch("/seferler"), apiFetch("/hatlar")]).then(async ([sYanit, hYanit]) => {
      if (sYanit.ok) setSeferler(await sYanit.json());
      if (hYanit.ok) setHatlar(await hYanit.json());
    });
  }, []);

  function hatAdi(hatId) {
    return hatlar.find((h) => h.id === hatId)?.ad || `Hat #${hatId}`;
  }

  function seferEtiketi(sefer) {
    const tarih = new Date(sefer.kalkis_zamani).toLocaleString("tr-TR", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });
    return `${hatAdi(sefer.hat_id)} — ${tarih}`;
  }

  async function listeyiGetir(seferId) {
    setSeciliSeferId(seferId);
    setBiletler([]);
    setHata("");
    if (!seferId) return;
    setYukleniyor(true);
    const yanit = await apiFetch(`/seferler/${seferId}/biletler`);
    if (yanit.ok) {
      setBiletler(await yanit.json());
    } else {
      setHata("Yolcu listesi yüklenemedi.");
    }
    setYukleniyor(false);
  }

  const aktifBiletler = biletler.filter((b) => b.durum === "aktif");

  return (
    <div className="ayarlar-paneli">
      <div className="rapor-filtre">
        <label>
          Sefer
          <select value={seciliSeferId} onChange={(e) => listeyiGetir(e.target.value)}>
            <option value="">Sefer seçin</option>
            {seferler.map((sefer) => (
              <option key={sefer.id} value={sefer.id}>
                {seferEtiketi(sefer)}
              </option>
            ))}
          </select>
        </label>
      </div>

      {yukleniyor && <p>Yükleniyor...</p>}
      {hata && <p className="hata-mesaji">{hata}</p>}

      {!seciliSeferId && !yukleniyor && (
        <p className="bilgi-notu">Yolcu manifestosunu görmek için bir sefer seçin.</p>
      )}

      {seciliSeferId && !yukleniyor && !hata && aktifBiletler.length === 0 && (
        <p className="bilgi-notu">e-Bilet Yolcu Listesi bulunamadı. Bu seferde aktif bilet yok.</p>
      )}

      {aktifBiletler.length > 0 && (
        <div className="tablo-sarici">
          <table className="rapor-tablosu">
            <thead>
              <tr>
                <th>Koltuk</th>
                <th>Ad Soyad</th>
                <th>TC Kimlik No</th>
                <th>Telefon</th>
                <th>Uyruk</th>
                <th>Bilet No</th>
              </tr>
            </thead>
            <tbody>
              {aktifBiletler
                .slice()
                .sort((a, b) => a.koltuk_no - b.koltuk_no)
                .map((b) => (
                  <tr key={b.id}>
                    <td>{b.koltuk_no}</td>
                    <td>{b.yolcu_ad_soyad}</td>
                    <td>{b.yolcu_tc_kimlik_no || "—"}</td>
                    <td>{b.yolcu_telefon || "—"}</td>
                    <td>{b.uyruk_ulke}</td>
                    <td>{b.bilet_no}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
