import { useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowLeftRight,
  Check,
  ChevronRight,
  GripVertical,
  Loader2,
  MapPin,
  Plus,
  Route as RouteIcon,
  Search,
  Trash2,
} from "lucide-react";
import Modal from "../components/Modal.jsx";
import ConfirmDialog from "../components/ui/ConfirmDialog.jsx";
import { TURKIYE_ILLERI } from "../data/turkiyeIlleri.js";
import { useVeri } from "../context/VeriContext.jsx";
import { getRouteData } from "../services/routeService.js";

// 25 Eylul 2026 (Ege, "Hat Yönetimi'ni gerçek yap" istegi - bir onceki turda
// bu sayfa BILINCLI olarak mock data ile calisiyordu, bkz. eski dosya notu):
// artik GERCEK backend'e bagli. migration 0036 ile Hat.kodu ve Durak.
// mesafe_km/sure_dk eklendi (bkz. backend/app/models/route.py), bu sayfa da
// VeriContext'teki AYNI `hatlar`'i (Seferler.jsx'in de kullandigi) okuyor -
// artik iki ayri "hatlar" kavrami YOK. Backend'in Durak modelinde "tip"
// (Kalkış/Ara Durak/Mola/Varış) diye ayri bir alan yok - bu yuzden
// `hattiGorunumeCevir()` adaptor'u tip'i SIRAYA gore turetiyor (ilk durak =
// Kalkış, son durak = Varış, aradakiler = Ara Durak); eski mock veride
// ayrica var olan "Mola" ayrimi backend'de karsiligi olmadigi icin bu turda
// KALDIRILDI (bilincli kapsam karari - Ege isterse ileride Durak'a bir
// "tip"/"mola_mi" alani eklenebilir).
function hattiGorunumeCevir(hat) {
  const duraklarSirali = [...(hat.duraklar || [])].sort((a, b) => a.sira - b.sira);
  const stops = duraklarSirali.map((durak, idx) => ({
    id: durak.id,
    sehir_adi: durak.ad,
    tip: idx === 0 ? "Kalkış" : idx === duraklarSirali.length - 1 ? "Varış" : "Ara Durak",
    onceki_duraktan_mesafe: durak.mesafe_km || 0,
    onceki_duraktan_sure: durak.sure_dk || 0,
  }));
  return {
    id: hat.id,
    kodu: hat.kodu || `HT-${String(hat.id).padStart(3, "0")}`,
    adi: hat.ad,
    durum: hat.aktif_mi ? "aktif" : "pasif",
    // 28 Eylul 2026 (Ege, "Fiyatlandirmayi dinamiklestir" istegi): bkz.
    // migration 0039 / Hat modeli docstring'i.
    standartFiyat: hat.standart_fiyat != null ? Number(hat.standart_fiyat) : null,
    // 4 Ekim 2026 (Ege, "tavan fiyat / %30 taban fiyat" istegi - derin
    // arastirma sonrasi karar): bkz. Hat modeli / migration 0047
    // docstring'i - standartFiyat'tan FARKLI, sadece "bunun %30 altina
    // inilemez" sinirini tanimlar.
    tavanFiyat: hat.tavan_fiyat != null ? Number(hat.tavan_fiyat) : null,
    stops,
  };
}

// UETDS "yasal sofor dinlenme suresi" esigi (dakika) - Ege'nin istegi: bir
// bacak 240 dk'yi (4 saat) asarsa VE hedef durak Varis DEGILSE uyari goster.
const UETDS_DINLENME_ESIGI_DK = 240;

// 25 Eylul 2026 (Ege, "Yeni Hat Ekle Modal + Otomatik Durak" istegi): "Ara
// Durak Ekle" ile araya durak eklerken hala TEK, sabit, disclosed bir
// varsayilan bacak kullaniliyor (Ege'nin kendi ornek rakamlariyla ayni: 2
// saat / 150 km) - bilincli kapsam karari, sadece Yeni Hat modalindeki
// Kalkis->Varis bacagi gercek OSRM verisi kullaniyor (bkz. routeService.js).
// Ege isterse ileride "Ara Durak Ekle" de OSRM'e baglanabilir.
const VARSAYILAN_ARA_DURAK_MESAFE_KM = 150;
const VARSAYILAN_ARA_DURAK_SURE_DK = 120;

function hatToplamlariniHesapla(hat) {
  const toplamMesafe = hat.stops.reduce((acc, d) => acc + d.onceki_duraktan_mesafe, 0);
  const toplamSure = hat.stops.reduce((acc, d) => acc + d.onceki_duraktan_sure, 0);
  return { toplamMesafe, toplamSure };
}

function sureyiFormatla(dakika) {
  const saat = Math.floor(dakika / 60);
  const kalanDk = dakika % 60;
  if (saat === 0) return `${kalanDk} dk`;
  if (kalanDk === 0) return `${saat} sa`;
  return `${saat} sa ${kalanDk} dk`;
}

// Ege'nin "Ters Istikamet Olustur" istegi: duraklari ters cevirir, iki uctaki
// Kalkis/Varis etiketlerini takas eder, aradaki her bacagin mesafe/sure
// degerini AYNI FIZIKSEL bacaga (sadece ters yonde) yeniden atar - kopyala-
// yapistir bir "ilk/son swap" degil, gercek bir bacak-yeniden-esleme. Sadece
// bir ONIZLEME (taslak) uretir - backend'e "Ters Hattı Kaydet"e kadar hicbir
// sey yazilmiyor.
function hattiTersCevir(stops) {
  const n = stops.length;
  if (n < 2) return stops;
  const bacaklar = [];
  for (let i = 1; i < n; i += 1) {
    bacaklar.push({
      mesafe: stops[i].onceki_duraktan_mesafe,
      sure: stops[i].onceki_duraktan_sure,
    });
  }
  const ters = [...stops].reverse();
  return ters.map((durak, idx) => {
    let tip = durak.tip;
    if (idx === 0) tip = "Kalkış";
    else if (idx === n - 1) tip = "Varış";
    else if (durak.tip === "Kalkış" || durak.tip === "Varış") tip = "Ara Durak";
    const bacak = idx === 0 ? { mesafe: 0, sure: 0 } : bacaklar[n - 1 - idx];
    return { ...durak, tip, onceki_duraktan_mesafe: bacak.mesafe, onceki_duraktan_sure: bacak.sure };
  });
}

