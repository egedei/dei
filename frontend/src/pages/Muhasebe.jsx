import { useEffect, useState } from "react";
import { apiFetch } from "../api.js";
import TarihGirisi from "../components/TarihGirisi.jsx";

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

const KAYNAK_ETIKETLERI = {
  gise: "Gise",
  obilet: "oBilet",
  turna: "Turna",
  manuel: "Manuel",
  kargo: "Kargo",
};

export default function Muhasebe() {
  const [kayitlar, setKayitlar] = useState([]);
  const [yukleniyor, setYukleniyor] = useState(true);
  const [hata, setHata] = useState("");

  // Hafta 15: tur/kaynak/tarih araligi filtresi (hepsi bos birakilirsa tum kayitlar gelir)
  const [filtreTur, setFiltreTur] = useState("");
  const [filtreKaynak, setFiltreKaynak] = useState("");
  const [baslangic, setBaslangic] = useState("");
  const [bitis, setBitis] = useState("");

  const [disSatisForm, setDisSatisForm] = useState({
    kaynak: "obilet",
    tutar: "",
    aciklama: "",
    tarih: "",
  });
  const [disSatisMesaji, setDisSatisMesaji] = useState("");

  const [giderForm, setGiderForm] = useState({ tutar: "", aciklama: "", tarih: "" });
  const [giderMesaji, setGiderMesaji] = useState("");

  async function listeyiYukle() {
    setYukleniyor(true);
    setHata("");

    const parametreler = new URLSearchParams();
    if (filtreTur) parametreler.set("tur", filtreTur);
    if (filtreKaynak) parametreler.set("kaynak", filtreKaynak);
    if (baslangic) parametreler.set("baslangic", new Date(baslangic).toISOString());
    if (bitis) parametreler.set("bitis", new Date(bitis).toISOString());
    const sorguDizesi = parametreler.toString();

    const yanit = await apiFetch(`/gelir-gider${sorguDizesi ? `?${sorguDizesi}` : ""}`);
    if (yanit.ok) {
      setKayitlar(await yanit.json());
    } else {
      const detay = await yanit.json().catch(() => null);
      setHata(detay?.detail || "Gelir-gider listesi yuklenemedi.");
      setKayitlar([]);
    }
    setYukleniyor(false);
  }

  useEffect(() => {
    listeyiYukle();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function filtreyiTemizle() {
    setFiltreTur("");
    setFiltreKaynak("");
    setBaslangic("");
    setBitis("");
  }

  async function disSatisGonder(e) {
    e.preventDefault();
    setDisSatisMesaji("");
    if (!disSatisForm.tutar || !disSatisForm.aciklama || !disSatisForm.tarih) {
      setDisSatisMesaji("Tutar, aciklama ve tarih zorunlu.");
      return;
    }
    const yanit = await apiFetch("/gelir-gider/dis-satis-aktar", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify([
        {
          kaynak: disSatisForm.kaynak,
          tutar: disSatisForm.tutar,
          aciklama: disSatisForm.aciklama,
          tarih: new Date(disSatisForm.tarih).toISOString(),
        },
      ]),
    });
    if (yanit.ok) {
      setDisSatisForm({ kaynak: "obilet", tutar: "", aciklama: "", tarih: "" });
      setDisSatisMesaji("Aktarildi.");
      listeyiYukle();
    } else {
      const detay = await yanit.json().catch(() => null);
      setDisSatisMesaji(detay?.detail || "Aktarim basarisiz.");
    }
  }

  async function giderGonder(e) {
    e.preventDefault();
    setGiderMesaji("");
    if (!giderForm.tutar || !giderForm.aciklama) {
      setGiderMesaji("Tutar ve aciklama zorunlu.");
      return;
    }
    const yanit = await apiFetch("/gelir-gider/gider-ekle", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        tutar: giderForm.tutar,
        aciklama: giderForm.aciklama,
        tarih: giderForm.tarih ? new Date(giderForm.tarih).toISOString() : null,
      }),
    });
    if (yanit.ok) {
      setGiderForm({ tutar: "", aciklama: "", tarih: "" });
      setGiderMesaji("Gider eklendi.");
      listeyiYukle();
    } else {
      const detay = await yanit.json().catch(() => null);
      setGiderMesaji(detay?.detail || "Gider eklenemedi.");
    }
  }

  const toplamGelir = kayitlar
    .filter((k) => k.tur === "gelir")
    .reduce((toplam, k) => toplam + Number(k.tutar), 0);
  const toplamGider = kayitlar
    .filter((k) => k.tur === "gider")
    .reduce((toplam, k) => toplam + Number(k.tutar), 0);
  const net = toplamGelir - toplamGider;

  return (
    <div className="h-full overflow-y-auto">
      <h1>Muhasebe</h1>
      <p className="bilgi-notu">
        Cok kanalli gelir-gider defteri. Gise satislari otomatik olarak burada
        gorunur, oBilet/Turna satislarini ve giderleri asagidan elle
        ekleyebilirsin.
      </p>

      <div className="rapor-filtre">
        <label>
          Tur
          <select value={filtreTur} onChange={(e) => setFiltreTur(e.target.value)}>
            <option value="">Hepsi</option>
            <option value="gelir">Gelir</option>
            <option value="gider">Gider</option>
          </select>
        </label>
        <label>
          Kaynak
          <select value={filtreKaynak} onChange={(e) => setFiltreKaynak(e.target.value)}>
            <option value="">Hepsi</option>
            <option value="gise">Gise</option>
            <option value="obilet">oBilet</option>
            <option value="turna">Turna</option>
            <option value="manuel">Manuel</option>
            <option value="kargo">Kargo</option>
          </select>
        </label>
        <label>
          Baslangic
          <TarihGirisi value={baslangic} onChange={(yeniDeger) => setBaslangic(yeniDeger)} />
        </label>
        <label>
          Bitis
          <TarihGirisi value={bitis} onChange={(yeniDeger) => setBitis(yeniDeger)} />
        </label>
        <button onClick={listeyiYukle}>Filtrele</button>
        <button onClick={filtreyiTemizle}>Temizle</button>
      </div>

      <div className="rapor-ozet-kartlari">
        <div className="rapor-ozet-karti">
          <span className="bilgi-notu">Toplam Gelir</span>
          <strong>{toplamGelir.toLocaleString("tr-TR", { minimumFractionDigits: 2 })} TL</strong>
        </div>
        <div className="rapor-ozet-karti">
          <span className="bilgi-notu">Toplam Gider</span>
          <strong>{toplamGider.toLocaleString("tr-TR", { minimumFractionDigits: 2 })} TL</strong>
        </div>
        <div className="rapor-ozet-karti">
          <span className="bilgi-notu">Net</span>
          <strong>{net.toLocaleString("tr-TR", { minimumFractionDigits: 2 })} TL</strong>
        </div>
      </div>

      <div className="gg-formlar">
        <form className="gg-form" onSubmit={disSatisGonder}>
          <h3>Dis Kanal Satisi Aktar</h3>
          <label>
            Kaynak
            <select
              value={disSatisForm.kaynak}
              onChange={(e) => setDisSatisForm({ ...disSatisForm, kaynak: e.target.value })}
            >
              <option value="obilet">oBilet</option>
              <option value="turna">Turna</option>
            </select>
          </label>
          <label>
            Tutar (TL)
            <input
              type="number"
              step="0.01"
              value={disSatisForm.tutar}
              onChange={(e) => setDisSatisForm({ ...disSatisForm, tutar: e.target.value })}
            />
          </label>
          <label>
            Aciklama
            <input
              type="text"
              value={disSatisForm.aciklama}
              onChange={(e) => setDisSatisForm({ ...disSatisForm, aciklama: e.target.value })}
            />
          </label>
          <label>
            Tarih
            <TarihGirisi
              value={disSatisForm.tarih}
              onChange={(yeniDeger) => setDisSatisForm({ ...disSatisForm, tarih: yeniDeger })}
            />
          </label>
          <button type="submit">Aktar</button>
          {disSatisMesaji && <p className="bilgi-notu">{disSatisMesaji}</p>}
        </form>

        <form className="gg-form" onSubmit={giderGonder}>
          <h3>Gider Ekle</h3>
          <label>
            Tutar (TL)
            <input
              type="number"
              step="0.01"
              value={giderForm.tutar}
              onChange={(e) => setGiderForm({ ...giderForm, tutar: e.target.value })}
            />
          </label>
          <label>
            Aciklama
            <input
              type="text"
              value={giderForm.aciklama}
              onChange={(e) => setGiderForm({ ...giderForm, aciklama: e.target.value })}
            />
          </label>
          <label>
            Tarih (bos birakilirsa simdi)
            <TarihGirisi
              value={giderForm.tarih}
              onChange={(yeniDeger) => setGiderForm({ ...giderForm, tarih: yeniDeger })}
            />
          </label>
          <button type="submit">Ekle</button>
          {giderMesaji && <p className="bilgi-notu">{giderMesaji}</p>}
        </form>
      </div>

      {yukleniyor && <p>Yukleniyor...</p>}
      {hata && <p className="hata-mesaji">{hata}</p>}

      {!yukleniyor && !hata && (
        <table className="rapor-tablosu">
          <thead>
            <tr>
              <th>Tarih</th>
              <th>Tur</th>
              <th>Kaynak</th>
              <th>Aciklama</th>
              <th>Tutar</th>
            </tr>
          </thead>
          <tbody>
            {kayitlar.map((kayit) => (
              <tr key={kayit.id}>
                <td>{tarihiFormatla(kayit.tarih)}</td>
                <td>{kayit.tur === "gelir" ? "Gelir" : "Gider"}</td>
                <td>{KAYNAK_ETIKETLERI[kayit.kaynak] || kayit.kaynak}</td>
                <td>{kayit.aciklama}</td>
                <td>{Number(kayit.tutar).toLocaleString("tr-TR", { minimumFractionDigits: 2 })} TL</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
