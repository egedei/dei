import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Plus } from "lucide-react";
import Modal from "../../components/Modal.jsx";
import FirmaFormu, { BOS_FORM, ModulSecici, formdanVeriye } from "./FirmaFormu.jsx";
import {
  Alan,
  BUTON,
  BUTON_IKINCIL,
  DavetKutusu,
  GIRDI,
  HUCRE,
  Hata,
  Kart,
  Rozet,
  Sayfa,
  Tablo,
  platformIstek,
  tarihSaat,
  tarihYaz,
  useYukle,
  Yukleniyor,
} from "./ortak.jsx";

const LISANS_ROZET = {
  gecerli: ["yesil", "Geçerli"],
  yakinda: ["sari", "Yakında bitiyor"],
  bitti: ["kirmizi", "Bitti"],
  tanimsiz: ["gri", "Süresiz"],
};

export default function Firmalar() {
  const [arama, setArama] = useState("");
  const [durum, setDurum] = useState("hepsi");
  const [aramaGecikmeli, setAramaGecikmeli] = useState("");
  const [yeniAcik, setYeniAcik] = useState(false);

  // Her tusta degil, yazmayi biraktiktan kisa sure sonra ara
  useEffect(() => {
    const zamanlayici = setTimeout(() => setAramaGecikmeli(arama), 300);
    return () => clearTimeout(zamanlayici);
  }, [arama]);

  const yol = `/firmalar?durum=${durum}&arama=${encodeURIComponent(aramaGecikmeli)}`;
  const { veri, hata, yukleniyor, yenile } = useYukle(yol);

  return (
    <Sayfa
      baslik="Firmalar"
      aciklama="Sistemi kullanan otobüs firmaları. Bir firmaya tıklayarak modüllerini, kullanıcılarını ve lisansını yönetebilirsiniz."
      sag={
        <button type="button" className={BUTON} onClick={() => setYeniAcik(true)}>
          <Plus size={16} /> Yeni firma
        </button>
      }
    >
      <Kart>
        <div className="mb-3 flex flex-wrap gap-2">
          <input
            type="search"
            placeholder="Firma ara..."
            value={arama}
            onChange={(e) => setArama(e.target.value)}
            className={`${GIRDI} max-w-xs`}
          />
          <select value={durum} onChange={(e) => setDurum(e.target.value)} className={`${GIRDI} max-w-[10rem]`}>
            <option value="hepsi">Tümü</option>
            <option value="aktif">Aktif</option>
            <option value="askida">Askıda</option>
          </select>
        </div>
        <Hata>{hata}</Hata>
        {yukleniyor && !veri ? (
          <Yukleniyor />
        ) : (
          <Tablo
            basliklar={["Firma", "Plan", "Durum", "Lisans", "Kullanıcı", "Sahip 2FA", "Bu ay bilet", "Son giriş"]}
            bos={veri && veri.length === 0 ? "Henüz firma yok." : null}
          >
            {(veri || []).map((f) => {
              const [renk, etiket] = LISANS_ROZET[f.lisans_durumu];
              return (
                <tr key={f.id} className="hover:bg-slate-50">
                  <td className={HUCRE}>
                    <Link to={`/platform/firmalar/${f.id}`} className="font-semibold text-blue-700">
                      {f.firma_adi}
                    </Link>
                    {f.bekleyen_davet > 0 && (
                      <span className="ml-2">
                        <Rozet renk="mavi">{f.bekleyen_davet} davet bekliyor</Rozet>
                      </span>
                    )}
                  </td>
                  <td className={HUCRE}>{f.plan}</td>
                  <td className={HUCRE}>
                    {f.aktif_mi ? <Rozet renk="yesil">Aktif</Rozet> : <Rozet renk="kirmizi">Askıda</Rozet>}
                  </td>
                  <td className={HUCRE}>
                    <Rozet renk={renk}>{etiket}</Rozet>
                    {f.lisans_bitis && (
                      <div className="mt-0.5 text-xs text-slate-500">{tarihYaz(f.lisans_bitis)}</div>
                    )}
                  </td>
                  <td className={HUCRE}>
                    {f.aktif_kullanici}
                    {f.maks_kullanici ? ` / ${f.maks_kullanici}` : ""}
                  </td>
                  <td className={HUCRE}>
                    {f.sahip_iki_adim_var ? <Rozet renk="yesil">Açık</Rozet> : <Rozet renk="sari">Kapalı</Rozet>}
                  </td>
                  <td className={HUCRE}>{f.ay_bilet}</td>
                  <td className={`${HUCRE} whitespace-nowrap text-xs text-slate-500`}>
                    {tarihSaat(f.son_giris)}
                  </td>
                </tr>
              );
            })}
          </Tablo>
        )}
      </Kart>

      {yeniAcik && (
        <YeniFirmaModal
          onKapat={() => setYeniAcik(false)}
          onOlustu={yenile}
        />
      )}
    </Sayfa>
  );
}

