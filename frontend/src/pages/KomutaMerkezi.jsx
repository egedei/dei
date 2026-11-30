import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Bus,
  CalendarClock,
  CheckCircle2,
  GanttChartSquare,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import { apiFetch } from "../api.js";
import { useAiAyarlari } from "../context/AiAyarlariContext.jsx";
import ZamanCizelgesiGorunumu, {
  rotarRiskliSeferIdleriniHesapla,
} from "../components/ZamanCizelgesiPaneli.jsx";

// 24 Eylul 2026 (Ege, "Ana Sayfa'yi eski haline dondur, yeni operasyonel
// ozellikleri ayri ve TAMAMEN CANLI VERIYE BAGLI bir module tasi" istegi):
// Bu sayfa, Dashboard.jsx'e 91cf212'de eklenip sonra geri alinan 3 mock
// bolumun YENIDEN INSASI - ama bu kez HICBIR sabit/rastgele sayi veya
// metin yok, her deger /seferler + /hatlar + /araclar'dan canli hesaplaniyor.
// Dashboard.jsx eski (sadece kompakt Sefer Operasyon Merkezi gosteren)
// haline geri dondurulmustur - bkz. o dosyanin kendi notu.
//
// Veri kisitlari (neden boyle hesaplandigini anlamak icin onemli):
// - Sefer modelinde bir "varis zamani"/canli konum-telemetri alani YOK,
//   sadece kalkis_zamani + Sefer.hesap_kesildi_mi var (23 Eylul'deki "Hesap
//   Kes" akisi - bkz. Seferler.jsx/SeferOperasyonMerkezi.jsx). Bu yuzden
//   "Su An Yolda" = kalkisi gecmis AMA hesabi henuz KESILMEMIS seferler,
//   yani operasyonel olarak hala "acik" sayilanlar - var olan tek gercek
//   sinyale dayanan tek anlamli yorum bu.
// - Ege'nin ilk taslagindaki "Molada: X Arac" metrigi hicbir gercek veriyle
//   (GPS/mola telemetrisi yok) desteklenemedigi icin BILINCLI OLARAK
//   eklenmedi - "hic sahte veri yok" talimatiyla dogrudan celisirdi.
// - Ayni sekilde onceki "Gunluk Ozet" (bugun satilan bilet / hedef) karti da
//   BILINCLI OLARAK eklenmedi: "hedef" rakami icin backend'de hicbir gercek
//   alan yok (uydurmadan baska yolu olmazdi) ve Ege'nin bu turki spec'i zaten
//   sadece A) Canli Radar, B) Aksiyon Merkezi, C) Finansal Isi Haritasi'ni
//   istiyor.

function suAnGecmisMi(zamanDamgasi) {
  return new Date(zamanDamgasi).getTime() <= Date.now();
}

function bugunMu(zamanDamgasi) {
  const d = new Date(zamanDamgasi);
  const simdi = new Date();
  return (
    d.getFullYear() === simdi.getFullYear() &&
    d.getMonth() === simdi.getMonth() &&
    d.getDate() === simdi.getDate()
  );
}

