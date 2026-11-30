import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { apiFetch, koltukSoketiAc } from "../api.js";
import { HAFTA_GUNLERI, hataMesajiCikar } from "../utils.js";
import { useVeri } from "../context/VeriContext.jsx";
import KoltukHaritasi from "../components/KoltukHaritasi.jsx";
import Modal from "../components/Modal.jsx";
import TarihSaatGirisi from "../components/TarihSaatGirisi.jsx";
import TarihGirisi from "../components/TarihGirisi.jsx";
import ConfirmDialog from "../components/ui/ConfirmDialog.jsx";
import {
  AlertTriangle,
  ArrowLeft,
  Bus,
  ChevronRight,
  Clock,
  Hash,
  MapPin,
  Plus,
  Repeat,
  Route as RouteIcon,
  Search,
  Ticket,
  User,
} from "lucide-react";

// 21 Eylul 2026 (Ege, Oasis'in OPERASYON grubundaki acilir "Seferler" alt
// menusunu - Tum Seferler/Iptal Bekleyenler - referans gostererek): eskiden
// Operasyon.jsx'in "Seferler" ve "Iptal Bekleyenler" sekmeleriydi, artik
// tek bir sayfada iki GORUNUM (Kasa.jsx'teki ayni ?view= sorgu parametresi
// deseni - bkz. Layout.jsx'teki MENU_GRUPLARI, Seferler maddesinin
// altOgeler'i doğrudan /seferler?view=tumu ve /seferler?view=iptal-
// bekleyenler'e gidiyor). Filo Yonetimi ayrildi (bkz. Filo.jsx) - bu sayfada
// artik SADECE gunluk-degil-ama-yine-de-operasyonel iki islev var: butun
// seferleri gozden gecirip arac/sofor/muavin atamak (Ana Sayfa'daki kompakt
// Sefer Operasyon Merkezi sadece TEK GUNU gosteriyor, burasi TUM zamanlar),
// ve sefer iptali sonrasi yolcu takibi.
function tarihiFormatla(iso) {
  const tarih = new Date(iso);
  return tarih.toLocaleString("tr-TR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

function seferKoduUret(sefer) {
  return `SF-${String(sefer.id).padStart(5, "0")}`;
}

function saatFormatla(iso) {
  return new Date(iso).toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit", hour12: false });
}

// 24 Eylul 2026 (Ege, "Zaman Cizelgesi (Gantt) + Turnaround/Rotar Cakisma
// Uyarisi" istegi): Sefer modelinde bir "varis zamani" alani YOK (sadece
// kalkis_zamani var, bkz. backend/app/models/operasyon.py::Sefer) - bu
// yuzden hem Gantt bar'inin bitis noktasi hem de rotar/turnaround
// hesaplamasi icin bir TAHMINI sure gerekiyor. Hat'in kendi
// tahmini_sure_saat alani varsa (gercek veri) o kullaniliyor; yoksa,
// SADECE hesaplama/gorsellestirme amacli, acikca belgelenmis bir
// varsayilan sure kullaniliyor - bu "uydurma veri" degil, HatYonetimi.jsx
// icindeki UETDS_DINLENME_ESIGI_DK gibi belgelenmis bir business-rule
// sabiti.
const VARSAYILAN_SEFER_SURESI_SAAT = 2;
const ROTAR_MINIMUM_BOSLUK_DK = 30;

function seferBitisZamaniTahminiHesapla(sefer, hatMapById) {
  const hat = hatMapById.get(sefer.hat_id);
  const sureSaat =
    hat?.tahmini_sure_saat != null && Number(hat.tahmini_sure_saat) > 0
      ? Number(hat.tahmini_sure_saat)
      : VARSAYILAN_SEFER_SURESI_SAAT;
  return new Date(new Date(sefer.kalkis_zamani).getTime() + sureSaat * 60 * 60 * 1000);
}

// Ayni araca (plakaya) atanmis, iptal olmayan seferleri kalkis saatine gore
// sıralayip, art arda gelen her ikili icin bosluğu (onceki seferin tahmini
// bitisi -> sonraki seferin kalkisi) hesaplar; ROTAR_MINIMUM_BOSLUK_DK'dan
// azsa SONRAKI seferin id'sini "riskli" olarak isaretler (Ege: "o seferin
// yanina bir uyari ikonu koy" - cakismayi yaratan, gec kalkan sefer).
function rotarRiskliSeferIdleriniHesapla(seferler, hatMapById) {
  const riskli = new Set();
  const araclaraGoreGrupla = new Map();
  seferler
    .filter((s) => s.durum !== "iptal" && s.arac_id)
    .forEach((s) => {
      if (!araclaraGoreGrupla.has(s.arac_id)) araclaraGoreGrupla.set(s.arac_id, []);
      araclaraGoreGrupla.get(s.arac_id).push(s);
    });
  araclaraGoreGrupla.forEach((liste) => {
    const sirali = [...liste].sort((a, b) => new Date(a.kalkis_zamani) - new Date(b.kalkis_zamani));
    for (let i = 1; i < sirali.length; i += 1) {
      const onceki = sirali[i - 1];
      const simdiki = sirali[i];
      const oncekiBitis = seferBitisZamaniTahminiHesapla(onceki, hatMapById);
      const bosluklarDk = (new Date(simdiki.kalkis_zamani).getTime() - oncekiBitis.getTime()) / 60000;
      if (bosluklarDk < ROTAR_MINIMUM_BOSLUK_DK) {
        riskli.add(simdiki.id);
      }
    }
  });
  return riskli;
}

const ROTAR_UYARI_METNI =
  "Dikkat: Araç hazırlığı ve temizlik için yetersiz süre (30 dakikadan az). Rötar riski yüksek!";

// 25 Eylul 2026 (Ege, "İptal Bekleyenler Sayfasının Menüye Eklenmesi"
// istegi): eskiden bu dosyada iki GORUNUM vardi (?view=tumu / ?view=iptal-
// bekleyenler, bkz. eski GORUNUMLER sabiti). "İptal Bekleyenler" artik
// kendi route'una (/satis/iade-degisim) sahip AYRI bir sayfa
// (IadeDegisim.jsx) - bu dosyada SADECE "Tüm Seferler" kaldi, gorunum
// switching mantigina artik gerek yok.
export default function Seferler() {
  // 1 Ekim 2026 (Ege, "koltuk haritasi acildi ama scrollayamadigim icin
  // atamayi kaydet kismini goremiyorum" bug raporu): TumSeferlerSekmesi
  // kendi kok div'inde "h-full overflow-y-auto" kullaniyor (bkz. o
  // bilesendeki 1 Ekim yorumu, .dashboard-kompakt deseni) ama bu YUZEYSEL
  // sarmalayici <div> hicbir yukseklik class'i tasimiyordu - CSS'te
  // height:100% (h-full) tanimsiz/auto yukseklikli bir ataya karsi hicbir
  // sey ifade etmez, zincir burada kopuyordu. Sonuc: TumSeferlerSekmesi
  // icerigi kadar BUYUYORDU, .sayfa-icerigi'nin (index.css, overflow:
  // hidden) kendisi onu SESSIZCE KIRPIYORDU - scrollbar hic cikmiyordu.
  // Duzeltme: zincirin kopmamasi icin bu sarmalayiciya da h-full verildi.
  return (
    <div className="h-full">
      <TumSeferlerSekmesi />
    </div>
  );
}

function TumSeferlerSekmesi() {
  // 24 Eylul 2026 (Komuta Merkezi'nden "Hemen Ata"/"Detaya Git" deep-link'i
  // icin): URL'de ?sefer=<id> varsa o seferi otomatik sec.
  const [searchParams] = useSearchParams();
  // 25 Eylul 2026 (Ege, "Global Context Mimari Gecisi" istegi): seferler/
  // hatlar/araclar/personel artik bu sayfaya ozel degil, VeriContext'teki
  // PAYLASILAN state - Filo'dan eklenen bir arac veya baska bir sekmede
  // yapilan bir sefer islemi, sayfa yenilenmeden burada da ANINDA gorunuyor.
  const {
    seferler,
    setSeferler,
    hatlar,
    setHatlar,
    araclar,
    setAraclar,
    personel,
    temelVerileriYukle,
    temelVeriYukleniyor: yukleniyor,
    updateSeferStatus,
    deleteSefer,
    duzenliSeferSablonlari,
    addDuzenliSeferSablonu,
    updateDuzenliSeferSablonu,
  } = useVeri();
  const [seciliSeferId, setSeciliSeferId] = useState(null);
  const [koltuklar, setKoltuklar] = useState(null);
  const [hata, setHata] = useState("");

  // 25 Eylul 2026 (Ege, "Seferler Sayfasi - Varsayilan Siralama (UX
  // Zekasi)" istegi): varsayilan yon "asc" (en eski sefer en ustte) -
  // operasyonel olarak verimsizdi, ilk acilista en yeni/yaklasan sefer en
  // ustte gorunsun diye "desc" yapildi. Kullanici basliga tiklayip yine
  // istedigi yone cevirebiliyor (asagidaki toggle mantigi degismedi).
  const [siralamaAlani, setSiralamaAlani] = useState("kalkis_zamani");
  const [siralamaYonu, setSiralamaYonu] = useState("desc");

  const [atamaAracId, setAtamaAracId] = useState("");
  const [atamaSoforId, setAtamaSoforId] = useState("");
  const [atamaMuavinId, setAtamaMuavinId] = useState("");
  const [atamaMesaji, setAtamaMesaji] = useState("");
  const [atamaHata, setAtamaHata] = useState("");

  const [seferIptalFormAcik, setSeferIptalFormAcik] = useState(false);
  const [seferIptalAciklamasi, setSeferIptalAciklamasi] = useState("");

  // 24 Eylul 2026 (Ege, "Sefer Yonetimi" modulu - yeni Master-Detail Tailwind
  // tasarimi istegi): bu sayfa (sidebar'da zaten var olan "Seferler > Tum
  // Seferler" baglantisi, bkz. Layout.jsx MENU_GRUPLARI) SIFIRDAN yeni bir
  // sayfa olarak DEGIL, mevcut TumSeferlerSekmesi'nin ic tasarimi olarak
  // yeniden yazildi - ayni route/sidebar zaten mevcuttu. Filtre bari icin:
  const [filtreTarih, setFiltreTarih] = useState("");
  const [filtreDurum, setFiltreDurum] = useState("");
  const [filtreHatId, setFiltreHatId] = useState("");
  const [aramaMetni, setAramaMetni] = useState("");
  // Detay gorunumundeki "Koltuk & Bilet Yonetimi" sekmesi icin - Ana
  // Sayfa'daki Sefer Operasyon Merkezi'nin ayni verisini ayni /seferler/
  // {id}/biletler ve /rezervasyonlar?sefer_id= uclarindan cekiyor.
  const [biletler, setBiletler] = useState([]);
  const [rezervasyonlar, setRezervasyonlar] = useState([]);
  const [aktifDetaySekmesi, setAktifDetaySekmesi] = useState("guzergah");
  const [aktifKoltukBiletSekmesi, setAktifKoltukBiletSekmesi] = useState("biletler");

  // 24 Eylul 2026 (Ege, "Enterprise SaaS Derinlikli Kart" redesign istegi):
  // Master View'a "+ Yeni Sefer Ekle" ana aksiyonu ve satir checkbox'lari
  // eklendi.
  // Sefer Ekle formu - Ana Sayfa/Sefer Operasyon Merkezi'ndeki AYNI POST
  // /seferler ucunu ve alanlari (hat_id/kalkis_zamani/arac_id) kullaniyor,
  // ama o sayfadaki modal kendi bilesen govdesine gomulu (paylasilan bir
  // bilesen degil) - kod tekrarini onlemek icin oraya baglanmak yerine,
  // bu sayfaya ozel kucuk/bagimsiz bir kopyasi yazildi (Ege'ye raporda
  // belirtilecek).
  // 30 Eylul 2026 (Ege: "Sefer Ekle ekranindaki Arac secimini tamamen
  // kaldir, zaten koltuk haritasinin ustunde Plaka atama alani var" -
  // Ana Sayfa/Sefer Operasyon Merkezi'ndeki AYNI istek buraya da
  // uygulandi, tutarlilik icin): arac_id form state'inden kaldirildi.
  const bosSeferEkleFormu = { hat_id: "", kalkis_zamani: "" };
  const [seferEkleModalAcik, setSeferEkleModalAcik] = useState(false);
  const [seferEkleForm, setSeferEkleForm] = useState(bosSeferEkleFormu);
  const [seferEkleMesaji, setSeferEkleMesaji] = useState("");

  // 1 Ekim 2026 (Ege, "sefer ekle kismina duzenli ekleme kismini da
  // yapalim eger seferlerden eklenirse duzenliligi de ayarlanabilsin"
  // istegi): "Yeni Sefer Ekle" modaline tekil/duzenli ayrimi eklendi.
  // Duzenli secilirse artik tek bir Sefer degil, bir DuzenliSeferSablonu
  // (bkz. backend app/models/operasyon.py) olusturuluyor - o kalip,
  // VeriContext'teki ilk yuklemede "kayan 8 haftalik pencere" mantigiyla
  // gercek Sefer kayitlarina donusuyor (bkz. POST /seferler/duzenli/
  // uret-tumunu). Asagidaki "Duzenli Seferler" butonu/modali ile bu
  // kaliplar sonradan Aktif/Pasif yapilabiliyor ve gun/saat/hat
  // ayarlanabiliyor - ama bu DUZENLEME islemi SADECE bundan SONRA
  // uretilecek seferleri etkiler, daha once uretilmis seferlere hic
  // dokunmuyor (Ege'nin acik tercihi).
  const [seferEkleTuru, setSeferEkleTuru] = useState("tekil");
  const bosDuzenliForm = { hat_id: "", gunler: [], saat: "08", dakika: "00" };
  const [duzenliForm, setDuzenliForm] = useState(bosDuzenliForm);

  const [duzenliSeferlerModalAcik, setDuzenliSeferlerModalAcik] = useState(false);
  const [duzenliYonetimMesaji, setDuzenliYonetimMesaji] = useState("");
  const [duzenliDuzenlenenId, setDuzenliDuzenlenenId] = useState(null);
  const [duzenliDuzenleForm, setDuzenliDuzenleForm] = useState(bosDuzenliForm);

  const SAAT_SECENEKLERI = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, "0"));
  const DAKIKA_SECENEKLERI = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, "0"));

  function duzenliGunDegistir(gun) {
    setDuzenliForm((onceki) => {
      const varMi = onceki.gunler.includes(gun);
      return {
        ...onceki,
        gunler: varMi ? onceki.gunler.filter((g) => g !== gun) : [...onceki.gunler, gun].sort((a, b) => a - b),
      };
    });
  }

  function duzenliSeferlerModaliniAc() {
    setDuzenliYonetimMesaji("");
    setDuzenliDuzenlenenId(null);
    setDuzenliSeferlerModalAcik(true);
  }

  function duzenliDuzenlemeyiBaslat(sablon) {
    setDuzenliDuzenlenenId(sablon.id);
    setDuzenliDuzenleForm({
      hat_id: String(sablon.hat_id),
      gunler: sablon.haftanin_gunleri,
      saat: String(sablon.kalkis_saat).padStart(2, "0"),
      dakika: String(sablon.kalkis_dakika).padStart(2, "0"),
    });
    setDuzenliYonetimMesaji("");
  }

  function duzenliDuzenlemeGunDegistir(gun) {
    setDuzenliDuzenleForm((onceki) => {
      const varMi = onceki.gunler.includes(gun);
      return {
        ...onceki,
        gunler: varMi ? onceki.gunler.filter((g) => g !== gun) : [...onceki.gunler, gun].sort((a, b) => a - b),
      };
    });
  }

  async function duzenliDuzenlemeyiKaydet(sablonId) {
    if (!duzenliDuzenleForm.hat_id || duzenliDuzenleForm.gunler.length === 0) {
      setDuzenliYonetimMesaji("Hat ve en az bir gün zorunludur.");
      return;
    }
    try {
      await updateDuzenliSeferSablonu(sablonId, {
        hat_id: Number(duzenliDuzenleForm.hat_id),
        haftanin_gunleri: duzenliDuzenleForm.gunler,
        kalkis_saat: Number(duzenliDuzenleForm.saat),
        kalkis_dakika: Number(duzenliDuzenleForm.dakika),
      });
      setDuzenliDuzenlenenId(null);
    } catch (hata) {
      setDuzenliYonetimMesaji(hata.message || "Düzenli sefer kalıbı güncellenemedi.");
    }
  }

  async function duzenliAktifligiDegistir(sablon) {
    try {
      await updateDuzenliSeferSablonu(sablon.id, { aktif_mi: !sablon.aktif_mi });
    } catch (hata) {
      setDuzenliYonetimMesaji(hata.message || "Durum güncellenemedi.");
    }
  }

  // Tablo satir checkbox'lari - su an icin sadece secim durumunu tutuyor,
  // henuz bagli bir toplu-islem (bulk action) YOK (Ege'nin spec'inde
  // istenmedi) - ileride "secilenleri iptal et" gibi bir ozellik icin hazir
  // altyapi, raporda ayrica belirtilecek.
  const [secilenSeferIdleri, setSecilenSeferIdleri] = useState(() => new Set());

  function satirSecimiDegistir(seferId) {
    setSecilenSeferIdleri((onceki) => {
      const yeni = new Set(onceki);
      if (yeni.has(seferId)) {
        yeni.delete(seferId);
      } else {
        yeni.add(seferId);
      }
      return yeni;
    });
  }

  // 24 Eylul 2026 (Ege, "+ Yeni Sefer Ekle" istegi): Ana Sayfa/Sefer
  // Operasyon Merkezi'ndeki ayni POST /seferler ucunu kullanan, bu sayfaya
  // ozel bagimsiz kopya (yukarida bosSeferEkleFormu yaninda aciklandi).
  function seferEkleModaliniAc() {
    setSeferEkleForm(bosSeferEkleFormu);
    setSeferEkleTuru("tekil");
    setDuzenliForm(bosDuzenliForm);
    setSeferEkleMesaji("");
    setSeferEkleModalAcik(true);
  }

  function seferEkleFormAlaniDegisti(alan, deger) {
    setSeferEkleForm((onceki) => ({ ...onceki, [alan]: deger }));
  }

  async function seferEkle(olay) {
    olay.preventDefault();
    setSeferEkleMesaji("");

    if (seferEkleTuru === "duzenli") {
      if (!duzenliForm.hat_id || duzenliForm.gunler.length === 0) {
        setSeferEkleMesaji("Hat ve en az bir gün zorunludur.");
        return;
      }
      try {
        await addDuzenliSeferSablonu({
          hat_id: Number(duzenliForm.hat_id),
          haftanin_gunleri: duzenliForm.gunler,
          kalkis_saat: Number(duzenliForm.saat),
          kalkis_dakika: Number(duzenliForm.dakika),
        });
        setSeferEkleModalAcik(false);
      } catch (hata) {
        setSeferEkleMesaji(hata.message || "Düzenli sefer kalıbı eklenemedi.");
      }
      return;
    }

    if (!seferEkleForm.hat_id || !seferEkleForm.kalkis_zamani) {
      setSeferEkleMesaji("Hat ve kalkış zamanı zorunludur.");
      return;
    }

    const govde = {
      hat_id: Number(seferEkleForm.hat_id),
      kalkis_zamani: new Date(seferEkleForm.kalkis_zamani).toISOString(),
      arac_id: null,
    };

    const yanit = await apiFetch("/seferler", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(govde),
    });
    if (yanit.ok) {
      const yeniSefer = await yanit.json();
      await temelVerileriYukle();
      setSeferEkleModalAcik(false);
      seferSec(yeniSefer.id);
    } else {
      const detay = await yanit.json().catch(() => null);
      setSeferEkleMesaji(hataMesajiCikar(detay, "Sefer eklenemedi."));
    }
  }

  // 24 Eylul 2026 (Ege, "Toplu Islemler" bari istegi), 25 Eylul 2026 (Ege,
  // "Global ve Reusable Bileşenler (Silme Modalı)" + "Seferler Sayfası Buton
  // Mantığı" istegi): secili seferler uzerinde calisan iki aksiyon, artik
  // ikisi de eski window.confirm() yerine global <ConfirmDialog/> ile onay
  // aliyor. "Toplu Iptal Et" GERCEK bir islem - VeriContext'teki
  // updateSeferStatus() servisini cagirir (secili/henuz iptal edilmemis her
  // sefer icin ayni /seferler/{id}/iptal ucunu sirayla cagirir - backend'de
  // gercek bir "toplu iptal" ucu yok). "Secilenleri Sil" ise VeriContext'teki
  // deleteSefer() servisini cagirir - o servis de KASITLI OLARAK gercek bir
  // silme yapmiyor: backend'de hicbir DELETE /seferler/{id} ucu YOK (bkz.
  // app/routers/operasyon.py) ve bir seferi kalici silmek Bilet/
  // Rezervasyon/U-ETDS bildirim kayitlariyla iliskisi nedeniyle riskli bir
  // veri-butunlugu karari - servis sadece bunu acikca belirten bir bilgi
  // mesaji donuyor, Ege'ye raporda ayrica belirtildi.
  const [topluIslemYukleniyor, setTopluIslemYukleniyor] = useState(false);
  const [topluIslemMesaji, setTopluIslemMesaji] = useState("");
  const [topluOnayModu, setTopluOnayModu] = useState(null); // "iptal" | "sil" | null

  function topluIptalOnayiniAc() {
    const hedefSayisi = filtrelenmisSeferleriGetir().filter(
      (s) => secilenSeferIdleri.has(s.id) && s.durum !== "iptal"
    ).length;
    if (hedefSayisi === 0) {
      setTopluIslemMesaji("Seçilenler arasında iptal edilebilecek (aktif) bir sefer yok.");
      return;
    }
    setTopluIslemMesaji("");
    setTopluOnayModu("iptal");
  }

  async function topluIptalEt() {
    const hedefler = filtrelenmisSeferleriGetir().filter(
      (s) => secilenSeferIdleri.has(s.id) && s.durum !== "iptal"
    );
    setTopluIslemYukleniyor(true);
    setTopluIslemMesaji("");
    const { basarili, basarisiz } = await updateSeferStatus(
      hedefler.map((sefer) => sefer.id),
      "İptal"
    );
    setSecilenSeferIdleri(new Set());
    setTopluIslemYukleniyor(false);
    setTopluOnayModu(null);
    setTopluIslemMesaji(
      basarisiz === 0
        ? `${basarili} sefer iptal edildi.`
        : `${basarili} sefer iptal edildi, ${basarisiz} sefer iptal edilemedi.`
    );
  }

  function topluSilmeOnayiniAc() {
    if (secilenSeferIdleri.size === 0) return;
    setTopluIslemMesaji("");
    setTopluOnayModu("sil");
  }

  async function topluSilmeyiDeneme() {
    setTopluIslemYukleniyor(true);
    const sonuc = await deleteSefer(Array.from(secilenSeferIdleri));
    setTopluIslemYukleniyor(false);
    setTopluOnayModu(null);
    setTopluIslemMesaji(sonuc.mesaj);
  }

  useEffect(() => {
    const seferIdParam = searchParams.get("sefer");
    if (!seferIdParam) return;
    const id = Number(seferIdParam);
    if (!Number.isNaN(id)) setSeciliSeferId(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!seciliSeferId) return undefined;

    const soket = koltukSoketiAc(seciliSeferId);
    soket.onmessage = (olay) => {
      const { koltuk_no, durum } = JSON.parse(olay.data);
      setKoltuklar((onceki) =>
        onceki ? onceki.map((k) => (k.koltuk_no === koltuk_no ? { ...k, durum } : k)) : onceki
      );
    };

    return () => soket.close();
  }, [seciliSeferId]);

  async function koltukHaritasiniYenile(seferId) {
    const yanit = await apiFetch(`/seferler/${seferId}/koltuklar`);
    if (yanit.ok) {
      setKoltuklar(await yanit.json());
      setHata("");
    } else {
      const detay = await yanit.json().catch(() => null);
      setHata(detay?.detail || "Koltuk haritasi yuklenemedi.");
    }
  }

  function seciliSeferiBul(seferId) {
    return seferler.find((s) => s.id === seferId) || null;
  }

  async function seferSec(seferId) {
    setSeciliSeferId(seferId);
    setKoltuklar(null);
    setHata("");
    setAtamaMesaji("");
    setAtamaHata("");
    setAktifDetaySekmesi("guzergah");
    setAktifKoltukBiletSekmesi("biletler");
    setBiletler([]);
    setRezervasyonlar([]);

    const sefer = seciliSeferiBul(seferId);
    setAtamaAracId(sefer?.arac_id ?? "");
    setAtamaSoforId(sefer?.sofor_id ?? "");
    setAtamaMuavinId(sefer?.muavin_id ?? "");
    setSeferIptalFormAcik(false);
    setSeferIptalAciklamasi("");

    if (sefer?.arac_id) {
      await koltukHaritasiniYenile(seferId);
    }
    const [biletYaniti, rezYaniti] = await Promise.all([
      apiFetch(`/seferler/${seferId}/biletler`),
      apiFetch(`/rezervasyonlar?sefer_id=${seferId}`),
    ]);
    if (biletYaniti.ok) setBiletler(await biletYaniti.json());
    if (rezYaniti.ok) setRezervasyonlar(await rezYaniti.json());
  }

  function geriDon() {
    setSeciliSeferId(null);
  }

  async function atamayiKaydet(olay) {
    olay.preventDefault();
    setAtamaMesaji("");
    setAtamaHata("");

    const govde = {
      arac_id: atamaAracId === "" ? null : Number(atamaAracId),
      sofor_id: atamaSoforId === "" ? null : Number(atamaSoforId),
      muavin_id: atamaMuavinId === "" ? null : Number(atamaMuavinId),
    };
    const gonderilecek = {};
    if (govde.arac_id !== null) gonderilecek.arac_id = govde.arac_id;
    if (govde.sofor_id !== null) gonderilecek.sofor_id = govde.sofor_id;
    if (govde.muavin_id !== null) gonderilecek.muavin_id = govde.muavin_id;

    const yanit = await apiFetch(`/seferler/${seciliSeferId}/atama`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(gonderilecek),
    });
    if (yanit.ok) {
      setAtamaMesaji("Atama kaydedildi.");
      await temelVerileriYukle();
      if (govde.arac_id) {
        await koltukHaritasiniYenile(seciliSeferId);
      }
    } else {
      const detay = await yanit.json().catch(() => null);
      setAtamaHata(detay?.detail || "Atama kaydedilemedi.");
    }
  }

  // 24 Eylul 2026, 2. tur (Ege, "koltuk haritasi read-only olmali, tiklaninca
  // secilmis gibi renklenmesin" hata raporu): kok sebep bulundu - bos bir
  // koltuga tiklamak bu SALT-OKUNUR durum izleme panelinden bile GERCEK bir
  // backend kilidi (POST .../kilitle) olusturuyordu (rengi indigo'ya donerek
  // "secilmis" gibi gorunuyordu). Bu sadece durum panelinin GISE ekraniyla
  // (SeferOperasyonMerkezi.jsx) ayni fonksiyonu/state'i (koltukTiklandi,
  // kilitlerim) paylasmasindan kaynaklaniyordu - burada hicbir satis/kilitleme
  // islemi YAPILMAMASI gerektigi icin ikisi tamamen ayrildi: koltukTiklandi
  // VE kilitlerim state'i bu dosyadan TAMAMEN KALDIRILDI, KoltukHaritasi'na
  // artik onKoltukTiklandi hic gecilmiyor (bkz. KoltukBiletSekmesi) - o
  // bilesen bu prop yoksa otomatik olarak tiklanamaz/salt-okunur render
  // ediyor (bkz. KoltukHaritasi.jsx'teki ilgili not).
  // 22 Eylul 2026: KoltukHaritasi.jsx artik custom CSS yerine Tailwind
  // utility class'lari bekliyor (bkz. o dosyadaki ve SeferOperasyonMerkezi.
  // jsx'teki ayni tarihli not) - burasi da SADECE bu fonksiyonun donus
  // degeri degisti, geri kalan mantik ayni kaldi.
  // 24 Eylul 2026 (Ege, "koltuk haritasi senkron degil" hata raporu): eskiden
  // "bu mini haritada cinsiyet/rezervasyon verisi gelmiyor" diye SADECE
  // kilitli/satildi/bos dallari vardi - halbuki bu bilesen zaten `biletler`
  // (cinsiyet icin) VE backend'in durum="rezerve" degerini KULLANABILIRDI,
  // sadece kod bu iki dali islemiyordu. SeferOperasyonMerkezi.jsx'teki AYNI
  // cinsiyet/rezerve renklendirmesi (mor=rezerve, mavi=erkek, pembe=kadin)
  // buraya da eklendi - artik iki ekran da BIREBIR ayni lejanti kullaniyor
  // (bkz. KoltukHaritasi.jsx::LEJANT_OGELERI).
  function koltukSinifi(koltuk) {
    if (koltuk.durum === "satildi") {
      const bilet = biletler.find((b) => b.koltuk_no === koltuk.koltuk_no && b.durum === "aktif");
      if (bilet?.cinsiyet === "K") return "border-transparent bg-pink-500 text-white shadow-sm";
      if (bilet?.cinsiyet === "E") return "border-transparent bg-blue-500 text-white shadow-sm";
      return "border-slate-300 bg-slate-100 text-slate-500";
    }
    if (koltuk.durum === "rezerve") return "border-transparent bg-purple-500 text-white shadow-sm";
    if (koltuk.durum === "kilitli")
      return "border-transparent bg-amber-500 text-white shadow-sm cursor-not-allowed";
    return "border-slate-200 bg-white text-slate-700";
  }

  // 24 Eylul 2026, 4. tur (Ege, "tooltip sadece isim/fiyat yetmiyor, TC ve
  // telefon da gorunsun, coklu satirli gercek bir kutucuk olsun" istegi):
  // artik tek bir string degil, KoltukHaritasi'nin { isim, fiyatMetni, tc,
  // telefon } bekleyen yapisal tooltip kutusuna uygun bir obje donduruyor.
  // TC/telefon icin UYDURMA/mock veri EKLENMEDI - ikisi de zaten backend
  // schemas.py'de gercek alanlar: BiletYaniti.yolcu_tc_kimlik_no/
  // yolcu_telefon (satildi koltuklar icin).
  // 4 Ekim 2026 (Ege, "rezervasyon asamasinda TC de istenmeli" istegi):
  // asagidaki "rezerve koltuklarda tc bilerek null" davranisi artik
  // GECERSIZ - RezervasyonYaniti'ye yolcu_tc_kimlik_no eklendi (bkz.
  // backend schemas.py), TC artik rezervasyon olusturulurken toplaniyor.
  // Eski (bu degisiklikten once olusturulmus) rezervasyonlarda hala null
  // olabilir - `|| null` fallback'i bu yuzden korundu, tooltip satiri o
  // durumda otomatik atlanir (KoltukHaritasi.jsx'in zaten yaptigi gibi).
  function koltukDetayi(koltuk) {
    if (koltuk.durum === "satildi") {
      const bilet = biletler.find((b) => b.koltuk_no === koltuk.koltuk_no && b.durum === "aktif");
      if (!bilet?.yolcu_ad_soyad) return null;
      const fiyatMetni =
        bilet.fiyat === null || bilet.fiyat === undefined
          ? ""
          : `${Number(bilet.fiyat).toLocaleString("tr-TR", { minimumFractionDigits: 2 })} TL`;
      return {
        isim: bilet.yolcu_ad_soyad,
        fiyatMetni,
        tc: bilet.yolcu_tc_kimlik_no || null,
        telefon: bilet.yolcu_telefon || null,
      };
    }
    if (koltuk.durum === "rezerve") {
      const rezervasyon = rezervasyonlar.find(
        (r) => r.koltuk_no === koltuk.koltuk_no && r.durum === "acik"
      );
      if (!rezervasyon?.yolcu_ad_soyad) return null;
      return {
        isim: `${rezervasyon.yolcu_ad_soyad} (Rezerve)`,
        fiyatMetni: "",
        tc: rezervasyon.yolcu_tc_kimlik_no || null,
        telefon: rezervasyon.yolcu_telefon || null,
      };
    }
    return null;
  }

  function hatAdi(hatId) {
    return hatlar.find((h) => h.id === hatId)?.ad || `Hat #${hatId}`;
  }

  function personelAdi(personelId) {
    return personel.find((p) => p.id === personelId)?.ad_soyad || null;
  }

  function aracPlaka(aracId) {
    return araclar.find((a) => a.id === aracId)?.plaka || null;
  }

  function siralamayiDegistir(alan) {
    if (siralamaAlani === alan) {
      setSiralamaYonu(siralamaYonu === "asc" ? "desc" : "asc");
    } else {
      setSiralamaAlani(alan);
      setSiralamaYonu("asc");
    }
  }

  function siraliSeferleriGetir() {
    const kopya = [...seferler];
    kopya.sort((a, b) => {
      let av;
      let bv;
      if (siralamaAlani === "hat") {
        av = hatAdi(a.hat_id);
        bv = hatAdi(b.hat_id);
      } else if (siralamaAlani === "durum") {
        av = a.durum;
        bv = b.durum;
      } else {
        av = a.kalkis_zamani;
        bv = b.kalkis_zamani;
      }
      if (av < bv) return siralamaYonu === "asc" ? -1 : 1;
      if (av > bv) return siralamaYonu === "asc" ? 1 : -1;
      return 0;
    });
    return kopya;
  }

  // 24 Eylul 2026 (Ege, filtre bari istegi): backend /seferler ucu filtre
  // parametresi almiyor (tum seferleri tek seferde donuyor - gunluk ~50
  // sefer x 30 gun olcegi icin istemci tarafi filtreleme yeterli, bkz.
  // proje notlari), o yuzden burada dogrudan JS ile filtreleniyor. Ege'nin
  // istedigi "Durum (Aktif/Pasif)" etiketleri, backend'in gercek
  // Sefer.durum degerlerine ("planlandi"/"iptal") eslendi.
  function filtrelenmisSeferleriGetir(zorunluGun) {
    const q = aramaMetni.trim().toLowerCase();
    const gunFiltresi = zorunluGun || filtreTarih;
    return siraliSeferleriGetir().filter((sefer) => {
      // 24 Eylul 2026, 4. tur (Ege, "Durum filtresi tablodaki yeni 3'lu
      // rozetle eslessin" istegi): tablodaki badge (Aktif/Tamamlandi/Iptal)
      // ayni "gecmisMi" turetme mantigiyla (kalkis_zamani < su an VE
      // durum !== iptal) burada da uygulandi - eskiden sadece "aktif" (=
      // iptal degil, gecmis/gelecek ayrimi yok) / "pasif" (= iptal) 2'li
      // ayrim vardi.
      if (filtreDurum) {
        const gecmisMi = sefer.durum !== "iptal" && new Date(sefer.kalkis_zamani) < new Date();
        if (filtreDurum === "aktif" && (sefer.durum === "iptal" || gecmisMi)) return false;
        if (filtreDurum === "tamamlandi" && !gecmisMi) return false;
        if (filtreDurum === "iptal" && sefer.durum !== "iptal") return false;
      }
      // 24 Eylul 2026 (Gantt istegi): zorunluGun verildiginde (Gantt tek-gun
      // gorunumu), filtreTarih bos olsa bile o gunun DISINDAKI seferler
      // filtrelenir - Liste gorunumunun kendi filtreTarih davranisi
      // (bos = tum gunler) DEGISMEDI, sadece Gantt bu ayni fonksiyonu
      // zorunluGun ile cagirdiginda ekstra bir kisitlama devreye giriyor.
      if (gunFiltresi) {
        const seferGunu = new Date(sefer.kalkis_zamani).toISOString().slice(0, 10);
        if (seferGunu !== gunFiltresi) return false;
      }
      if (filtreHatId && String(sefer.hat_id) !== String(filtreHatId)) return false;
      if (q) {
        const plaka = (aracPlaka(sefer.arac_id) || "").toLowerCase();
        const kod = seferKoduUret(sefer).toLowerCase();
        if (!plaka.includes(q) && !kod.includes(q)) return false;
      }
      return true;
    });
  }

  function filtreleriTemizle() {
    setFiltreTarih("");
    setFiltreDurum("");
    setFiltreHatId("");
    setAramaMetni("");
  }

  async function seferiIptalEt() {
    if (!seciliSeferId) return;
    setAtamaHata("");
    const yanit = await apiFetch(`/seferler/${seciliSeferId}/iptal`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ iptal_aciklamasi: seferIptalAciklamasi }),
    });
    if (yanit.ok) {
      setSeferIptalFormAcik(false);
      setSeferIptalAciklamasi("");
      setAtamaMesaji("Sefer iptal edildi.");
      await temelVerileriYukle();
      // 25 Eylul 2026 (Ege, "Acil Durum Bildirimi (Kriz Zekasi)" istegi):
      // Layout.jsx sadece MOUNT'ta kritik-aksiyonlari cekiyor - bu event
      // ona "hemen tekrar cek" diyor, boylece satilmis bileti olan bir
      // sefer iptal edildiginde bildirim zili SAYFA YENILENMEDEN aninda
      // guncelleniyor.
      window.dispatchEvent(new CustomEvent("kritik-aksiyon-yenile"));
    } else {
      const detay = await yanit.json().catch(() => null);
      setAtamaHata(detay?.detail || "Sefer iptal edilemedi.");
    }
  }

  const seciliSefer = seciliSeferId ? seciliSeferiBul(seciliSeferId) : null;
  // 24 Eylul 2026, 5. tur (Ege, "Tamamlanmis/Iptal seferlerde operasyonel
  // degisiklik yapilamamali" is kurali raporu): tablodaki (665839a) badge
  // ile AYNI gecmisMi turetmesi - "Seferi Iptal Et" zaten durum==="iptal"
  // icin AYRICA engelleniyordu (asagida), ama "Tamamlandi" (iptal
  // edilmemis, kalkis_zamani gecmis) durumu hic kontrol edilmiyordu; hem
  // "Atamayi Duzenle" hem "Seferi Iptal Et" o durumda hala tam
  // tiklanabilirdi. seciliSeferDuzenlenebilir=false oldugunda ikisi de
  // TAMAMEN devre disi (disabled + pointer-events-none + tiklanamaz).
  const seciliSeferGecmisMi =
    seciliSefer != null && seciliSefer.durum !== "iptal" && new Date(seciliSefer.kalkis_zamani) < new Date();
  const seciliSeferDuzenlenebilir = seciliSefer != null && seciliSefer.durum !== "iptal" && !seciliSeferGecmisMi;
  const KILITLI_ISLEM_ACIKLAMASI = "Geçmiş veya iptal edilmiş seferlerde değişiklik yapılamaz.";
  const seciliHat = seciliSefer ? hatlar.find((h) => h.id === seciliSefer.hat_id) : null;
  const seciliArac = seciliSefer ? araclar.find((a) => a.id === seciliSefer.arac_id) : null;
  const seciliDuraklar = seciliHat?.duraklar ? [...seciliHat.duraklar].sort((a, b) => a.sira - b.sira) : [];
  const filtrelenmisSeferler = filtrelenmisSeferleriGetir();

  // 28 Eylul 2026 (Ege, "Zaman Cizelgesini Komuta Merkezi'ne Tasima" istegi):
  // Zaman Cizelgesi (Gantt) gorunumu bu sayfadan TAMAMEN kaldirildi (bkz.
  // components/ZamanCizelgesiPaneli.jsx, artik Komuta Merkezi'nde) - ama
  // "Rotar Cakisma Uyarisi" ayni Set'ten hem oradaki hem BURADAKI (Liste)
  // tabloda calismaya devam ediyor, bu yuzden hesaplama BURADA KALDI.
  const hatMapById = useMemo(() => new Map(hatlar.map((h) => [h.id, h])), [hatlar]);
  const rotarRiskliSeferIdleri = useMemo(
    () => rotarRiskliSeferIdleriniHesapla(seferler, hatMapById),
    [seferler, hatMapById]
  );

  // 1 Ekim 2026 (Ege, "koltuk haritasi gelince ekrana sigmiyor, scrollbar
  // olsun" istegi): eskiden min-h-full + ust .sayfa-icerigi'nin
  // overflow:hidden'ine guveniliyordu - tasan icerik (orn. buyuk bir
  // otobusun koltuk haritasi + Atamayi Duzenle karti) sessizce kirpiliyordu.
  // `.dashboard-kompakt`'taki AYNI standing desen (height:100% +
  // overflow-y:auto - bkz. index.css) burada da uygulandi: sayfa artik
  // GEREKTIGINDE kendi icinde kayabiliyor, kisa icerikte (liste gorunumu)
  // hicbir fark yaratmiyor.
  return (
    <div className="-m-8 h-full overflow-y-auto bg-slate-50 p-6">
      {yukleniyor && <p>Yükleniyor...</p>}

      {!yukleniyor && !seciliSeferId && (
        <>
          {/* 24 Eylul 2026 (Ege, "Enterprise SaaS Derinlikli Kart" redesign
              istegi): 3 katmanli mimari - 1) bu baslik/aksiyon blogu,
              2) Filtre Karti, 3) Tablo Karti. Sayfa zemini (bg-slate-50),
              yukaridaki return'un disina sarilan wrapper'da - .sayfa-icerigi
              class'inin kendi 2rem padding'ini (-m-8) iptal edip yerine
              kendi p-6'sini koyuyor (bkz. index.css .sayfa-icerigi), boylece
              paylasilan class'a dokunmadan tam kenardan kenara bir zemin
              elde ediliyor. */}
          {/* 24 Eylul 2026, 2. tur (Ege: "Contextual Header kafa karistirici
              oldu, iptal edelim" - bunun yerine sol taraf HER ZAMAN sabit,
              sag tarafta 3 buton HER ZAMAN yan yana duruyor, sadece Toplu
              Iptal Et/Secilenleri Sil secim yokken disabled/soluk
              gorunuyor): eski "baslik <-> toplu islem barı" degisen-icerik
              mimarisi TAMAMEN kaldirildi. */}
          <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl font-bold text-slate-900">Tüm Seferler</h1>
                {secilenSeferIdleri.size > 0 && (
                  <span className="rounded-full bg-indigo-100 px-2.5 py-1 text-xs font-semibold text-indigo-700">
                    {secilenSeferIdleri.size} sefer seçildi
                  </span>
                )}
              </div>
              <p className="mt-1 text-sm text-slate-500">
                Bir sefer seçin - araç/şoför/muavin atayabilir, güzergahını ve
                koltuk/bilet durumunu görebilirsiniz.
              </p>
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={topluIptalOnayiniAc}
                disabled={secilenSeferIdleri.size === 0 || topluIslemYukleniyor}
                className={`appearance-none rounded-md border px-4 py-2 text-sm font-medium shadow-sm transition-colors ${
                  secilenSeferIdleri.size === 0
                    ? "cursor-not-allowed border-slate-200 bg-slate-50 text-slate-400 opacity-50"
                    : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                }`}
              >
                Toplu İptal Et
              </button>
              <button
                type="button"
                onClick={topluSilmeOnayiniAc}
                disabled={secilenSeferIdleri.size === 0 || topluIslemYukleniyor}
                className={`appearance-none rounded-md border px-4 py-2 text-sm font-medium shadow-sm transition-colors ${
                  secilenSeferIdleri.size === 0
                    ? "cursor-not-allowed border-slate-200 bg-slate-50 text-slate-400 opacity-50"
                    : "border-red-300 bg-white text-red-600 hover:bg-red-50"
                }`}
              >
                Seçilenleri Sil
              </button>
              <button
                type="button"
                onClick={duzenliSeferlerModaliniAc}
                className="inline-flex appearance-none items-center gap-1.5 rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 shadow-sm transition-colors hover:bg-slate-50"
              >
                <Repeat size={16} strokeWidth={2.2} /> Düzenli Seferler
              </button>
              <button
                type="button"
                onClick={seferEkleModaliniAc}
                className="inline-flex appearance-none items-center gap-1.5 rounded-md border-0 bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-blue-700"
              >
                <Plus size={16} strokeWidth={2.4} /> Yeni Sefer Ekle
              </button>
            </div>
          </div>

          {/* Filtre Karti - buyuk field label'lari kaldirildi, yerine
              placeholder/ikon veya kendini-anlatan varsayilan option metni
              (orn. "Durum: Tümü") kullanildi. */}
          <div className="flex flex-wrap items-center gap-3 rounded-xl bg-white p-4 shadow-sm">
            {/* 2 Ekim 2026 (Ege, TUM takvim alanlarini kapsayan
                "gg/aa/yyyy" istegi): dekoratif Calendar ikonlu native
                input yerine TarihGirisi - kendi takvim ikonunu zaten
                iceriyor, ayri sarmalayici/ikon gerekmiyor. */}
            <TarihGirisi value={filtreTarih} onChange={(yeniDeger) => setFiltreTarih(yeniDeger)} />
            <select
              value={filtreDurum}
              onChange={(e) => setFiltreDurum(e.target.value)}
              className="rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 shadow-sm transition-shadow focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
            >
              <option value="">Tümü</option>
              <option value="aktif">Aktif</option>
              <option value="tamamlandi">Tamamlandı</option>
              <option value="iptal">İptal</option>
            </select>
            <select
              value={filtreHatId}
              onChange={(e) => setFiltreHatId(e.target.value)}
              className="rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 shadow-sm transition-shadow focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
            >
              <option value="">Tüm Hatlar</option>
              {hatlar.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.ad}
                </option>
              ))}
            </select>
            <div className="relative min-w-[220px] flex-1">
              <Search
                size={15}
                strokeWidth={2}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <input
                type="text"
                value={aramaMetni}
                onChange={(e) => setAramaMetni(e.target.value)}
                placeholder="Plaka veya sefer kodu ara..."
                className="w-full rounded-md border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 shadow-sm transition-shadow focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
              />
            </div>
            {(filtreTarih || filtreDurum || filtreHatId || aramaMetni) && (
              <button
                type="button"
                onClick={filtreleriTemizle}
                className="appearance-none rounded-md border-0 bg-transparent px-3 py-2 text-sm font-medium text-slate-500 transition-colors hover:bg-slate-50 hover:text-slate-700"
              >
                Filtreleri Temizle
              </button>
            )}
          </div>

          {topluIslemMesaji && <p className="bilgi-notu mt-2">{topluIslemMesaji}</p>}

          {seferler.length === 0 && <p className="bilgi-notu mt-4">Henüz planlanmış bir sefer yok.</p>}
          {seferler.length > 0 && filtrelenmisSeferler.length === 0 && (
            <p className="bilgi-notu mt-4">Bu filtrelerle eşleşen sefer yok.</p>
          )}

          {/* 2 Ekim 2026 (Ege, "Butun bu tarz tablolu sayfalarda scroll
              kismi butun sayfada olsun, filtreler kaybolsun" istegi - 28
              Eylul'deki "Sabit Sayfa, Kayan Tablo" kararinin DOGRUDAN
              TERSI): bu karta ozel sabit yukseklik (`h-[calc(100vh-320px)]`)
              + kendi ic scroll'u KALDIRILDI - tablo artik HatYonetimi.jsx'
              teki Tum Hatlar tablosuyla AYNI desende, global `.sayfa-icerigi`
              kaydirma katmaniyla sayfanin geri kalaniyla birlikte kayiyor,
              ustteki filtreler de asagi kaydirinca gorunumden cikiyor
              (istenen tam olarak buydu). Sticky thead de bu yuzden
              kaldirildi - artik "kendi icinde kayan kucuk kutu" yok. */}
          {filtrelenmisSeferler.length > 0 && (
            <div className="mt-4 overflow-hidden rounded-xl bg-white shadow-sm">
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-sm">
                  <thead className="bg-slate-50">
                    <tr className="border-b border-slate-300">
                    <th className="w-10 px-4 py-2.5">
                      <input
                        type="checkbox"
                        aria-label="Tümünü seç"
                        checked={
                          filtrelenmisSeferler.length > 0 &&
                          filtrelenmisSeferler.every((s) => secilenSeferIdleri.has(s.id))
                        }
                        onChange={(e) => {
                          const tumuSeciliMi = e.target.checked;
                          setSecilenSeferIdleri((onceki) => {
                            const yeni = new Set(onceki);
                            filtrelenmisSeferler.forEach((s) => {
                              if (tumuSeciliMi) yeni.add(s.id);
                              else yeni.delete(s.id);
                            });
                            return yeni;
                          });
                        }}
                        className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                      />
                    </th>
                    <th
                      className="cursor-pointer whitespace-nowrap px-4 py-2.5 text-xs font-semibold uppercase tracking-wider text-slate-500"
                      onClick={() => siralamayiDegistir("kalkis_zamani")}
                    >
                      Kalkış Saati
                      {siralamaAlani === "kalkis_zamani" ? (siralamaYonu === "asc" ? " ▲" : " ▼") : ""}
                    </th>
                    <th className="whitespace-nowrap px-4 py-2.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
                      Sefer Kodu
                    </th>
                    <th
                      className="cursor-pointer whitespace-nowrap px-4 py-2.5 text-xs font-semibold uppercase tracking-wider text-slate-500"
                      onClick={() => siralamayiDegistir("durum")}
                    >
                      Durum{siralamaAlani === "durum" ? (siralamaYonu === "asc" ? " ▲" : " ▼") : ""}
                    </th>
                    <th
                      className="cursor-pointer whitespace-nowrap px-4 py-2.5 text-xs font-semibold uppercase tracking-wider text-slate-500"
                      onClick={() => siralamayiDegistir("hat")}
                    >
                      Hat{siralamaAlani === "hat" ? (siralamaYonu === "asc" ? " ▲" : " ▼") : ""}
                    </th>
                    <th className="whitespace-nowrap px-4 py-2.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
                      Doluluk
                    </th>
                    <th className="whitespace-nowrap px-4 py-2.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
                      Araç
                    </th>
                    <th className="w-10 px-4 py-2.5">
                      <span className="sr-only">Detay</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {filtrelenmisSeferler.map((sefer) => {
                    const plaka = aracPlaka(sefer.arac_id);
                    const gecmisMi = sefer.durum !== "iptal" && new Date(sefer.kalkis_zamani) < new Date();
                    const dolulukAraci = sefer.arac_id ? araclar.find((a) => a.id === sefer.arac_id) : null;
                    const dolulukKapasite = dolulukAraci?.koltuk_sayisi ?? null;
                    const dolulukSatilan = sefer.satilan_koltuk_sayisi ?? 0;
                    const dolulukOran =
                      dolulukKapasite && dolulukKapasite > 0
                        ? Math.min(100, Math.round((dolulukSatilan / dolulukKapasite) * 100))
                        : 0;
                    return (
                      <tr
                        key={sefer.id}
                        onClick={() => seferSec(sefer.id)}
                        className="cursor-pointer border-b border-slate-200 transition-colors last:border-b-0 hover:bg-slate-50"
                      >
                        <td className="border-b border-slate-200 px-4 py-2" onClick={(e) => e.stopPropagation()}>
                          <input
                            type="checkbox"
                            checked={secilenSeferIdleri.has(sefer.id)}
                            onChange={() => satirSecimiDegistir(sefer.id)}
                            className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                          />
                        </td>
                        <td className="whitespace-nowrap border-b border-slate-200 px-4 py-2 font-medium text-slate-800">
                          <span className="inline-flex items-center gap-1.5">
                            {tarihiFormatla(sefer.kalkis_zamani)}
                            {rotarRiskliSeferIdleri.has(sefer.id) && (
                              <AlertTriangle
                                size={14}
                                strokeWidth={2.2}
                                className="shrink-0 text-amber-500"
                                title={ROTAR_UYARI_METNI}
                              />
                            )}
                          </span>
                        </td>
                        <td className="whitespace-nowrap border-b border-slate-200 px-4 py-2 font-semibold text-slate-800">{seferKoduUret(sefer)}</td>
                        <td className="whitespace-nowrap border-b border-slate-200 px-4 py-2">
                          {sefer.durum === "iptal" ? (
                            <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-700">
                              <span className="h-1.5 w-1.5 rounded-full bg-rose-500" /> İptal
                            </span>
                          ) : gecmisMi ? (
                            <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600">
                              <span className="h-1.5 w-1.5 rounded-full bg-slate-400" /> Tamamlandı
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">
                              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" /> Aktif
                            </span>
                          )}
                        </td>
                        <td className="border-b border-slate-200 px-4 py-2 text-slate-700">{hatAdi(sefer.hat_id)}</td>
                        <td className="whitespace-nowrap border-b border-slate-200 px-4 py-2">
                          {dolulukKapasite === null ? (
                            <span className="text-slate-400">—</span>
                          ) : (
                            <div className="w-28">
                              <div className="mb-1 text-xs font-medium text-slate-600">
                                {dolulukSatilan}/{dolulukKapasite} (%{dolulukOran})
                              </div>
                              <div className="h-1.5 w-full rounded bg-slate-200">
                                <div
                                  className="h-1.5 rounded bg-green-500"
                                  style={{ width: `${dolulukOran}%` }}
                                />
                              </div>
                            </div>
                          )}
                        </td>
                        <td className="whitespace-nowrap border-b border-slate-200 px-4 py-2 text-slate-700">{plaka || "—"}</td>
                        <td className="whitespace-nowrap border-b border-slate-200 px-4 py-2 text-right">
                          <ChevronRight size={16} strokeWidth={2} className="ml-auto text-slate-300" />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 28 Eylul 2026 (Ege, "Zaman Cizelgesini Komuta Merkezi'ne
              Tasima" istegi): Zaman Cizelgesi (Gantt) gorunumu bu sayfadan
              TAMAMEN kaldirildi - artik SADECE Komuta Merkezi'nde ("Canli
              Filo Cizelgesi" paneli, bkz. KomutaMerkezi.jsx +
              components/ZamanCizelgesiPaneli.jsx). */}
        </>
      )}

      {/* 24 Eylul 2026 (Ege, Detail View istegi): "< Seferlere Don" + sol
          %30 ozet karti + sag %70 sekmeli yonetim alani. Eski atama formu/
          "Seferi Iptal Et" (bu sayfanin ASIL ozelligi, dosya basindaki
          yoruma bakin) kaybolmadi - sol ozet kartinin altina "Atamayi
          Duzenle" acilir-kapanir bolumu olarak tasindi (Ege'nin verdigi
          spec'te sadece 2 sekme vardi, 3. bir sekme eklemek yerine bu
          secildi). */}
      {!yukleniyor && seciliSefer && (
        <div>
          <button
            type="button"
            onClick={geriDon}
            className="mb-4 flex appearance-none items-center gap-2 rounded-md border-0 bg-transparent text-sm font-semibold text-slate-600 transition-colors hover:text-blue-600"
          >
            <ArrowLeft size={15} strokeWidth={2.2} /> Seferlere Dön
          </button>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-10">
            <div className="lg:col-span-3">
              <div className="rounded-xl border border-slate-100 bg-white p-4 shadow-sm">
                <h2 className="mb-3 text-base font-bold text-slate-800">Sefer Bilgileri</h2>
                <dl className="flex flex-col gap-3 text-sm">
                  <SeferOzetSatiri ikon={RouteIcon} etiket="Hat" deger={hatAdi(seciliSefer.hat_id)} />
                  <SeferOzetSatiri
                    ikon={Clock}
                    etiket="Kalkış - Varış"
                    deger={
                      (seciliDuraklar.length > 0
                        ? `${seciliDuraklar[0]?.ad || "—"} → ${seciliDuraklar[seciliDuraklar.length - 1]?.ad || "—"} · `
                        : "") +
                      new Date(seciliSefer.kalkis_zamani).toLocaleTimeString("tr-TR", {
                        hour: "2-digit",
                        minute: "2-digit",
                        hour12: false,
                      })
                    }
                  />
                  <SeferOzetSatiri
                    ikon={Bus}
                    etiket="Araç Modeli"
                    deger={seciliArac ? `${seciliArac.koltuk_duzeni} ${seciliArac.koltuk_sayisi} Kişilik` : "Atanmadı"}
                  />
                  <SeferOzetSatiri ikon={Hash} etiket="Plaka" deger={seciliArac?.plaka || "Atanmadı"} />
                  <SeferOzetSatiri
                    ikon={User}
                    etiket="Kaptan (Şoför)"
                    deger={personelAdi(seciliSefer.sofor_id) || "Atanmadı"}
                  />
                  <SeferOzetSatiri
                    ikon={User}
                    etiket="Muavin"
                    deger={personelAdi(seciliSefer.muavin_id) || "Atanmadı"}
                  />
                  <SeferOzetSatiri ikon={Ticket} etiket="Sefer Takip No" deger={seferKoduUret(seciliSefer)} />
                </dl>

                {seciliSefer.durum === "iptal" ? (
                  <div className="mt-4 border-t border-slate-100 pt-3">
                    <p className="uyari-etiketi">
                      Bu sefer {tarihiFormatla(seciliSefer.iptal_tarihi)} tarihinde iptal edildi.
                      {seciliSefer.iptal_aciklamasi && ` Açıklama: ${seciliSefer.iptal_aciklamasi}`}
                    </p>
                  </div>
                ) : seciliSeferGecmisMi ? (
                  // 24 Eylul 2026, 5. tur (Ege, "Tamamlanmis seferlerde
                  // operasyonel degisiklik yapilamamali" istegi): durum
                  // "iptal" DEGIL ama kalkis_zamani gecmis (= tablodaki
                  // "Tamamlandi" rozeti) - eskiden bu durumda buton hala
                  // tam calisiyordu, artik disabled + soluk/gri.
                  <div className="mt-4 border-t border-slate-100 pt-3">
                    <div title={KILITLI_ISLEM_ACIKLAMASI}>
                      <button
                        type="button"
                        disabled
                        className="cursor-not-allowed appearance-none rounded-md border border-red-500 bg-transparent px-3 py-1.5 text-sm font-semibold text-red-600 pointer-events-none grayscale opacity-50"
                      >
                        Seferi İptal Et
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="mt-4 border-t border-slate-100 pt-3">
                    {/* 24 Eylul 2026 (Ege, "duz yazi olmasin, sik kirmizi bir
                        buton olsun ve tiklaninca ekrani karartip ortada bir
                        onay penceresi acsin" istegi): inline genisleyen form
                        yerine artik paylasilan Modal bileseni kullaniliyor -
                        modal JSX'i asagida, Sefer Ekle modaliyla ayni
                        seviyede (bu bilesenin return'unun sonunda). */}
                    <button
                      type="button"
                      onClick={() => setSeferIptalFormAcik(true)}
                      className="appearance-none rounded-md border border-red-500 bg-transparent px-3 py-1.5 text-sm font-semibold text-red-600 transition-colors hover:bg-red-50"
                    >
                      Seferi İptal Et
                    </button>
                  </div>
                )}
              </div>
            </div>

            <div className="flex flex-col gap-4 lg:col-span-7">
              <div className="rounded-xl border border-slate-100 bg-white p-4 shadow-sm">
                <div className="mb-4 flex w-full max-w-full flex-wrap items-center gap-x-1 gap-y-1 self-start rounded-lg bg-slate-100 p-1">
                  <button
                    type="button"
                    onClick={() => setAktifDetaySekmesi("guzergah")}
                    className={
                      aktifDetaySekmesi === "guzergah"
                        ? "rounded-md bg-white px-3 py-1.5 text-xs font-semibold text-indigo-600 shadow-sm"
                        : "rounded-md bg-transparent px-3 py-1.5 text-xs font-medium text-slate-500 hover:bg-slate-200/50 hover:text-slate-700"
                    }
                  >
                    Güzergah & Molalar
                  </button>
                  <button
                    type="button"
                    onClick={() => setAktifDetaySekmesi("koltuk-bilet")}
                    className={
                      aktifDetaySekmesi === "koltuk-bilet"
                        ? "rounded-md bg-white px-3 py-1.5 text-xs font-semibold text-indigo-600 shadow-sm"
                        : "rounded-md bg-transparent px-3 py-1.5 text-xs font-medium text-slate-500 hover:bg-slate-200/50 hover:text-slate-700"
                    }
                  >
                    Koltuk & Bilet Yönetimi
                  </button>
                </div>

                {aktifDetaySekmesi === "guzergah" && <GuzergahMolalarSekmesi duraklar={seciliDuraklar} />}

                {aktifDetaySekmesi === "koltuk-bilet" && (
                  <KoltukBiletSekmesi
                    sefer={seciliSefer}
                    koltuklar={koltuklar}
                    koltukSinifi={koltukSinifi}
                    koltukDetayi={koltukDetayi}
                    biletler={biletler}
                    rezervasyonlar={rezervasyonlar}
                    aktifKoltukBiletSekmesi={aktifKoltukBiletSekmesi}
                    setAktifKoltukBiletSekmesi={setAktifKoltukBiletSekmesi}
                  />
                )}
              </div>

              {/* 1 Ekim 2026 (Ege, "atama kismini kendi kutusu olarak sag
                  alttaki bos alana tasi" istegi): eskiden sol ozet kartinin
                  icinde asagi acilan bir akordeondu - sayfa scroll'lanamadigi
                  icin (standing mimari karari, bkz. dosya ustu) acikken
                  altta kalan kisim hic gorunmuyordu. Artik hep acik, kendi
                  basina duran bir kart - sag sutunun zaten bos olan alt
                  kismini dolduruyor, akordeon/overflow sorunu tamamen
                  ortadan kalkti. */}
              <div className="rounded-xl border border-slate-100 bg-white p-4 shadow-sm">
                <h2 className="mb-3 text-base font-bold text-slate-800">Atamayı Düzenle</h2>
                <form className="flex flex-col gap-3" onSubmit={atamayiKaydet}>
                  <fieldset
                    disabled={!seciliSeferDuzenlenebilir}
                    className={`grid grid-cols-1 gap-3 border-0 p-0 sm:grid-cols-3 ${
                      seciliSeferDuzenlenebilir ? "" : "pointer-events-none grayscale opacity-50"
                    }`}
                  >
                    <label className="flex flex-col gap-1 text-xs font-semibold uppercase tracking-wider text-slate-500">
                      Araç
                      <select
                        value={atamaAracId}
                        onChange={(e) => setAtamaAracId(e.target.value)}
                        className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-sm font-normal normal-case text-slate-900 shadow-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
                      >
                        <option value="">— seçilmedi —</option>
                        {araclar.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.plaka}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="flex flex-col gap-1 text-xs font-semibold uppercase tracking-wider text-slate-500">
                      Şoför
                      <select
                        value={atamaSoforId}
                        onChange={(e) => setAtamaSoforId(e.target.value)}
                        className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-sm font-normal normal-case text-slate-900 shadow-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
                      >
                        <option value="">— seçilmedi —</option>
                        {personel
                          .filter((p) => p.gorev === "sofor")
                          .map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.ad_soyad}
                            </option>
                          ))}
                      </select>
                    </label>
                    <label className="flex flex-col gap-1 text-xs font-semibold uppercase tracking-wider text-slate-500">
                      Muavin
                      <select
                        value={atamaMuavinId}
                        onChange={(e) => setAtamaMuavinId(e.target.value)}
                        className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-sm font-normal normal-case text-slate-900 shadow-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
                      >
                        <option value="">— seçilmedi —</option>
                        {personel
                          .filter((p) => p.gorev === "muavin")
                          .map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.ad_soyad}
                            </option>
                          ))}
                      </select>
                    </label>
                  </fieldset>

                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="submit"
                      disabled={!seciliSeferDuzenlenebilir}
                      className="appearance-none rounded-md border-0 bg-indigo-600 px-3 py-1.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      Atamayı Kaydet
                    </button>
                    {atamaMesaji && <p className="basari-mesaji">{atamaMesaji}</p>}
                    {atamaHata && <p className="hata-mesaji">{atamaHata}</p>}
                  </div>

                  {!seciliSeferDuzenlenebilir && (
                    <p className="text-xs text-slate-400">{KILITLI_ISLEM_ACIKLAMASI}</p>
                  )}
                </form>
              </div>
            </div>
          </div>

          {hata && <p className="hata-mesaji mt-3">{hata}</p>}
        </div>
      )}

      {/* 24 Eylul 2026 (Ege, "Seferi Iptal Et duz yazi olmasin, sik kirmizi
          bir buton olsun ve tiklaninca ekrani karartip ortada bir onay
          penceresi acsin (Emin misiniz?)" istegi): eskiden sol kartin
          icinde acilan bir inline form vardi, artik paylasilan Modal
          bileseni. iptal_aciklamasi backend'de ZORUNLU (bkz. seferiIptalEt),
          o yuzden onay + aciklama alani AYNI modalde. */}
      {seferIptalFormAcik && (
        <Modal
          baslik="Seferi İptal Et"
          aciklama="Bu işlem geri alınamaz. Emin misiniz?"
          onKapat={() => {
            setSeferIptalFormAcik(false);
            setSeferIptalAciklamasi("");
          }}
        >
          <div className="flex flex-col gap-3">
            <label className="flex flex-col gap-1 text-xs font-semibold uppercase tracking-wider text-slate-500">
              İptal Açıklaması (zorunlu)
              <textarea
                rows={3}
                required
                value={seferIptalAciklamasi}
                onChange={(e) => setSeferIptalAciklamasi(e.target.value)}
                placeholder="örn. araç arızası, yedek araç yok"
                className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-sm font-normal normal-case text-slate-900 shadow-sm focus:border-red-500 focus:outline-none focus:ring-2 focus:ring-red-500/50"
              />
            </label>
            {atamaHata && <p className="hata-mesaji">{atamaHata}</p>}
            <div className="mt-1 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setSeferIptalFormAcik(false);
                  setSeferIptalAciklamasi("");
                }}
                className="appearance-none rounded-md border-0 bg-slate-100 px-4 py-2 text-sm font-semibold text-slate-600 transition-colors hover:bg-slate-200"
              >
                Vazgeç
              </button>
              <button
                type="button"
                disabled={!seferIptalAciklamasi.trim()}
                onClick={seferiIptalEt}
                className="appearance-none rounded-md border-0 bg-red-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-red-700 disabled:opacity-50"
              >
                İptali Onayla
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* 24 Eylul 2026 (Ege, "+ Yeni Sefer Ekle" istegi): SeferOperasyonMerkezi.
          jsx'teki modalin AYNI /seferler ucunu kullanan, bu sayfaya ozel
          bagimsiz Tailwind kopyasi (yukarida bosSeferEkleFormu yaninda
          aciklandi - paylasilan bilesen degil). */}
      {seferEkleModalAcik && (
        <Modal baslik="Yeni Sefer Ekle" onKapat={() => setSeferEkleModalAcik(false)}>
          <form onSubmit={seferEkle} className="flex flex-col gap-4">
            {/* 1 Ekim 2026, 2. tur (Ege, "hantal form yapisindan modern SaaS
                standardina" istegi): iOS-tarzi segmented control - aktif
                sekme beyaz hap, pasif sekme duz metin. */}
            <div className="flex gap-1 rounded-lg bg-gray-100 p-1">
              <button
                type="button"
                onClick={() => setSeferEkleTuru("tekil")}
                className={`flex-1 appearance-none rounded-md border-0 px-3 py-1.5 text-sm transition-colors ${
                  seferEkleTuru === "tekil" ? "bg-white font-medium text-slate-800 shadow-sm" : "bg-transparent text-gray-500"
                }`}
              >
                Tek Seferlik
              </button>
              <button
                type="button"
                onClick={() => setSeferEkleTuru("duzenli")}
                className={`flex-1 appearance-none rounded-md border-0 px-3 py-1.5 text-sm transition-colors ${
                  seferEkleTuru === "duzenli" ? "bg-white font-medium text-slate-800 shadow-sm" : "bg-transparent text-gray-500"
                }`}
              >
                Düzenli (Tekrarlayan)
              </button>
            </div>

            <label className="flex flex-col gap-1">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">Hat</span>
              <select
                required
                value={seferEkleTuru === "tekil" ? seferEkleForm.hat_id : duzenliForm.hat_id}
                onChange={(e) =>
                  seferEkleTuru === "tekil"
                    ? seferEkleFormAlaniDegisti("hat_id", e.target.value)
                    : setDuzenliForm((onceki) => ({ ...onceki, hat_id: e.target.value }))
                }
                className="rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
              >
                <option value="">Hat seçin</option>
                {hatlar.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.ad}
                  </option>
                ))}
              </select>
            </label>

            {seferEkleTuru === "tekil" ? (
              <label className="flex flex-col gap-1">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">Kalkış Zamanı</span>
                <TarihSaatGirisi
                  value={seferEkleForm.kalkis_zamani}
                  onChange={(deger) => seferEkleFormAlaniDegisti("kalkis_zamani", deger)}
                />
              </label>
            ) : (
              <>
                <div className="flex flex-col gap-1.5">
                  <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">Haftanın Günleri</span>
                  <div className="flex flex-wrap gap-2">
                    {HAFTA_GUNLERI.map((g) => (
                      <button
                        key={g.deger}
                        type="button"
                        onClick={() => duzenliGunDegistir(g.deger)}
                        className={`appearance-none rounded-full border-0 px-3 py-1 text-xs font-semibold transition-colors ${
                          duzenliForm.gunler.includes(g.deger)
                            ? "bg-blue-600 text-white shadow-sm"
                            : "bg-gray-100 text-gray-500 hover:bg-gray-200"
                        }`}
                      >
                        {g.kisa}
                      </button>
                    ))}
                  </div>
                </div>
                <label className="flex flex-col gap-1">
                  <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">Kalkış Saati</span>
                  <div className="flex w-fit items-center gap-1 rounded-lg border border-gray-200 p-1">
                    <select
                      value={duzenliForm.saat}
                      onChange={(e) => setDuzenliForm((onceki) => ({ ...onceki, saat: e.target.value }))}
                      className="appearance-none rounded-md border-0 bg-transparent px-2 py-1 text-center text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
                    >
                      {SAAT_SECENEKLERI.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                    <span className="text-sm font-semibold text-gray-400">:</span>
                    <select
                      value={duzenliForm.dakika}
                      onChange={(e) => setDuzenliForm((onceki) => ({ ...onceki, dakika: e.target.value }))}
                      className="appearance-none rounded-md border-0 bg-transparent px-2 py-1 text-center text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
                    >
                      {DAKIKA_SECENEKLERI.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                  </div>
                </label>
              </>
            )}

            {seferEkleMesaji && <p className="hata-mesaji">{seferEkleMesaji}</p>}

            <div className="mt-2 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSeferEkleModalAcik(false)}
                className="appearance-none rounded-md border-0 bg-slate-100 px-4 py-2 text-sm font-semibold text-slate-600 transition-colors hover:bg-slate-200"
              >
                Vazgeç
              </button>
              <button
                type="submit"
                className="appearance-none rounded-md border-0 bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-blue-700"
              >
                {seferEkleTuru === "tekil" ? "Sefer Ekle" : "Kalıbı Kaydet"}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* 1 Ekim 2026 (Ege, duzenli sefer kaliplarinin "degisebilir de
          olmasi" istegi): kaliplar burada listelenir, Aktif/Pasif
          yapilabilir ve gun/saat/hat alanlari duzenlenebilir. Bu duzenleme
          SADECE bundan sonra uretilecek seferleri etkiler - zaten uretilmis
          Sefer kayitlarina (bkz. backend _duzenli_sablondan_sefer_uret)
          hic dokunmuyor. */}
      {duzenliSeferlerModalAcik && (
        <Modal baslik="Düzenli Seferler" onKapat={() => setDuzenliSeferlerModalAcik(false)}>
          <div className="flex flex-col gap-3">
            {duzenliSeferSablonlari.length === 0 ? (
              <p className="bilgi-notu">
                Henüz düzenli bir sefer kalıbı eklenmedi - "Yeni Sefer Ekle" içinden "Düzenli (Tekrarlayan)" seçeneğiyle
                oluşturabilirsiniz.
              </p>
            ) : (
              duzenliSeferSablonlari.map((sablon) => {
                const hat = hatlar.find((h) => h.id === sablon.hat_id);
                const duzenleniyor = duzenliDuzenlenenId === sablon.id;
                return (
                  <div key={sablon.id} className="flex flex-col gap-2 rounded-lg border border-slate-200 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-800">{hat?.ad || `Hat #${sablon.hat_id}`}</span>
                      <div className="flex items-center gap-2">
                        {!duzenleniyor && (
                          <button
                            type="button"
                            onClick={() => duzenliDuzenlemeyiBaslat(sablon)}
                            className="appearance-none rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-600 transition-colors hover:bg-slate-50"
                          >
                            Düzenle
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => duzenliAktifligiDegistir(sablon)}
                          className={`appearance-none rounded-md border-0 px-2.5 py-1 text-xs font-semibold transition-colors ${
                            sablon.aktif_mi ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-500"
                          }`}
                        >
                          {sablon.aktif_mi ? "Aktif" : "Pasif"}
                        </button>
                      </div>
                    </div>

                    {!duzenleniyor ? (
                      <>
                        <div className="flex flex-wrap gap-1 text-xs text-slate-500">
                          {sablon.haftanin_gunleri
                            .slice()
                            .sort((a, b) => a - b)
                            .map((g) => HAFTA_GUNLERI.find((h) => h.deger === g)?.kisa || g)
                            .join(", ")}
                        </div>
                        <span className="text-xs text-slate-500">
                          Saat {String(sablon.kalkis_saat).padStart(2, "0")}:{String(sablon.kalkis_dakika).padStart(2, "0")}
                        </span>
                      </>
                    ) : (
                      <div className="flex flex-col gap-2 border-t border-slate-100 pt-2">
                        <select
                          value={duzenliDuzenleForm.hat_id}
                          onChange={(e) => setDuzenliDuzenleForm((onceki) => ({ ...onceki, hat_id: e.target.value }))}
                          className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-900 shadow-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
                        >
                          <option value="">Hat seçin</option>
                          {hatlar.map((h) => (
                            <option key={h.id} value={h.id}>
                              {h.ad}
                            </option>
                          ))}
                        </select>
                        <div className="flex flex-wrap gap-1.5">
                          {HAFTA_GUNLERI.map((g) => (
                            <button
                              key={g.deger}
                              type="button"
                              onClick={() => duzenliDuzenlemeGunDegistir(g.deger)}
                              className={`appearance-none rounded-md border px-2.5 py-1 text-xs font-semibold transition-colors ${
                                duzenliDuzenleForm.gunler.includes(g.deger)
                                  ? "border-indigo-600 bg-indigo-600 text-white"
                                  : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                              }`}
                            >
                              {g.kisa}
                            </button>
                          ))}
                        </div>
                        <div className="flex items-center gap-2">
                          <select
                            value={duzenliDuzenleForm.saat}
                            onChange={(e) => setDuzenliDuzenleForm((onceki) => ({ ...onceki, saat: e.target.value }))}
                            className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-900 shadow-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
                          >
                            {SAAT_SECENEKLERI.map((s) => (
                              <option key={s} value={s}>
                                {s}
                              </option>
                            ))}
                          </select>
                          <span className="text-slate-400">:</span>
                          <select
                            value={duzenliDuzenleForm.dakika}
                            onChange={(e) => setDuzenliDuzenleForm((onceki) => ({ ...onceki, dakika: e.target.value }))}
                            className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-900 shadow-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
                          >
                            {DAKIKA_SECENEKLERI.map((d) => (
                              <option key={d} value={d}>
                                {d}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setDuzenliDuzenlenenId(null)}
                            className="appearance-none rounded-md border-0 bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-600 transition-colors hover:bg-slate-200"
                          >
                            Vazgeç
                          </button>
                          <button
                            type="button"
                            onClick={() => duzenliDuzenlemeyiKaydet(sablon.id)}
                            className="appearance-none rounded-md border-0 bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-indigo-700"
                          >
                            Kaydet
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })
            )}
            {duzenliYonetimMesaji && <p className="hata-mesaji">{duzenliYonetimMesaji}</p>}
          </div>
        </Modal>
      )}

      <ConfirmDialog
        isOpen={topluOnayModu === "iptal"}
        title="Seferleri iptal et"
        message={`${secilenSeferIdleri.size} seferi iptal etmek istediğinize emin misiniz?`}
        confirmLabel="Evet, İptal Et"
        isLoading={topluIslemYukleniyor}
        onConfirm={topluIptalEt}
        onCancel={() => setTopluOnayModu(null)}
      />
      <ConfirmDialog
        isOpen={topluOnayModu === "sil"}
        title="Seçilenleri sil"
        message={`${secilenSeferIdleri.size} seferi silmek istediğinize emin misiniz?`}
        confirmLabel="Evet, Sil"
        isLoading={topluIslemYukleniyor}
        onConfirm={topluSilmeyiDeneme}
        onCancel={() => setTopluOnayModu(null)}
      />
    </div>
  );
}


// 24 Eylul 2026 (Ege, "Sefer Yonetimi" modulu istegi): Sefer Detayi'nin sol
// ozet karti icin tek satirlik "ikon + etiket + deger" satiri.
function SeferOzetSatiri({ ikon: Ikon, etiket, deger }) {
  return (
    <div className="flex items-start gap-2.5">
      <Ikon size={15} strokeWidth={2} className="mt-0.5 shrink-0 text-slate-400" />
      <div className="min-w-0">
        <dt className="text-xs font-semibold uppercase tracking-wider text-slate-400">{etiket}</dt>
        <dd className="truncate text-sm font-medium text-slate-800">{deger}</dd>
      </div>
    </div>
  );
}

// "Guzergah & Molalar" sekmesi - Hat.duraklar'dan (sira'ya gore siralanmis)
// olusturuluyor. Ege'nin istedigi "Tip (Durak/Mola)" ayrimi icin gercek bir
// backend alani YOK (Durak modelinde sadece ad+sira var) - Hatlar.jsx'teki
// ZATEN VAR OLAN "2'den fazla durak = Molali hat" konvansiyonu buraya
// PER-DURAK olarak genisletildi: ilk durak "Kalkis", son durak "Varis",
// aradakiler "Mola" - fabrikasyon veri degil, sadece mevcut sira verisinin
// yorumu. "Odeme Subesi" ve "Tahmini Kalkis" icin HICBIR backend alani yok
// - bilerek "-" placeholder birakildi (asagidaki not satirinda acikca
// belirtiliyor), Ege'ye raporda da ayrica soruldu.
function GuzergahMolalarSekmesi({ duraklar }) {
  if (duraklar.length === 0) {
    return <p className="bilgi-notu">Bu hat için tanımlı durak yok.</p>;
  }
  return (
    <div className="overflow-hidden rounded-lg border border-slate-100">
      <table className="w-full border-collapse text-left text-sm">
        <thead className="bg-slate-50">
          <tr className="border-b border-slate-300">
            <th className="px-3 py-2 text-xs font-semibold uppercase tracking-wider text-slate-500">Sıra No</th>
            <th className="px-3 py-2 text-xs font-semibold uppercase tracking-wider text-slate-500">Tip</th>
            <th className="px-3 py-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
              Durum / Konum
            </th>
            <th className="px-3 py-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
              Ödeme Şubesi
            </th>
            <th className="px-3 py-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
              Tahmini Kalkış
            </th>
          </tr>
        </thead>
        <tbody>
          {duraklar.map((durak, index) => {
            const tip = index === 0 ? "Kalkış" : index === duraklar.length - 1 ? "Varış" : "Mola";
            const tipSinifi = tip === "Mola" ? "bg-amber-50 text-amber-700" : "bg-indigo-50 text-indigo-700";
            return (
              <tr key={durak.id} className="hover:bg-slate-50">
                <td className="border-b border-slate-200 px-3 py-2 text-slate-500">{index + 1}</td>
                <td className="border-b border-slate-200 px-3 py-2">
                  <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${tipSinifi}`}>
                    {tip}
                  </span>
                </td>
                <td className="border-b border-slate-200 px-3 py-2 text-slate-700">
                  <span className="flex items-center gap-1.5">
                    <MapPin size={13} strokeWidth={2} className="shrink-0 text-slate-400" />
                    {durak.ad}
                  </span>
                </td>
                <td className="border-b border-slate-200 px-3 py-2 text-slate-400">—</td>
                <td className="border-b border-slate-200 px-3 py-2 text-slate-400">—</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="border-t border-slate-100 bg-slate-50/50 px-3 py-2 text-xs text-slate-400">
        Ödeme Şubesi ve Tahmini Kalkış için henüz durak bazlı bir veri modeli yok - bu iki sütun şimdilik yer
        tutucu.
      </p>
    </div>
  );
}

// "Koltuk & Bilet Yonetimi" sekmesi - Ege'nin istedigi gibi Ana Sayfa'daki
// Sefer Operasyon Merkezi'nin koltuk haritasi + bilet/rezervasyon listesi
// yapisi buraya tasindi. Standalone boyut kullaniliyor (kompakt DEGIL) -
// bu sayfada Ana Sayfa'daki gibi dikey alan sikintisi yok.
function KoltukBiletSekmesi({
  sefer,
  koltuklar,
  koltukSinifi,
  koltukDetayi,
  biletler,
  rezervasyonlar,
  aktifKoltukBiletSekmesi,
  setAktifKoltukBiletSekmesi,
}) {
  // 1 Ekim 2026 (Ege, "yukleniyor yerine arac secmelisiniz tarzi bir sey
  // ekle" istegi): eskiden duz .bilgi-notu metniydi, "Yukleniyor..."
  // durumuyla gorsel olarak neredeyse ayirt edilemiyordu. SeferOperasyonMerkezi.
  // jsx'teki BosDurum desenine (kesik cizgili cerceve + soluk ikon) tasindi.
  if (!sefer.arac_id) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed border-slate-200 bg-slate-50 p-12 text-center">
        <Bus size={32} strokeWidth={1.5} className="text-slate-300" />
        <p className="max-w-[280px] font-medium text-slate-500">
          Koltuk haritasını görmek için önce bu sefere bir araç atamalısınız.
        </p>
        <p className="max-w-[280px] text-xs text-slate-400">
          Aşağıdaki "Atamayı Düzenle" kartından araç seçebilirsiniz.
        </p>
      </div>
    );
  }
  const aktifBiletler = biletler.filter((b) => b.durum === "aktif");
  // 24 Eylul 2026, 2. tur (Ege, "senkron degil" hata raporu, kok sebep):
  // suresi dolmus ("acik" degil, backend'de lazy olarak "suresi_doldu"ya
  // cevrilmis) rezervasyonlar bu listede filtresiz gosteriliyordu - koltuk
  // haritasi ise (dogru sekilde) sadece hala "acik" olanlari rezerve sayiyor.
  // aktifBiletler'deki AYNI desen (sadece durum==="aktif" biletler) burada da
  // uygulandi, artik liste/rozet sayisi harita ile bire bir ayni kaynaktan.
  const aktifRezervasyonlar = rezervasyonlar.filter((r) => r.durum === "acik");
  return (
    <div className="flex flex-col gap-4 lg:flex-row">
      <div className="lg:w-1/2">{koltuklar ? (
        <KoltukHaritasi
          koltuklar={koltuklar}
          sinifBelirle={koltukSinifi}
          detayBelirle={koltukDetayi}
          kompakt
        />
      ) : (
        <p>Yükleniyor...</p>
      )}</div>
      <div className="lg:w-1/2">
        <div className="mb-3 flex items-center gap-1 rounded-lg bg-slate-100 p-1 text-xs font-medium">
          <button
            type="button"
            onClick={() => setAktifKoltukBiletSekmesi("biletler")}
            className={
              aktifKoltukBiletSekmesi === "biletler"
                ? "rounded-md bg-white px-3 py-1.5 font-semibold text-indigo-600 shadow-sm"
                : "rounded-md px-3 py-1.5 text-slate-500 hover:text-slate-700"
            }
          >
            Biletler ({aktifBiletler.length})
          </button>
          <button
            type="button"
            onClick={() => setAktifKoltukBiletSekmesi("rezervasyonlar")}
            className={
              aktifKoltukBiletSekmesi === "rezervasyonlar"
                ? "rounded-md bg-white px-3 py-1.5 font-semibold text-indigo-600 shadow-sm"
                : "rounded-md px-3 py-1.5 text-slate-500 hover:text-slate-700"
            }
          >
            Rezervasyonlar ({aktifRezervasyonlar.length})
          </button>
        </div>

        {aktifKoltukBiletSekmesi === "biletler" && (
          <BiletRezervasyonTablosu satirlar={aktifBiletler} bosMesaj="Bu sefer için henüz bilet kesilmedi." />
        )}
        {aktifKoltukBiletSekmesi === "rezervasyonlar" && (
          <BiletRezervasyonTablosu
            satirlar={aktifRezervasyonlar}
            bosMesaj="Bu sefer için rezervasyon yok."
          />
        )}
      </div>
    </div>
  );
}

function BiletRezervasyonTablosu({ satirlar, bosMesaj }) {
  if (satirlar.length === 0) {
    return <p className="bilgi-notu">{bosMesaj}</p>;
  }
  return (
    <div className="overflow-hidden rounded-lg border border-slate-100">
      <table className="w-full border-collapse text-left text-sm">
        <thead className="bg-slate-50">
          <tr>
            <th className="px-3 py-2 text-xs font-semibold uppercase tracking-wider text-slate-500">Koltuk</th>
            <th className="px-3 py-2 text-xs font-semibold uppercase tracking-wider text-slate-500">Yolcu</th>
            <th className="px-3 py-2 text-xs font-semibold uppercase tracking-wider text-slate-500">Fiyat</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {satirlar.map((s) => (
            <tr key={s.id}>
              <td className="px-3 py-2 font-medium text-slate-800">{s.koltuk_no}</td>
              <td className="px-3 py-2 text-slate-700">{s.yolcu_ad_soyad}</td>
              <td className="px-3 py-2 text-slate-500">
                {/* 24 Eylul 2026 (Ege, "NaN TL" hata raporu): rezervasyon
                    satirlarinda `fiyat` alani hic YOK (bkz. schemas.py::
                    RezervasyonYaniti - rezervasyon satisa donusmeden fiyat
                    belli olmuyor), Number(undefined) -> NaN veriyordu. */}
                {s.fiyat === null || s.fiyat === undefined
                  ? "—"
                  : `${Number(s.fiyat).toLocaleString("tr-TR", { minimumFractionDigits: 2 })} TL`}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

