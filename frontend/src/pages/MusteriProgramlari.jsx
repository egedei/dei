import { useEffect, useState } from "react";
import { apiFetch } from "../api.js";
import { useAuth } from "../auth/AuthContext.jsx";
import Modal from "../components/Modal.jsx";

// 16 Eylul 2026 (konsolide frontend fazi, 4. modul): Musteri Programlari.
//
// 28 Eylul 2026 (Ege, "Musteri modulu" istegi, AskUserQuestion sonrasi
// netlesen karar - "eski Abonelik sistemini tamamen kaldir, yerine yenisini
// koy"): eskiden burada UC sekme vardi (Abonelik/Kara Liste/Sadakat).
// Abonelik (elle uyelik defteri, Abone modeli) ve Kara Liste sekmeleri
// KALDIRILDI - ikisinin de yerini ayri, ust duzey sayfalar aldi:
// - Abonelik -> Aboneler.jsx (/musteri/aboneler) - ama AYNI kavram DEGIL,
//   yeni sayfa GERCEK bilet gecmisinden otomatik hesaplanan bir "musteri
//   kaybi riski" (churn) tablosu (bkz. routers/musteri_analiz.py).
// - Kara Liste -> KaraListe.jsx (/musteri/karaliste) - AYNI backend'i
//   (gercek, zaten enforce edilen /kara-liste sistemi) kullanmaya devam
//   ediyor, sadece kendi rotasina yukseltildi.
// Sadece Sadakat (elle puan programi, farkli bir kavram) burada kaldi.
const TUM_SEKMELER = [{ anahtar: "sadakat", etiket: "Sadakat", yetki: "sadakat.goruntule" }];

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

export default function MusteriProgramlari() {
  const { user } = useAuth();
  const yetkilerim = user?.yetkiler || [];
  const yetkiVar = (k) => yetkilerim.includes(k);

  const gorulebilirSekmeler = TUM_SEKMELER.filter((s) => yetkiVar(s.yetki));
  const [gorunum, setGorunum] = useState(gorulebilirSekmeler[0]?.anahtar || "");

  return (
    <div className="h-full overflow-y-auto">
      <h1>Musteri Programlari</h1>
      <p className="bilgi-notu">
        Sadakat puan programi - temel Musteriler defterinden ayri, ozel amacli
        bir modul. Abonelik/Kara Liste yonetimi artik burada degil - sol
        menudeki "Musteri" basligi altindaki "Aboneler" ve "Kara Liste"
        sayfalarina tasindi.
      </p>

      <div className="sekme-cubugu">
        {gorulebilirSekmeler.map((sekme) => (
          <button
            key={sekme.anahtar}
            className={`sekme-butonu ${gorunum === sekme.anahtar ? "aktif" : ""}`}
            onClick={() => setGorunum(sekme.anahtar)}
          >
            {sekme.etiket}
          </button>
        ))}
      </div>

      {gorunum === "sadakat" && <SadakatSekmesi yazabilir={yetkiVar("sadakat.yonet")} />}
    </div>
  );
}

