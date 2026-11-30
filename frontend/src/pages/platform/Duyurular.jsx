import { useState } from "react";
import {
  Alan,
  BUTON,
  Basari,
  GIRDI,
  HUCRE,
  Hata,
  Kart,
  Sayfa,
  Tablo,
  platformIstek,
  tarihSaat,
  useYukle,
} from "./ortak.jsx";

// Tum (ya da secilen) firmalarin duyuru panosuna ayni duyuruyu birakir.
export default function Duyurular() {
  const { veri: gonderilenler, yenile } = useYukle("/duyurular");
  const { veri: firmalar } = useYukle("/firmalar?durum=aktif");
  const [baslik, setBaslik] = useState("");
  const [icerik, setIcerik] = useState("");
  const [hedef, setHedef] = useState("hepsi");
  const [secili, setSecili] = useState([]);
  const [hata, setHata] = useState("");
  const [basari, setBasari] = useState("");
  const [bekle, setBekle] = useState(false);

  async function gonder(e) {
    e.preventDefault();
    setHata("");
    setBasari("");
    if (hedef === "secili" && secili.length === 0) {
      setHata("En az bir firma seçin.");
      return;
    }
    if (!window.confirm("Duyuru firmaların duyuru panosuna eklenecek. Gönderilsin mi?")) return;
    setBekle(true);
    try {
      const sonuc = await platformIstek("/duyurular", {
        method: "POST",
        govde: { baslik, icerik, firma_idleri: hedef === "secili" ? secili : null },
      });
      setBasari(`Duyuru ${sonuc.gonderilen_firma} firmaya gönderildi.`);
      setBaslik("");
      setIcerik("");
      yenile();
    } catch (err) {
      setHata(err.message);
    } finally {
      setBekle(false);
    }
  }

  function seciliDegistir(id, acik) {
    setSecili((onceki) => (acik ? [...onceki, id] : onceki.filter((x) => x !== id)));
  }

  return (
    <Sayfa
      baslik="Duyurular"
      aciklama="Firmalara toplu duyuru gönderin (planlı bakım, yeni özellik, önemli uyarı). Duyuru, firmanın kendi duyuru panosunda görünür."
    >
      <div className="grid gap-4 lg:grid-cols-2">
        <Kart baslik="Yeni duyuru">
          <form onSubmit={gonder} className="space-y-3">
            <Hata>{hata}</Hata>
            <Basari>{basari}</Basari>
            <Alan etiket="Başlık">
              <input className={GIRDI} value={baslik} onChange={(e) => setBaslik(e.target.value)} required minLength={2} />
            </Alan>
            <Alan etiket="İçerik">
              <textarea className={GIRDI} rows={5} value={icerik} onChange={(e) => setIcerik(e.target.value)} required minLength={2} />
            </Alan>
            <Alan etiket="Kime">
              <select className={GIRDI} value={hedef} onChange={(e) => setHedef(e.target.value)}>
                <option value="hepsi">Tüm aktif firmalar</option>
                <option value="secili">Seçtiğim firmalar</option>
              </select>
            </Alan>
            {hedef === "secili" && (
              <div className="max-h-48 space-y-1 overflow-y-auto rounded-md border border-slate-200 p-2">
                {(firmalar || []).map((f) => (
                  <label key={f.id} className="flex items-center gap-2 text-sm text-slate-700">
                    <input
                      type="checkbox"
                      checked={secili.includes(f.id)}
                      onChange={(e) => seciliDegistir(f.id, e.target.checked)}
                    />
                    {f.firma_adi}
                  </label>
                ))}
              </div>
            )}
            <div className="text-right">
              <button type="submit" className={BUTON} disabled={bekle}>
                {bekle ? "Gönderiliyor..." : "Duyuruyu gönder"}
              </button>
            </div>
          </form>
        </Kart>

        <Kart baslik="Gönderilenler">
          <Tablo
            basliklar={["Zaman", "Başlık", "Firma"]}
            bos={gonderilenler && gonderilenler.length === 0 ? "Henüz duyuru gönderilmedi." : null}
          >
            {(gonderilenler || []).map((d, i) => (
              <tr key={`${d.baslik}-${d.tarih}-${i}`}>
                <td className={`${HUCRE} whitespace-nowrap text-xs text-slate-500`}>{tarihSaat(d.tarih)}</td>
                <td className={HUCRE}>
                  <div className="font-semibold">{d.baslik}</div>
                  <div className="text-xs text-slate-500">{d.icerik.slice(0, 80)}{d.icerik.length > 80 ? "…" : ""}</div>
                </td>
                <td className={HUCRE}>{d.firma_sayisi}</td>
              </tr>
            ))}
          </Tablo>
        </Kart>
      </div>
    </Sayfa>
  );
}
