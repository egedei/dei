import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { apiFetch } from "../api.js";
import { tarihiYaklasiyorMu } from "../services/filoYardimcilari.js";

// 25 Eylul 2026 (Ege, "Iliskisel State / Global Context Mimari Gecisi"
// istegi): "hatlar, seferler ve otobusler tekil sayfalardan cikip
// uygulamanin en ust seviyesine tasinsin, bir modulde yapilan degisiklik
// digerinde ANINDA gorunsun" istendi. Bu dosya o paylasilan/merkezi state'i
// tutuyor - App.jsx'te <ProtectedRoute> icinde <Layout/>'u sariyor (bkz.
// App.jsx), yani sadece GIRIS YAPILMIS kullanicilar icin bir kere mount
// oluyor ve token zaten hazirken ilk veri cekimini yapiyor.
//
// 25 Eylul 2026 (Ege, "Mock API ve Sağlam State Yönetimi (Hatlar & Seferler
// Birleşimi)" istegi - onceki turda burada IKI AYRI "hatlar" state'i vardi:
// gercek backend `hatlar` + HatYonetimi.jsx'in kendi mock/taslak
// `hatYonetimiTaslakHatlari`'si, bilincli olarak birlestirilmemisti, bkz. bu
// dosyanin eski surumundeki not): Ege bunu "iki farkli mock data tutma
// korkakligi" olarak elestirdi. Netlestirme sorusuyla ogrenildi ki Ege,
// Seferler.jsx'in ZATEN gercek backend'e bagli oldugunu bilmiyordu - secenek
// sunuldu, Ege "Hat Yönetimi'ni gerçek yap" secti. Sonuc: ARTIK TEK bir
// `hatlar` state'i var (migration 0036 ile Hat.kodu + Durak.mesafe_km/
// sure_dk eklendi, HatYonetimi.jsx de bu Context'teki AYNI `hatlar`'i
// kullaniyor, kendi mock kopyasi YOK).
//
// Asagidaki createHat/updateHat/deleteHat/addDurakToHat/updateSeferStatus/
// deleteSefer fonksiyonlari GERCEK API cagrilari (apiFetch, Promise tabanli/
// async) - "yarin sadece backend URL'i degisir" degil, zaten BUGUN gercek
// backend'e bagli; isim/imza Ege'nin "ileride sadece fetch/axios yazilarak
// baglanabilecek yapida olsun" istegiyle uyumlu tutuldu. Hepsi basarili
// olunca temelVerileriYukle() ile merkezi state'i tazeler - Seferler.jsx'in
// zaten kullandigi "mutasyon -> tam yeniden-cek" deseniyle AYNI, boylece tek
// bir tutarlilik modeli var.
// 25 Eylul 2026, 3. tur (Ege, "Filo Yönetimi modülü" istegi - "Geçici sayfa
// state'leri kullanmadan, doğrudan VeriContext üzerinden (gelecekteki
// backend'e hazır şekilde)" acik talimatiyla): bu turda Otobüsler/Personeller/
// Araç Takip icin BURADA, ama BILINCLI OLARAK gercek `araclar` state'inden
// AYRI bir mock `otobusler` state'i vardi.
//
// 27 Eylul 2026 (Ege, "Filo Modulleri Mimari Entegrasyonu" istegi - "Single
// Source of Truth" ilkesi acikca invoke edildi): o mock `otobusler` TAM
// OLARAK Ege'nin kendi elestirdigi "iki farkli mock data tutma" hatasiydi -
// AskUserQuestion ile netlestirildi, Ege "Gercek Arac modeline tasi"
// secti. Sonuc: migration 0038 ile durum/model/mulkiyet/km/son_bakim_tarihi/
// donanimlar + murettebat atama alanlari GERCEK `araclar` tablosuna
// tasindi - ayri `otobusler` state'i ARTIK YOK, Filo.jsx/OtobusDetay.jsx da
// asagidaki AYNI `araclar` state'ini (ve yeni `addOtobus`/`updateOtobus`
// fonksiyonlarini) kullaniyor. Ayni sekilde Personeller sekmesi de YENI bir
// mock `personeller` state'i DEGIL, GERCEK `personel` state'ini (zaten
// vardi) + yeni `addPersonel`/`updatePersonel` fonksiyonlarini kullaniyor.
const VeriContext = createContext(null);

