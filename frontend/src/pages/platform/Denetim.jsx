import { useState } from "react";
import {
  BUTON_IKINCIL,
  GIRDI,
  HUCRE,
  Hata,
  ISLEM_ETIKETLERI,
  Kart,
  Sayfa,
  Tablo,
  tarihSaat,
  useYukle,
  Yukleniyor,
} from "./ortak.jsx";

function detayMetni(detay) {
  return Object.entries(detay || {})
    .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(", ") || "—" : String(v)}`)
    .join(" · ");
}

// Platform yoneticilerinin yaptigi HER degistirici islem: kim, ne zaman, hangi firmaya, hangi IP.
export default function Denetim() {
  const [firmaId, setFirmaId] = useState("");
  const [islem, setIslem] = useState("");
  const { veri: firmalar } = useYukle("/firmalar");
  const yol = `/denetim?limit=300${firmaId ? `&firma_id=${firmaId}` : ""}${islem ? `&islem=${islem}` : ""}`;
  const { veri, hata, yukleniyor, yenile } = useYukle(yol);

  return (
    <Sayfa
      baslik="Denetim Kaydı"
      aciklama="Platform yönetiminde yapılan her işlem burada kayıtlıdır ve silinemez. Şifre, davet bağlantısı ve yolcu verisi kayda yazılmaz."
      sag={
        <button type="button" className={BUTON_IKINCIL} onClick={yenile}>
          Yenile
        </button>
      }
    >
      <Kart>
        <div className="mb-3 flex flex-wrap gap-2">
          <select className={`${GIRDI} max-w-xs`} value={firmaId} onChange={(e) => setFirmaId(e.target.value)}>
            <option value="">Tüm firmalar</option>
            {(firmalar || []).map((f) => (
              <option key={f.id} value={f.id}>
                {f.firma_adi}
              </option>
            ))}
          </select>
          <select className={`${GIRDI} max-w-xs`} value={islem} onChange={(e) => setIslem(e.target.value)}>
            <option value="">Tüm işlemler</option>
            {Object.entries(ISLEM_ETIKETLERI).map(([anahtar, etiket]) => (
              <option key={anahtar} value={anahtar}>
                {etiket}
              </option>
            ))}
          </select>
        </div>
        <Hata>{hata}</Hata>
        {yukleniyor && !veri ? (
          <Yukleniyor />
        ) : (
          <Tablo
            basliklar={["Zaman", "Yönetici", "İşlem", "Firma", "Ayrıntı", "IP"]}
            bos={veri && veri.length === 0 ? "Kayıt yok." : null}
          >
            {(veri || []).map((k) => (
              <tr key={k.id}>
                <td className={`${HUCRE} whitespace-nowrap text-xs text-slate-500`}>{tarihSaat(k.tarih)}</td>
                <td className={HUCRE}>{k.yonetici || "—"}</td>
                <td className={HUCRE}>{ISLEM_ETIKETLERI[k.islem] || k.islem}</td>
                <td className={HUCRE}>{k.firma_adi || "—"}</td>
                <td className={`${HUCRE} text-xs text-slate-500`}>{detayMetni(k.detay)}</td>
                <td className={`${HUCRE} whitespace-nowrap text-xs text-slate-400`}>{k.ip || "—"}</td>
              </tr>
            ))}
          </Tablo>
        )}
      </Kart>
    </Sayfa>
  );
}