function YeniFirmaModal({ onKapat, onOlustu }) {
  const { veri: katalog } = useYukle("/modul-katalogu");
  const [firmaAdi, setFirmaAdi] = useState("");
  const [sahipAd, setSahipAd] = useState("");
  const [sahipEmail, setSahipEmail] = useState("");
  const [form, setForm] = useState(BOS_FORM);
  const [moduller, setModuller] = useState(null);
  const [hata, setHata] = useState("");
  const [bekle, setBekle] = useState(false);
  const [sonuc, setSonuc] = useState(null);

  const seciliModuller = moduller ?? katalog?.varsayilan_moduller ?? [];

  async function olustur(e) {
    e.preventDefault();
    setHata("");
    setBekle(true);
    try {
      const sonuc = await platformIstek("/firmalar", {
        method: "POST",
        govde: {
          firma_adi: firmaAdi,
          sahip_ad_soyad: sahipAd,
          sahip_email: sahipEmail,
          moduller: seciliModuller,
          ...formdanVeriye(form),
        },
      });
      setSonuc(sonuc);
      onOlustu();
    } catch (err) {
      setHata(err.message);
    } finally {
      setBekle(false);
    }
  }

  if (sonuc) {
    return (
      <Modal baslik={`${sonuc.firma.firma_adi} oluşturuldu`} onKapat={onKapat} genis>
        <p className="mt-0 text-sm text-slate-600">
          Firma hazır. Sahip hesabı henüz açılmadı; aşağıdaki bağlantıyı <b>{sonuc.davet.ad_soyad}</b>{" "}
          adlı kişiye iletin. Şifresini ve 2FA'sını kendisi belirleyecek.
        </p>
        <DavetKutusu davet={sonuc.davet} />
        <div className="mt-4 text-right">
          <Link to={`/platform/firmalar/${sonuc.firma.id}`} className={`${BUTON} no-underline`}>
            Firmaya git
          </Link>
        </div>
      </Modal>
    );
  }

  return (
    <Modal baslik="Yeni firma" aciklama="Firmayı ve ilk sahip hesabı için davet bağlantısını oluşturur." onKapat={onKapat} genis>
      <form onSubmit={olustur} className="space-y-4">
        <Hata>{hata}</Hata>
        <div className="grid gap-3 sm:grid-cols-2">
          <Alan etiket="Firma adı *" className="sm:col-span-2">
            <input className={GIRDI} value={firmaAdi} onChange={(e) => setFirmaAdi(e.target.value)} required minLength={2} />
          </Alan>
          <Alan etiket="Sahibin adı soyadı *">
            <input className={GIRDI} value={sahipAd} onChange={(e) => setSahipAd(e.target.value)} required minLength={2} />
          </Alan>
          <Alan etiket="Sahibin e-postası *" ipucu="Giriş için bu adres kullanılır.">
            <input type="email" className={GIRDI} value={sahipEmail} onChange={(e) => setSahipEmail(e.target.value)} required />
          </Alan>
        </div>

        <FirmaFormu deger={form} degistir={(alan, v) => setForm((f) => ({ ...f, [alan]: v }))} />

        <div>
          <div className="mb-2 text-xs font-semibold text-slate-600">Açık modüller</div>
          {katalog && (
            <ModulSecici katalog={katalog.moduller} secili={seciliModuller} degistir={setModuller} />
          )}
        </div>

        <div className="flex justify-end gap-2">
          <button type="button" className={BUTON_IKINCIL} onClick={onKapat}>
            Vazgeç
          </button>
          <button type="submit" className={BUTON} disabled={bekle}>
            {bekle ? "Oluşturuluyor..." : "Firmayı oluştur"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
