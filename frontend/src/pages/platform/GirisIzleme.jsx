import { useState } from "react";
import {
  BUTON_IKINCIL,
  GIRDI,
  HUCRE,
  Hata,
  Kart,
  Rozet,
  Sayfa,
  Tablo,
  tarihSaat,
  useYukle,
  Yukleniyor,
} from "./ortak.jsx";

const OLAY_ETIKETLERI = {
  basarili: ["yesil", "Başarılı giriş"],
  hatali_sifre: ["kirmizi", "Hatalı şifre"],
  kullanici_yok: ["kirmizi", "Kullanıcı yok"],
  hesap_kilitli: ["kirmizi", "Hesap kilitli"],
  hesap_pasif: ["sari", "Hesap pasif"],
  firma_askida: ["sari", "Firma askıda"],
  ikinci_adim_bekl: ["gri", "2FA kodu bekleniyor"],
  ikinci_adim_hata: ["kirmizi", "Hatalı 2FA kodu"],
};

// Tum firmalarin giris denemeleri: saldirgan taramasi / kaba kuvvet denemesi burada gorunur.
export default function GirisIzleme() {
  const [sadeceBasarisiz, setSadeceBasarisiz] = useState(true);
  const [firmaId, setFirmaId] = useState("");
  const { veri: firmalar } = useYukle("/firmalar");
  const yol = `/giris-denemeleri?sadece_basarisiz=${sadeceBasarisiz}${firmaId ? `&firma_id=${firmaId}` : ""}`;
  const { veri, hata, yukleniyor, yenile } = useYukle(yol);

  return (
    <Sayfa
      baslik="Giriş İzleme"
      aciklama="Tüm firmaların giriş denemeleri. Aynı e-posta ya da çok sayıda farklı hesaba art arda başarısız deneme, saldırı belirtisi olabilir. IP adresi tutulmaz."
      sag={
        <button type="button" className={BUTON_IKINCIL} onClick={yenile}>
          Yenile
        </button>
      }
    >
      <Kart>
        <div className="mb-3 flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input type="checkbox" checked={sadeceBasarisiz} onChange={(e) => setSadeceBasarisiz(e.target.checked)} />
            Sadece başarısız denemeler
          </label>
          <select className={`${GIRDI} max-w-xs`} value={firmaId} onChange={(e) => setFirmaId(e.target.value)}>
            <option value="">Tüm firmalar</option>
            {(firmalar || []).map((f) => (
              <option key={f.id} value={f.id}>
                {f.firma_adi}
              </option>
            ))}
          </select>
        </div>
        <Hata>{hata}</Hata>
        {yukleniyor && !veri ? (
          <Yukleniyor />
        ) : (
          <Tablo
            basliklar={["Zaman", "Firma", "E-posta", "Sonuç"]}
            bos={veri && veri.length === 0 ? "Kayıt yok." : null}
          >
            {(veri || []).map((s) => {
              const [renk, etiket] = OLAY_ETIKETLERI[s.olay_tipi] || ["gri", s.olay_tipi];
              return (
                <tr key={s.id}>
                  <td className={`${HUCRE} whitespace-nowrap text-xs text-slate-500`}>{tarihSaat(s.tarih)}</td>
                  <td className={HUCRE}>{s.firma_adi || "—"}</td>
                  <td className={HUCRE}>{s.email}</td>
                  <td className={HUCRE}>
                    <Rozet renk={renk}>{etiket}</Rozet>
                  </td>
                </tr>
              );
            })}
          </Tablo>
        )}
      </Kart>
    </Sayfa>
  );
}