function saatFormatla(zamanDamgasi) {
  return new Date(zamanDamgasi).toLocaleTimeString("tr-TR", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

// 25 Eylul 2026 (Ege, "Insan Onayli Yapay Zeka" mimarisi istegi): asagidaki
// iki uretici fonksiyon BILINCLI OLARAK mock/simulasyon verisi dondurur -
// Ege'nin kendi acik talimati geregi ("tamami state/mock data uzerinden
// anlik hesaplanacaktir"). Bu, sayfanin geri kalanindaki GERCEK backend
// verisiyle (yukaridaki seferler/hatlar/araclar state'leri, /seferler+
// /hatlar+/araclar'dan geliyor) KARISTIRILMAMALI - bu yuzden hem
// isimlendirme ("aiMock...") hem de degisken adlari (asagida "aiSeferler"/
// "aiMusteriler") acikca ayristirildi. Amac Yield Management/RFM/
// Zincirleme Rotar ALGORITMALARININ gercek zamana (Date.now()) gore
// dinamik tepki verdigini gostermek - tarihler sabit bir takvim gunu
// DEGIL, "su andan X saat/gun once/sonra" GORECELI olarak uretiliyor,
// boylece sayfa kac gun sonra acilirsa acilsin senaryo hep ayni sekilde
// (dogru sekilde) tetikleniyor.
//
// Zincirleme Rotar senaryosu bilerek "06 TEST 06" plakali iki sefer
// (ai-3 -> ai-4) uzerinden kuruldu: ai-3, 45 dk'lik bir gecikmeyle
// (gecikmeDakika) taniyor; ai-4 (ayni plaka, sonraki sefer) planli
// turnaround'u (hazirlik boslugu) sadece 30 dk - yani gecikme (45 dk)
// turnaround'dan (30 dk) BUYUK, algoritma bunu 45-30=15 dk'lik bir
// zincirleme rotar olarak hesaplayacak (Ege'nin ornek mesajindaki "en az
// 15 dk" sayisiyla BIREBIR ayni cikmasi bilincli - gercek cikarma
// islemiyle uretiliyor, sabit metin degil).
function aiMockSeferleriUret() {
  const simdi = Date.now();
  const saat = (n) => n * 60 * 60 * 1000;
  const dk = (n) => n * 60 * 1000;
  return [
    {
      id: "ai-1",
      hatAdi: "Ankara - İstanbul",
      plaka: "06 AI 101",
      kalkisTarihi: new Date(simdi + saat(20)),
      tahminiSureDk: 360,
      toplamKoltuk: 45,
      satilanKoltuk: 40,
      gecikmeDakika: 0,
    },
    {
      id: "ai-2",
      hatAdi: "İzmir - Denizli",
      plaka: "35 AI 202",
      kalkisTarihi: new Date(simdi + saat(10)),
      tahminiSureDk: 240,
      toplamKoltuk: 40,
      satilanKoltuk: 10,
      gecikmeDakika: 0,
    },
    {
      id: "ai-3",
      hatAdi: "AŞTİ - Kırıkkale",
      plaka: "06 TEST 06",
      kalkisTarihi: new Date(simdi - dk(30)),
      tahminiSureDk: 120,
      toplamKoltuk: 40,
      satilanKoltuk: 34,
      gecikmeDakika: 45,
    },
    {
      id: "ai-4",
      hatAdi: "Kırıkkale - Çorum",
      plaka: "06 TEST 06",
      kalkisTarihi: new Date(simdi - dk(30) + dk(120) + dk(30)),
      tahminiSureDk: 90,
      toplamKoltuk: 40,
      satilanKoltuk: 22,
      gecikmeDakika: 0,
    },
    {
      id: "ai-5",
      hatAdi: "Bursa - Eskişehir",
      plaka: "16 AI 303",
      kalkisTarihi: new Date(simdi + saat(60)),
      tahminiSureDk: 150,
      toplamKoltuk: 42,
      satilanKoltuk: 24,
      gecikmeDakika: 0,
    },
  ];
}

function aiMockMusterileriUret() {
  const simdi = Date.now();
  const gun = (n) => n * 24 * 60 * 60 * 1000;
  return [
    { id: "m-1", ad: "Ahmet Yılmaz", yillikBiletSayisi: 8, sonBiletTarihi: new Date(simdi - gun(75)) },
    { id: "m-2", ad: "Zeynep Kaya", yillikBiletSayisi: 12, sonBiletTarihi: new Date(simdi - gun(90)) },
    { id: "m-3", ad: "Mehmet Demir", yillikBiletSayisi: 6, sonBiletTarihi: new Date(simdi - gun(10)) },
    { id: "m-4", ad: "Ayşe Şahin", yillikBiletSayisi: 2, sonBiletTarihi: new Date(simdi - gun(100)) },
    { id: "m-5", ad: "Can Öztürk", yillikBiletSayisi: 5, sonBiletTarihi: new Date(simdi - gun(65)) },
  ];
}

export default function KomutaMerkezi() {
  const [seferler, setSeferler] = useState([]);
  const [hatlar, setHatlar] = useState([]);
  const [araclar, setAraclar] = useState([]);
  const [personel, setPersonel] = useState([]);
  const [yukleniyor, setYukleniyor] = useState(true);
  const [hata, setHata] = useState("");

  useEffect(() => {
    async function verileriYukle() {
      try {
        const [seferYaniti, hatYaniti, aracYaniti, personelYaniti] = await Promise.all([
          apiFetch("/seferler"),
          apiFetch("/hatlar"),
          apiFetch("/araclar"),
          apiFetch("/personel"),
        ]);
        if (seferYaniti.ok) setSeferler(await seferYaniti.json());
        if (hatYaniti.ok) setHatlar(await hatYaniti.json());
        if (aracYaniti.ok) setAraclar(await aracYaniti.json());
        if (personelYaniti.ok) setPersonel(await personelYaniti.json());
        if (!seferYaniti.ok || !hatYaniti.ok || !aracYaniti.ok || !personelYaniti.ok) {
          setHata("Bazı veriler yüklenemedi, gösterilen özet eksik olabilir.");
        }
      } catch {
        setHata("Veriler yüklenirken bir bağlantı hatası oluştu.");
      } finally {
        setYukleniyor(false);
      }
    }
    verileriYukle();
  }, []);

  const hatMap = useMemo(() => new Map(hatlar.map((h) => [h.id, h])), [hatlar]);
  const aracMap = useMemo(() => new Map(araclar.map((a) => [a.id, a])), [araclar]);

  function hatAdiGetir(hatId) {
    return hatMap.get(hatId)?.ad || "Bilinmeyen Hat";
  }

  function personelAdiGetir(personelId) {
    return personel.find((p) => p.id === personelId)?.ad_soyad || null;
  }

  // 28 Eylul 2026 (Ege, "Zaman Cizelgesini Komuta Merkezi'ne Tasima"
  // istegi): "Canli Filo Cizelgesi" paneli icin - Gantt her zaman BUGUNU
  // gosterir (Komuta Merkezi'nde ayrica bir tarih filtresi yok, sayfanin
  // geri kalani da hep "bugun/su an" odakli). Rotar cakisma uyarisi TUM
  // seferler uzerinden (Seferler.jsx'teki AYNI mantik/fonksiyon,
  // components/ZamanCizelgesiPaneli.jsx'ten import edildi) hesaplaniyor.
  const bugununTarihi = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const bugunSeferleri = useMemo(
    () => seferler.filter((s) => new Date(s.kalkis_zamani).toISOString().slice(0, 10) === bugununTarihi),
    [seferler, bugununTarihi]
  );
  const rotarRiskliSeferIdleri = useMemo(
    () => rotarRiskliSeferIdleriniHesapla(seferler, hatMap),
    [seferler, hatMap]
  );

  // BÖLÜM A: Canlı Operasyon Radarı
  const suAnYoldaSayisi = useMemo(
    () =>
      seferler.filter((s) => s.durum !== "iptal" && suAnGecmisMi(s.kalkis_zamani) && !s.hesap_kesildi_mi)
        .length,
    [seferler]
  );

  const bugunGelecekSeferSayisi = useMemo(
    () =>
      seferler.filter(
        (s) => s.durum !== "iptal" && !suAnGecmisMi(s.kalkis_zamani) && bugunMu(s.kalkis_zamani)
      ).length,
    [seferler]
  );

  // BÖLÜM B: Acil Aksiyon Bekleyenler - sadece "operasyonel olarak açık"
  // seferler taranıyor (iptal değil VE kalkışı henüz gelmedi); tamamen
  // kapanmış/geçmiş bir sefer için uyarı göstermenin bir anlamı yok.
  const gorevler = useMemo(() => {
    const liste = [];
    // 24 Eylul 2026 (Ege, "spam onlemi" istegi): once "operasyonel acik"
    // (gelecek VEYA hesabi kesilmemis) seferlere bakiyordu - bu, hesabi
    // kesilmemis ESKI seferleri de listeye sokup "bogulma" hissi
    // yaratiyordu. Artik SADECE "Aktif" seferler taraniyor: iptal degil VE
    // kalkis saati henuz gelmemis (gelecek). Gecmis/iptal seferler artik
    // hic bu listeye girmiyor.
    //
    // 2 Ekim 2026, 2. tur (Ege: "tarihi gecen seferlerle ilgili bildirim
    // KESINLIKLE olmamali" - yukaridaki 24 Eylul filtresi bunu zaten
    // sagliyordu, pekistirmek icin tekrar vurgulandi; AYRICA "duzenli
    // sefer sablonu haftanin her gunu icin sefer olusturunca Acil Aksiyon
    // bir anda onlarca bildirimle boguluyor, GUNLUK bazda sinirli olmasi
    // daha sagliksi" istegi): liste artik SADECE BUGUN kalkacak (VE henuz
    // kalkmamis) seferleri tariyor - duzenli sablonun yarin/obur gun icin
    // urettigi instance'lar bugun burada HIC gorunmeyecek, kendi kalkis
    // gunleri geldiginde tek tek gorunecekler.
    seferler
      .filter((s) => s.durum !== "iptal" && !suAnGecmisMi(s.kalkis_zamani) && bugunMu(s.kalkis_zamani))
      .forEach((sefer) => {
        const hatAdi = hatAdiGetir(sefer.hat_id);
        const saat = saatFormatla(sefer.kalkis_zamani);
        if (!sefer.sofor_id) {
          liste.push({
            id: `kaptan-${sefer.id}`,
            seviye: "kirmizi",
            mesaj: `${hatAdi} - ${saat} seferinde kaptan ataması eksik!`,
            aksiyonEtiketi: "Hemen Ata",
            seferId: sefer.id,
          });
        }
        const arac = aracMap.get(sefer.arac_id);
        if (arac && arac.koltuk_sayisi > 0 && typeof sefer.satilan_koltuk_sayisi === "number") {
          const dolulukYuzdesi = Math.round((sefer.satilan_koltuk_sayisi / arac.koltuk_sayisi) * 100);
          if (dolulukYuzdesi < 35) {
            liste.push({
              id: `doluluk-${sefer.id}`,
              seviye: "sari",
              mesaj: `${hatAdi} seferinde doluluk %${dolulukYuzdesi} seviyesinde, aksiyon önerilir.`,
              aksiyonEtiketi: "Detaya Git",
              seferId: sefer.id,
            });
          }
        }
      });
    return liste;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seferler, hatMap, aracMap]);

  // BÖLÜM C: Finansal Isı Haritası - her hattın, araç atanmış + iptal
  // olmayan seferlerindeki toplam satılan koltuk / toplam kapasite oranı.
  const hatDolulukListesi = useMemo(() => {
    const toplamlar = new Map();
    seferler
      .filter((s) => s.durum !== "iptal" && s.arac_id && typeof s.satilan_koltuk_sayisi === "number")
      .forEach((sefer) => {
        const arac = aracMap.get(sefer.arac_id);
        if (!arac || !arac.koltuk_sayisi) return;
        const mevcut = toplamlar.get(sefer.hat_id) || { satilan: 0, kapasite: 0 };
        mevcut.satilan += sefer.satilan_koltuk_sayisi;
        mevcut.kapasite += arac.koltuk_sayisi;
        toplamlar.set(sefer.hat_id, mevcut);
      });
    return Array.from(toplamlar.entries())
      .filter(([, v]) => v.kapasite > 0)
      .map(([hatId, v]) => ({
        hatId,
        adi: hatAdiGetir(hatId),
        dolulukYuzdesi: Math.round((v.satilan / v.kapasite) * 100),
      }))
      .sort((a, b) => b.dolulukYuzdesi - a.dolulukYuzdesi);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seferler, hatMap, aracMap]);

  const enYuksekDolulukHatlar = hatDolulukListesi.slice(0, 3);
  const kalanHatlar = hatDolulukListesi.slice(3);
  const enDusukDolulukHatlar = [...kalanHatlar].sort((a, b) => a.dolulukYuzdesi - b.dolulukYuzdesi).slice(0, 3);

  // BÖLÜM D: "Insan Onayli Yapay Zeka" - Ayarlar sayfasindaki 3 salterden
  // ACIK olanlar icin, asagidaki mock veri uzerinde Yield Management/RFM/
  // Zincirleme Rotar algoritmalarini calistirip oneri uretiyor. Hicbir
  // oneri sabit metin degil - hepsi asagidaki filtrelemelerden dinamik
  // hesaplaniyor (bkz. aiMockSeferleriUret/aiMockMusterileriUret'in
  // yukaridaki yorumu).
  const { ayarlar: aiAyarlari } = useAiAyarlari() || {};
  const aiSeferler = useMemo(() => aiMockSeferleriUret(), []);
  const aiMusteriler = useMemo(() => aiMockMusterileriUret(), []);
  const [kapatilanAiOnerileri, setKapatilanAiOnerileri] = useState(() => new Set());
  const [aiToastGoster, setAiToastGoster] = useState(false);

  useEffect(() => {
    if (!aiToastGoster) return undefined;
    const zamanlayici = setTimeout(() => setAiToastGoster(false), 2000);
    return () => clearTimeout(zamanlayici);
  }, [aiToastGoster]);

  function aiOneriUzerindenAksiyonAl(oneriId) {
    // ADIM 5 (Ege, "Etkilesim ve Temizlik" istegi): butona basinca oneri
    // pürüzsüzce state'ten kaldiriliyor + 2 saniyelik yesil "Aksiyon
    // Alindi" bildirimi cikiyor. Gercek bir SMS/fiyat degisikligi
    // GONDERILMIYOR (backend'de bu is akislarina karsilik gelen bir uc
    // yok) - bu "insan onayli" adimin kendisi, gercek entegrasyon ayri
    // bir karar.
    setKapatilanAiOnerileri((onceki) => new Set(onceki).add(oneriId));
    setAiToastGoster(true);
  }

  const aiOnerileri = useMemo(() => {
    const liste = [];
    const simdi = Date.now();

    // A) Dinamik Fiyatlama (Yield Management)
    if (aiAyarlari?.dinamikFiyatlama) {
      aiSeferler.forEach((sefer) => {
        const kalanSaat = (sefer.kalkisTarihi.getTime() - simdi) / (60 * 60 * 1000);
        if (kalanSaat <= 0) return;
        const dolulukOrani = (sefer.satilanKoltuk / sefer.toplamKoltuk) * 100;
        const bosKoltuk = sefer.toplamKoltuk - sefer.satilanKoltuk;
        if (kalanSaat < 48 && dolulukOrani > 75) {
          liste.push({
            id: `fiyat-firsat-${sefer.id}`,
            ikon: "📈",
            mesaj: `${sefer.hatAdi} seferine 48 saatten az kaldı ve %${Math.round(
              dolulukOrani
            )} dolu. Kalan son ${bosKoltuk} koltuk için fiyatı %20 artırarak marjinal gelirinizi yükseltmeniz önerilir.`,
            aksiyonEtiketi: "Fiyatı Optimize Et",
          });
        } else if (kalanSaat < 24 && dolulukOrani < 40) {
          liste.push({
            id: `fiyat-zarar-${sefer.id}`,
            ikon: "📉",
            mesaj: `${sefer.hatAdi} seferine 24 saatten az kaldı ancak doluluk %${Math.round(
              dolulukOrani
            )} ile çok düşük. Boş koltuk maliyetini eritmek için fiyatı %15 düşürerek "Son Dakika" kampanyası başlatılsın mı?`,
            aksiyonEtiketi: "Kampanya Başlat",
          });
        }
      });
    }

    // B) Kayıp Müşteri (Churn) Analizi - RFM
    if (aiAyarlari?.kayipMusteriAnalizi) {
      const kayipVipler = aiMusteriler.filter((m) => {
        const gunFarki = (simdi - m.sonBiletTarihi.getTime()) / (24 * 60 * 60 * 1000);
        return m.yillikBiletSayisi >= 5 && gunFarki > 60;
      });
      if (kayipVipler.length > 0) {
        liste.push({
          id: "churn-vip",
          ikon: "🎯",
          mesaj: `En karlı %5'lik dilimdeki ${kayipVipler.length} VIP müşterinizin son 2 aydır rakip firmaları tercih ettiği tespit edildi. Kişiye özel %20 Dönüş İndirimi SMS'i hazırlansın mı?`,
          aksiyonEtiketi: "SMS Taslağını Gör",
        });
      }
    }

    // C) Zincirleme Rötar (Cascading Delay Prediction)
    if (aiAyarlari?.zincirlemeRotarTahmini) {
      const geciken = aiSeferler.find((s) => s.gecikmeDakika > 0);
      if (geciken) {
        const ayniPlakaSonraki = aiSeferler
          .filter(
            (s) =>
              s.plaka === geciken.plaka && s.id !== geciken.id && s.kalkisTarihi.getTime() > geciken.kalkisTarihi.getTime()
          )
          .sort((a, b) => a.kalkisTarihi.getTime() - b.kalkisTarihi.getTime())[0];
        if (ayniPlakaSonraki) {
          const planliBitis = new Date(geciken.kalkisTarihi.getTime() + geciken.tahminiSureDk * 60 * 1000);
          const turnaroundDk = (ayniPlakaSonraki.kalkisTarihi.getTime() - planliBitis.getTime()) / 60000;
          if (turnaroundDk < geciken.gecikmeDakika) {
            const zincirlemeGecikmeDk = Math.round(geciken.gecikmeDakika - turnaroundDk);
            liste.push({
              id: `rotar-${geciken.id}-${ayniPlakaSonraki.id}`,
              ikon: "⚠️",
              mesaj: `Zincirleme Rötar Riski: ${geciken.plaka} aracındaki gecikme nedeniyle bir sonraki ${ayniPlakaSonraki.hatAdi} seferi en az ${zincirlemeGecikmeDk} dk rötara girecek. Yolculara önlem SMS'i atılsın mı?`,
              aksiyonEtiketi: "Yolcuları Bilgilendir",
            });
          }
        }
      }
    }

    return liste.filter((o) => !kapatilanAiOnerileri.has(o.id));
  }, [aiAyarlari, aiSeferler, aiMusteriler, kapatilanAiOnerileri]);

  const aiPaneliGosterilsinMi = Boolean(
    aiAyarlari?.dinamikFiyatlama || aiAyarlari?.kayipMusteriAnalizi || aiAyarlari?.zincirlemeRotarTahmini
  );

  return (
    <>
    <div className="-m-8 h-full overflow-y-auto bg-slate-50 p-6">
      <div className="mb-4">
        <h1 className="text-xl font-bold text-slate-900">Komuta Merkezi</h1>
        <p className="mt-1 text-sm text-slate-500">
          Operasyonun canlı nabzı, çözülmesi gereken aksiyonlar ve hat bazlı doluluk özeti.
        </p>
      </div>

      {hata && (
        <p className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-700">
          {hata}
        </p>
      )}

      {/* BÖLÜM 1: Canlı Operasyon Radarı */}
      <div className="flex flex-wrap items-center gap-x-8 gap-y-3 rounded-xl bg-slate-800 px-5 py-4 text-white shadow-md">
        <div className="flex shrink-0 items-center gap-2">
          <span className="relative flex h-2.5 w-2.5">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
            <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-500" />
          </span>
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-300">
            Canlı Operasyon Radarı
          </span>
        </div>
        <div className="hidden h-6 w-px bg-white/10 sm:block" />
        <div className="flex flex-1 flex-wrap items-center gap-x-8 gap-y-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-white/10">
              <Bus size={17} strokeWidth={2} className="text-slate-200" />
            </div>
            <div>
              <div className="text-lg font-bold leading-tight">{yukleniyor ? "—" : suAnYoldaSayisi}</div>
              <div className="text-[11px] font-medium text-slate-400">
                Şu An Yolda (kalkışı geçmiş, hesabı açık)
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-white/10">
              <CalendarClock size={17} strokeWidth={2} className="text-slate-200" />
            </div>
            <div>
              <div className="text-lg font-bold leading-tight">{yukleniyor ? "—" : bugunGelecekSeferSayisi}</div>
              <div className="text-[11px] font-medium text-slate-400">Bugün Kalkacak Sefer</div>
            </div>
          </div>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
        {/* BÖLÜM 2: Zero-Inbox / Action Center */}
        <div className="rounded-xl bg-white p-5 shadow-sm lg:col-span-2">
          <h2 className="text-sm font-bold text-slate-800">
            Acil Aksiyon Bekleyenler <span className="font-normal text-slate-400">(Bugün)</span>
          </h2>
          {yukleniyor ? (
            <p className="mt-3 text-sm text-slate-400">Yükleniyor...</p>
          ) : gorevler.length === 0 ? (
            <div className="mt-3 flex items-center gap-3 rounded-lg bg-emerald-50 px-3 py-3">
              <CheckCircle2 size={18} strokeWidth={2.2} className="shrink-0 text-emerald-600" />
              <p className="text-sm font-medium text-emerald-700">
                Harika! Tüm seferlerin operasyonel atamaları ve doluluk oranları ideal seviyede.
              </p>
            </div>
          ) : (
            <div className="mt-3 flex flex-col divide-y divide-slate-100">
              {/* Ege: "ekran uzayip gitmesin" - en fazla ilk 5 gorev gosteriliyor */}
              {gorevler.slice(0, 5).map((gorev) => {
                const kirmizi = gorev.seviye === "kirmizi";
                const Ikon = kirmizi ? AlertTriangle : AlertCircle;
                return (
                  <div
                    key={gorev.id}
                    className="flex items-center gap-3 rounded-lg px-2 py-3 transition-colors hover:bg-slate-50"
                  >
                    <Ikon
                      size={18}
                      strokeWidth={2.2}
                      className={`shrink-0 ${kirmizi ? "text-red-500" : "text-amber-500"}`}
                    />
                    <p className="flex-1 text-sm text-slate-700">{gorev.mesaj}</p>
                    <Link
                      // 1 Ekim 2026 (Ege: sefer islemleri artik Ana Sayfa'dan
                      // yonetiliyor, "Detaya Git" Seferler sayfasina degil
                      // Ana Sayfa'ya (Sefer Operasyon Merkezi, kompakt) o
                      // sefer secili sekilde acilmali): SeferOperasyonMerkezi
                      // zaten `?sefer_id=` derin baglantisini destekliyordu
                      // (21 Eylul'de Dashboard'daki eski YaklasanSeferPaneli
                      // icin eklenmisti, bilesen sonradan kaldirilsa da
                      // mekanizma kaldi) - ayni query param'i Ana Sayfa
                      // route'una (`/`) yonlendirmek yetti, SeferOperasyonMerkezi
                      // yuklendiginde sefer_id'yi okuyup o seferi otomatik seciyor.
                      to={`/?sefer_id=${gorev.seferId}`}
                      className={`flex shrink-0 appearance-none items-center gap-1 rounded-md border bg-transparent px-3 py-1 text-sm font-medium transition-colors ${
                        kirmizi
                          ? "border-red-200 text-red-600 hover:bg-red-50"
                          : "border-amber-200 text-amber-600 hover:bg-amber-50"
                      }`}
                    >
                      {gorev.aksiyonEtiketi} <ArrowRight size={12} strokeWidth={2.4} />
                    </Link>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* BÖLÜM 3: Finansal Isı Haritası */}
        <div className="rounded-xl bg-white p-5 shadow-sm">
          <h2 className="text-sm font-bold text-slate-800">Finansal Isı Haritası</h2>
          {yukleniyor ? (
            <p className="mt-3 text-sm text-slate-400">Yükleniyor...</p>
          ) : hatDolulukListesi.length === 0 ? (
            <p className="mt-3 text-sm text-slate-400">
              Henüz araç atanmış/bilet satılmış sefer olmadığı için doluluk hesaplanamıyor.
            </p>
          ) : (
            <>
              <div className="mt-3">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  En Yüksek Doluluklu Hatlar
                </p>
                <div className="mt-2 flex flex-col gap-2.5">
                  {enYuksekDolulukHatlar.map((hat) => (
                    <div key={hat.hatId}>
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-medium text-slate-700">{hat.adi}</span>
                        <span className="flex items-center gap-1 font-semibold text-emerald-600">
                          <TrendingUp size={12} strokeWidth={2.4} /> %{hat.dolulukYuzdesi}
                        </span>
                      </div>
                      <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-blue-500"
                          style={{ width: `${Math.min(100, hat.dolulukYuzdesi)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {enDusukDolulukHatlar.length > 0 && (
                <div className="mt-4">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Riskli / Düşük Doluluk
                  </p>
                  <div className="mt-2 flex flex-col gap-2.5">
                    {enDusukDolulukHatlar.map((hat) => (
                      <div key={hat.hatId}>
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-medium text-slate-700">{hat.adi}</span>
                          <span className="flex items-center gap-1 font-semibold text-orange-600">
                            <TrendingDown size={12} strokeWidth={2.4} /> %{hat.dolulukYuzdesi}
                          </span>
                        </div>
                        <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-orange-500 to-red-500"
                            style={{ width: `${Math.min(100, hat.dolulukYuzdesi)}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* 28 Eylul 2026 (Ege, "Zaman Cizelgesini Komuta Merkezi'ne Tasima"
          istegi, madde 1 birebir): "Canlı Filo Çizelgesi" - Seferler.jsx'teki
          eski "Zaman Çizelgesi" (Gantt) görünümünün TAMAMEN buraya taşınmış
          hali (bkz. components/ZamanCizelgesiPaneli.jsx - Seferler.jsx artık
          bunu hiç içermiyor). Radar bandının ve Aksiyon/Isı Haritası
          iki-kolonunun HEMEN ALTINDA, tam genişlikte; bu sayfada ayrı bir
          tarih filtresi olmadığı için her zaman BUGÜNÜ gösteriyor. */}
      <div className="mt-4 rounded-xl bg-white p-5 shadow-sm">
        <div className="flex items-center gap-2">
          <GanttChartSquare size={16} strokeWidth={2.2} className="text-slate-400" />
          <h2 className="text-sm font-bold text-slate-800">Canlı Filo Çizelgesi</h2>
        </div>
        {yukleniyor ? (
          <p className="mt-3 text-sm text-slate-400">Yükleniyor...</p>
        ) : (
          <div className="mt-3">
            <ZamanCizelgesiGorunumu
              gunSeferleri={bugunSeferleri}
              araclar={araclar}
              hatAdi={hatAdiGetir}
              hatMapById={hatMap}
              rotarRiskliSeferIdleri={rotarRiskliSeferIdleri}
              personelAdi={personelAdiGetir}
              gun={bugununTarihi}
            />
          </div>
        )}
      </div>

      {/* BÖLÜM 4: Insan Onayli Yapay Zeka - "premium" hissiyatli mor/altin
          gradyan cerceveli kart, SADECE ilgili Ayarlar salteri(leri) acik
          oldugunda goruntuleniyor. */}
      {aiPaneliGosterilsinMi && (
        <div className="mt-4 rounded-xl bg-gradient-to-r from-violet-300 via-fuchsia-200 to-amber-300 p-[1.5px] shadow-lg shadow-violet-200/60">
          <div className="rounded-[11px] bg-white p-5">
            <div className="flex items-center gap-2">
              <span className="text-base leading-none">✨</span>
              <h2 className="text-sm font-bold text-slate-800">Yapay Zeka Önerileri</h2>
              <span className="ml-auto rounded-full bg-gradient-to-r from-violet-500 to-amber-500 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-white">
                Beta
              </span>
            </div>
            {aiOnerileri.length === 0 ? (
              <p className="mt-3 text-sm text-slate-400">Şu anda dikkat gerektiren bir AI önerisi yok.</p>
            ) : (
              <div className="mt-3 flex flex-col gap-2.5">
                {aiOnerileri.map((oneri) => (
                  <div
                    key={oneri.id}
                    className="flex items-start gap-3 rounded-lg border border-violet-100 bg-violet-50/50 px-3 py-2.5"
                  >
                    <span className="text-base leading-none">{oneri.ikon}</span>
                    <p className="flex-1 text-sm text-slate-700">{oneri.mesaj}</p>
                    <button
                      type="button"
                      onClick={() => aiOneriUzerindenAksiyonAl(oneri.id)}
                      className="shrink-0 appearance-none whitespace-nowrap rounded-md border border-violet-300 bg-white px-3 py-1 text-xs font-semibold text-violet-700 transition-colors hover:bg-violet-100"
                    >
                      {oneri.aksiyonEtiketi}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>

    {/* ADIM 5 (Ege, "Etkilesim ve Temizlik" istegi): 2 saniyelik yesil
        "Aksiyon Alindi" toast'u - her zaman DOM'da, sadece opacity/
        translate ile gizli/gorunur yapiliyor (tailwindcss-animate eklentisi
        projede kurulu degil, bu yuzden basit bir CSS transition tercih
        edildi). */}
    <div
      className={`pointer-events-none fixed bottom-6 right-6 z-50 flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-3 text-sm font-semibold text-white shadow-lg transition-all duration-300 ${
        aiToastGoster ? "translate-y-0 opacity-100" : "translate-y-2 opacity-0"
      }`}
    >
      <CheckCircle2 size={16} strokeWidth={2.4} />
      Aksiyon Alındı
    </div>
    </>
  );
}
