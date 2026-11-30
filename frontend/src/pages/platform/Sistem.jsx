import {
  BUTON_IKINCIL,
  HUCRE,
  Hata,
  Kart,
  Rozet,
  Sayfa,
  Tablo,
  bayt,
  tarihSaat,
  useYukle,
  Yukleniyor,
} from "./ortak.jsx";

function Satir({ etiket, children }) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-slate-100 py-2 text-sm last:border-0">
      <span className="text-slate-600">{etiket}</span>
      <span className="text-right text-slate-900">{children}</span>
    </div>
  );
}

function Durum({ tamam, acik = "Çalışıyor", kapali = "Sorun var" }) {
  return tamam ? <Rozet renk="yesil">{acik}</Rozet> : <Rozet renk="kirmizi">{kapali}</Rozet>;
}

export default function Sistem() {
  const { veri, hata, yukleniyor, yenile } = useYukle("/sistem");
  const { veri: yoneticiler } = useYukle("/yoneticiler");

  if (yukleniyor && !veri) return <Yukleniyor />;
  if (hata) return <Hata>{hata}</Hata>;
  if (!veri) return null;

  const yerel = veri.yerel_yedek;
  const dis = veri.dis_yedek;
  const disk = veri.disk;
  const diskYuzde = disk?.toplam ? Math.round((disk.kullanilan / disk.toplam) * 100) : null;

  return (
    <Sayfa
      baslik="Sistem"
      aciklama="Sunucunun sağlığı, yedekler ve güvenlik ayarları."
      sag={
        <button type="button" className={BUTON_IKINCIL} onClick={yenile}>
          Yenile
        </button>
      }
    >
      <div className="grid gap-4 lg:grid-cols-2">
        <Kart baslik="Servisler">
          <Satir etiket="Veritabanı (PostgreSQL)">
            <Durum tamam={veri.veritabani} />
          </Satir>
          <Satir etiket="Önbellek / kilitler (Redis)">
            <Durum tamam={veri.redis} />
          </Satir>
          <Satir etiket="Veritabanı şema sürümü">{veri.migration_surumu || "—"}</Satir>
          <Satir etiket="Sunucu saati">{tarihSaat(veri.sunucu_zamani)}</Satir>
        </Kart>

        <Kart baslik="Güvenlik ayarları">
          <Satir etiket="Canlı mod (API dokümanı kapalı)">
            <Durum tamam={veri.canli_mod} acik="Açık" kapali="Kapalı (geliştirme)" />
          </Satir>
          <Satir etiket="Genel istek sınırı (hız sınırı)">
            <Durum tamam={veri.hiz_siniri_aktif} acik="Açık" kapali="Kapalı" />
          </Satir>
          <Satir etiket="Giriş kaba kuvvet koruması">
            <Durum tamam={veri.giris_korumasi_aktif} acik="Açık" kapali="Kapalı" />
          </Satir>
        </Kart>

        <Kart baslik="Yedekler">
          <Satir etiket="Gecelik veritabanı dökümü">
            {yerel.var ? (
              <Rozet renk={yerel.yas_saat > 30 ? "kirmizi" : "yesil"}>{yerel.yas_saat} saat önce</Rozet>
            ) : (
              <Rozet renk="kirmizi">Bulunamadı</Rozet>
            )}
          </Satir>
          {yerel.var && (
            <Satir etiket="Son dosya">
              <span className="text-xs">
                {yerel.son_dosya} ({bayt(yerel.boyut)}) · toplam {yerel.adet} dosya
              </span>
            </Satir>
          )}
          <Satir etiket="Sunucu dışı şifreli kopya">
            {dis.durum === "tamam" ? (
              <Rozet renk={dis.yas_saat > 30 ? "kirmizi" : "yesil"}>{dis.yas_saat} saat önce</Rozet>
            ) : dis.durum === "hata" ? (
              <Rozet renk="kirmizi">Son çalışma hatalı</Rozet>
            ) : (
              <Rozet renk="gri">Bilgi yok</Rozet>
            )}
          </Satir>
          {dis.dosya && (
            <Satir etiket="Son kopya">
              <span className="text-xs">
                {dis.dosya} ({bayt(dis.boyut)}) · {tarihSaat(dis.tarih)}
              </span>
            </Satir>
          )}
          <p className="mb-0 mt-3 text-xs text-slate-400">
            Hetzner'in günlük sunucu görüntüsü (Backups) bu ekranda görünmez; Hetzner panelinden
            kontrol edilir. Ayda bir geri yükleme denemesi yapın.
          </p>
        </Kart>

        <Kart baslik="Disk">
          {disk && diskYuzde != null ? (
            <>
              <div className="mb-2 flex justify-between text-sm">
                <span className="text-slate-600">
                  {bayt(disk.kullanilan)} / {bayt(disk.toplam)}
                </span>
                <span className="font-semibold text-slate-900">%{diskYuzde}</span>
              </div>
              <div className="h-2.5 overflow-hidden rounded-full bg-slate-100">
                <div
                  className={`h-full ${diskYuzde > 85 ? "bg-red-500" : diskYuzde > 70 ? "bg-amber-500" : "bg-emerald-500"}`}
                  style={{ width: `${diskYuzde}%` }}
                />
              </div>
              <p className="mb-0 mt-2 text-xs text-slate-400">
                %85'i geçerse yer açın veya sunucu diskini büyütün.
              </p>
            </>
          ) : (
            <p className="m-0 text-sm text-slate-400">Disk bilgisi okunamadı.</p>
          )}
        </Kart>
      </div>

      <Kart baslik="Platform yöneticileri" className="mt-4">
        <Tablo basliklar={["Ad soyad", "E-posta", "Durum", "2FA", "Son giriş"]}>
          {(yoneticiler || []).map((y) => (
            <tr key={y.id}>
              <td className={HUCRE}>{y.ad_soyad}</td>
              <td className={HUCRE}>{y.email}</td>
              <td className={HUCRE}>
                {y.aktif_mi ? <Rozet renk="yesil">Aktif</Rozet> : <Rozet renk="gri">Pasif</Rozet>}
              </td>
              <td className={HUCRE}>
                {y.iki_adim_aktif ? <Rozet renk="yesil">Açık</Rozet> : <Rozet renk="kirmizi">Kapalı</Rozet>}
              </td>
              <td className={`${HUCRE} text-xs text-slate-500`}>{tarihSaat(y.son_giris)}</td>
            </tr>
          ))}
        </Tablo>
        <p className="mb-0 mt-3 text-xs text-slate-400">
          Yeni platform yöneticisi yalnızca sunucuda{" "}
          <code>scripts/platform_yoneticisi_olustur.py</code> ile eklenebilir (bilerek arayüzden
          yapılamaz).
        </p>
      </Kart>
    </Sayfa>
  );
}
