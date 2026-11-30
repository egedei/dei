import { useState } from "react";
import { AlertTriangle, ArrowLeft, ArrowRightLeft, Banknote, X } from "lucide-react";
import { useVeri } from "../context/VeriContext.jsx";
import { apiFetch } from "../api.js";
import ConfirmDialog from "../components/ui/ConfirmDialog.jsx";
import KoltukHaritasi from "../components/KoltukHaritasi.jsx";

// 25 Eylul 2026 (Ege, "Sistemin kriz yönetimi (Sefer İptali ve İadeler)
// süreçlerinde ciddi operasyonel ve UX açıkları var" istegi - madde 2 ve
// 4): eskiden bu ekran Seferler.jsx icindeki IptalBekleyenlerSekmesi
// fonksiyonuydu, sol menude bir yeri YOKTU (sadece /seferler?view=iptal-
// bekleyenler'e dogrudan link ile ulasiliyordu - bkz. Layout.jsx'teki bell
// dropdown "Incele ->" ve SeferOperasyonMerkezi.jsx'teki iptal toast'i,
// ikisi de bu sayfaya yonlendirecek sekilde guncellendi). Artik:
// (a) kendi route'u var (/satis/iade-degisim, Layout.jsx MENU_GRUPLARI'nda
//     "Satış" altinda, kirmizi rozetli),
// (b) veri kaynagi VeriContext'teki PAYLASILAN `iptalBekleyenBiletler`
//     (kendi local fetch'i YOK artik - bir islem sonrasi temelVerileriYukle()
//     ile hem bu sayfa hem Layout.jsx'teki rozet AYNI ANDA guncelleniyor),
// (c) aksiyon butonlari artik GERCEK is mantigi calistiriyor (asagida).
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