// "Hat Adı" ("Ankara - İstanbul") icin ayni kalibi ters cevirir; kalip
// uymuyorsa (ozel bir isimlendirme kullanilmissa) sona "(Ters)" ekler.
function tersAdiUret(adi) {
  const parcalar = adi.split(" - ");
  if (parcalar.length === 2) return `${parcalar[1]} - ${parcalar[0]}`;
  return `${adi} (Ters)`;
}

function tersKoduUret(kodu) {
  return kodu.endsWith("-TERS") ? kodu : `${kodu}-TERS`;
}

// Yeni Hat modali acildiginda "Hat Kodu" alanini otomatik onerir (kullanici
// yine de serbestce degistirebiliyor) - mevcut "HT-00X" kalibina uyan en
// buyuk numarayi bulup bir sonrakini uretir.
function sonrakiHatKoduUret(mevcutHatlar) {
  const enBuyukNo = mevcutHatlar.reduce((acc, h) => {
    const eslesme = /^HT-(\d+)$/.exec(h.kodu || "");
    return eslesme ? Math.max(acc, parseInt(eslesme[1], 10)) : acc;
  }, 0);
  return `HT-${String(enBuyukNo + 1).padStart(3, "0")}`;
}

function durumRozeti(durum) {
  if (durum === "aktif") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">
        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" /> Aktif
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600">
      <span className="h-1.5 w-1.5 rounded-full bg-slate-400" /> Pasif
    </span>
  );
}

function durakNoktaSinifi(tip) {
  if (tip === "Kalkış") return "border-green-500 bg-green-500";
  if (tip === "Varış") return "border-red-500 bg-red-500";
  if (tip === "Mola") return "border-blue-400 bg-blue-400";
  return "border-slate-400 bg-slate-400";
}

function durakRozetSinifi(tip) {
  if (tip === "Kalkış") return "bg-green-50 text-green-700";
  if (tip === "Varış") return "bg-red-50 text-red-700";
  if (tip === "Mola") return "bg-blue-50 text-blue-700";
  return "bg-slate-100 text-slate-600";
}

