import { useEffect, useState } from "react";
import { apiFetch } from "../api.js";

export default function Musteriler() {
  const [musteriler, setMusteriler] = useState([]);
  const [yukleniyor, setYukleniyor] = useState(true);
  const [hata, setHata] = useState("");
  const [arama, setArama] = useState("");

  const [yeniForm, setYeniForm] = useState({
    ad_soyad: "",
    telefon: "",
    email: "",
    notlar: "",
  });
  const [ekleMesaji, setEkleMesaji] = useState("");

  // Hafta 15: her musteri kartinin kendi notlar taslagi - kaydedilmeden onceki
  // duzenlemeyi listeyi yeniden cekmeden ekranda tutabilmek icin.
  const [notTaslaklari, setNotTaslaklari] = useState({});
  const [kartMesajlari, setKartMesajlari] = useState({});

  async function listeyiYukle() {
    setYukleniyor(true);
    setHata("");

    const parametreler = new URLSearchParams();
    if (arama) parametreler.set("arama", arama);
    const sorguDizesi = parametreler.toString();

    const yanit = await apiFetch(`/musteriler${sorguDizesi ? `?${sorguDizesi}` : ""}`);
    if (yanit.ok) {
      const veri = await yanit.json();
      setMusteriler(veri);
      setNotTaslaklari(Object.fromEntries(veri.map((m) => [m.id, m.notlar || ""])));
    } else {
      const detay = await yanit.json().catch(() => null);
      setHata(detay?.detail || "Musteri listesi yuklenemedi.");
      setMusteriler([]);
    }
    setYukleniyor(false);
  }

  useEffect(() => {
    listeyiYukle();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function aramaGonder(e) {
    e.preventDefault();
    listeyiYukle();
  }

  async function musteriEkle(e) {
    e.preventDefault();
    setEkleMesaji("");
    if (!yeniForm.ad_soyad.trim()) {
      setEkleMesaji("Ad soyad zorunlu.");
      return;
    }
    const yanit = await apiFetch("/musteriler", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ad_soyad: yeniForm.ad_soyad,
        telefon: yeniForm.telefon || null,
        email: yeniForm.email || null,
        notlar: yeniForm.notlar || null,
      }),
    });
    if (yanit.ok) {
      setYeniForm({ ad_soyad: "", telefon: "", email: "", notlar: "" });
      setEkleMesaji("Musteri eklendi.");
      listeyiYukle();
    } else {
      const detay = await yanit.json().catch(() => null);
      setEkleMesaji(detay?.detail || "Musteri eklenemedi.");
    }
  }

  async function notlariKaydet(musteriId) {
    setKartMesajlari({ ...kartMesajlari, [musteriId]: "" });
    const yanit = await apiFetch(`/musteriler/${musteriId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ notlar: notTaslaklari[musteriId] || "" }),
    });
    if (yanit.ok) {
      setKartMesajlari({ ...kartMesajlari, [musteriId]: "Kaydedildi." });
    } else {
      const detay = await yanit.json().catch(() => null);
      setKartMesajlari({
        ...kartMesajlari,
        [musteriId]: detay?.detail || "Kaydedilemedi.",
      });
    }
  }

  return (
    <div className="h-full overflow-y-auto">
      <h1>Musteriler</h1>
      <p className="bilgi-notu">
        Basit musteri defteri - su an bilet satisiyla otomatik iliskilendirilmiyor,
        sik giden bir yolcuyu isim/telefondan bulup notlarini gorebilmek icin.
      </p>

      <form className="musteri-arama" onSubmit={aramaGonder}>
        <input
          type="text"
          placeholder="Isim veya telefon ile ara"
          value={arama}
          onChange={(e) => setArama(e.target.value)}
        />
        <button type="submit">Ara</button>
      </form>

      <form className="gg-form musteri-ekle-formu" onSubmit={musteriEkle}>
        <h3>Yeni Musteri Ekle</h3>
        <label>
          Ad Soyad
          <input
            type="text"
            value={yeniForm.ad_soyad}
            onChange={(e) => setYeniForm({ ...yeniForm, ad_soyad: e.target.value })}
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
        <label>
          E-posta
          <input
            type="email"
            value={yeniForm.email}
            onChange={(e) => setYeniForm({ ...yeniForm, email: e.target.value })}
          />
        </label>
        <label>
          Not
          <textarea
            value={yeniForm.notlar}
            onChange={(e) => setYeniForm({ ...yeniForm, notlar: e.target.value })}
          />
        </label>
        <button type="submit">Ekle</button>
        {ekleMesaji && <p className="bilgi-notu">{ekleMesaji}</p>}
      </form>

      {yukleniyor && <p>Yukleniyor...</p>}
      {hata && <p className="hata-mesaji">{hata}</p>}

      {!yukleniyor && !hata && musteriler.length === 0 && (
        <p className="bilgi-notu">Musteri bulunamadi.</p>
      )}

      <div className="musteri-listesi">
        {musteriler.map((musteri) => (
          <div className="musteri-karti" key={musteri.id}>
            <strong>{musteri.ad_soyad}</strong>
            <span className="bilgi-notu">
              {musteri.telefon || "telefon yok"} · {musteri.email || "e-posta yok"}
            </span>
            <textarea
              value={notTaslaklari[musteri.id] ?? ""}
              onChange={(e) =>
                setNotTaslaklari({ ...notTaslaklari, [musteri.id]: e.target.value })
              }
              placeholder="Not ekle..."
            />
            <button onClick={() => notlariKaydet(musteri.id)}>Kaydet</button>
            {kartMesajlari[musteri.id] && (
              <p className="bilgi-notu">{kartMesajlari[musteri.id]}</p>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
