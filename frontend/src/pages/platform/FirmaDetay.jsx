import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import Modal from "../../components/Modal.jsx";
import FirmaFormu, { ModulSecici, firmadanForma, formdanVeriye } from "./FirmaFormu.jsx";
import {
  Alan,
  BUTON,
  BUTON_IKINCIL,
  BUTON_KUCUK,
  BUTON_TEHLIKE,
  Basari,
  DavetKutusu,
  GIRDI,
  HUCRE,
  Hata,
  ISLEM_ETIKETLERI,
  Kart,
  Rozet,
  Tablo,
  para,
  platformIstek,
  tarihSaat,
  useYukle,
  Yukleniyor,
} from "./ortak.jsx";

const SEKMELER = [
  ["genel", "Genel"],
  ["moduller", "Modüller"],
  ["kullanicilar", "Kullanıcılar"],
  ["davetler", "Davetler"],
  ["entegrasyonlar", "Entegrasyonlar"],
  ["gecmis", "Geçmiş"],
];

const LISANS_ROZET = {
  gecerli: ["yesil", "Lisans geçerli"],
  yakinda: ["sari", "Lisans yakında bitiyor"],
  bitti: ["kirmizi", "Lisans bitti"],
  tanimsiz: ["gri", "Süresiz lisans"],
};

const DAVET_DURUM = {
  bekliyor: ["mavi", "Bekliyor"],
  kullanildi: ["yesil", "Kullanıldı"],
  iptal: ["gri", "İptal"],
  suresi_doldu: ["sari", "Süresi doldu"],
};