export default function HatYonetimi() {
  const { hatlar, createHat, updateHat, deleteHat, addDurakToHat, uetdsHatKoduTahminiGetir } = useVeri();
  const hatlarGorunum = hatlar.map(hattiGorunumeCevir);

  const [seciliHatId, setSeciliHatId] = useState(null);
  const [secilenHatIdleri, setSecilenHatIdleri] = useState(new Set());
  const [filtreNereden, setFiltreNereden] = useState("");
  const [filtreNereye, setFiltreNereye] = useState("");
  const [aramaMetni, setAramaMetni] = useState("");
  // Herhangi bir CRUD islemi (kaydet/sil/ekle) basarisiz olursa burada
  // gosteriliyor - sessizce yutulmuyor.
  const [islemHatasi, setIslemHatasi] = useState("");
  // 9 Eylul 2026 (Ege, "Ters Yon Mantigi - Taslak ve Kayit Islemi" istegi):
  // "Ters Istikameti Olustur" hatlar state'ini DOGRUDAN degistirmiyor. Once
  // bu TASLAK state'ine bir onizleme yazilir (hangi hat icin oldugunu hatId
  // ile isaretler), ekran o taslagi gosterir; sadece "Ters Hatti Kaydet"
  // tiklanirsa GERCEK bir POST /hatlar cagrisiyla yeni bir hat olarak
  // kaydedilir. "İptal Et" taslagi sessizce atar.
  const [tersTaslak, setTersTaslak] = useState(null);
  const [tersKaydediliyor, setTersKaydediliyor] = useState(false);
  // 25 Eylul 2026 (Ege, "Yeni Hat Ekle Modal" istegi): tam ekran yerine
  // Kasa'daki gibi merkezi bir Modal - form durumu burada tutuluyor.
  const [yeniHatModalAcik, setYeniHatModalAcik] = useState(false);
  const [yeniHatForm, setYeniHatForm] = useState({ nereden: "", nereye: "", kodu: "", standartFiyat: "" });
  // 25 Eylul 2026 (Ege, "Gercek Karayolu Navigasyon Entegrasyonu" istegi):
  // Nereden/Nereye secilince routeService.getRouteData() (OSRM) asenkron
  // cagrilir - bu ikisi o istegin loading/hata durumunu tutuyor.
  const [rotaHesaplaniyor, setRotaHesaplaniyor] = useState(false);
  const [rotaHesaplamaHatasi, setRotaHesaplamaHatasi] = useState("");
  // Detay ekranindaki "Ara Durak Ekle" mini-formu.
  const [araDurakEklemeAcik, setAraDurakEklemeAcik] = useState(false);
  const [araDurakSehir, setAraDurakSehir] = useState("");
  const [araDurakEkleniyor, setAraDurakEkleniyor] = useState(false);
  // Hat Bilgileri formundaki Kodu/Adı alanlari - anlik her tus vurusunda
  // PATCH atmamak icin yerel bir taslak tutuluyor, gercek kayit alan
  // odaktan cikinca (onBlur) tetikleniyor. Durum (select) tek bir ayrik
  // secim oldugu icin onChange'te dogrudan kaydediliyor.
  const [hatTaslakForm, setHatTaslakForm] = useState({ kodu: "", adi: "", standartFiyat: "", tavanFiyat: "" });
  const [hatKaydediliyor, setHatKaydediliyor] = useState(false);
  // "Seçilenleri Sil" artik window.confirm() yerine global <ConfirmDialog/>
  // kullaniyor (Ege, "Global ve Reusable Bileşenler" istegi).
  const [silmeOnayAcik, setSilmeOnayAcik] = useState(false);
  const [silmeIsleniyor, setSilmeIsleniyor] = useState(false);

  const seciliHat = seciliHatId ? hatlarGorunum.find((h) => h.id === seciliHatId) : null;
  const taslakAktifMi = tersTaslak != null && seciliHat != null && tersTaslak.hatId === seciliHat.id;
  const gorunenHat = taslakAktifMi
    ? { ...seciliHat, kodu: tersTaslak.kodu, adi: tersTaslak.adi, stops: tersTaslak.stops }
    : seciliHat;

  // seciliHat, hatlarGorunum.map(...) her render'da YENIDEN turetildigi icin
  // referans olarak degisken - taslagi sadece seciliHatId GERCEKTEN
  // degistiginde (yeni bir hat secildiginde) sifirla.
  useEffect(() => {
    if (seciliHat) {
      setHatTaslakForm({
        kodu: seciliHat.kodu,
        adi: seciliHat.adi,
        standartFiyat: seciliHat.standartFiyat != null ? String(seciliHat.standartFiyat) : "",
        tavanFiyat: seciliHat.tavanFiyat != null ? String(seciliHat.tavanFiyat) : "",
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seciliHatId]);

  function hatSec(hatId) {
    setSeciliHatId(hatId);
    setTersTaslak(null);
    setAraDurakEklemeAcik(false);
    setAraDurakSehir("");
    setIslemHatasi("");
  }

  function hatlaraDon() {
    setSeciliHatId(null);
    setTersTaslak(null);
    setAraDurakEklemeAcik(false);
    setAraDurakSehir("");
  }

  function satirSecimiDegistir(hatId) {
    setSecilenHatIdleri((onceki) => {
      const yeni = new Set(onceki);
      if (yeni.has(hatId)) yeni.delete(hatId);
      else yeni.add(hatId);
      return yeni;
    });
  }

  function silmeOnayiniAc() {
    if (secilenHatIdleri.size === 0) return;
    setSilmeOnayAcik(true);
  }

  // 25 Eylul 2026 (Ege, "Global ve Reusable Bileşenler (Silme Modalı)"
  // istegi): eski window.confirm() yerine <ConfirmDialog/> onayi geldikten
  // sonra GERCEK DELETE /hatlar/{id} cagrilari (backend'de soft-delete -
  // aktif_mi=False, bkz. hat_sil docstring'i).
  async function silmeyiOnayla() {
    setSilmeIsleniyor(true);
    setIslemHatasi("");
    try {
      for (const hatId of secilenHatIdleri) {
        // eslint-disable-next-line no-await-in-loop
        await deleteHat(hatId);
      }
      setSecilenHatIdleri(new Set());
      setSilmeOnayAcik(false);
    } catch (err) {
      setIslemHatasi(err.message || "Hatlar silinemedi.");
    } finally {
      setSilmeIsleniyor(false);
    }
  }

  // Kodu/Adı alanlari icin - view-shape alan adini backend alan adina cevirir
  // ("adi" -> "ad", "kodu" -> "kodu") ve deger degismediyse hicbir istek
  // atmaz.
  // 28 Eylul 2026 (Ege, "Hat Ekleme Ekranina Standart Fiyat Alani" istegi):
  // standartFiyat eklendi - digerlerinden farkli olarak (a) backend alan adi
  // snake_case ("standart_fiyat"), (b) deger sayiya cevrilmeli/bos ise null
  // gonderilmeli. Karsilastirma da (deger === seciliHat[viewAlani]) STRING'i
  // NUMBER ile kiyaslayacagi icin ozel ele alindi.
  async function hatAlaniniKaydet(viewAlani, deger) {
    if (!seciliHat) return;
    const backendAlani =
      viewAlani === "adi"
        ? "ad"
        : viewAlani === "standartFiyat"
          ? "standart_fiyat"
          : viewAlani === "tavanFiyat"
            ? "tavan_fiyat"
            : viewAlani;
    if (backendAlani === "standart_fiyat" || backendAlani === "tavan_fiyat") {
      // 4 Ekim 2026: tavan_fiyat, standart_fiyat ile AYNI (sayiya cevir/bos
      // ise null) kalip - bkz. yukaridaki standart_fiyat yorumu.
      const mevcutViewDegeri = backendAlani === "standart_fiyat" ? "standartFiyat" : "tavanFiyat";
      const mevcutDeger =
        seciliHat[mevcutViewDegeri] != null ? String(seciliHat[mevcutViewDegeri]) : "";
      if (deger === mevcutDeger) return;
      setHatKaydediliyor(true);
      setIslemHatasi("");
      try {
        await updateHat(seciliHatId, { [backendAlani]: deger === "" ? null : Number(deger) });
      } catch (err) {
        setIslemHatasi(err.message || "Hat güncellenemedi.");
      } finally {
        setHatKaydediliyor(false);
      }
      return;
    }
    if (deger === seciliHat[viewAlani]) return;
    setHatKaydediliyor(true);
    setIslemHatasi("");
    try {
      await updateHat(seciliHatId, { [backendAlani]: deger });
    } catch (err) {
      setIslemHatasi(err.message || "Hat güncellenemedi.");
    } finally {
      setHatKaydediliyor(false);
    }
  }

  async function hatDurumunuGuncelle(yeniDurum) {
    setHatKaydediliyor(true);
    setIslemHatasi("");
    try {
      await updateHat(seciliHatId, { aktif_mi: yeniDurum === "aktif" });
    } catch (err) {
      setIslemHatasi(err.message || "Hat güncellenemedi.");
    } finally {
      setHatKaydediliyor(false);
    }
  }

  // 25 Eylul 2026 (Ege, "Yeni Hat Ekle Modal + Otomatik Durak" istegi - bir
  // onceki turdeki "bos hat + tam ekran Detay" akisinin YERINE gecti): artik
  // buton once Kasa'daki gibi merkezi bir Modal aciyor (Nereden/Nereye/Hat
  // Kodu), "Oluştur"a basinca hat GERCEK Kalkis+Varis duraklariyla (kullanici
  // ne sectiyse) olusuyor ve Detay ekrani otomatik aciliyor.
  function yeniHatModaliniAc() {
    setYeniHatForm({ nereden: "", nereye: "", kodu: sonrakiHatKoduUret(hatlarGorunum), standartFiyat: "" });
    setRotaHesaplamaHatasi("");
    setYeniHatModalAcik(true);
  }

  // 25 Eylul 2026 (Ege, "Separation of Concerns (OSRM ve İş Mantığını
  // Ayırma)" istegi): OSRM cagrisi artik burada DEGIL, services/
  // routeService.js::getRouteData() icinde - bu fonksiyon sadece servisi
  // cagirip donen temiz {mesafeKm, sureDk} objesini GERCEK bir POST /hatlar
  // cagrisina (createHat) donusturuyor.
  async function yeniHatOlustur(e) {
    e.preventDefault();
    if (!yeniHatForm.nereden || !yeniHatForm.nereye || yeniHatForm.nereden === yeniHatForm.nereye) return;

    setRotaHesaplamaHatasi("");
    setRotaHesaplaniyor(true);

    let rota;
    try {
      rota = await getRouteData(yeniHatForm.nereden, yeniHatForm.nereye);
    } catch (err) {
      setRotaHesaplaniyor(false);
      setRotaHesaplamaHatasi(err.message || "Gerçek karayolu mesafesi hesaplanamadı.");
      return;
    }

    // 4 Ekim 2026 (Ege, "hat kodu otomatik cekilsin" istegi - derin arastirma
    // sonucu, bkz. notlar/): rota (OSRM mesafe/sure) hesaplandiktan sonra,
    // hatti GERCEKTEN olusturmadan ONCE, nereden/nereye icin bir U-ETDS hat/
    // yer kodu eslesmesi ARANIR. uetdsHatKoduTahminiGetir KASITLI OLARAK asla
    // throw ETMEZ (bkz. VeriContext.jsx docstring'i) - bulunamazsa (null)
    // asagidaki alanlar basitce undefined kalir, Hat eskisi gibi kodsuz
    // olusur ve Ege PATCH /hatlar/{id} ile elle doldurabilir (bkz. Hat
    // modeli docstring'i) - bu cagri Hat olusturmayi HICBIR SEKILDE
    // geciktirmez/engellemez (basarisiz da olsa yoluna devam eder).
    const uetdsTahmini = await uetdsHatKoduTahminiGetir(yeniHatForm.nereden, yeniHatForm.nereye);

    try {
      const yeniHat = await createHat({
        ad: `${yeniHatForm.nereden} - ${yeniHatForm.nereye}`,
        kodu: yeniHatForm.kodu.trim() || undefined,
        // 28 Eylul 2026 (Ege, "Hat Ekleme Ekranina Standart Fiyat Alani"
        // istegi): bkz. migration 0039 / Hat modeli docstring'i.
        standart_fiyat: yeniHatForm.standartFiyat === "" ? null : Number(yeniHatForm.standartFiyat),
        unet_guzergah_kodu: uetdsTahmini?.unet_guzergah_kodu || undefined,
        kalkis_uetds_kodu: uetdsTahmini?.kalkis_uetds_kodu || undefined,
        varis_uetds_kodu: uetdsTahmini?.varis_uetds_kodu || undefined,
        duraklar: [
          { ad: yeniHatForm.nereden, mesafe_km: 0, sure_dk: 0 },
          { ad: yeniHatForm.nereye, mesafe_km: rota.mesafeKm, sure_dk: rota.sureDk },
        ],
      });
      setRotaHesaplaniyor(false);
      setYeniHatModalAcik(false);
      hatSec(yeniHat.id);
    } catch (err) {
      setRotaHesaplaniyor(false);
      setRotaHesaplamaHatasi(err.message || "Hat oluşturulamadı.");
    }
  }

  // 25 Eylul 2026 (Ege, ayni istek): Detay ekraninda duraklarin arasina yeni
  // bir "Ara Durak" ekler - GERCEK POST /hatlar/{hat_id}/duraklar cagrisi.
  // Yeni durak her zaman son duraktan (Varis) hemen ONCE eklenir (sirali
  // guzergah kurma deseni - Google Maps yon tarifi gibi). Sabit
  // VARSAYILAN_ARA_DURAK_* tahmini kullanilir (bkz. dosya basindaki not);
  // Varis'in kendi bacagi hala 0/bos PLACEHOLDER ise (eski/seed.py hatlarinda
  // olabilir) o da ayni tahmini degere guncellenir.
  async function araDurakEkle() {
    if (!araDurakSehir || !seciliHatId || !seciliHat) return;
    const sonDurak = seciliHat.stops[seciliHat.stops.length - 1];
    const varisBosPlaceholderMi =
      sonDurak.onceki_duraktan_mesafe === 0 && sonDurak.onceki_duraktan_sure === 0;
    const varisMesafe = varisBosPlaceholderMi ? VARSAYILAN_ARA_DURAK_MESAFE_KM : sonDurak.onceki_duraktan_mesafe;
    const varisSure = varisBosPlaceholderMi ? VARSAYILAN_ARA_DURAK_SURE_DK : sonDurak.onceki_duraktan_sure;

    setAraDurakEkleniyor(true);
    setIslemHatasi("");
    try {
      await addDurakToHat(seciliHatId, {
        ad: araDurakSehir,
        mesafe_km: VARSAYILAN_ARA_DURAK_MESAFE_KM,
        sure_dk: VARSAYILAN_ARA_DURAK_SURE_DK,
        varis_mesafe_km: varisMesafe,
        varis_sure_dk: varisSure,
      });
      setAraDurakSehir("");
      setAraDurakEklemeAcik(false);
    } catch (err) {
      setIslemHatasi(err.message || "Ara durak eklenemedi.");
    } finally {
      setAraDurakEkleniyor(false);
    }
  }

  function tersIstikametiOlustur() {
    if (!seciliHat) return;
    setTersTaslak({
      hatId: seciliHat.id,
      kodu: tersKoduUret(seciliHat.kodu),
      adi: tersAdiUret(seciliHat.adi),
      stops: hattiTersCevir(seciliHat.stops),
    });
  }

  function tersTaslaktanVazgec() {
    setTersTaslak(null);
  }

  // 25 Eylul 2026: "Ters Hattı Kaydet" artik GERCEK bir POST /hatlar cagrisi
  // (createHat) - taslaktaki duraklar sirasiyla yeni hatta yazilir.
  async function tersHattiKaydet() {
    if (!tersTaslak) return;
    setTersKaydediliyor(true);
    setIslemHatasi("");
    try {
      const duraklar = tersTaslak.stops.map((s) => ({
        ad: s.sehir_adi,
        mesafe_km: s.onceki_duraktan_mesafe,
        sure_dk: s.onceki_duraktan_sure,
      }));
      const yeniHat = await createHat({ ad: tersTaslak.adi, kodu: tersTaslak.kodu, duraklar });
      setTersTaslak(null);
      hatSec(yeniHat.id);
    } catch (err) {
      setIslemHatasi(err.message || "Ters hat kaydedilemedi.");
    } finally {
      setTersKaydediliyor(false);
    }
  }

  const filtrelenmisHatlar = hatlarGorunum.filter((hat) => {
    const nereden = hat.stops[0]?.sehir_adi || "";
    const nereye = hat.stops[hat.stops.length - 1]?.sehir_adi || "";
    if (filtreNereden && !nereden.toLowerCase().includes(filtreNereden.toLowerCase())) return false;
    if (filtreNereye && !nereye.toLowerCase().includes(filtreNereye.toLowerCase())) return false;
    const q = aramaMetni.trim().toLowerCase();
    if (q && !hat.kodu.toLowerCase().includes(q) && !hat.adi.toLowerCase().includes(q)) return false;
    return true;
  });

  const hataBanner = islemHatasi && (
    <div className="mb-4 flex items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700">
      <span>{islemHatasi}</span>
      <button
        type="button"
        onClick={() => setIslemHatasi("")}
        className="appearance-none border-0 bg-transparent text-red-500 hover:text-red-700"
      >
        ×
      </button>
    </div>
  );

  if (seciliHat) {
    const { toplamMesafe, toplamSure } = hatToplamlariniHesapla(gorunenHat);
    return (
      <div className="-m-8 h-full overflow-y-auto bg-slate-50 p-6">
        <button
          type="button"
          onClick={hatlaraDon}
          className="mb-4 flex appearance-none items-center gap-2 rounded-md border-0 bg-transparent text-sm font-semibold text-slate-600 transition-colors hover:text-blue-600"
        >
          <ArrowLeft size={15} strokeWidth={2.2} /> Hatlara Dön
        </button>

        {hataBanner}

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-10">
          {/* SOL PANEL: ozet karti + form + ters istikamet */}
          <div className="lg:col-span-4">
            <div className="rounded-xl bg-slate-800 p-5 text-white shadow-md">
              <div className="flex items-center gap-2 text-slate-300">
                <RouteIcon size={16} strokeWidth={2} />
                <span className="text-xs font-semibold uppercase tracking-wider">{gorunenHat.kodu}</span>
                {taslakAktifMi && (
                  <span className="rounded-full bg-amber-400/20 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-300">
                    Taslak
                  </span>
                )}
              </div>
              <h2 className="mt-1 text-lg font-bold">{gorunenHat.adi}</h2>
              <div className="mt-4 grid grid-cols-2 gap-4">
                <div>
                  <div className="text-2xl font-bold">{sureyiFormatla(toplamSure)}</div>
                  <div className="text-xs font-medium text-slate-400">Toplam Süre</div>
                </div>
                <div>
                  <div className="text-2xl font-bold">{toplamMesafe} km</div>
                  <div className="text-xs font-medium text-slate-400">Toplam Mesafe</div>
                </div>
              </div>
              {/* Ege: "Sol ust lacivert karta ince bir progress bar ekle" - gercek
                  sofor-vardiyasi verisi olmadigindan gosterge amacli/mock bir
                  surus-mola oranidir (%80/%20). */}
              <div className="mt-4">
                <div className="mb-1 flex items-center justify-between text-[10px] font-medium text-slate-400">
                  <span>Sürüş / Mola Dağılımı</span>
                  <span className="text-slate-300">%80 / %20</span>
                </div>
                <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-slate-700">
                  <div className="h-full bg-blue-500" style={{ width: "80%" }} title="Sürüş" />
                  <div className="h-full bg-slate-500" style={{ width: "20%" }} title="Mola" />
                </div>
              </div>
            </div>

            <div className="mt-4 rounded-xl border border-slate-100 bg-white p-4 shadow-sm">
              <h3 className="mb-3 text-sm font-bold text-slate-800">Hat Bilgileri</h3>
              {taslakAktifMi ? (
                <div className="flex flex-col gap-3">
                  <div className="rounded-md border border-dashed border-amber-300 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-700">
                    Taslak önizleme - kaydetmeden hiçbir değişiklik uygulanmaz.
                  </div>
                  <label className="flex flex-col gap-1 text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Hat Kodu
                    <div className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-sm font-normal normal-case text-slate-500">
                      {gorunenHat.kodu}
                    </div>
                  </label>
                  <label className="flex flex-col gap-1 text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Hat Adı
                    <div className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-sm font-normal normal-case text-slate-500">
                      {gorunenHat.adi}
                    </div>
                  </label>
                  <label className="flex flex-col gap-1 text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Standart Bilet Fiyatı (TL)
                    <div className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-sm font-normal normal-case text-slate-500">
                      {gorunenHat.standartFiyat != null ? `${gorunenHat.standartFiyat} TL` : "—"}
                    </div>
                  </label>
                  <label className="flex flex-col gap-1 text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Tavan Fiyat (TL)
                    <div className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-sm font-normal normal-case text-slate-500">
                      {gorunenHat.tavanFiyat != null ? `${gorunenHat.tavanFiyat} TL` : "—"}
                    </div>
                  </label>
                </div>
              ) : (
                <form className="flex flex-col gap-3" onSubmit={(e) => e.preventDefault()}>
                  <label className="flex flex-col gap-1 text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Hat Kodu
                    <input
                      type="text"
                      value={hatTaslakForm.kodu}
                      disabled={hatKaydediliyor}
                      onChange={(e) => setHatTaslakForm((f) => ({ ...f, kodu: e.target.value }))}
                      onBlur={(e) => hatAlaniniKaydet("kodu", e.target.value)}
                      className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-sm font-normal normal-case text-slate-900 shadow-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Hat Adı
                    <input
                      type="text"
                      value={hatTaslakForm.adi}
                      disabled={hatKaydediliyor}
                      onChange={(e) => setHatTaslakForm((f) => ({ ...f, adi: e.target.value }))}
                      onBlur={(e) => hatAlaniniKaydet("adi", e.target.value)}
                      className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-sm font-normal normal-case text-slate-900 shadow-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Standart Bilet Fiyatı (TL)
                    {/* 28 Eylul 2026 (Ege, "Hat Ekleme Ekranina Standart
                        Fiyat Alani" istegi): mevcut hatlar icin de
                        duzenlenebilir - bilet kesme formu bunu varsayilan
                        olarak kullaniyor (bkz. SeferOperasyonMerkezi.jsx
                        ::biletFormunuAc). */}
                    <input
                      type="number"
                      min="0"
                      step="5"
                      inputMode="decimal"
                      value={hatTaslakForm.standartFiyat}
                      disabled={hatKaydediliyor}
                      onChange={(e) => setHatTaslakForm((f) => ({ ...f, standartFiyat: e.target.value }))}
                      onBlur={(e) => hatAlaniniKaydet("standartFiyat", e.target.value)}
                      className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-sm font-normal normal-case text-slate-900 shadow-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Tavan Fiyat (TL)
                    {/* 4 Ekim 2026 (Ege, "tavan fiyat / %30 taban fiyat"
                        istegi - derin arastirma sonrasi karar): bakanliktan
                        gelen bir deger DEGIL, Ege'nin kendi belirledigi
                        tavan - bos birakilirsa bu hatta hicbir kisitlama
                        uygulanmaz. Dolu girilirse gise/Seferler bunun %30
                        altina inemez (bkz. app/fiyat_kontrol.py). */}
                    <input
                      type="number"
                      min="0"
                      step="5"
                      inputMode="decimal"
                      value={hatTaslakForm.tavanFiyat}
                      disabled={hatKaydediliyor}
                      onChange={(e) => setHatTaslakForm((f) => ({ ...f, tavanFiyat: e.target.value }))}
                      onBlur={(e) => hatAlaniniKaydet("tavanFiyat", e.target.value)}
                      className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-sm font-normal normal-case text-slate-900 shadow-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
                    />
                    <span className="text-[11px] font-normal normal-case text-slate-400">
                      Boş bırakılırsa bu hatta fiyat kısıtlaması uygulanmaz.
                    </span>
                  </label>
                  <label className="flex flex-col gap-1 text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Durum
                    <select
                      value={seciliHat.durum}
                      disabled={hatKaydediliyor}
                      onChange={(e) => hatDurumunuGuncelle(e.target.value)}
                      className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-sm font-normal normal-case text-slate-900 shadow-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
                    >
                      <option value="aktif">Aktif</option>
                      <option value="pasif">Pasif</option>
                    </select>
                  </label>
                </form>
              )}

              {taslakAktifMi ? (
                <div className="mt-4 flex flex-col gap-2">
                  <button
                    type="button"
                    onClick={tersHattiKaydet}
                    disabled={tersKaydediliyor}
                    className="flex w-full appearance-none items-center justify-center gap-2 rounded-lg bg-green-600 py-2.5 text-sm font-semibold text-white shadow-sm transition-all hover:bg-green-700 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {tersKaydediliyor ? (
                      <>
                        <Loader2 size={15} className="animate-spin" /> Kaydediliyor...
                      </>
                    ) : (
                      <>
                        <Check size={15} strokeWidth={2.4} /> Ters Hattı Kaydet
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={tersTaslaktanVazgec}
                    disabled={tersKaydediliyor}
                    className="appearance-none self-center bg-transparent text-xs font-medium text-slate-500 transition-colors hover:text-slate-700 hover:underline"
                  >
                    İptal Et
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={tersIstikametiOlustur}
                  className="w-full flex justify-center items-center gap-2 border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 py-2.5 rounded-lg shadow-sm transition-all mt-4"
                >
                  <ArrowLeftRight size={15} strokeWidth={2.2} /> Ters İstikameti Oluştur
                </button>
              )}
            </div>
          </div>

          {/* SAG PANEL: dikey timeline */}
          <div className="lg:col-span-6">
            <div className="rounded-xl border border-slate-100 bg-white p-5 shadow-sm">
              <h3 className="mb-5 text-sm font-bold text-slate-800">Güzergah - Durak Sırası</h3>
              <div className="flex flex-col">
                {gorunenHat.stops.map((durak, idx) => {
                  const uyariVarMi =
                    idx > 0 &&
                    durak.onceki_duraktan_sure > UETDS_DINLENME_ESIGI_DK &&
                    durak.tip !== "Mola" &&
                    durak.tip !== "Varış";
                  return (
                    <div key={durak.id} className="flex flex-col">
                      {idx > 0 && (
                        <div className="flex items-stretch gap-3">
                          <div className="flex w-3 shrink-0 justify-center">
                            <div className="w-0.5 bg-slate-300" />
                          </div>
                          <div className="flex flex-1 items-center gap-2 py-4">
                            <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-500 shadow-sm">
                              {sureyiFormatla(durak.onceki_duraktan_sure)} - {durak.onceki_duraktan_mesafe} km
                            </span>
                            {uyariVarMi && (
                              <span className="group relative inline-flex">
                                <AlertTriangle size={15} strokeWidth={2.2} className="text-amber-500" />
                                <span className="pointer-events-none invisible absolute bottom-full left-1/2 z-20 mb-1.5 w-max max-w-[220px] -translate-x-1/2 rounded-md bg-gray-900 px-3 py-2 text-left text-[11px] font-medium leading-snug text-white opacity-0 shadow-lg transition-opacity duration-150 group-hover:visible group-hover:opacity-100">
                                  Dikkat: Yasal şoför dinlenme süresi (4 saat) aşıldı. Lütfen mola ekleyin.
                                </span>
                              </span>
                            )}
                          </div>
                        </div>
                      )}
                      <div className="flex items-start gap-3">
                        <div className="flex w-3 shrink-0 justify-center pt-0.5">
                          <span
                            className={`h-3 w-3 rounded-full border-2 ${durakNoktaSinifi(durak.tip)}`}
                          />
                        </div>
                        <div className="flex items-start gap-2 pb-1">
                          <GripVertical size={15} strokeWidth={2} className="mt-0.5 shrink-0 text-slate-300" />
                          <div>
                            <div className="flex items-center gap-2">
                              <MapPin size={13} strokeWidth={2} className="text-slate-400" />
                              <span className="text-sm font-semibold text-slate-800">{durak.sehir_adi}</span>
                            </div>
                            <span
                              className={`mt-1 inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${durakRozetSinifi(
                                durak.tip
                              )}`}
                            >
                              {durak.tip}
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
                {!taslakAktifMi && (
                  <div className="flex items-stretch gap-3">
                    <div className="flex w-3 shrink-0 justify-center">
                      <div className="w-0.5 bg-slate-300" />
                    </div>
                    <div className="flex-1 py-3">
                      {araDurakEklemeAcik ? (
                        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                          <select
                            value={araDurakSehir}
                            disabled={araDurakEkleniyor}
                            onChange={(e) => setAraDurakSehir(e.target.value)}
                            className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-700 shadow-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
                          >
                            <option value="">Şehir seçin</option>
                            {TURKIYE_ILLERI.map((il) => (
                              <option key={il.plaka} value={il.ad}>
                                {il.ad}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={araDurakEkle}
                            disabled={!araDurakSehir || araDurakEkleniyor}
                            className="appearance-none rounded-md border-0 bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            {araDurakEkleniyor ? "Ekleniyor..." : "Ekle"}
                          </button>
                          <button
                            type="button"
                            disabled={araDurakEkleniyor}
                            onClick={() => {
                              setAraDurakEklemeAcik(false);
                              setAraDurakSehir("");
                            }}
                            className="appearance-none border-0 bg-transparent text-xs font-medium text-slate-500 hover:text-slate-700"
                          >
                            Vazgeç
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setAraDurakEklemeAcik(true)}
                          className="flex w-full appearance-none items-center justify-center gap-1.5 rounded-lg border-2 border-dashed border-slate-300 bg-transparent py-2 text-xs font-semibold text-slate-500 transition-colors hover:border-blue-400 hover:text-blue-600"
                        >
                          <Plus size={13} strokeWidth={2.4} /> Ara Durak Ekle
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="-m-8 h-full overflow-y-auto bg-slate-50 p-6">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Tüm Hatlar</h1>
          <p className="mt-1 text-sm text-slate-500">
            Güzergahları yönetin - duraklarını, mesafelerini ve sürelerini düzenleyin.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={silmeOnayiniAc}
            disabled={secilenHatIdleri.size === 0}
            className={`flex appearance-none items-center gap-1.5 rounded-md border px-4 py-2 text-sm font-medium shadow-sm transition-colors ${
              secilenHatIdleri.size === 0
                ? "cursor-not-allowed border-slate-200 bg-slate-50 text-slate-400 opacity-50"
                : "border-red-300 bg-white text-red-600 hover:bg-red-50"
            }`}
          >
            <Trash2 size={15} strokeWidth={2} /> Seçilenleri Sil
          </button>
          <button
            type="button"
            onClick={yeniHatModaliniAc}
            className="inline-flex appearance-none items-center gap-1.5 rounded-md border-0 bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-blue-700"
          >
            <Plus size={16} strokeWidth={2.4} /> Yeni Hat Ekle
          </button>
        </div>
      </div>

      {hataBanner}

      <div className="flex flex-wrap items-center gap-3 rounded-xl bg-white p-4 shadow-sm">
        <select
          value={filtreNereden}
          onChange={(e) => setFiltreNereden(e.target.value)}
          className="rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 shadow-sm transition-shadow focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
        >
          <option value="">Nereden</option>
          {TURKIYE_ILLERI.map((il) => (
            <option key={il.plaka} value={il.ad}>
              {il.ad}
            </option>
          ))}
        </select>
        <select
          value={filtreNereye}
          onChange={(e) => setFiltreNereye(e.target.value)}
          className="rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 shadow-sm transition-shadow focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
        >
          <option value="">Nereye</option>
          {TURKIYE_ILLERI.map((il) => (
            <option key={il.plaka} value={il.ad}>
              {il.ad}
            </option>
          ))}
        </select>
        <div className="relative flex-1 min-w-[220px]">
          <Search
            size={15}
            strokeWidth={2}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
          />
          <input
            type="text"
            value={aramaMetni}
            onChange={(e) => setAramaMetni(e.target.value)}
            placeholder="Hat kodu veya adı ara..."
            className="w-full rounded-md border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-700 shadow-sm transition-shadow focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
          />
        </div>
      </div>

      {filtrelenmisHatlar.length > 0 && (
        <div className="mt-4 overflow-hidden rounded-xl bg-white shadow-sm">
          <table className="w-full border-collapse text-left text-sm">
            <thead className="bg-slate-50">
              <tr className="border-b border-slate-300">
                <th className="w-10 px-4 py-2.5">
                  <input
                    type="checkbox"
                    aria-label="Tümünü seç"
                    checked={
                      filtrelenmisHatlar.length > 0 &&
                      filtrelenmisHatlar.every((h) => secilenHatIdleri.has(h.id))
                    }
                    onChange={(e) => {
                      const tumuSeciliMi = e.target.checked;
                      setSecilenHatIdleri((onceki) => {
                        const yeni = new Set(onceki);
                        filtrelenmisHatlar.forEach((h) => {
                          if (tumuSeciliMi) yeni.add(h.id);
                          else yeni.delete(h.id);
                        });
                        return yeni;
                      });
                    }}
                    className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                  />
                </th>
                <th className="whitespace-nowrap px-4 py-2.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Hat Kodu
                </th>
                <th className="whitespace-nowrap px-4 py-2.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Nereden
                </th>
                <th className="whitespace-nowrap px-4 py-2.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Nereye
                </th>
                <th className="whitespace-nowrap px-4 py-2.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Toplam Süre
                </th>
                <th className="whitespace-nowrap px-4 py-2.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Toplam Mesafe
                </th>
                <th className="whitespace-nowrap px-4 py-2.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Durum
                </th>
                <th className="w-10 px-4 py-2.5">
                  <span className="sr-only">Detay</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {filtrelenmisHatlar.map((hat) => {
                const { toplamMesafe, toplamSure } = hatToplamlariniHesapla(hat);
                const nereden = hat.stops[0]?.sehir_adi || "—";
                const nereye = hat.stops[hat.stops.length - 1]?.sehir_adi || "—";
                return (
                  <tr
                    key={hat.id}
                    onClick={() => hatSec(hat.id)}
                    className="cursor-pointer border-b border-slate-200 transition-colors last:border-b-0 hover:bg-slate-50"
                  >
                    <td className="px-4 py-2" onClick={(e) => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        checked={secilenHatIdleri.has(hat.id)}
                        onChange={() => satirSecimiDegistir(hat.id)}
                        className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                      />
                    </td>
                    <td className="whitespace-nowrap px-4 py-2 font-semibold text-slate-800">{hat.kodu}</td>
                    <td className="whitespace-nowrap px-4 py-2 text-slate-700">{nereden}</td>
                    <td className="whitespace-nowrap px-4 py-2 text-slate-700">{nereye}</td>
                    <td className="whitespace-nowrap px-4 py-2 text-slate-700">{sureyiFormatla(toplamSure)}</td>
                    <td className="whitespace-nowrap px-4 py-2 text-slate-700">{toplamMesafe} km</td>
                    <td className="whitespace-nowrap px-4 py-2">{durumRozeti(hat.durum)}</td>
                    <td className="whitespace-nowrap px-4 py-2 text-right">
                      <ChevronRight size={16} strokeWidth={2} className="ml-auto text-slate-300" />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {filtrelenmisHatlar.length === 0 && (
        <p className="bilgi-notu mt-4">Bu filtrelerle eşleşen hat yok.</p>
      )}

      {yeniHatModalAcik && (
        <Modal
          baslik="Yeni Hat Oluştur"
          aciklama="Kalkış ve varış seçin; gerçek karayolu mesafesi/süresi otomatik hesaplanacak."
          onKapat={rotaHesaplaniyor ? () => {} : () => setYeniHatModalAcik(false)}
        >
          <form onSubmit={yeniHatOlustur}>
            <label>
              Nereden (Kalkış)
              <select
                required
                disabled={rotaHesaplaniyor}
                value={yeniHatForm.nereden}
                onChange={(e) => setYeniHatForm((f) => ({ ...f, nereden: e.target.value }))}
              >
                <option value="">Şehir seçin</option>
                {TURKIYE_ILLERI.map((il) => (
                  <option key={il.plaka} value={il.ad}>
                    {il.ad}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Nereye (Varış)
              <select
                required
                disabled={rotaHesaplaniyor}
                value={yeniHatForm.nereye}
                onChange={(e) => setYeniHatForm((f) => ({ ...f, nereye: e.target.value }))}
              >
                <option value="">Şehir seçin</option>
                {TURKIYE_ILLERI.map((il) => (
                  <option key={il.plaka} value={il.ad}>
                    {il.ad}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Hat Kodu
              <input
                type="text"
                disabled={rotaHesaplaniyor}
                value={yeniHatForm.kodu}
                onChange={(e) => setYeniHatForm((f) => ({ ...f, kodu: e.target.value }))}
              />
            </label>
            <label>
              Standart Bilet Fiyatı (TL)
              {/* 28 Eylul 2026 (Ege, "Hat Ekleme Ekranina Standart Fiyat
                  Alani" istegi): bilet kesme formu artik bu degeri
                  varsayilan olarak dolduruyor (bkz. SeferOperasyonMerkezi.jsx
                  ::biletFormunuAc) - opsiyonel, bos birakilirsa gise fiyati
                  bilet kesme sirasinda elle girer. */}
              <input
                type="number"
                min="0"
                step="5"
                inputMode="decimal"
                disabled={rotaHesaplaniyor}
                value={yeniHatForm.standartFiyat}
                onChange={(e) => setYeniHatForm((f) => ({ ...f, standartFiyat: e.target.value }))}
              />
            </label>
            {yeniHatForm.nereden && yeniHatForm.nereye && yeniHatForm.nereden === yeniHatForm.nereye && (
              <p style={{ color: "#b00020", fontSize: "0.8rem", margin: 0 }}>
                Kalkış ve varış aynı şehir olamaz.
              </p>
            )}
            {rotaHesaplamaHatasi && (
              <p style={{ color: "#b00020", fontSize: "0.8rem", margin: 0 }}>{rotaHesaplamaHatasi}</p>
            )}
            <div className="modal-eylem-satiri">
              <button type="button" disabled={rotaHesaplaniyor} onClick={() => setYeniHatModalAcik(false)}>
                İptal
              </button>
              <button
                type="submit"
                disabled={
                  rotaHesaplaniyor ||
                  !yeniHatForm.nereden ||
                  !yeniHatForm.nereye ||
                  yeniHatForm.nereden === yeniHatForm.nereye
                }
                style={
                  rotaHesaplaniyor ||
                  !yeniHatForm.nereden ||
                  !yeniHatForm.nereye ||
                  yeniHatForm.nereden === yeniHatForm.nereye
                    ? { opacity: 0.5, cursor: "not-allowed" }
                    : undefined
                }
              >
                {rotaHesaplaniyor ? (
                  <span style={{ display: "inline-flex", alignItems: "center", gap: "0.4rem" }}>
                    <Loader2 size={14} className="animate-spin" /> Hesaplanıyor...
                  </span>
                ) : (
                  "Oluştur"
                )}
              </button>
            </div>
          </form>
        </Modal>
      )}

      <ConfirmDialog
        isOpen={silmeOnayAcik}
        title="Hatları sil"
        message={`${secilenHatIdleri.size} hattı silmek istediğinize emin misiniz? Bu hatlar artık listede görünmeyecek.`}
        confirmLabel="Evet, Sil"
        isLoading={silmeIsleniyor}
        onConfirm={silmeyiOnayla}
        onCancel={() => setSilmeOnayAcik(false)}
      />
    </div>
  );
}