export function VeriProvider({ children }) {
  const [hatlar, setHatlar] = useState([]);
  const [araclar, setAraclar] = useState([]);
  const [seferler, setSeferler] = useState([]);
  const [personel, setPersonel] = useState([]);
  // 1 Ekim 2026 (Ege, "Sefer Ekle" ekraninda duzenli/tekrarlayan sefer
  // ekleme istegi): bkz. backend app/models/operasyon.py::
  // DuzenliSeferSablonu docstring'i. Kaliplarin KENDISI, altlarindan
  // uretilen gercek `seferler`den AYRI, kucuk bir liste - Seferler.jsx'teki
  // "Duzenli Seferler" yonetim paneli bunu okur/yazar.
  const [duzenliSeferSablonlari, setDuzenliSeferSablonlari] = useState([]);
  // 25 Eylul 2026 (Ege, "Sidebar Dinamik Bildirim Rozetleri" istegi):
  // iade/degisim bekleyen biletler artik burada, merkezi state'te -
  // IadeDegisim.jsx sayfasi VE Layout.jsx'teki kirmizi rozet AYNI listeyi
  // kullaniyor, boylece bir iade islendiginde rozet ANINDA guncelleniyor
  // (temelVerileriYukle() tazeleyince).
  const [iptalBekleyenBiletler, setIptalBekleyenBiletler] = useState([]);
  // 28 Eylul 2026 (Ege, "Kasa (Finans) modulu" istegi - "KATI MIMARI KURAL:
  // hicbir yerde mock veri kullanilmayacak" talimati acikca verildi): bu
  // state BOS diziyle basliyor, gercek /kasa/kategoriler ucundan doluyor -
  // KasaKategorileri.jsx sayfasi VE Gelir/Gider Kaydet Modali (Kasam.jsx
  // icinde) AYNI listeyi paylasiyor, bu yuzden buraya (sayfa-lokal degil,
  // merkezi Context'e) alindi - Ege'nin acikca istedigi gibi. `kasaIslemleri`
  // (Gelir/Gider hareketleri) BILEREK BURAYA ALINMADI: gercek backend'de bu
  // veri sirket geneli DUZ bir liste degil, HER KULLANICININ KENDI acik kasa
  // donemine ozel (bkz. backend/app/routers/kasa.py::kasami_getir) - sadece
  // Kasam.jsx tarafindan kullanilan, o sayfaya ozel bir veri oldugu icin
  // Biletler.jsx/Kargolar.jsx ile AYNI desende sayfa-lokal state olarak kaldi.
  const [kasaKategorileri, setKasaKategorileri] = useState([]);
  const [kasaKategorileriYukleniyor, setKasaKategorileriYukleniyor] = useState(true);
  const kasaKategorileriniYukle = useCallback(async () => {
    const yanit = await apiFetch("/kasa/kategoriler");
    if (yanit.ok) setKasaKategorileri(await yanit.json());
    setKasaKategorileriYukleniyor(false);
  }, []);

  // 28 Eylul 2026 (Ege, "Musteri modulu" istegi, madde 2 - Kesin Satis
  // Blokaji icin sart): kara liste GERCEK /kara-liste ucundan, SADECE aktif
  // kayitlar (?durum=aktif) - Gise'deki TC kontrolu bu listeyi aninda
  // taramak icin merkezi Context'e alindi (KasaKategorileri'yle AYNI
  // gerekce: Kasam.jsx + SeferOperasyonMerkezi.jsx + Biletler.jsx AYNI
  // listeyi paylasiyor).
  const [karaListe, setKaraListe] = useState([]);
  const [karaListeYukleniyor, setKaraListeYukleniyor] = useState(true);
  const karaListeyiYukle = useCallback(async () => {
    const yanit = await apiFetch("/kara-liste?durum=aktif");
    if (yanit.ok) setKaraListe(await yanit.json());
    setKaraListeYukleniyor(false);
  }, []);
  const karaListeyeEkle = useCallback(
    async (veri) => {
      const yanit = await apiFetch("/kara-liste", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(veri),
      });
      if (!yanit.ok) {
        const hataGovdesi = await yanit.json().catch(() => null);
        throw new Error(hataGovdesi?.detail || "Kara listeye eklenemedi.");
      }
      const eklenen = await yanit.json();
      await karaListeyiYukle();
      return eklenen;
    },
    [karaListeyiYukle]
  );
  // Bir TC kimlik numarasi AKTIF kara listede mi - varsa kaydin kendisini
  // (neden dahil), yoksa null doner. Gise'deki blokaj UI'i (SeferOperasyon
  // Merkezi.jsx) VE bilet detayi (Biletler.jsx) AYNI fonksiyonu kullaniyor.
  const tcKaraListedeMi = useCallback(
    (tc) => {
      if (!tc) return null;
      return karaListe.find((k) => k.tip === "tc" && k.kimlik === tc && k.durum === "aktif") || null;
    },
    [karaListe]
  );

  // 28 Eylul 2026 (Ege, "Musteri modulu" istegi, madde 2 - "Aboneler"): GET
  // /musteri/aboneler, Bilet tablosu uzerinden backend'de CANLI hesaplanan
  // bir churn/risk analizi (bkz. routers/musteri_analiz.py - eski Abone/
  // Abonelik modelinden TAMAMEN farkli, Ege'nin AskUserQuestion sonrasi
  // onayladigi karar). riskliMusteriSayisi Layout.jsx'teki kirmizi rozet
  // icin - digerleri (bekleyenIadeSayisi vb.) gibi burada TEK YERDE
  // hesaplaniyor.
  const [aboneler, setAboneler] = useState([]);
  const [abonelerYukleniyor, setAbonelerYukleniyor] = useState(true);
  const abonelerAnaliziniYukle = useCallback(async () => {
    const yanit = await apiFetch("/musteri/aboneler");
    if (yanit.ok) setAboneler(await yanit.json());
    setAbonelerYukleniyor(false);
  }, []);
  const smsTalebiGonder = useCallback(
    async (tcKimlikNo, yolcuAdSoyad) => {
      const yanit = await apiFetch("/musteri/aboneler/sms-talebi", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tc_kimlik_no: tcKimlikNo, yolcu_ad_soyad: yolcuAdSoyad || null }),
      });
      if (!yanit.ok) {
        const hataGovdesi = await yanit.json().catch(() => null);
        throw new Error(hataGovdesi?.detail || "Talep kaydedilemedi.");
      }
      const talep = await yanit.json();
      await abonelerAnaliziniYukle();
      return talep;
    },
    [abonelerAnaliziniYukle]
  );
  const riskliMusteriSayisi = aboneler.filter((a) => a.durum === "riskli").length;

  // 30 Eylul 2026 (Ege, "Raporlar - Genel Bakis" istegi, KESIN OLARAK "sifir
  // statik veri"): Genel Bakis sayfasinin 4 modulu icin gereken 3 HAM veri
  // seti - biletler, kasaIslemleri (= GelirGider defteri, bkz. routers/
  // gelir_gider.py) ve kargolar. BILINCLI TASARIM KARARI: karaListe/
  // aboneler'in aksine bu uc, App-seviyesinde OTOMATIK yuklenen bir
  // useEffect'e BAGLANMADI - bu veri setleri yapisal olarak SINIRSIZ/
  // hacimli (aylik 15-20 bin bilet varsayimi, bkz. proje notlari), her
  // sayfa gezintisinde TUM uygulamayi yavaslatmamasi icin SADECE Raporlar/
  // Genel Bakis sayfasi acildiginda (kendi useEffect'inde) cagriliyor - ama
  // state yine de Context'te (Ege'nin istedigi gibi, "VeriContext icindeki
  // state'ler") tek yerde tutuluyor, ileride baska bir sayfa da ayni veriyi
  // isterse tekrar fetch etmeden kullanabilir.
  const [biletler, setBiletler] = useState([]);
  const [kasaIslemleri, setKasaIslemleri] = useState([]);
  const [kargolar, setKargolar] = useState([]);
  const [raporVerileriYukleniyor, setRaporVerileriYukleniyor] = useState(true);
  const raporVerileriniYukle = useCallback(async () => {
    setRaporVerileriYukleniyor(true);
    const [biletYaniti, kasaYaniti, kargoYaniti] = await Promise.all([
      // Sunucu tarafinda KESIN bir ust sinir var (limit<=500, bkz.
      // routers/bilet.py::biletleri_ara) - test/erken asama hacminde tum
      // biletleri kapsiyor, ama gercek 15-20k/ay hacminde "Tum Zamanlar"
      // filtresi icin YETERSIZ KALACAK (bilinen, disclose edilen sinirlama -
      // ileride sayfalama/ozet-endpoint gerekecek).
      apiFetch("/biletler/ara?limit=500"),
      apiFetch("/gelir-gider"),
      apiFetch("/kargolar"),
    ]);
    if (biletYaniti.ok) setBiletler(await biletYaniti.json());
    if (kasaYaniti.ok) setKasaIslemleri(await kasaYaniti.json());
    if (kargoYaniti.ok) setKargolar(await kargoYaniti.json());
    setRaporVerileriYukleniyor(false);
  }, []);

  // 30 Eylul 2026 (Ege, "Resmi Islemler Uyari Karti" istegi, madde 4):
  // Ege'nin KENDI talimati - gercek bir /uetds/bildirimler ucu henuz yok,
  // bu yuzden GERCEKTEN bos (mock/sahte bir SAYI degil - durustce "0
  // bildirim") bir dizi. Ileride gercek uc geldiginde SADECE burasi
  // degisecek, sayfa tarafinda hicbir sey degismeyecek.
  const [uetdsBildirimleri] = useState([]);

  const [temelVeriYukleniyor, setTemelVeriYukleniyor] = useState(true);

  // Seferler.jsx'teki mevcut fonksiyonla AYNI isim/davranis - o dosyadaki
  // "await temelVerileriYukle()" cagrilari degismeden calismaya devam etsin
  // diye bilerek ayni ad korundu.
  const temelVerileriYukle = useCallback(async () => {
    const [seferYaniti, hatYaniti, aracYaniti, personelYaniti, iptalBekleyenYaniti] = await Promise.all([
      apiFetch("/seferler"),
      apiFetch("/hatlar"),
      apiFetch("/araclar"),
      apiFetch("/personel"),
      apiFetch("/biletler/iptal-bekleyenler"),
    ]);
    if (seferYaniti.ok) setSeferler(await seferYaniti.json());
    if (hatYaniti.ok) setHatlar(await hatYaniti.json());
    if (aracYaniti.ok) setAraclar(await aracYaniti.json());
    if (personelYaniti.ok) setPersonel(await personelYaniti.json());
    if (iptalBekleyenYaniti.ok) setIptalBekleyenBiletler(await iptalBekleyenYaniti.json());
  }, []);

  const duzenliSeferSablonlariniYukle = useCallback(async () => {
    const yanit = await apiFetch("/seferler/duzenli");
    if (yanit.ok) setDuzenliSeferSablonlari(await yanit.json());
  }, []);

  const addDuzenliSeferSablonu = useCallback(
    async (veri) => {
      const yanit = await apiFetch("/seferler/duzenli", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(veri),
      });
      if (!yanit.ok) {
        const hataGovdesi = await yanit.json().catch(() => null);
        throw new Error(hataGovdesi?.detail || "Düzenli sefer kalıbı eklenemedi (sunucu hatası).");
      }
      const yeniSablon = await yanit.json();
      // Yeni kalip hemen ardindan gercek Sefer satirlari da uretiyor
      // (bkz. backend docstring'i) - ikisi birden tazelenmeli.
      await Promise.all([duzenliSeferSablonlariniYukle(), temelVerileriYukle()]);
      return yeniSablon;
    },
    [duzenliSeferSablonlariniYukle, temelVerileriYukle]
  );

  const updateDuzenliSeferSablonu = useCallback(
    async (sablonId, degisiklikler) => {
      const yanit = await apiFetch(`/seferler/duzenli/${sablonId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(degisiklikler),
      });
      if (!yanit.ok) {
        const hataGovdesi = await yanit.json().catch(() => null);
        throw new Error(hataGovdesi?.detail || "Düzenli sefer kalıbı güncellenemedi (sunucu hatası).");
      }
      const guncelSablon = await yanit.json();
      await duzenliSeferSablonlariniYukle();
      return guncelSablon;
    },
    [duzenliSeferSablonlariniYukle]
  );

  useEffect(() => {
    let iptalEdildi = false;
    async function ilkYukleme() {
      // 1 Ekim 2026 (Ege, duzenli sefer istegi, "kayan 8 haftalik pencere"
      // karari): bu projede gercek bir arkaplan zamanlayici yok - pencereyi
      // "kendiliginden ileri kayiyor" gibi gostermenin en basit/guvenilir
      // yolu, uygulama HER ACILDIGINDA sessizce bir kez tazelemek. Idempotent
      // (bkz. backend son_uretilen_tarih yer imi) - sikca cagrilmasi zararsiz.
      // Hata olursa (orn. offline) sessizce yutuluyor, ilk yukleme bunun
      // yuzunden asla kilitlenmemeli.
      await apiFetch("/seferler/duzenli/uret-tumunu", { method: "POST" }).catch(() => null);
      await Promise.all([temelVerileriYukle(), duzenliSeferSablonlariniYukle()]);
      if (!iptalEdildi) setTemelVeriYukleniyor(false);
    }
    ilkYukleme();
    return () => {
      iptalEdildi = true;
    };
  }, [temelVerileriYukle, duzenliSeferSablonlariniYukle]);

  useEffect(() => {
    kasaKategorileriniYukle();
  }, [kasaKategorileriniYukle]);

  useEffect(() => {
    karaListeyiYukle();
  }, [karaListeyiYukle]);

  useEffect(() => {
    abonelerAnaliziniYukle();
  }, [abonelerAnaliziniYukle]);

  // --- Hatlar CRUD - hepsi gercek `/hatlar` ucuna baglı, Promise/async ---

  // `veri`: { ad, kodu, unet_guzergah_kodu?, duraklar?: [{ad, mesafe_km, sure_dk}, ...] }
  const createHat = useCallback(
    async (veri) => {
      const yanit = await apiFetch("/hatlar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(veri),
      });
      if (!yanit.ok) {
        throw new Error("Hat oluşturulamadı (sunucu hatası).");
      }
      const yeniHat = await yanit.json();
      await temelVerileriYukle();
      return yeniHat;
    },
    [temelVerileriYukle]
  );

  // `degisiklikler`: HatGuncelle alanlarindan herhangi biri (ad, kodu,
  // aktif_mi, unet_guzergah_kodu, tahmini_sure_saat, kalkis/varis_uetds_kodu)
  const updateHat = useCallback(
    async (hatId, degisiklikler) => {
      const yanit = await apiFetch(`/hatlar/${hatId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(degisiklikler),
      });
      if (!yanit.ok) {
        throw new Error("Hat güncellenemedi (sunucu hatası).");
      }
      const guncelHat = await yanit.json();
      await temelVerileriYukle();
      return guncelHat;
    },
    [temelVerileriYukle]
  );

  // 4 Ekim 2026 (Ege, "hat kodu otomatik cekilsin" istegi - derin arastirma
  // sonucu, bkz. notlar/): Yeni Hat modalinda nereden/nereye secildigi anda
  // en-iyi-tahmin (best-effort) U-ETDS hat/yer kodu arar. KASITLI OLARAK
  // HICBIR ZAMAN throw ETMEZ (createHat/updateHat'in aksine) - bagi yok,
  // bulunamadi (bulundu=false) ya da herhangi bir hata durumunda sessizce
  // null doner, HatYonetimi.jsx de bunu "otomatik doldurulamadi, Ege elle
  // girecek" olarak ele alir, Hat olusturmayi hicbir sekilde engellemez
  // (bkz. backend/app/routers/uetds.py::hat_kodu_tahmini_getir docstring'i).
  const uetdsHatKoduTahminiGetir = useCallback(async (nereden, nereye) => {
    try {
      const yanit = await apiFetch(
        `/uetds/hat-kodu-tahmini?nereden=${encodeURIComponent(nereden)}&nereye=${encodeURIComponent(nereye)}`
      );
      if (!yanit.ok) return null;
      const veri = await yanit.json();
      return veri.bulundu ? veri : null;
    } catch {
      return null;
    }
  }, []);

  // BILINCLI TASARIM: backend bunu SOFT DELETE olarak uyguluyor (aktif_mi =
  // false) - bkz. app/routers/hatlar.py::hat_sil docstring'i. Bu sayede
  // gecmis seferler/biletler/U-ETDS kayitlariyla iliskisi bozulmuyor.
  const deleteHat = useCallback(
    async (hatId) => {
      const yanit = await apiFetch(`/hatlar/${hatId}`, { method: "DELETE" });
      if (!yanit.ok) {
        throw new Error("Hat silinemedi (sunucu hatası).");
      }
      await temelVerileriYukle();
    },
    [temelVerileriYukle]
  );

  // `durakVerisi`: { ad, mesafe_km, sure_dk, varis_mesafe_km, varis_sure_dk }
  // - yeni durak hattin o anki SON duragindan (Varis) hemen ONCE eklenir,
  // bkz. app/routers/hatlar.py::durak_ekle docstring'i.
  const addDurakToHat = useCallback(
    async (hatId, durakVerisi) => {
      const yanit = await apiFetch(`/hatlar/${hatId}/duraklar`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(durakVerisi),
      });
      if (!yanit.ok) {
        throw new Error("Durak eklenemedi (sunucu hatası).");
      }
      const guncelHat = await yanit.json();
      await temelVerileriYukle();
      return guncelHat;
    },
    [temelVerileriYukle]
  );

  // --- Seferler toplu islemleri - Seferler.jsx "Toplu İşlemler" barı icin ---

  // Backend'de gercek bir "toplu iptal" ucu yok - her sefer icin ayni
  // /seferler/{id}/iptal ucu sirayla cagiriliyor (Seferler.jsx'teki
  // topluIptalEt()'ten tasindi, davranis AYNI kaldi). `durum` su an sadece
  // "İptal" degerini destekliyor - ileride baska toplu durum degisiklikleri
  // eklenirse buraya genisletilir.
  const updateSeferStatus = useCallback(
    async (seferIdleri, durum = "İptal") => {
      let basarili = 0;
      let basarisiz = 0;
      for (const seferId of seferIdleri) {
        if (durum !== "İptal") continue;
        const yanit = await apiFetch(`/seferler/${seferId}/iptal`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ iptal_aciklamasi: "Toplu işlemle iptal edildi." }),
        });
        if (yanit.ok) basarili += 1;
        else basarisiz += 1;
      }
      await temelVerileriYukle();
      // 25 Eylul 2026 (Ege, "Acil Durum Bildirimi (Kriz Zekasi)" istegi):
      // Seferler.jsx::seferiIptalEt() (tekil iptal) ile AYNI event - toplu
      // iptalde de bildirim zili aninda tazelensin.
      if (basarili > 0) {
        window.dispatchEvent(new CustomEvent("kritik-aksiyon-yenile"));
      }
      return { basarili, basarisiz };
    },
    [temelVerileriYukle]
  );

  // BILINCLI TASARIM (Seferler.jsx'teki eski topluSilmeyiDeneme()'den
  // tasindi, davranis AYNI kaldi): backend'de DELETE /seferler/{id} ucu YOK
  // - bir seferi kalici silmek Bilet/Rezervasyon/U-ETDS bildirim kayitlariyla
  // iliskisi nedeniyle riskli bir veri-butunlugu karari, bu yuzden gercek bir
  // silme YAPMIYOR, sadece bunu acikca belirten bir sonuc donuyor. Cagiran
  // taraf (Seferler.jsx) bunu kullaniciya bilgi mesaji olarak gosteriyor.
  const deleteSefer = useCallback(async (_seferIdleri) => {
    return {
      silindi: false,
      mesaj:
        'Seferleri kalıcı olarak silme özelliği backend\'de yok - satılmış bilet/rezervasyon/U-ETDS kayıtlarıyla ilişkisi olan bir seferi silmek riskli olabilir. Bunun yerine "Toplu İptal Et" kullanılabilir.',
    };
  }, []);

  // --- Iade/Degisim (iptal takibi) - IadeDegisim.jsx ve Layout.jsx'teki
  // kirmizi rozet AYNI `iptalBekleyenBiletler` state'ini kullanir ---

  // `sonuc`: "iade_edildi" | "sefer_degistirildi". "İade Edildi" akisinda:
  // ONEMLI - para hareketi (Kasa gider kaydi) bilet IPTAL EDILDIGI ANDA
  // zaten otomatik islenmisti (bkz. routers/bilet.py::_bileti_iptal_et ->
  // kasa_entegrasyon.bilet_iptalini_kasaya_isle). Bu PATCH cagrisi o parayi
  // TEKRAR islemez, sadece "yolcuyla iletisime gecildi/kapatildi" takip
  // durumunu isaretler - IadeDegisim.jsx bunu kullaniciya acikca belirtir.
  const iptalTakibiSonuclandir = useCallback(
    async (biletId, sonuc, aciklama) => {
      const yanit = await apiFetch(`/biletler/${biletId}/iptal-takip`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sonuc, aciklama: aciklama ?? null }),
      });
      if (!yanit.ok) {
        throw new Error("İptal takibi güncellenemedi (sunucu hatası).");
      }
      const guncelBilet = await yanit.json();
      await temelVerileriYukle();
      return guncelBilet;
    },
    [temelVerileriYukle]
  );

  // "Sefer Değiştirildi" akisi - yolcunun biletini GERCEKTEN yeni bir
  // sefere aktarir (yeni Bilet olusturur, eskisini "sefer_degistirildi"
  // isaretler) - bkz. routers/bilet.py::bileti_sefere_aktar. Bu, daha
  // onceki "otomatik transfer yok, sadece not" kararinin BILINCLI olarak
  // TERSINE CEVRILMESI.
  //
  // 25 Eylul 2026, 2. tur (Ege, "Yeni Sefer Seç Modalı Evrimi" istegi):
  // `yeniKoltukNo` EKLENDI - IadeDegisim.jsx artik gorevliye Koltuk
  // Haritasi acip ELLE bos bir koltuk sectiriyor, o secim burada backend'e
  // iletiliyor. Opsiyonel birakildi (eski davranista backend otomatik
  // secim yapiyordu, gelecekte baska bir cagiran bos gecebilir).
  const biletSeferiDegistir = useCallback(
    async (biletId, yeniSeferId, yeniKoltukNo) => {
      const yanit = await apiFetch(`/biletler/${biletId}/sefer-degistir`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          yeni_sefer_id: yeniSeferId,
          yeni_koltuk_no: yeniKoltukNo ?? null,
        }),
      });
      if (!yanit.ok) {
        const hataGovdesi = await yanit.json().catch(() => null);
        throw new Error(hataGovdesi?.detail || "Bilet yeni sefere aktarılamadı (sunucu hatası).");
      }
      const yeniBilet = await yanit.json();
      await temelVerileriYukle();
      return yeniBilet;
    },
    [temelVerileriYukle]
  );

  // --- Otobüsler (Filo) CRUD - 27 Eylul 2026 (Filo Mimari Entegrasyonu,
  // madde 1+3): artik GERCEK /araclar ucuna bagli - createHat/updateHat ile
  // AYNI async/apiFetch + temelVerileriYukle() deseni. Isim (`addOtobus`/
  // `updateOtobus`) Ege'nin istegiyle uyumlu tutuldu, `araclar` state'inin
  // KENDISINI dondurur - ayri bir `otobusler` state'i YOK (bkz. dosya basindaki
  // not). ---

  // `veri`: AracOlustur alanlarindan herhangi biri (plaka/koltuk_sayisi
  // zorunlu; durum/model/mulkiyet/km/son_bakim_tarihi/donanimlar/kaptan_id/
  // ikinci_sofor_id/host_muavin_id/*_seferde_kullan opsiyonel).
  const addOtobus = useCallback(
    async (veri) => {
      const yanit = await apiFetch("/araclar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(veri),
      });
      if (!yanit.ok) {
        throw new Error("Otobüs eklenemedi (sunucu hatası).");
      }
      const yeniArac = await yanit.json();
      await temelVerileriYukle();
      return yeniArac;
    },
    [temelVerileriYukle]
  );

  // `degisiklikler`: AracGuncelle alanlarindan herhangi biri - router artik
  // `exclude_unset=True` ile birlestiriyor (bkz. arac_guncelle), yani
  // kaptan_id/ikinci_sofor_id/host_muavin_id GERCEKTEN `null` gonderilerek
  // atama kaldirilabilir (Mürettebat Atamaları'ndaki "Seçilmedi").
  const updateOtobus = useCallback(
    async (aracId, degisiklikler) => {
      const yanit = await apiFetch(`/araclar/${aracId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(degisiklikler),
      });
      if (!yanit.ok) {
        throw new Error("Otobüs güncellenemedi (sunucu hatası).");
      }
      const guncelArac = await yanit.json();
      await temelVerileriYukle();
      return guncelArac;
    },
    [temelVerileriYukle]
  );

  // --- Personeller CRUD - 27 Eylul 2026 (Filo Mimari Entegrasyonu, madde 2):
  // Personeller sekmesi Otobüsler'in aksine ZATEN gercek `personel` state'ini
  // kullaniyordu (bkz. Filo.jsx eski notu), sadece ekleme/duzenleme ucu
  // yoktu. YENI bir mock `personeller` state'i DEGIL - AYNI gercek
  // `personel`e yazan iki fonksiyon. ---

  // `veri`: PersonelOlustur alanlari (ad_soyad/telefon/gorev/tc_kimlik_no/
  // cinsiyet zorunlu, uyruk_ulke varsayilan "TC", belge_gecerlilik_tarihi
  // opsiyonel).
  const addPersonel = useCallback(
    async (veri) => {
      const yanit = await apiFetch("/personel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(veri),
      });
      if (!yanit.ok) {
        const hataGovdesi = await yanit.json().catch(() => null);
        throw new Error(hataGovdesi?.detail || "Personel eklenemedi (sunucu hatası).");
      }
      const yeniPersonel = await yanit.json();
      await temelVerileriYukle();
      return yeniPersonel;
    },
    [temelVerileriYukle]
  );

  // `degisiklikler`: PersonelGuncelle alanlarindan herhangi biri - bu turda
  // UI'da kullanilmiyor (sadece "Ekle" istendi) ama Ege'nin istegiyle
  // isim/imza hazir tutuldu.
  const updatePersonel = useCallback(
    async (personelId, degisiklikler) => {
      const yanit = await apiFetch(`/personel/${personelId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(degisiklikler),
      });
      if (!yanit.ok) {
        throw new Error("Personel güncellenemedi (sunucu hatası).");
      }
      const guncelPersonel = await yanit.json();
      await temelVerileriYukle();
      return guncelPersonel;
    },
    [temelVerileriYukle]
  );

  // --- Kasa Kategorileri CRUD - 28 Eylul 2026 (Kasa (Finans) modulu),
  // createHat/addOtobus ile AYNI desen: gercek /kasa/kategoriler ucuna
  // bagli, basarili olunca kasaKategorileriniYukle() ile listeyi tazeler. ---

  // `veri`: { ad, tur } - tur "gelir" | "gider"
  const addKasaKategori = useCallback(
    async (veri) => {
      const yanit = await apiFetch("/kasa/kategoriler", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(veri),
      });
      if (!yanit.ok) {
        const hataGovdesi = await yanit.json().catch(() => null);
        throw new Error(hataGovdesi?.detail || "Kategori eklenemedi (sunucu hatası).");
      }
      const yeniKategori = await yanit.json();
      await kasaKategorileriniYukle();
      return yeniKategori;
    },
    [kasaKategorileriniYukle]
  );

  // `degisiklikler`: { ad?, aktif_mi? }
  const updateKasaKategori = useCallback(
    async (kategoriId, degisiklikler) => {
      const yanit = await apiFetch(`/kasa/kategoriler/${kategoriId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(degisiklikler),
      });
      if (!yanit.ok) {
        const hataGovdesi = await yanit.json().catch(() => null);
        throw new Error(hataGovdesi?.detail || "Kategori güncellenemedi (sunucu hatası).");
      }
      const guncelKategori = await yanit.json();
      await kasaKategorileriniYukle();
      return guncelKategori;
    },
    [kasaKategorileriniYukle]
  );

  // 28 Eylul 2026 (Ege, "Enterprise son dokunuşlar" istegi, madde 3 - Kasa
  // Kategorileri sayfasina Sil butonu): backend GERCEK bir hard-delete ama
  // kategori bir KasaHareket'te KULLANILMISSA 409 ile REDDEDIYOR (bkz.
  // routers/kasa.py::kategori_sil) - o durumda hataGovdesi.detail zaten
  // "bunun yerine pasife alin" mesajini tasiyor, caller (KasaKategorileri.jsx)
  // bunu oldugu gibi gosteriyor.
  const deleteKasaKategori = useCallback(
    async (kategoriId) => {
      const yanit = await apiFetch(`/kasa/kategoriler/${kategoriId}`, { method: "DELETE" });
      if (!yanit.ok) {
        const hataGovdesi = await yanit.json().catch(() => null);
        throw new Error(hataGovdesi?.detail || "Kategori silinemedi (sunucu hatası).");
      }
      await kasaKategorileriniYukle();
    },
    [kasaKategorileriniYukle]
  );

  // --- Sidebar Dinamik Bildirim Rozetleri (Ege, "Contextual Badging"
  // istegi) - ikisi de her render'da `iptalBekleyenBiletler`/`araclar`
  // degistikce ANINDA yeniden hesaplanir, ayri bir fetch/state GEREKMEZ. ---

  const bekleyenIadeSayisi = iptalBekleyenBiletler.length;

  // "gelecek_bakim_tarihi 7 günden az kalmış veya geçmiş araçlar" - Ege'nin
  // tarifi birebir: bugunden 7 gun sonrasina (dahil) kadar olan VE gecmis
  // tarihler sayiliyor. Bakim tarihi hic girilmemis (null) araclar
  // sayilmiyor - "bakim zamani geldi" uyarisi, "bakim tarihi eksik" uyarisi
  // degil. 27 Eylul 2026: eskiden BURADA (sayim, gercek `araclar` uzerinden)
  // VE ayrica mock `otobusler` uzerinde AYNI kuralin bir kopyasi
  // (`otobuslerBakimBekleyenler`) vardi, ikisi de Layout.jsx'e farkli
  // rotalardan besleniyordu - artik TEK liste/sayim, Layout.jsx'teki hem
  // sidebar "Otobüsler" rozeti hem bildirim ziliyle paylasiliyor.
  const bakimBekleyenAraclar = araclar.filter((arac) => tarihiYaklasiyorMu(arac.gelecek_bakim_tarihi));
  const bakimBekleyenAracSayisi = bakimBekleyenAraclar.length;

  const deger = {
    hatlar,
    setHatlar,
    araclar,
    setAraclar,
    seferler,
    setSeferler,
    personel,
    addOtobus,
    updateOtobus,
    addPersonel,
    updatePersonel,
    iptalBekleyenBiletler,
    temelVeriYukleniyor,
    temelVerileriYukle,
    createHat,
    updateHat,
    uetdsHatKoduTahminiGetir,
    deleteHat,
    addDurakToHat,
    updateSeferStatus,
    deleteSefer,
    duzenliSeferSablonlari,
    addDuzenliSeferSablonu,
    updateDuzenliSeferSablonu,
    iptalTakibiSonuclandir,
    biletSeferiDegistir,
    bekleyenIadeSayisi,
    bakimBekleyenAracSayisi,
    bakimBekleyenAraclar,
    kasaKategorileri,
    kasaKategorileriYukleniyor,
    addKasaKategori,
    updateKasaKategori,
    deleteKasaKategori,
    karaListe,
    karaListeYukleniyor,
    karaListeyiYukle,
    karaListeyeEkle,
    tcKaraListedeMi,
    aboneler,
    abonelerYukleniyor,
    abonelerAnaliziniYukle,
    smsTalebiGonder,
    riskliMusteriSayisi,
    biletler,
    kasaIslemleri,
    kargolar,
    raporVerileriYukleniyor,
    raporVerileriniYukle,
    uetdsBildirimleri,
  };

  return <VeriContext.Provider value={deger}>{children}</VeriContext.Provider>;
}

export function useVeri() {
  return useContext(VeriContext);
}