export default function FirmaDetay() {
  const { id } = useParams();
  const { veri: firma, hata, yukleniyor, yenile } = useYukle(`/firmalar/${id}`);
  const { veri: katalog } = useYukle("/modul-katalogu");
  const [sekme, setSekme] = useState("genel");
  const [basari, setBasari] = useState("");
  const [islemHata, setIslemHata] = useState("");
  const [askiyaModal, setAskiyaModal] = useState(false);
  const [bekle, setBekle] = useState(false);

  async function calistir(islem, basariMesaji) {
    setBasari("");
    setIslemHata("");
    setBekle(true);
    try {
      await islem();
      await yenile();
      if (basariMesaji) setBasari(basariMesaji);
    } catch (err) {
      setIslemHata(err.message);
    } finally {
      setBekle(false);
    }
  }

  if (yukleniyor && !firma) return <Yukleniyor />;
  if (hata) return <Hata>{hata}</Hata>;
  if (!firma) return null;

  const [lisansRenk, lisansEtiket] = LISANS_ROZET[firma.lisans_durumu];

  return (
    <div>
      <Link to="/platform/firmalar" className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 no-underline hover:text-slate-800">
        <ArrowLeft size={14} /> Firmalar
      </Link>

      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="m-0 text-xl font-semibold text-slate-900">{firma.firma_adi}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {firma.aktif_mi ? <Rozet renk="yesil">Aktif</Rozet> : <Rozet renk="kirmizi">Askıda</Rozet>}
            <Rozet renk="mavi">Plan: {firma.plan}</Rozet>
            <Rozet renk={lisansRenk}>{lisansEtiket}</Rozet>
          </div>
          {!firma.aktif_mi && (
            <p className="m-0 mt-2 text-sm text-red-700">
              Askıya alma nedeni: {firma.askiya_neden} ({tarihSaat(firma.askiya_alinma_tarihi)}). Bu firmanın
              hiçbir kullanıcısı giriş yapamaz.
            </p>
          )}
        </div>
        <div>
          {firma.aktif_mi ? (
            <button type="button" className={BUTON_TEHLIKE} onClick={() => setAskiyaModal(true)} disabled={bekle}>
              Firmayı askıya al
            </button>
          ) : (
            <button
              type="button"
              className={BUTON}
              disabled={bekle}
              onClick={() =>
                calistir(() => platformIstek(`/firmalar/${id}/ac`, { method: "POST" }), "Firma yeniden açıldı.")
              }
            >
              Firmayı yeniden aç
            </button>
          )}
        </div>
      </div>

      <Hata>{islemHata}</Hata>
      <Basari>{basari}</Basari>

      <div className="mb-4 flex gap-1 overflow-x-auto border-b border-slate-200">
        {SEKMELER.map(([anahtar, ad]) => (
          <button
            key={anahtar}
            type="button"
            onClick={() => setSekme(anahtar)}
            className={`whitespace-nowrap border-0 border-b-2 bg-transparent px-3 py-2 text-sm font-semibold cursor-pointer ${
              sekme === anahtar
                ? "border-slate-800 text-slate-900"
                : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            {ad}
          </button>
        ))}
      </div>

      {sekme === "genel" && <GenelSekmesi firma={firma} calistir={calistir} bekle={bekle} />}
      {sekme === "moduller" && katalog && (
        <ModullerSekmesi firma={firma} katalog={katalog.moduller} calistir={calistir} bekle={bekle} />
      )}
      {sekme === "kullanicilar" && (
        <KullanicilarSekmesi firma={firma} calistir={calistir} bekle={bekle} yenile={yenile} />
      )}
      {sekme === "davetler" && <DavetlerSekmesi firma={firma} calistir={calistir} bekle={bekle} />}
      {sekme === "entegrasyonlar" && <EntegrasyonlarSekmesi firma={firma} calistir={calistir} bekle={bekle} />}
      {sekme === "gecmis" && <GecmisSekmesi firma={firma} />}

      {askiyaModal && (
        <AskiyaModal
          firmaAdi={firma.firma_adi}
          onKapat={() => setAskiyaModal(false)}
          onOnayla={(neden) => {
            setAskiyaModal(false);
            calistir(
              () => platformIstek(`/firmalar/${id}/askiya-al`, { method: "POST", govde: { neden } }),
              "Firma askıya alındı. Tüm kullanıcıların oturumu kapandı."
            );
          }}
        />
      )}
    </div>
  );
}

function AskiyaModal({ firmaAdi, onKapat, onOnayla }) {
  const [neden, setNeden] = useState("");
  return (
    <Modal baslik="Firmayı askıya al" onKapat={onKapat}>
      <p className="mt-0 text-sm text-slate-600">
        <b>{firmaAdi}</b> firmasının tüm kullanıcıları anında çalışamaz hale gelir, açık oturumları
        düşer. Veri silinmez; istediğiniz zaman yeniden açabilirsiniz.
      </p>
      <Alan etiket="Neden? (kayda geçer)">
        <textarea className={GIRDI} rows={3} value={neden} onChange={(e) => setNeden(e.target.value)} />
      </Alan>
      <div className="mt-4 flex justify-end gap-2">
        <button type="button" className={BUTON_IKINCIL} onClick={onKapat}>
          Vazgeç
        </button>
        <button type="button" className={BUTON_TEHLIKE} disabled={neden.trim().length < 3} onClick={() => onOnayla(neden.trim())}>
          Askıya al
        </button>
      </div>
    </Modal>
  );
}

function Rakam({ etiket, deger, alt }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-3">
      <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">{etiket}</div>
      <div className="mt-0.5 text-xl font-semibold text-slate-900">{deger}</div>
      {alt && <div className="text-xs text-slate-500">{alt}</div>}
    </div>
  );
}

function GenelSekmesi({ firma, calistir, bekle }) {
  const [ad, setAd] = useState(firma.firma_adi);
  const [form, setForm] = useState(() => firmadanForma(firma));

  const k = firma.kayit_sayilari;
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Rakam
          etiket="Kullanıcı"
          deger={`${firma.aktif_kullanici}${firma.maks_kullanici ? ` / ${firma.maks_kullanici}` : ""}`}
          alt={`${firma.iki_adimli_kullanici} kişi 2FA kullanıyor`}
        />
        <Rakam etiket="Bugünkü bilet" deger={firma.bugun_bilet} alt={`Bu ay: ${firma.ay_bilet}`} />
        <Rakam etiket="Online kanal (bu ay)" deger={firma.ay_online_bilet} />
        <Rakam
          etiket="Son 7 gün giriş"
          deger={firma.son_7_gun_giris.basarili}
          alt={`${firma.son_7_gun_giris.basarisiz} başarısız deneme`}
        />
        <Rakam etiket="Şube" deger={k.sube} />
        <Rakam etiket="Hat" deger={k.hat} />
        <Rakam etiket="Araç" deger={k.arac} />
        <Rakam etiket="Sefer (toplam)" deger={k.sefer} />
      </div>

      <Kart baslik="Firma bilgileri ve sözleşme">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            calistir(
              () =>
                platformIstek(`/firmalar/${firma.id}`, {
                  method: "PATCH",
                  govde: { firma_adi: ad, ...formdanVeriye(form) },
                }),
              "Firma bilgileri kaydedildi."
            );
          }}
          className="space-y-4"
        >
          <Alan etiket="Firma adı">
            <input className={GIRDI} value={ad} onChange={(e) => setAd(e.target.value)} required minLength={2} />
          </Alan>
          <FirmaFormu deger={form} degistir={(alan, v) => setForm((f) => ({ ...f, [alan]: v }))} />
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-slate-400">
              Oluşturulma: {tarihSaat(firma.olusturulma_tarihi)} · Aylık ücret:{" "}
              {para(firma.aylik_ucret)}
            </span>
            <button type="submit" className={BUTON} disabled={bekle}>
              Kaydet
            </button>
          </div>
        </form>
      </Kart>
    </div>
  );
}

function ModullerSekmesi({ firma, katalog, calistir, bekle }) {
  const [secili, setSecili] = useState(firma.moduller);
  const degisti = JSON.stringify([...secili].sort()) !== JSON.stringify([...firma.moduller].sort());
  return (
    <Kart baslik="Firmaya açık modüller">
      <p className="mt-0 text-sm text-slate-500">
        Çekirdek özellikler (bilet satışı, sefer, hat, filo, personel, müşteri, raporlar, ayarlar,
        kullanıcı yönetimi) her firmada açıktır. Aşağıdakileri firma bazında açıp kapatabilirsiniz.
        Kapatılan modül hem menüden kalkar hem de sunucu tarafında engellenir.
      </p>
      <ModulSecici katalog={katalog} secili={secili} degistir={setSecili} />
      <div className="mt-4 flex justify-end">
        <button
          type="button"
          className={BUTON}
          disabled={bekle || !degisti}
          onClick={() =>
            calistir(
              () => platformIstek(`/firmalar/${firma.id}/moduller`, { method: "PUT", govde: { moduller: secili } }),
              "Modüller güncellendi."
            )
          }
        >
          Modülleri kaydet
        </button>
      </div>
    </Kart>
  );
}

function KullanicilarSekmesi({ firma, calistir, bekle, yenile }) {
  const [sifirlaHedef, setSifirlaHedef] = useState(null);
  const [yeniSahipAcik, setYeniSahipAcik] = useState(false);

  function onayliCalistir(mesaj, islem, basari) {
    if (window.confirm(mesaj)) calistir(islem, basari);
  }

  return (
    <Kart
      baslik={`Kullanıcılar (${firma.kullanicilar.length})`}
      sag={
        <button type="button" className={BUTON_IKINCIL} onClick={() => setYeniSahipAcik(true)}>
          Yeni sahip daveti
        </button>
      }
    >
      <Tablo
        basliklar={["Ad soyad", "E-posta", "Rol", "Durum", "2FA", "Son giriş", "İşlemler"]}
        bos={firma.kullanicilar.length === 0 ? "Henüz kullanıcı yok. Sahip daveti bekleniyor olabilir (Davetler sekmesi)." : null}
      >
        {firma.kullanicilar.map((u) => (
          <tr key={u.id} className="hover:bg-slate-50">
            <td className={HUCRE}>{u.ad_soyad}</td>
            <td className={HUCRE}>{u.email}</td>
            <td className={HUCRE}>{u.rol}</td>
            <td className={HUCRE}>
              {u.aktif_mi ? <Rozet renk="yesil">Aktif</Rozet> : <Rozet renk="gri">Pasif</Rozet>}
            </td>
            <td className={HUCRE}>
              {u.iki_adim_aktif ? <Rozet renk="yesil">Açık</Rozet> : <Rozet renk="gri">Kapalı</Rozet>}
            </td>
            <td className={`${HUCRE} whitespace-nowrap text-xs text-slate-500`}>{tarihSaat(u.son_giris)}</td>
            <td className={HUCRE}>
              <div className="flex flex-wrap gap-1">
                <button type="button" className={BUTON_KUCUK} disabled={bekle} onClick={() => setSifirlaHedef(u)}>
                  Şifre sıfırla
                </button>
                <button
                  type="button"
                  className={BUTON_KUCUK}
                  disabled={bekle}
                  onClick={() =>
                    onayliCalistir(
                      `${u.email} kullanıcısının tüm cihazlardaki oturumları kapatılsın mı?`,
                      () => platformIstek(`/kullanicilar/${u.id}/oturumlari-kapat`, { method: "POST" }),
                      "Oturumlar kapatıldı."
                    )
                  }
                >
                  Oturumları kapat
                </button>
                <button
                  type="button"
                  className={BUTON_KUCUK}
                  disabled={bekle}
                  onClick={() =>
                    calistir(
                      () => platformIstek(`/kullanicilar/${u.id}/kilidi-ac`, { method: "POST" }),
                      "Giriş kilidi açıldı."
                    )
                  }
                >
                  Kilidi aç
                </button>
                <button
                  type="button"
                  className={BUTON_KUCUK}
                  disabled={bekle}
                  onClick={() =>
                    onayliCalistir(
                      u.aktif_mi ? `${u.email} pasife alınsın mı?` : `${u.email} yeniden aktifleştirilsin mi?`,
                      () =>
                        platformIstek(`/kullanicilar/${u.id}`, {
                          method: "PATCH",
                          govde: { aktif_mi: !u.aktif_mi },
                        }),
                      u.aktif_mi ? "Kullanıcı pasife alındı." : "Kullanıcı aktifleştirildi."
                    )
                  }
                >
                  {u.aktif_mi ? "Pasife al" : "Aktifleştir"}
                </button>
              </div>
            </td>
          </tr>
        ))}
      </Tablo>

      {sifirlaHedef && (
        <SifirlaModal
          firmaId={firma.id}
          kullanici={sifirlaHedef}
          onKapat={() => {
            setSifirlaHedef(null);
            yenile();
          }}
        />
      )}
      {yeniSahipAcik && (
        <YeniSahipModal
          firmaId={firma.id}
          onKapat={() => {
            setYeniSahipAcik(false);
            yenile();
          }}
        />
      )}
    </Kart>
  );
}

function SifirlaModal({ firmaId, kullanici, onKapat }) {
  const [ikiAdim, setIkiAdim] = useState(false);
  const [davet, setDavet] = useState(null);
  const [hata, setHata] = useState("");
  const [bekle, setBekle] = useState(false);

  async function olustur() {
    setHata("");
    setBekle(true);
    try {
      setDavet(
        await platformIstek(`/firmalar/${firmaId}/davetler`, {
          method: "POST",
          govde: { tip: "sifre_sifirla", kullanici_id: kullanici.id, iki_adim_sifirla: ikiAdim },
        })
      );
    } catch (err) {
      setHata(err.message);
    } finally {
      setBekle(false);
    }
  }

  return (
    <Modal baslik={`Şifre sıfırlama: ${kullanici.ad_soyad}`} onKapat={onKapat} genis>
      {davet ? (
        <DavetKutusu davet={davet} baslik="Şifre sıfırlama bağlantısı hazır" />
      ) : (
        <div className="space-y-3">
          <Hata>{hata}</Hata>
          <p className="m-0 text-sm text-slate-600">
            {kullanici.email} için tek kullanımlık bir bağlantı üretilir. Kişi bağlantıyı açıp yeni
            şifresini kendisi belirler; eski şifre ve tüm açık oturumlar geçersiz olur. Şifreyi siz
            bilmezsiniz.
          </p>
          {kullanici.iki_adim_aktif && (
            <label className="flex items-start gap-2 text-sm text-slate-700">
              <input type="checkbox" className="mt-0.5" checked={ikiAdim} onChange={(e) => setIkiAdim(e.target.checked)} />
              <span>
                <b>2FA'yı da sıfırla</b> (telefon kaybolduysa/kurtarma kodları yoksa). İşaretlemezseniz
                kişi yine Authenticator kodu girmek zorunda kalır.
              </span>
            </label>
          )}
          <div className="flex justify-end gap-2">
            <button type="button" className={BUTON_IKINCIL} onClick={onKapat}>
              Vazgeç
            </button>
            <button type="button" className={BUTON} disabled={bekle} onClick={olustur}>
              Bağlantı oluştur
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}

function YeniSahipModal({ firmaId, onKapat }) {
  const [ad, setAd] = useState("");
  const [email, setEmail] = useState("");
  const [davet, setDavet] = useState(null);
  const [hata, setHata] = useState("");
  const [bekle, setBekle] = useState(false);

  async function olustur(e) {
    e.preventDefault();
    setHata("");
    setBekle(true);
    try {
      setDavet(
        await platformIstek(`/firmalar/${firmaId}/davetler`, {
          method: "POST",
          govde: { tip: "yeni_kullanici", email, ad_soyad: ad },
        })
      );
    } catch (err) {
      setHata(err.message);
    } finally {
      setBekle(false);
    }
  }

  return (
    <Modal baslik="Yeni sahip daveti" aciklama="Firmaya ek bir sahip (yönetici) hesabı açar." onKapat={onKapat} genis>
      {davet ? (
        <DavetKutusu davet={davet} />
      ) : (
        <form onSubmit={olustur} className="space-y-3">
          <Hata>{hata}</Hata>
          <Alan etiket="Adı soyadı">
            <input className={GIRDI} value={ad} onChange={(e) => setAd(e.target.value)} required minLength={2} />
          </Alan>
          <Alan etiket="E-posta">
            <input type="email" className={GIRDI} value={email} onChange={(e) => setEmail(e.target.value)} required />
          </Alan>
          <div className="flex justify-end gap-2">
            <button type="button" className={BUTON_IKINCIL} onClick={onKapat}>
              Vazgeç
            </button>
            <button type="submit" className={BUTON} disabled={bekle}>
              Bağlantı oluştur
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}

function DavetlerSekmesi({ firma, calistir, bekle }) {
  return (
    <Kart baslik="Davetler">
      <p className="mt-0 text-sm text-slate-500">
        Davet bağlantıları 7 gün geçerli ve tek kullanımlıktır. Güvenlik gereği bağlantının kendisi
        yalnızca oluşturulduğu anda görünür; kaybolursa iptal edip yenisini oluşturun.
      </p>
      <Tablo
        basliklar={["Tür", "Kişi", "Durum", "Son geçerlilik", ""]}
        bos={firma.davetler.length === 0 ? "Bu firma için davet yok." : null}
      >
        {firma.davetler.map((d) => {
          const [renk, etiket] = DAVET_DURUM[d.durum];
          return (
            <tr key={d.id}>
              <td className={HUCRE}>{d.tip === "yeni_kullanici" ? "Yeni sahip hesabı" : "Şifre sıfırlama"}</td>
              <td className={HUCRE}>
                {d.ad_soyad}
                <div className="text-xs text-slate-500">{d.email}</div>
              </td>
              <td className={HUCRE}>
                <Rozet renk={renk}>{etiket}</Rozet>
              </td>
              <td className={`${HUCRE} whitespace-nowrap text-xs text-slate-500`}>{tarihSaat(d.son_gecerlilik)}</td>
              <td className={HUCRE}>
                {d.durum === "bekliyor" && (
                  <button
                    type="button"
                    className={BUTON_KUCUK}
                    disabled={bekle}
                    onClick={() =>
                      calistir(() => platformIstek(`/davetler/${d.id}`, { method: "DELETE" }), "Davet iptal edildi.")
                    }
                  >
                    İptal et
                  </button>
                )}
              </td>
            </tr>
          );
        })}
      </Tablo>
    </Kart>
  );
}

function detayMetni(detay) {
  const parcalar = Object.entries(detay || {}).map(([k, v]) => {
    const deger = Array.isArray(v) ? v.join(", ") || "—" : String(v);
    return `${k}: ${deger}`;
  });
  return parcalar.join(" · ");
}

function GecmisSekmesi({ firma }) {
  return (
    <Kart baslik="Bu firmaya yapılan platform işlemleri">
      <Tablo
        basliklar={["Zaman", "İşlem", "Ayrıntı"]}
        bos={firma.son_islemler.length === 0 ? "Henüz işlem yok." : null}
      >
        {firma.son_islemler.map((i) => (
          <tr key={i.id}>
            <td className={`${HUCRE} whitespace-nowrap text-xs text-slate-500`}>{tarihSaat(i.tarih)}</td>
            <td className={HUCRE}>{ISLEM_ETIKETLERI[i.islem] || i.islem}</td>
            <td className={`${HUCRE} text-xs text-slate-500`}>{detayMetni(i.detay)}</td>
          </tr>
        ))}
      </Tablo>
      <p className="mb-0 mt-3 text-xs text-slate-400">
        Denetim kayıtlarına şifre, davet bağlantısı (token) ve yolcu verisi yazılmaz.
      </p>
    </Kart>
  );
}

const ENTEGRASYON_DURUM = {
  kurulmadi: ["gri", "Kurulmadı"],
  baglandi: ["yesil", "Bağlandı"],
  hata: ["kirmizi", "Hata"],
};

function EntegrasyonlarSekmesi({ firma, calistir, bekle }) {
  const { veri, hata, yukleniyor, yenile } = useYukle(`/firmalar/${firma.id}/entegrasyonlar`);
  if (yukleniyor && !veri) return <Yukleniyor />;
  if (hata) return <Hata>{hata}</Hata>;
  if (!veri) return null;
  return (
    <div className="grid gap-4">
      <Kart baslik="Online satış platformları (obilet, Turna vb.)">
        {!veri.modul_acik && (
          <p className="mt-0 text-sm text-amber-700">
            Bu firmada "Online Satış Kanalı" modülü kapalı. Firma, entegrasyon ayarlarını görmek ve
            kurmak için önce Modüller sekmesinden bu modülü açmalısınız.
          </p>
        )}
        {veri.kayitli_platform_sayisi === 0 && (
          <p className="mt-0 text-sm text-slate-500">
            Henüz bağlanabilir platform yok. Her platform, anlaşma ve teknik dokümanı geldikten sonra
            sisteme bir kez eklenir; sonrasında firmalar anahtarlarını kendi ayarlarından girerek
            bağlanır. Anahtarları yalnızca firmanın kendisi girer ve görür, burada gösterilmez.
          </p>
        )}
        <Tablo
          basliklar={["Platform", "Durum", "Son deneme", "Son başarılı", "Son hata", ""]}
          bos={veri.platformlar.length === 0 ? "Bu firma henüz bir platform kurmamış." : null}
        >
          {veri.platformlar.map((p) => {
            const [renk, etiket] = ENTEGRASYON_DURUM[p.durum] || ["gri", p.durum];
            return (
              <tr key={p.platform}>
                <td className={HUCRE}>
                  {p.ad} {p.aktif_mi ? <Rozet renk="yesil">Açık</Rozet> : <Rozet renk="gri">Kapalı</Rozet>}
                </td>
                <td className={HUCRE}>
                  <Rozet renk={renk}>{etiket}</Rozet>
                </td>
                <td className={`${HUCRE} text-xs text-slate-500`}>{tarihSaat(p.son_deneme_tarihi)}</td>
                <td className={`${HUCRE} text-xs text-slate-500`}>{tarihSaat(p.son_basari_tarihi)}</td>
                <td className={`${HUCRE} text-xs text-red-700`}>{p.son_hata || "—"}</td>
                <td className={HUCRE}>
                  {p.aktif_mi && (
                    <button
                      type="button"
                      className={BUTON_KUCUK}
                      disabled={bekle}
                      onClick={async () => {
                        await calistir(
                          () => platformIstek(`/firmalar/${firma.id}/entegrasyonlar/${p.platform}/kapat`, { method: "POST" }),
                          "Entegrasyon kapatıldı."
                        );
                        yenile();
                      }}
                    >
                      Acil kapat
                    </button>
                  )}
                </td>
              </tr>
            );
          })}
        </Tablo>
      </Kart>
      <Kart baslik="Son olaylar">
        <Tablo
          basliklar={["Zaman", "Platform", "Olay", "Sonuç", "Mesaj"]}
          bos={veri.son_olaylar.length === 0 ? "Henüz olay yok." : null}
        >
          {veri.son_olaylar.map((o, i) => (
            <tr key={`${o.tarih}-${i}`}>
              <td className={`${HUCRE} whitespace-nowrap text-xs text-slate-500`}>{tarihSaat(o.tarih)}</td>
              <td className={HUCRE}>{o.platform}</td>
              <td className={HUCRE}>{o.olay}</td>
              <td className={HUCRE}>{o.basarili_mi ? <Rozet renk="yesil">Başarılı</Rozet> : <Rozet renk="kirmizi">Hata</Rozet>}</td>
              <td className={`${HUCRE} text-xs text-slate-500`}>{o.mesaj || "—"}</td>
            </tr>
          ))}
        </Tablo>
      </Kart>
    </div>
  );
}