export default function IadeDegisim() {
  const { iptalBekleyenBiletler, seferler, araclar, iptalTakibiSonuclandir, biletSeferiDegistir } = useVeri();

  const [aciklama, setAciklama] = useState({}); // bilet_id -> metin
  const [hata, setHata] = useState({}); // bilet_id -> mesaj

  const [iadeOnayBileti, setIadeOnayBileti] = useState(null); // bilet objesi | null
  const [iadeIsleniyor, setIadeIsleniyor] = useState(false);

  const [degisimBileti, setDegisimBileti] = useState(null); // bilet objesi | null
  // 25 Eylul 2026, 2. tur (Ege, "Yeni Sefer Seç Modalı Evrimi" istegi):
  // modal artik 2 asamali - "liste" (Asama 1: aday seferler, kart/liste
  // gorunumu) ve "koltuk" (Asama 2-3: secilen seferin Koltuk Haritasi,
  // gorevli BOS bir koltuk secene kadar "Onayla ve Aktar" pasif).
  const [degisimAsama, setDegisimAsama] = useState("liste"); // "liste" | "koltuk"
  // sefer.id -> koltuk dizisi | "hata" | (henuz yoksa: yukleniyor sayilir)
  const [degisimSecenekKoltuklari, setDegisimSecenekKoltuklari] = useState({});
  const [degisimSeciliSeferId, setDegisimSeciliSeferId] = useState(null);
  const [degisimSeciliKoltukNo, setDegisimSeciliKoltukNo] = useState(null);
  const [degisimIsleniyor, setDegisimIsleniyor] = useState(false);
  const [degisimHata, setDegisimHata] = useState("");

  function iadeOnayiniAc(bilet) {
    setHata((onceki) => ({ ...onceki, [bilet.id]: "" }));
    setIadeOnayBileti(bilet);
  }

  async function iadeyiOnayla() {
    if (!iadeOnayBileti) return;
    setIadeIsleniyor(true);
    try {
      await iptalTakibiSonuclandir(iadeOnayBileti.id, "iade_edildi", aciklama[iadeOnayBileti.id] || null);
      setIadeOnayBileti(null);
    } catch (e) {
      setHata((onceki) => ({ ...onceki, [iadeOnayBileti.id]: e.message }));
      setIadeOnayBileti(null);
    } finally {
      setIadeIsleniyor(false);
    }
  }

  // "Aynı güzergahta (aynı Hat ID) olan GELECEK TARİHLİ seferler" - iptal
  // edilen eski seferin hat_id'sini VeriContext'teki paylasilan `seferler`
  // listesinden buluyoruz (iptal edilmis sefer de listede duruyor, sadece
  // durum="iptal" - bkz. routers/operasyon.py::sefer_iptal_et, SILINMIYOR).
  function digerSeferSecenekleri(bilet) {
    if (!bilet) return [];
    const eskiSefer = seferler.find((s) => s.id === bilet.sefer_id);
    if (!eskiSefer) return [];
    const simdi = Date.now();
    return seferler
      .filter(
        (s) =>
          s.hat_id === eskiSefer.hat_id &&
          s.id !== eskiSefer.id &&
          s.durum !== "iptal" &&
          new Date(s.kalkis_zamani).getTime() > simdi
      )
      .sort((a, b) => new Date(a.kalkis_zamani) - new Date(b.kalkis_zamani));
  }

  // Modal acilir acilmaz, Asama 1'deki her aday sefer icin "Boş: N Koltuk"
  // sayisini gosterebilmek icin koltuk haritalarini PARALEL cekiyoruz -
  // ayni veri, kullanici bir karta tikladiginda Asama 2'nin Koltuk
  // Haritasi'nda TEKRAR FETCH ETMEDEN dogrudan kullaniliyor (cache).
  async function degisimModaliniAc(bilet) {
    setDegisimHata("");
    setDegisimAsama("liste");
    setDegisimSeciliSeferId(null);
    setDegisimSeciliKoltukNo(null);
    setDegisimSecenekKoltuklari({});
    setDegisimBileti(bilet);

    const secenekler = digerSeferSecenekleri(bilet);
    if (secenekler.length === 0) return;

    const girdiler = await Promise.all(
      secenekler
        .filter((sefer) => sefer.arac_id)
        .map(async (sefer) => {
          try {
            const yanit = await apiFetch(`/seferler/${sefer.id}/koltuklar`);
            if (!yanit.ok) return [sefer.id, "hata"];
            return [sefer.id, await yanit.json()];
          } catch {
            return [sefer.id, "hata"];
          }
        })
    );
    setDegisimSecenekKoltuklari((onceki) => ({ ...onceki, ...Object.fromEntries(girdiler) }));
  }

  function seferKartinaTiklandi(sefer) {
    const koltukVerisi = degisimSecenekKoltuklari[sefer.id];
    if (!sefer.arac_id || !koltukVerisi || koltukVerisi === "hata") return;
    setDegisimSeciliSeferId(sefer.id);
    setDegisimSeciliKoltukNo(null);
    setDegisimHata("");
    setDegisimAsama("koltuk");
  }

  function koltukListesineDon() {
    setDegisimAsama("liste");
    setDegisimSeciliSeferId(null);
    setDegisimSeciliKoltukNo(null);
    setDegisimHata("");
  }

  // Asama 2 (Koltuk Haritasi): sadece BOS koltuklar tiklanabilir/secilebilir
  // - satilmis/kilitli/rezerve koltuklar burada salt-goruntu (islenemez).
  function degisimKoltukSinifiBelirle(koltuk) {
    if (koltuk.koltuk_no === degisimSeciliKoltukNo) {
      return "border-indigo-600 bg-indigo-600 text-white shadow-sm";
    }
    if (koltuk.durum === "bos") {
      return "border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50";
    }
    if (koltuk.durum === "kilitli") {
      return "border-transparent bg-amber-500 text-white shadow-sm cursor-not-allowed";
    }
    return "border-slate-300 bg-slate-100 text-slate-500 cursor-not-allowed";
  }

  function degisimKoltukTiklandi(koltuk) {
    if (koltuk.durum !== "bos") return;
    setDegisimSeciliKoltukNo((onceki) => (onceki === koltuk.koltuk_no ? null : koltuk.koltuk_no));
  }

  // Asama 3 (Manuel Atama): koltuk secilmeden buton hic cagirilamaz zaten
  // (disabled), ama guard yine de burada.
  async function degisimiOnayla() {
    if (!degisimBileti || !degisimSeciliSeferId || !degisimSeciliKoltukNo) return;
    setDegisimIsleniyor(true);
    setDegisimHata("");
    try {
      await biletSeferiDegistir(degisimBileti.id, degisimSeciliSeferId, degisimSeciliKoltukNo);
      setDegisimBileti(null);
    } catch (e) {
      setDegisimHata(e.message);
    } finally {
      setDegisimIsleniyor(false);
    }
  }

  return (
    <div className="mx-auto h-full max-w-6xl overflow-y-auto px-6 pb-6">
      <h1 className="text-xl font-bold text-slate-900">İade ve Değişim</h1>
      <p className="mt-1 text-sm text-slate-500">
        İptal edilen seferlerdeki biletlerden, yolcusuyla henüz iletişime geçilip sonuçlandırılmamış (iade / başka
        sefere yönlendirme) olanlar. Yolcuyu aradıktan sonra bir aksiyon seçin - liste otomatik güncellenir.
      </p>

      {iptalBekleyenBiletler.length === 0 && (
        <div className="mt-6 rounded-xl border border-slate-100 bg-white p-6 text-sm text-slate-500 shadow-sm">
          Şu an aranması gereken, aksiyon bekleyen bir yolcu yok.
        </div>
      )}

      {iptalBekleyenBiletler.length > 0 && (
        <div className="mt-6 overflow-hidden rounded-xl border border-slate-100 bg-white shadow-sm">
          <table className="rapor-tablosu">
            <thead>
              <tr>
                <th>Sefer</th>
                <th>Bilet No</th>
                <th>Yolcu</th>
                <th>Telefon</th>
                <th>Kanal</th>
                <th>Fiyat</th>
                <th>Not</th>
                <th>Aksiyon</th>
              </tr>
            </thead>
            <tbody>
              {iptalBekleyenBiletler.map((bilet) => (
                <tr key={bilet.id}>
                  <td>
                    {bilet.hat_adi}
                    <br />
                    <span className="bilgi-notu">{tarihiFormatla(bilet.sefer_kalkis_zamani)}</span>
                  </td>
                  <td>{bilet.bilet_no}</td>
                  <td>{bilet.yolcu_ad_soyad}</td>
                  <td>{bilet.yolcu_telefon || "—"}</td>
                  <td>{bilet.kanal === "online" ? "Online" : "Gişe"}</td>
                  <td>{bilet.fiyat} TL</td>
                  <td>
                    <input
                      type="text"
                      placeholder="not (opsiyonel)"
                      value={aciklama[bilet.id] || ""}
                      onChange={(e) =>
                        setAciklama((onceki) => ({
                          ...onceki,
                          [bilet.id]: e.target.value,
                        }))
                      }
                    />
                  </td>
                  <td>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => iadeOnayiniAc(bilet)}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 shadow-sm transition-colors hover:bg-slate-50"
                      >
                        <Banknote size={13} strokeWidth={2.2} />
                        İade Edildi
                      </button>
                      <button
                        type="button"
                        onClick={() => degisimModaliniAc(bilet)}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 shadow-sm transition-colors hover:bg-slate-50"
                      >
                        <ArrowRightLeft size={13} strokeWidth={2.2} />
                        Sefer Değiştirildi
                      </button>
                    </div>
                    {hata[bilet.id] && <p className="hata-mesaji">{hata[bilet.id]}</p>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* "İade Edildi" onayi - ONEMLI: para hareketi (Kasa gider kaydi)
          bilet IPTAL EDILDIGI ANDA zaten otomatik islenmisti (bkz.
          routers/bilet.py::_bileti_iptal_et), bu yuzden burada Ege'nin
          istegindeki gibi AYRICA bir Kasa kaydi OLUSTURULMUYOR - ikinci kez
          islenirse tutar cift sayilir. Bu modal SADECE "yolcuyla iletisime
          gecildi, konu kapandi" takibini isaretliyor - metin bunu acikca
          belirtiyor. */}
      <ConfirmDialog
        isOpen={!!iadeOnayBileti}
        title="İade Edildi Olarak İşaretle"
        message={
          iadeOnayBileti
            ? `${iadeOnayBileti.yolcu_ad_soyad} - ${iadeOnayBileti.fiyat} TL. Bu tutar, sefer iptal edildiği anda Kasa'ya gider olarak otomatik işlenmişti; bu adım sadece yolcuyla iletişime geçildiğini ve konunun kapandığını işaretler.`
            : ""
        }
        confirmLabel="Onayla, İşaretle"
        destructive={false}
        isLoading={iadeIsleniyor}
        onConfirm={iadeyiOnayla}
        onCancel={() => setIadeOnayBileti(null)}
      />

      {/* "Sefer Değiştirildi" - Yeni Sefer Sec modali. 25 Eylul 2026, 2. tur
          (Ege, "Yeni Sefer Seç Modalı Evrimi" istegi): eskiden tek asamalik
          bir radio-buton listesiydi (sadece tarih, secilince dogrudan
          otomatik-koltuk aktarim yapiliyordu) - artik 2 asamali:
          Asama 1 = sefer karti secimi (saat/plaka/bos koltuk sayisi),
          Asama 2-3 = KoltukHaritasi uzerinden ELLE bos koltuk secimi,
          secilmeden "Onayla ve Aktar" pasif kaliyor. */}
      {degisimBileti && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          onClick={degisimIsleniyor ? undefined : () => setDegisimBileti(null)}
        >
          <div
            className={`w-full rounded-xl bg-white p-5 shadow-xl ${
              degisimAsama === "koltuk" ? "max-w-lg" : "max-w-md"
            }`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                {degisimAsama === "koltuk" && (
                  <button
                    type="button"
                    onClick={koltukListesineDon}
                    disabled={degisimIsleniyor}
                    className="mb-1.5 inline-flex items-center gap-1 text-xs font-semibold text-slate-400 transition-colors hover:text-slate-600 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <ArrowLeft size={13} strokeWidth={2.4} />
                    Sefer listesine dön
                  </button>
                )}
                <h3 className="text-sm font-bold text-slate-900">
                  {degisimAsama === "koltuk" ? "Koltuk Seç" : "Yeni Sefer Seç"}
                </h3>
                <p className="mt-1 text-sm text-slate-500">
                  {degisimAsama === "koltuk"
                    ? "Boş (beyaz) bir koltuğa tıklayarak yolcuyu bu sefere aktarın."
                    : `${degisimBileti.yolcu_ad_soyad} - ${degisimBileti.hat_adi} hattında, aynı güzergahtaki gelecek tarihli bir sefere aktarın.`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDegisimBileti(null)}
                disabled={degisimIsleniyor}
                className="shrink-0 rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <X size={16} />
              </button>
            </div>

            {degisimAsama === "liste" &&
              (digerSeferSecenekleri(degisimBileti).length === 0 ? (
                <div className="mt-4 flex items-start gap-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-700">
                  <AlertTriangle size={16} strokeWidth={2.2} className="mt-0.5 shrink-0" />
                  <span>
                    Bu hatta, ileri tarihli başka bir sefer bulunamadı. Önce Seferler ekranından yeni bir sefer
                    oluşturun.
                  </span>
                </div>
              ) : (
                <div className="mt-4 max-h-72 space-y-1.5 overflow-y-auto">
                  {digerSeferSecenekleri(degisimBileti).map((sefer) => {
                    const arac = araclar.find((a) => a.id === sefer.arac_id);
                    const koltukVerisi = degisimSecenekKoltuklari[sefer.id];
                    const bosSayisi =
                      koltukVerisi && koltukVerisi !== "hata"
                        ? koltukVerisi.filter((k) => k.durum === "bos").length
                        : null;
                    const arizali = !sefer.arac_id || koltukVerisi === "hata";
                    const dolu = bosSayisi === 0;
                    const saat = new Date(sefer.kalkis_zamani).toLocaleTimeString("tr-TR", {
                      hour: "2-digit",
                      minute: "2-digit",
                      hour12: false,
                    });
                    const tarih = new Date(sefer.kalkis_zamani).toLocaleDateString("tr-TR", {
                      day: "2-digit",
                      month: "2-digit",
                      year: "numeric",
                    });
                    return (
                      <button
                        key={sefer.id}
                        type="button"
                        disabled={arizali || dolu || !koltukVerisi}
                        onClick={() => seferKartinaTiklandi(sefer)}
                        className="flex w-full items-center justify-between rounded-md border border-slate-200 px-3 py-2.5 text-left text-sm transition-colors hover:border-indigo-300 hover:bg-indigo-50 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:border-slate-200 disabled:hover:bg-white"
                      >
                        <div>
                          <div className="font-medium text-slate-700">
                            {tarih} · Saat: {saat}
                          </div>
                          <div className="mt-0.5 text-xs text-slate-500">
                            Plaka: {arac?.plaka || "atanmadı"}
                            {" · "}
                            Boş:{" "}
                            {arizali
                              ? "—"
                              : !koltukVerisi
                                ? "…"
                                : `${bosSayisi} Koltuk`}
                          </div>
                        </div>
                        <ArrowRightLeft size={14} strokeWidth={2.2} className="shrink-0 text-slate-300" />
                      </button>
                    );
                  })}
                </div>
              ))}

            {degisimAsama === "koltuk" && (
              <div className="mt-4">
                {degisimSecenekKoltuklari[degisimSeciliSeferId] &&
                degisimSecenekKoltuklari[degisimSeciliSeferId] !== "hata" ? (
                  <KoltukHaritasi
                    koltuklar={degisimSecenekKoltuklari[degisimSeciliSeferId]}
                    sinifBelirle={degisimKoltukSinifiBelirle}
                    onKoltukTiklandi={degisimKoltukTiklandi}
                    kompakt
                  />
                ) : (
                  <p className="text-sm text-slate-500">Yükleniyor...</p>
                )}
              </div>
            )}

            {degisimHata && <p className="hata-mesaji mt-3">{degisimHata}</p>}

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                disabled={degisimIsleniyor}
                onClick={() => setDegisimBileti(null)}
                className="appearance-none rounded-md border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-600 shadow-sm transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Vazgeç
              </button>
              {degisimAsama === "koltuk" && (
                <button
                  type="button"
                  disabled={degisimIsleniyor || !degisimSeciliKoltukNo}
                  onClick={degisimiOnayla}
                  className="appearance-none rounded-md border-0 bg-blue-600 px-3.5 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {degisimIsleniyor ? "İşleniyor..." : "Onayla ve Aktar"}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