function SadakatSekmesi({ yazabilir }) {
  const [arama, setArama] = useState("");
  const [sonuclar, setSonuclar] = useState([]);
  const [ararken, setAraken] = useState(false);
  const [hata, setHata] = useState("");

  const [seciliMusteri, setSeciliMusteri] = useState(null);
  const [bakiye, setBakiye] = useState(null);
  const [hareketler, setHareketler] = useState([]);

  const [puanFormuAcikMi, setPuanFormuAcikMi] = useState(false);
  const [puanForm, setPuanForm] = useState({ puan: "", aciklama: "" });
  const [mesaj, setMesaj] = useState("");

  async function ara(e) {
    e.preventDefault();
    setHata("");
    if (!arama.trim()) return;
    setAraken(true);
    const parametreler = new URLSearchParams({ arama });
    const yanit = await apiFetch(`/musteriler?${parametreler}`);
    if (yanit.ok) {
      setSonuclar(await yanit.json());
    } else {
      const detay = await yanit.json().catch(() => null);
      setHata(detay?.detail || "Musteri aranamadi.");
    }
    setAraken(false);
  }

  async function musteriSec(musteri) {
    setSeciliMusteri(musteri);
    setMesaj("");
    setPuanForm({ puan: "", aciklama: "" });
    setPuanFormuAcikMi(false);
    await verileriYenile(musteri.id);
  }

  async function verileriYenile(musteriId) {
    const [bakiyeYaniti, hareketYaniti] = await Promise.all([
      apiFetch(`/sadakat/musteriler/${musteriId}/bakiye`),
      apiFetch(`/sadakat/musteriler/${musteriId}/hareketler`),
    ]);
    if (bakiyeYaniti.ok) setBakiye((await bakiyeYaniti.json()).bakiye);
    if (hareketYaniti.ok) setHareketler(await hareketYaniti.json());
  }

  async function puanEkle(e) {
    e.preventDefault();
    setMesaj("");
    const puanSayi = Number(puanForm.puan);
    if (!puanSayi) {
      setMesaj("Puan 0 olamaz.");
      return;
    }
    const yanit = await apiFetch("/sadakat/puan-ekle", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        musteri_id: seciliMusteri.id,
        puan: puanSayi,
        aciklama: puanForm.aciklama || null,
      }),
    });
    if (yanit.ok) {
      setMesaj("Puan hareketi eklendi.");
      setPuanForm({ puan: "", aciklama: "" });
      setPuanFormuAcikMi(false);
      verileriYenile(seciliMusteri.id);
    } else {
      const detay = await yanit.json().catch(() => null);
      setMesaj(detay?.detail || "Eklenemedi.");
    }
  }

  return (
    <div className="ayarlar-paneli">
      <h2>Sadakat Puan Programi</h2>
      <p className="bilgi-notu">
        Bir musteri secip puan bakiyesini/gecmisini gorebilir, gerekirse elle
        puan ekleyip/dusebilirsin (otomatik bilet-satisi kazanimi disinda,
        orn. bir jest/telafi).
      </p>

      <form className="musteri-arama" onSubmit={ara}>
        <input
          type="text"
          placeholder="Musteri adi ya da telefon ile ara"
          value={arama}
          onChange={(e) => setArama(e.target.value)}
        />
        <button type="submit">Ara</button>
      </form>
      {hata && <p className="hata-mesaji">{hata}</p>}
      {ararken && <p>Araniyor...</p>}

      {sonuclar.length > 0 && (
        <div className="tablo-sarici">
          <table className="rapor-tablosu">
            <thead>
              <tr>
                <th>Ad Soyad</th>
                <th>Telefon</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {sonuclar.map((m) => (
                <tr key={m.id}>
                  <td>{m.ad_soyad}</td>
                  <td>{m.telefon || "-"}</td>
                  <td>
                    <button type="button" onClick={() => musteriSec(m)}>
                      Sec
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {seciliMusteri && (
        <div className="yetki-grubu-karti yetki-grubu-duzenleme-alani">
          <div className="kasa-bakiye-satiri">
            <div className="kasa-bakiye-karti">
              <span className="kasa-bakiye-etiket">{seciliMusteri.ad_soyad}</span>
              <strong>{bakiye ?? "-"} puan</strong>
            </div>
            {yazabilir && (
              <div className="form-butonlari-yatay">
                <button type="button" className="birincil-buton" onClick={() => setPuanFormuAcikMi(true)}>
                  Puan Ekle / Dus
                </button>
              </div>
            )}
          </div>
          {mesaj && <p className="bilgi-notu">{mesaj}</p>}

          {hareketler.length === 0 && (
            <p className="bilgi-notu">Henuz puan hareketi yok.</p>
          )}
          {hareketler.length > 0 && (
            <div className="tablo-sarici">
              <table className="rapor-tablosu">
                <thead>
                  <tr>
                    <th>Tarih</th>
                    <th>Tur</th>
                    <th>Puan</th>
                    <th>Aciklama</th>
                  </tr>
                </thead>
                <tbody>
                  {hareketler.map((h) => (
                    <tr key={h.id}>
                      <td>{tarihiFormatla(h.olusturulma_tarihi)}</td>
                      <td>{h.tur === "kazanim" ? "Kazanim" : "Kullanim"}</td>
                      <td>{h.puan}</td>
                      <td>{h.aciklama || "-"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {puanFormuAcikMi && seciliMusteri && (
        <Modal
          baslik={`Puan Ekle / Dus - ${seciliMusteri.ad_soyad}`}
          onKapat={() => setPuanFormuAcikMi(false)}
        >
          <form onSubmit={puanEkle}>
            <label>
              Puan (dusmek icin negatif)
              <input
                type="number"
                value={puanForm.puan}
                onChange={(e) => setPuanForm({ ...puanForm, puan: e.target.value })}
              />
            </label>
            <label>
              Aciklama
              <input
                type="text"
                value={puanForm.aciklama}
                onChange={(e) => setPuanForm({ ...puanForm, aciklama: e.target.value })}
              />
            </label>
            <button type="submit">Kaydet</button>
          </form>
        </Modal>
      )}
    </div>
  );
}
