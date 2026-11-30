import { Link } from "react-router-dom";
import {
  BUTON_IKINCIL,
  Hata,
  ISLEM_ETIKETLERI,
  Kart,
  Rozet,
  Sayfa,
  bayt,
  tarihSaat,
  tarihYaz,
  useYukle,
  Yukleniyor,
} from "./ortak.jsx";

function Istatistik({ etiket, deger, alt, renk = "text-slate-900" }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">{etiket}</div>
      <div className={`mt-1 text-2xl font-semibold ${renk}`}>{deger}</div>
      {alt && <div className="mt-0.5 text-xs text-slate-500">{alt}</div>}
    </div>
  );
}

// Yedek yasi: gecelik yedek 24 saatte bir alinir; 30 saati asarsa sorun var demektir.
function yedekRozeti(durum, yasSaat) {
  if (durum === "hata") return <Rozet renk="kirmizi">Hata</Rozet>;
  if (durum === "bilinmiyor") return <Rozet renk="gri">Bilinmiyor</Rozet>;
  if (yasSaat != null && yasSaat > 30) return <Rozet renk="kirmizi">Eski ({yasSaat} saat)</Rozet>;
  return <Rozet renk="yesil">Güncel ({yasSaat ?? "?"} saat önce)</Rozet>;
}

export default function Ozet() {
  const { veri, hata, yukleniyor, yenile } = useYukle("/ozet");

  if (yukleniyor) return <Yukleniyor />;
  if (hata) return <Hata>{hata}</Hata>;
  if (!veri) return null;

  const yerel = veri.yerel_yedek;
  const dis = veri.dis_yedek;
  const sorunlar = [];
  if (veri.lisans_uyarilari.length) sorunlar.push(`${veri.lisans_uyarilari.length} firmanın lisansı bitiyor/bitti`);
  if (veri.sahibi_2fa_olmayan_firmalar.length)
    sorunlar.push(`${veri.sahibi_2fa_olmayan_firmalar.length} firmanın sahibinde 2FA kapalı`);
  if (veri.son_24_saat.kilitlenen_hesap) sorunlar.push(`${veri.son_24_saat.kilitlenen_hesap} hesap kilitlendi (son 24 saat)`);
  if (dis.durum === "hata") sorunlar.push("Sunucu dışı yedek son çalışmada HATA verdi");
  if (!yerel.var) sorunlar.push("Gecelik yedek dosyası bulunamadı");

  return (
    <Sayfa
      baslik="Özet"
      aciklama="Tüm firmaların genel durumu. Yolcu ve bilet detayı bu panelde görünmez, yalnızca sayılar."
      sag={
        <button type="button" className={BUTON_IKINCIL} onClick={yenile}>
          Yenile
        </button>
      }
    >
      {sorunlar.length > 0 ? (
        <div className="mb-4 rounded-xl border border-amber-300 bg-amber-50 p-4">
          <div className="mb-1 text-sm font-semibold text-amber-900">Dikkat edilmesi gerekenler</div>
          <ul className="m-0 list-disc pl-5 text-sm text-amber-900">
            {sorunlar.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ul>
        </div>
      ) : (
        <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
          Şu an dikkat gerektiren bir durum yok.
        </div>
      )}

      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Istatistik
          etiket="Firmalar"
          deger={veri.firma.aktif}
          alt={`${veri.firma.askida} askıda · ${veri.firma.deneme} deneme planında`}
        />
        <Istatistik
          etiket="Aktif kullanıcı"
          deger={veri.kullanici.aktif}
          alt={`%${Math.round(veri.kullanici.iki_adim_orani * 100)} 2FA kullanıyor`}
        />
        <Istatistik etiket="Bugünkü bilet" deger={veri.bilet.bugun} alt={`Bu ay: ${veri.bilet.bu_ay}`} />
        <Istatistik
          etiket="Online kanal (bu ay)"
          deger={veri.bilet.bu_ay_online}
          alt="obilet, Turna vb. entegrasyonu sonrası dolacak"
        />
      </div>

      <div className="mb-4 grid gap-3 lg:grid-cols-2">
        <Kart baslik="Yedekleme">
          <div className="space-y-3 text-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-600">Gecelik veritabanı dökümü</span>
              {yerel.var ? yedekRozeti("tamam", yerel.yas_saat) : <Rozet renk="kirmizi">Yok</Rozet>}
            </div>
            {yerel.var && (
              <div className="text-xs text-slate-500">
                {yerel.son_dosya} · {bayt(yerel.boyut)} · {yerel.adet} dosya saklanıyor
              </div>
            )}
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-600">Sunucu dışı şifreli kopya (Storage Box)</span>
              {yedekRozeti(dis.durum, dis.yas_saat)}
            </div>
            {dis.dosya && (
              <div className="text-xs text-slate-500">
                {dis.dosya} · {bayt(dis.boyut)} · {tarihSaat(dis.tarih)}
              </div>
            )}
          </div>
        </Kart>

        <Kart baslik="Güvenlik (son 24 saat)">
          <div className="grid grid-cols-2 gap-3 text-sm">
            <div>
              <div className="text-2xl font-semibold text-slate-900">
                {veri.son_24_saat.basarisiz_giris}
              </div>
              <div className="text-xs text-slate-500">başarısız giriş denemesi</div>
            </div>
            <div>
              <div className="text-2xl font-semibold text-slate-900">
                {veri.son_24_saat.kilitlenen_hesap}
              </div>
              <div className="text-xs text-slate-500">kilitlenen hesap</div>
            </div>
          </div>
          <Link to="/platform/giris-izleme" className="mt-3 inline-block text-xs text-blue-700">
            Giriş izlemeye git →
          </Link>
        </Kart>
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        <Kart baslik="Lisans uyarıları">
          {veri.lisans_uyarilari.length === 0 ? (
            <p className="m-0 text-sm text-slate-400">Yaklaşan ya da biten lisans yok.</p>
          ) : (
            <ul className="m-0 list-none space-y-2 p-0 text-sm">
              {veri.lisans_uyarilari.map((l) => (
                <li key={l.id} className="flex items-center justify-between gap-2">
                  <Link to={`/platform/firmalar/${l.id}`} className="text-blue-700">
                    {l.firma_adi}
                  </Link>
                  <span className="flex items-center gap-2">
                    <span className="text-xs text-slate-500">{tarihYaz(l.lisans_bitis)}</span>
                    <Rozet renk={l.durum === "bitti" ? "kirmizi" : "sari"}>
                      {l.durum === "bitti" ? "Bitti" : "Yakında"}
                    </Rozet>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Kart>

        <Kart baslik="Son işlemler" sag={<Link to="/platform/denetim" className="text-xs text-blue-700">Tümü →</Link>}>
          {veri.son_islemler.length === 0 ? (
            <p className="m-0 text-sm text-slate-400">Henüz işlem yok.</p>
          ) : (
            <ul className="m-0 list-none space-y-2 p-0 text-sm">
              {veri.son_islemler.map((i) => (
                <li key={i.id} className="flex items-center justify-between gap-2">
                  <span className="text-slate-800">{ISLEM_ETIKETLERI[i.islem] || i.islem}</span>
                  <span className="text-xs text-slate-500">{tarihSaat(i.tarih)}</span>
                </li>
              ))}
            </ul>
          )}
        </Kart>
      </div>
    </Sayfa>
  );
}
