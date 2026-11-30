import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link, useSearchParams } from "react-router-dom";
import {
  AlertTriangle,
  ArrowRight,
  Bus,
  Calendar,
  CalendarCheck,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  History,
  Inbox,
  Package,
  Plus,
  Satellite,
  Ticket,
  User,
  Wallet,
  XCircle,
} from "lucide-react";
import { apiFetch, koltukSoketiAc } from "../api.js";
import { useAuth } from "../auth/AuthContext.jsx";
import { useVeri } from "../context/VeriContext.jsx";
import KoltukHaritasi from "../components/KoltukHaritasi.jsx";
import Modal from "../components/Modal.jsx";
import TarihSaatGirisi from "../components/TarihSaatGirisi.jsx";
import HataSiniri from "../components/HataSiniri.jsx";
import { hataMesajiCikar } from "../utils.js";

// 17 Eylul 2026: Tasarim/sadelestirme turunun SON adimi - bir "restyle"
// DEGIL, yapisal bir birlesim. Ege'nin incelettigi Oasis demosundaki tek
// ekranli "sefer operasyon merkezi" fikrinden esinlenildi: eskiden ayri
// sayfalar olan Gise (bilet satisi) ve Rezervasyon (sureli koltuk tutma)
// AYNI koltuk haritasi + AYNI sefer secimi uzerinde calistiklari icin
// gercekten mukerrerdi - burada TEK sayfada, sekmeli olarak birlestirildi.
// Kargo ve U-ETDS Bildirim Gecmisi de bu sefere ozel, filtrelenmis birer
// sekme olarak eklendi - ama o iki ozelligin KENDI genel/global sayfalari
// (Kargo.jsx ayri menu ogesi, Ayarlar.jsx'teki U-ETDS gecmisi) BILEREK
// KORUNDU, cunku "tum seferler arasi kargo/bildirim takibi" farkli, hala
// gecerli bir ihtiyac - Ege'nin "hicbir ozellik kesilmesin" talimatina
// uygun olarak hicbir eski yetenek kaybolmadi, sadece gunluk kullanilan
// tek-sefer is akisi tek yerde toplandi.
//
// 17 Eylul 2026 (ikinci tur - Ege, kardesine yarin demo yapacak): Oasis'in
// "Anasayfa" ekran goruntusuyle karsilastirip 3 somut istek geldi -
// (1) sayfa duzeni Oasis'teki gibi UC KOLONLU olsun (sol: sefer listesi +
// "Sefer Ekle", orta: sefer detayi + Plaka/Kaptan atama + koltuk haritasi,
// sag: sekmeli detay listeleri), (2) seferler onceden degil GUN ICINDE elle
// eklendigi icin bir "+ Sefer Ekle" akisi sart, (3) Plaka Ata/Kaptan Ata
// (Operasyon.jsx'te zaten var olan /seferler/{id}/atama ucu) burada da
// gorunsun. Koltuk Haritasi artik bir SEKME degil, orta kolonda HER ZAMAN
// gorunen bir blok - Oasis'in kendi duzenindeki gibi. Atama ve Sefer Ekle,
// backend'deki rol_gerekli("sahip","operasyon") sinirini birebir yansitarak
// sadece o rollere gosteriliyor (gise bu ekrani bilet satmak icin kullanir,
// sefer/atama yonetmez). Dordunculu bir istek olan "farkli otobus
// modellerine gore koltuk duzeni" backend'de zaten TAM destekleniyordu
// (Arac.koltuk_duzeni serbest "N+M" metni, koltuk_haritasi_uret() herhangi
// bir duzeni otomatik uretiyor) - sadece bunu OLUSTURURKEN kullanacak bir
// "Arac Ekle" formu hic yoktu; o ayri olarak Operasyon.jsx'in Filo
// sekmesine eklendi (bkz. o dosyanin kendi degisiklik notu) - gunluk bilet
// satisi ekranini araç/filo yonetimiyle kalabalıklastırmamak icin.
//
// Bilinçli kapsam kararı (zaman kısıtı - yarınki demo): Oasis'teki koyu tema
// ve ayrı "İptal"/"Geçmiş"/"e-Bilet" sekmeleri BURADA çoğaltılmadı - uygulamanın
// geri kalanıyla tutarlı açık tema korundu, iptal/gelmedi işlemleri zaten
// Biletler sekmesindeki bilet detayından yapılabiliyor.
//
// 21 Eylul 2026 (Ege, Ana Sayfa'ya gomulduku ilk hali test edildikten sonra -
// "hic begenmedim, birebir ekle demedim, yapilabilen islemlerin tamami
// eklensin ama kucuk kucuk, cunku ana sayfa, ayrica senin yaptigin acilir
// pencere gibiydi Oasis'inki alt alta gozukuyo"): iki ayri duzeltme geldi.
// (1) Sol sefer listesine Oasis'teki gibi GUN DEGISTIRME (< > ile onceki/
// sonraki gun) + o gunun seferlerini "N GECMIS SEFER" / "YAKLASAN" olarak
// iki ayri baslik altinda gruplama eklendi (asagida gununBaslangici/gunEkle/
// gunEtiketiUzun + seciliGun state'i, seferSatiriOlustur helper'i). Bu genel
// bir iyilestirme - standalone /gise sayfasinda da ayni sekilde calisiyor.
// (2) Yeni `kompakt` prop'u: Dashboard'a gomulurken (kompakt=true) ustteki
// buyuk "Sefer Operasyon Merkezi" basligi+aciklama paragrafi HIC render
// edilmiyor (bu, ayri bir sayfaymis/acilir pencereymis gibi gorunmesinin ana
// nedeniydi) - "+ Sefer Ekle" butonu bunun yerine sefer listesinin kendi
// basligina kucuk bir buton olarak tasindi. Kok bileşen (dis <div>) da
// kompakt oldugunda "operasyon-merkezi-kompakt" sinifini aliyor, index.css'te
// bu sinif altinda daha siki padding/font-size tanimli - amac, gerçekten
// "kucuk kucuk" hissetmesi, /gise'deki tam boyutlu deneyimin degismemesi
// (standalone sayfa <SeferOperasyonMerkezi /> prop'suz kullanildigi icin
// kompakt=false varsayilanla eskisi gibi kaliyor).

function gununBaslangici(tarih) {
  const d = new Date(tarih);
  d.setHours(0, 0, 0, 0);
  return d;
}

function gunEkle(tarih, adet) {
  const d = new Date(tarih);
  d.setDate(d.getDate() + adet);
  return d;
}

function gunEtiketiUzun(tarih) {
  return tarih.toLocaleDateString("tr-TR", {
    day: "2-digit",
    month: "long",
    year: "numeric",
    weekday: "long",
  });
}

// 23 Eylul 2026 (Ege: "ana sayfaya ilk geldiğimde en yakındaki [gelecek]
// sefer gözüksün, ama geçmiş bir sefer için hesap kes yapılmadıysa geçmiş
// sefer ekranda kalmaya devam etsin, hesap kesilir kesilmez bir sonraki
// sefere geçsin"): otomatik sefer secimi eskiden SADECE o an secili gunun
// icinde, kalkisi henuz gelmemis EN YAKIN seferi ariyordu (gecmisleri hic
// dikkate almiyordu, baska gunlere hic bakmiyordu). Bu artik iki asamali:
// (1) BUGUNE AIT seferler arasinda, hesabi HENUZ kesilmemis gecmis
// seferlerden EN ESKISI - boylece gun icinde "biriken" hesaplar sirayla
// kapatilir, en yeni gecmis sefer degil. (2) hicbiri yoksa, TUM seferler
// arasinda kalkisi simdiden sonraki EN YAKIN sefer (bugun yoksa ileri bir
// gunde de olabilir). Iptal edilmis seferler HER IKI adimda da elenir -
// staff'in calisacagi bir sefer degil. `simdi`'yi disaridan almasi
// (parametre) test edilebilirligi kolaylastiriyor, ama asil sebep her
// cagrida AYNI "an" uzerinden hem gecmis hem gelecek kontrolunun tutarli
// yapilmasi.
//
// 23 Eylul 2026, 2. tur (Ege: "sayfa ilk açıldığında güncel tarihe değil
// direkt siteyi yapmaya başladığımız gün olan 9 eylüle gidiyor onu güncel
// tarihe göre ayarla"): (1)'deki "gecmisBekleyenler" araması ONCEDEN gun
// sinirlamasi OLMADAN TUM tarihcedeki (haftalar/aylar oncesi dahil) hesabi
// kesilmemis seferleri tariyordu - test verisindeki cok eski (projenin
// baslangicindaki, 9-10 Eylul) hesabi hic kesilmemis seferler bu yuzden
// SONSUZA KADAR "en eski bekleyen" olarak kazaniyor, sayfayi her acilista
// gunler/haftalar oncesine sabitliyordu. Artik bu arama SADECE BUGUNE AIT
// (simdi ile ayni takvim gunu) gecmis seferlerle sinirli - baska bir
// deyisle "gecmis sefer ekranda kalsin" kurali sadece "bugun daha once
// kalkmis ama hesabi kesilmemis bir sefer" icin gecerli, haftalar/aylar
// onceki unutulmus test seferleri artik sayfayi gecmise surüklemiyor.
// Boylece seciliGun varsayilan olarak HER ZAMAN bugun kaliyor (bugunun
// kendi gecmis-bekleyen seferi varsa yine bugun icinde kaliyor zaten).
function enUygunOtomatikSeferiBul(seferListesi, simdi) {
  const aktifSeferler = seferListesi.filter((s) => s.durum !== "iptal");
  const bugununBaslangici = gununBaslangici(simdi).getTime();

  const gecmisBekleyenler = aktifSeferler
    .filter(
      (s) =>
        !s.hesap_kesildi_mi &&
        new Date(s.kalkis_zamani) < simdi &&
        gununBaslangici(s.kalkis_zamani).getTime() === bugununBaslangici
    )
    .sort((a, b) => new Date(a.kalkis_zamani) - new Date(b.kalkis_zamani));
  if (gecmisBekleyenler.length > 0) return gecmisBekleyenler[0];

  const yaklasanlar = aktifSeferler
    .filter((s) => new Date(s.kalkis_zamani) >= simdi)
    .sort((a, b) => new Date(a.kalkis_zamani) - new Date(b.kalkis_zamani));
  return yaklasanlar[0] || null;
}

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

function paraFormatla(deger) {
  return Number(deger).toLocaleString("tr-TR", { minimumFractionDigits: 2 }) + " TL";
}

// 21 Eylul 2026 gece (Ege, erisilebilirlik revizyonu: "'Bu sefer icin henuz
// bilet kesilmedi' yazisi cok cilizu duruyor, sisteme uygun minimal bir
// ikon/illustrasyon ekle, yaziyi ortala ve biraz buyut"): sag paneldeki 4
// bos-durum mesaji (Biletler/Rezervasyonlar/Kargo/UETDS sekmeleri) artik
// bu ortak bilesen uzerinden - duz .bilgi-notu yerine ortalanmis ikon +
// daha buyuk yazi.
// 22 Eylul 2026, 3. ince ayar turu (Ege, "profesyonel bir Empty State
// gorunumune kavustur"): eski .bos-durum custom CSS'ten Tailwind'e gecti -
// kesik cizgili (dashed) cerceve + soluk ikon, tek yerde kullanildigi icin
// (bkz. asagidaki not) .bos-durum/.bos-durum svg/.bos-durum p index.css'ten
// kaldirildi.
function BosDurum({ mesaj }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed border-slate-200 bg-slate-50 p-12 text-center">
      <Inbox size={32} strokeWidth={1.5} className="text-slate-300" />
      <p className="max-w-[260px] font-medium text-slate-500">{mesaj}</p>
    </div>
  );
}

const TUR_ETIKETLERI = {
  sefer: "Sefer eklendi",
  personel: "Personel eklendi",
  bilet: "Bilet eklendi",
  bilet_iptal: "Bilet iptali",
  plaka_degisikligi: "Plaka değişikliği",
  personel_iptal: "Personel iptali",
  sefer_iptal: "Sefer iptali",
  yolcu_gelmedi: "Yolcu gelmedi",
};

const REZ_DURUM_ETIKETLERI = {
  acik: "Açık",
  iptal_edildi: "İptal Edildi",
  suresi_doldu: "Süresi Doldu",
  satisa_donustu: "Satışa Dönüştü",
};

const REZ_DURUM_SINIFLARI = {
  acik: "durum-etiketi durum-rezerve-acik",
  iptal_edildi: "durum-etiketi durum-reddedildi",
  suresi_doldu: "durum-etiketi durum-suresi-doldu",
  satisa_donustu: "durum-etiketi durum-onaylandi",
};

function RezervasyonDurumEtiketi({ durum }) {
  return (
    <span className={REZ_DURUM_SINIFLARI[durum] || "durum-etiketi durum-bekliyor"}>
      {REZ_DURUM_ETIKETLERI[durum] || durum}
    </span>
  );
}

function BiletDurumRozeti({ bilet }) {
  return (
    <>
      <span className={`durum-etiketi ${bilet.durum === "aktif" ? "durum-onaylandi" : "durum-reddedildi"}`}>
        {bilet.durum === "aktif" ? "Aktif" : "İptal"}
      </span>{" "}
      {bilet.yolcu_gelmedi_mi && <span className="uyari-etiketi">Gelmedi</span>}
    </>
  );
}

// 23 Eylul 2026 (Ege: "tasarım mükemmel bir seviyeye ulaştı... sağ taraftaki
// yolcu tablosunun (Biletler listesinin) iç tasarımı" - Durum sütununu
// modern bir "status badge"e, Detay butonlarını "ghost button" stiline
// çevirme isteği, Ege'nin verdiği KESİN Tailwind class'larıyla). Ege
// AÇIKÇA "sadece sağ paneldeki bilet listesi tablosunu" dedi - bu yuzden
// yukarıdaki paylaşılan `BiletDurumRozeti` (bilet detay panelinde de
// kullanılıyor, satır 2569) DEĞİŞTİRİLMEDİ, bunun yerine SADECE tablo
// satırları için ayrı, Tailwind tabanlı bu bileşen eklendi. "İptal" için
// Ege örnek vermedi ama aynı desende kırmızı bir varyant eklendi (tutarlılık
// için) - "Gelmedi" etiketi de aynı badge diline (amber) çevrildi.
function BiletDurumRozetiTablo({ bilet }) {
  const aktifMi = bilet.durum === "aktif";
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span
        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium ${
          aktifMi ? "border-green-200 bg-green-50 text-green-700" : "border-red-200 bg-red-50 text-red-700"
        }`}
      >
        <span className={`h-1.5 w-1.5 rounded-full ${aktifMi ? "bg-green-500" : "bg-red-500"}`}></span>
        {aktifMi ? "Aktif" : "İptal"}
      </span>
      {bilet.yolcu_gelmedi_mi && (
        <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-700">
          Gelmedi
        </span>
      )}
    </div>
  );
}

// 23 Eylul 2026 (Ege, "ileri düzey operasyon paneli" görsel revizyonu -
// "sağ üstteki sekme isimlerinin yanına da minik temsilci ikonlar
// yerleştir" istegi): her sekmenin kendi Ikon'u - asagida sekme
// butonlarinda etiketin hemen solunda kucuk/soluk (text-slate-400,
// aktifken text-indigo-500) render ediliyor.
// 24 Eylul 2026 (Ege: "sistemi operasyonel olarak daha kapsamlı hale
// getirmek için sağ panele 2 yeni sekme eklemeliyiz" - "İptaller" ve
// "Geçmiş Seferler"): İptaller mevcut `iptalBiletlerListesi`'ni (zaten
// Hesap Kes modalinde kullaniliyordu, yeni bir backend/filtre gerekmedi)
// tablo halinde gosteriyor; Geçmiş Seferler mevcut `gecmisSeferler`'i
// (sol panelde zaten hesaplaniyordu) daha genis sag panelde ayni kart
// bileseniyle (seferSatiriOlustur) listeliyor - iki sekme de YENI backend
// ucu gerektirmedi, sadece zaten yuklu olan veriyi baska bir yerde
// gosteriyor.
const SEKMELER = [
  { anahtar: "biletler", etiket: "Biletler", Ikon: Ticket },
  { anahtar: "rezervasyonlar", etiket: "Rezervasyonlar", Ikon: CalendarCheck },
  { anahtar: "kargo", etiket: "Kargo", Ikon: Package },
  { anahtar: "iptaller", etiket: "İptaller", Ikon: XCircle },
  { anahtar: "gecmis-seferler", etiket: "Geçmiş Seferler", Ikon: History },
  { anahtar: "uetds", etiket: "U-ETDS", sahipOzel: true, Ikon: Satellite },
];

// 30 Eylul 2026 (Ege: "Bilet Kes/Rezervasyon Olustur ekranlari dandik/eski
// duruyor, modern gorunum istiyorum"): bu 3 form (Bilet Kes, Rezervasyon
// Olustur, Satisa Donustur) hep `.modal-govde`'nin eski/on-Tailwind CSS
// kurallarina (index.css - border:1px #ccc, radius:4px, navy #1f4e78
// buton) guveniyordu. Sadece Tailwind class eklemek YETMEZ: `.modal-govde
// input` gibi bilesik selector'lerin ozgullugu (0,1,1), tek-class Tailwind
// utility'lerinden (0,1,0) HER ZAMAN daha yuksek, kaynak sirasindan
// bagimsiz kazanir (bkz. proje CSS ozgulluk standing notu) - Fiyat
// alaninin daha once eklenen Tailwind class'lari da bu yuzden sessizce
// etkisizdi. Cozum: `!` (important) onekli Tailwind class'lari - diger
// TUM modallere (Kasa/Kargo/Duyuru vb., hala eski CSS'e guvenen her yer)
// HICBIR sekilde dokunulmuyor, sadece bu 3 formun kendi alanlari.
const modernEtiketSinifi = "!text-sm !font-medium";
const modernGirdiSinifi =
  "!mt-1 !w-full !rounded-md !border !border-slate-200 !bg-white !px-3 !py-2 !text-sm !text-slate-900 !shadow-sm transition-shadow placeholder:!text-slate-400 focus:!border-indigo-500 focus:!outline-none focus:!ring-2 focus:!ring-indigo-500/50";
const modernGirdiSinifiFiyat =
  "!mt-1 !w-full !rounded-md !border !border-slate-200 !bg-white !py-2 !pl-3 !pr-9 !text-sm !text-slate-900 !shadow-sm transition-shadow focus:!border-indigo-500 focus:!outline-none focus:!ring-2 focus:!ring-indigo-500/50";
const modernSubmitSinifi =
  "!mt-1 self-start !rounded-md !border-0 !bg-indigo-600 !px-4 !py-2 !text-sm !font-semibold !text-white !shadow-sm transition-colors hover:!bg-indigo-700 disabled:cursor-not-allowed disabled:!opacity-50";

// 4 Ekim 2026 (Ege, "isim soyisim kismina kesinlikle sayi girilmemeli,
// telefon ve tc kismina da harf girilmemeli, yabanciya bilet kesiliyorsa
// diye TC Kimlik No alani pasaport no'yu da kabul etmeli" istegi): bu 3
// yardimci fonksiyon, Bilet Kes/Rezervasyon Olustur/Satisa Donustur
// formlarindaki ilgili alanlarin onChange'inde TarihSaatGirisi.jsx'teki
// maskeleme deseniyle AYNI mantikla kullaniliyor - kullanici bir karakteri
// yazarken/yapistirirken ANINDA geçersizse siliniyor, submit sonrasi bir
// hata mesajiyla degil. Turkce harfler (ç/ğ/ı/ö/ş/ü) + bosluk/tire/kesme
// isareti isim icin serbest birakildi, SADECE rakamlar siliniyor.
function sadeceHarfMetni(deger) {
  return deger.replace(/[0-9]/g, "");
}
// Telefon: rakamlar + yaygin bicimlendirme karakterleri ("+90 555 123 45
// 67", "(0555) 123 45 67" gibi yazimlar icin) - harfler tamamen disarida.
function sadeceTelefonKarakterleri(deger) {
  return deger.replace(/[^0-9+\-() ]/g, "");
}
// TC Kimlik No / Pasaport No: TC icin sadece rakam yeterli ama yabanci bir
// yolcuya bilet kesilirken pasaport numaralari genelde harf+rakam karisimi
// oluyor (ornegin Turk pasaportu "U12345678" gibi) - bu yuzden harfler de
// kabul ediliyor, sadece bosluk/noktalama gibi anlamsiz karakterler
// siliniyor. Harfler otomatik buyuk harfe cevriliyor (pasaportlarin
// kendi gosterim bicimiyle tutarli).
function sadeceTcPasaportKarakterleri(deger) {
  return deger.replace(/[^0-9A-Za-z]/g, "").toUpperCase();
}

const bosBiletFormu = {
  binis_durak_id: "",
  inis_durak_id: "",
  kanal: "gise",
  odeme_yontemi: "nakit",
  yolcu_ad_soyad: "",
  yolcu_telefon: "",
  yolcu_tc_kimlik_no: "",
  cinsiyet: "",
  // 22 Eylul 2026 (Ege: yazihanedeki pazarliklar icin fiyat sabit kalamaz) -
  // bkz. fiyatiSorgula/biletFormunuAc'teki doldurma mantigi.
  fiyat: "",
};

// 4 Ekim 2026 (Ege, "rezervasyon asamasinda TC ve cinsiyet de istenmeli,
// satisa donustururken TEKRAR sorulmamali, sadece degistirilebilir sekilde
// ekranda cikmali" istegi): yolcu_tc_kimlik_no + cinsiyet eklendi - bkz.
// asagidaki Rezervasyon Oluştur formu + backend schemas.py::
// RezervasyonOlustur.
const bosYeniRezForm = {
  yolcu_ad_soyad: "",
  yolcu_telefon: "",
  yolcu_tc_kimlik_no: "",
  cinsiyet: "",
  gecerlilik_saat: "",
};

const bosSatisFormu = {
  // 4 Ekim 2026: eskiden burada yolcu_ad_soyad/yolcu_telefon YOKTU -
  // rezervasyondan sessizce kopyalaniyordu, gise gormuyor/degistiremiyordu.
  // Artik satisaDonusturFormunuAc rezervasyonun kendi degerleriyle bu iki
  // alani da ONCEDEN DOLDURUYOR (duzenlenebilir) - bkz. o fonksiyon.
  yolcu_ad_soyad: "",
  yolcu_telefon: "",
  binis_durak_id: "",
  inis_durak_id: "",
  kanal: "gise",
  odeme_yontemi: "nakit",
  yolcu_tc_kimlik_no: "",
  cinsiyet: "",
  fiyat: "",
};

const bosKargoFormu = {
  gonderen_ad_soyad: "",
  gonderen_telefon: "",
  alici_ad_soyad: "",
  alici_telefon: "",
  icerik_aciklamasi: "",
  ucret: "",
};

// 30 Eylul 2026 (Ege: "Sefer Ekle ekranindaki Arac secimini tamamen
// kaldir, zaten koltuk haritasinin ustunde Plaka atama alani var"):
// arac_id form state'inden COMPLETELY kaldirildi - arac atamasi artik
// SADECE sefer olusturulduktan sonra orta paneldeki Plaka Ata
// alanindan yapiliyor.
const bosSeferEkleFormu = { hat_id: "", kalkis_zamani: "" };

// hataMesajiCikar 23 Eylul 2026'da ("Bilet Bul"/"Kargo Bul" arama modalleri
// istegi) ../utils.js'e tasindi - yeni modallerin de kullanmasi icin. Orijinal
// docstring/davranis (22 Eylul, Safari konsolundan bulunan "Seferi İptal Et"
// cokme kok-sebep duzeltmesi) oradaki tanimda AYNEN korunuyor.

export default function SeferOperasyonMerkezi({ kompakt = false }) {
  const { user } = useAuth();
  const sahipMi = user?.rol === "sahip";
  // Backend'deki rol_gerekli("sahip","operasyon") ile birebir ayni sinir -
  // Sefer Ekle ve Atama panelinin gorunurlugunu belirliyor (bkz. dosya basi notu).
  const seferYonetebilirMi = user?.rol === "sahip" || user?.rol === "operasyon";

  // Sol paneldeki gun degistirme (< 21 Eylul 2026 Pazartesi >) - o gunun
  // seferleri "gecmis"/"yaklasan" olarak ikiye ayrilarak listeleniyor.
  const [seciliGun, setSeciliGun] = useState(() => gununBaslangici(new Date()));

  // 25 Eylul 2026 (Ege, "Ana Sayfa (Dashboard) Global Context
  // Entegrasyonu" istegi): bu bilesen ONCEDEN kendi AYRI seferler/hatlar/
  // araclar/personel state'ini tutuyordu (kendi /seferler,/hatlar,/araclar,
  // /personel fetch'iyle, VeriContext'inkinden TAMAMEN bagimsiz) - Seferler.
  // jsx/HatYonetimi.jsx zaten Context'e gectigi icin bu, sistemde IKI AYRI
  // "seferler" kopyasi anlamina geliyordu: Ana Sayfa'dan (kompakt modda)
  // eklenen bir sefer, Context'i okuyan diger ekranlarda (orn. IadeDegisim.
  // jsx'teki "Sefer Degistir" modali, Seferler.jsx listesi) GORUNMUYORDU.
  // Artik BURADA da Context'teki PAYLASILAN state okunuyor - Seferler.jsx'in
  // AYNI deseni (bkz. o dosyadaki useVeri() cagrisi).
  const {
    seferler,
    setSeferler,
    hatlar,
    araclar,
    personel,
    temelVeriYukleniyor: yukleniyor,
    temelVerileriYukle,
    // 28 Eylul 2026 (Ege, "Musteri modulu" istegi, madde 5 - "Kesin Satis
    // Blokaji"): tcKaraListedeMi VeriContext'teki GERCEK /kara-liste
    // listesini (karaListe) kapatan bir closure - hem asagidaki biletFormu/
    // satisForm TC alanlarinin canli kontrolu, hem de gosterilenBilet
    // detayindaki "Kara Listeye Ekle" butonu icin.
    karaListeyeEkle,
    tcKaraListedeMi,
  } = useVeri();
  const [seciliSeferId, setSeciliSeferId] = useState(null);

  const [aktifSekme, setAktifSekme] = useState("biletler");
  // 23 Eylul 2026 (Ege, "ileri düzey operasyon paneli" görsel revizyonu -
  // "sağ taraftaki Biletler/Rezervasyonlar sekmelerinin hemen altına...
  // geniş ve modern bir arama çubuğu ekle" istegi): sadece Biletler/
  // Rezervasyonlar sekmelerinde gosteriliyor (asagida JSX'te), yolcu adi/
  // soyadi VEYA koltuk numarasina (Biletler'de ayrica bilet_no/PNR'a) gore
  // ISTEMCI TARAFINDA anlik filtreleme yapiyor - backend'e ayri bir arama
  // ucu eklemeye GEREK YOK, zaten sefer secilince o seferin TUM biletleri/
  // rezervasyonlari tek seferde yukleniyor (bkz. koltukBiletRezVerisiniYenile).
  const [aramaMetni, setAramaMetni] = useState("");

  const [koltuklar, setKoltuklar] = useState(null);
  const [biletler, setBiletler] = useState([]);
  const [rezervasyonlar, setRezervasyonlar] = useState([]);
  // Bu tarayicinin kilitledigi koltuklarin kilit_id'lerini tutuyoruz (koltuk_no -> kilit_id).
  const [kilitlerim, setKilitlerim] = useState({});

  const [kargolar, setKargolar] = useState([]);
  const [kargoYukleniyor, setKargoYukleniyor] = useState(false);
  const [kargoModalAcik, setKargoModalAcik] = useState(false);
  const [kargoForm, setKargoForm] = useState(bosKargoFormu);
  const [kargoMesaji, setKargoMesaji] = useState("");

  const [uetdsBildirimler, setUetdsBildirimler] = useState([]);
  const [uetdsYukleniyor, setUetdsYukleniyor] = useState(false);
  const [uetdsDurumFiltresi, setUetdsDurumFiltresi] = useState("");

  // Plaka/Kaptan (Sofor/Muavin) atama - Operasyon.jsx'teki atama akisiyla
  // BIREBIR ayni (PATCH /seferler/{id}/atama), burada da gosteriliyor cunku
  // Ege Oasis'te bunu sefer detayinin hemen yaninda gormeyi begendi.
  const [atamaAracId, setAtamaAracId] = useState("");
  const [atamaSoforId, setAtamaSoforId] = useState("");
  const [atamaMuavinId, setAtamaMuavinId] = useState("");
  const [atamaMesaji, setAtamaMesaji] = useState("");
  const [atamaHata, setAtamaHata] = useState("");

  // Hesap Kes (21 Eylul 2026, Ege Oasis'in koltuk haritasi altindaki
  // "Hesap Kes"/"Islemler" satirini istedi): bu sefere ait bilet+kargo
  // kayitlarindan ANLIK hesaplanan bir ozet.
  // 23 Eylul 2026 (Ege, akilli otomatik sefer secimi istegi): "Hesap Kes"
  // butonu artik SADECE bir ozet degil - PATCH /seferler/{id}/hesap-kesildi
  // ile KALICI olarak isaretliyor (bkz. hesapKesIsaretle) ve otomatik sefer
  // secimini bir sonraki uygun sefere ilerletiyor (bkz. asagidaki
  // enUygunOtomatikSeferiBul + useEffect).
  const [hesapKesModalAcik, setHesapKesModalAcik] = useState(false);
  // 1 Ekim 2026 (Ege): "Kesintiler" (Aciklama/Sofore Odenen) alanlari
  // Oasis'ten kopyalanmis ama hicbir zaman backend'e baglanmamisti -
  // hesapKesIsaretle() PATCH /seferler/{id}/hesap-kesildi'ye BOS govde
  // gonderiyordu, yani buraya ne yazilirsa yazilsin hicbir yere
  // kaydedilmiyordu. Ege'nin onayiyla (once anlamini netlestirmeyi
  // denedik, "simdilik kaldir gerekirse ekleriz" dedi) tamamen kaldirildi -
  // gercek bir alana (yeni DB sutunu + net kasa hesabi) baglanmasi
  // gerektigi netlesirse geri eklenecek.
  const [hesapKesHata, setHesapKesHata] = useState("");
  const [hesapKesIsleniyor, setHesapKesIsleniyor] = useState(false);

  // Islemler acilir menusu + Seferi Iptal Et - POST /seferler/{id}/iptal
  // Hafta 21'den beri hazirdi (bilet iptaliyle ayni kanitlanmis desen,
  // sefer.durum="iptal" + tum aktif biletler de iptal edilir), hic
  // frontend'e baglanmamisti.
  const [islemlerAcik, setIslemlerAcik] = useState(false);
  // 22 Eylul 2026, 3. ince ayar turu (Ege: "menuyu kapatmak icin tekrar
  // butona basmak gerekiyor, disari tiklayinca da kapansin") - sidebar
  // flyout'undaki (Layout.jsx kenarCubuguRef) AYNI desen, asagidaki
  // useEffect'te kullaniliyor.
  const islemlerRef = useRef(null);
  // 4 Ekim 2026 (Ege ekran goruntusuyle, Ana Sayfa'da sidebar acikken:
  // Islemler acilir menusunun metni "Rezervasyonlar" -> sadece "nlar",
  // "U-ETDS Bildirimleri" -> sadece "dirimleri" seklinde SOLDAN kirpilmis
  // gorunuyordu): kok neden, menu DOM'da `operasyon-orta-panel`in
  // ICINDE render ediliyordu ve o panel kompakt modda `overflow-hidden`
  // tasiyor (koltuk haritasinin kendi kart kosesini asmamasi icin
  // bilerek eklenmisti) - `position:absolute` olsa bile overflow-hidden
  // bir DOM atasi, o atanin kutusunu asan HER cocugu (kendi konumlama
  // turunden bagimsiz) kirpar. Sidebar KAPALIYKEN orta panel sutunu genis
  // oldugu icin 192px'lik (`w-48`) menu panelin icinde sigiyordu, kirpilma
  // gorunmuyordu; sidebar ACILINCA sutun daralip menunun sol tarafi
  // panelin disina tasiyor, o kisim kirpiliyordu. Cozum projede zaten
  // kanitlanmis AYNI desen (bkz. TarihSaatGirisi.jsx, "30 Eylul 2026, 3.
  // duzeltme" yorumu): menu artik `createPortal` ile DOGRUDAN
  // document.body'ye tasiniyor (`position:fixed`, tetikleyici butonun
  // `getBoundingClientRect()`'ine gore hesaplanan, ekran kenarlarina gore
  // flip/clamp'lenen koordinatlarla) - artik HANGI overflow-hidden/daralan
  // kapsayici icinde olursa olsun kirpilmiyor. Ayni dosyadaki z-index
  // dersi de buraya tasindi: portal z-50 yerine z-[110] kullaniyor
  // (projedeki en yuksek z-index olan Modal.jsx'in 100'unun UZERINDE).
  const islemlerPanelRef = useRef(null);
  const [islemlerKonum, setIslemlerKonum] = useState({ top: 0, left: 0 });
  const [seferIptalFormAcik, setSeferIptalFormAcik] = useState(false);
  const [seferIptalAciklamasi, setSeferIptalAciklamasi] = useState("");

  // Sefer Ekle - seferler onceden degil gun icinde elle eklendigi icin.
  const [seferEkleModalAcik, setSeferEkleModalAcik] = useState(false);
  const [seferEkleForm, setSeferEkleForm] = useState(bosSeferEkleFormu);
  const [seferEkleMesaji, setSeferEkleMesaji] = useState("");

  // Bos koltuga tiklaninca: "Bilet Kes" mi "Rezervasyon Olustur" mu diye soran secici.
  const [eylemSeciciKoltuk, setEylemSeciciKoltuk] = useState(null);

  // Gise akisi: kilitleme + bilet formu.
  const [formAcikKoltuk, setFormAcikKoltuk] = useState(null);
  const [biletFormu, setBiletFormu] = useState(bosBiletFormu);
  const [fiyatOnizleme, setFiyatOnizleme] = useState(null);

  // Satilmis bilet detayi (koltuk tiklanarak ya da Biletler sekmesinden acilir).
  const [gosterilenBilet, setGosterilenBilet] = useState(null);
  const [iptalFormAcik, setIptalFormAcik] = useState(false);
  const [iptalAciklamasi, setIptalAciklamasi] = useState("");
  const [gelmediFormAcik, setGelmediFormAcik] = useState(false);
  const [gelmediAciklamasi, setGelmediAciklamasi] = useState("");
  // 28 Eylul 2026 (Ege, "Musteri modulu" istegi, madde 4 - global "Kara
  // Listeye Ekle" butonu, IKINCI yerlesim: birincisi Biletler.jsx'teki
  // slide-over, bu ASIL Gise/Ana Sayfa'daki bilet detayi - Ege'nin "en cok
  // kullanilan yer" olarak belirttigi konum).
  const [karaListeFormAcik, setKaraListeFormAcik] = useState(false);
  const [karaListeNeden, setKaraListeNeden] = useState("");
  const [karaListeMesaj, setKaraListeMesaj] = useState("");
  const [karaListeGonderiliyor, setKaraListeGonderiliyor] = useState(false);

  // Rezervasyon akisi.
  const [yeniFormKoltuk, setYeniFormKoltuk] = useState(null);
  const [yeniForm, setYeniForm] = useState(bosYeniRezForm);
  const [satisFormRezervasyonId, setSatisFormRezervasyonId] = useState(null);
  const [satisForm, setSatisForm] = useState(bosSatisFormu);

  const [hata, setHata] = useState("");
  const [basariMesaji, setBasariMesaji] = useState("");
  // 22 Eylul 2026 (Ege: "iptal ettiğimizde satılmış biletlerin sahipleriyle
  // iletişime geçmemiz gereken bir durum vardı, iptal edilir edilmez direkt
  // ekrana bildirim şeklinde çıksın"): sıradan basariMesaji'nin (duz yesil
  // metin) aksine bu, dikkat cekmesi gereken bir EYLEM UYARISI - ayri bir
  // state + asagida amber renkli, kapatilana kadar ekranda kalan bir kutu
  // olarak render ediliyor (basariMesaji gibi otomatik solmuyor). Ayni veri
  // GET /dashboard/kritik-aksiyonlar'a da eklendi (bkz. backend/app/routers/
  // dashboard.py) - Bildirimler'de (bell ikonu) o bilet sonuclandirilana
  // kadar KALICI olarak da goruniyor, bu kutu sadece "az once oldu" anlik
  // uyarisi.
  const [iptalBildirimi, setIptalBildirimi] = useState(null); // { etkilenenSayisi } | null

  // 21 Eylul 2026 (Ege, Dashboard'daki yeni YaklasanSeferPaneli'nden "Sefer
  // Operasyon Merkezi'nde Ac" derin baglantisi icin): sayfa `?sefer_id=`
  // ile acilirsa, sefer listesi yuklenir yuklenmez o sefer otomatik secilsin.
  const [searchParams] = useSearchParams();

  // 25 Eylul 2026 (Ege, "Ana Sayfa (Dashboard) Global Context
  // Entegrasyonu" istegi): bu bilesenin kendi ayri /seferler+/hatlar+
  // /araclar+/personel fetch'i ve "yukleniyor asla sonsuza kadar takili
  // kalmasin" try/catch/finally mantigi KALDIRILDI - artik hepsi
  // VeriContext'ten geliyor (yukarida, useVeri() ile). Ilk yukleme,
  // App.jsx'te <VeriProvider> mount oldugunda BIR KERE, uygulama
  // seviyesinde yapiliyor (Seferler.jsx'in de kullandigi AYNI desen) -
  // bu bilesen artik SADECE mutasyon sonrasi `temelVerileriYukle()` (=
  // Context'in fonksiyonu) cagirip PAYLASILAN state'i tazeliyor, kendi
  // ayri bir kopyasini hic tutmuyor.

  useEffect(() => {
    if (yukleniyor || seciliSeferId) return;
    const paramSeferId = searchParams.get("sefer_id");
    if (paramSeferId && seferler.some((s) => s.id === Number(paramSeferId))) {
      seferSec(Number(paramSeferId));
      return;
    }
    // 22 Eylul 2026 (Ege: "sayfa ilk acildiginda sefere tiklanmamissa
    // ekranda hicbirsey olmuyor ya o oyle olmasin, ilk acildiginda da
    // onumuzdeki ilk sefer gozuksun") + 23 Eylul 2026 (Ege: "en yakında
    // hangi sefer varsa onun ekranı gözüksün, geçmiş sefer için hesap kes
    // yapılmadıysa geçmiş kalsın, hesap kesildiği anda bir sonraki gelsin"):
    // derin baglanti (?sefer_id=) yoksa `enUygunOtomatikSeferiBul` (yukarida)
    // ile TUM seferler arasindan (gun sinirlamasi olmadan) en uygun sefer
    // bulunuyor. Bulunan sefer o an EKRANDA GORUNEN gun (seciliGun) disinda
    // bir gunde olabilir (dun kalmis hesap kesilmemis bir sefer, ya da
    // bugun sefer yoksa yarinki/haftaya ilk sefer) - bu yuzden sol paneldeki
    // gun gostergesi de o seferin gunune tasiniyor, boylece secili kart
    // sol listede de GORUNUR oluyor (sadece sag panelde "hayalet" secili
    // kalmiyor).
    const hedefSefer = enUygunOtomatikSeferiBul(seferler, new Date());
    if (hedefSefer) {
      setSeciliGun(gununBaslangici(hedefSefer.kalkis_zamani));
      seferSec(hedefSefer.id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [yukleniyor, seferler]);

  // Faz 1, Hafta 11: secili sefer degisince o sefere ozel canli yayina baglan -
  // bir koltuk baska bir ekrandan kilitlenince/satilinca burada da ANINDA
  // (polling olmadan) gorunsun diye.
  useEffect(() => {
    if (!seciliSeferId) return undefined;

    const soket = koltukSoketiAc(seciliSeferId);
    soket.onmessage = (olay) => {
      const { koltuk_no, durum } = JSON.parse(olay.data);
      setKoltuklar((onceki) =>
        onceki ? onceki.map((k) => (k.koltuk_no === koltuk_no ? { ...k, durum } : k)) : onceki
      );
      if (durum === "bos") {
        setKilitlerim((onceki) => {
          if (!(koltuk_no in onceki)) return onceki;
          const kalanlar = { ...onceki };
          delete kalanlar[koltuk_no];
          return kalanlar;
        });
        setFormAcikKoltuk((onceki) => (onceki === koltuk_no ? null : onceki));
      }
    };

    return () => soket.close();
  }, [seciliSeferId]);

  useEffect(() => {
    if (aktifSekme === "kargo" && seciliSeferId) kargolariYukle();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aktifSekme, seciliSeferId]);

  useEffect(() => {
    if (aktifSekme === "uetds" && seciliSeferId && sahipMi) uetdsYukle(uetdsDurumFiltresi);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aktifSekme, seciliSeferId, uetdsDurumFiltresi]);

  // 23 Eylul 2026: sekme veya sefer degisince eski arama metni yeni listede
  // "yanlislikla" filtreleme yapmaya devam etmesin diye temizleniyor.
  useEffect(() => {
    setAramaMetni("");
  }, [aktifSekme, seciliSeferId]);

  // 22 Eylul 2026, 3. ince ayar turu (Ege: "Islemler menusu icin click
  // outside mantigi ekle, tekrar butona basmadan disariya tiklayinca
  // kapansin"): menu acikken, tetikleyici buton+menunun disinda bir yere
  // (mousedown) tiklaninca kapatiyor. Sadece menu acikken dinleyici
  // eklenip kaldiriliyor - kapaliyken gereksiz bir global listener
  // birikmesin diye.
  // Menu artik (yukaridaki not) document.body'ye portallaniyor - disari
  // tiklama kontrolu artik SADECE tetikleyici butonu (islemlerRef) degil,
  // ayri DOM dalindaki portal panelini de (islemlerPanelRef) "ici"
  // saymali, yoksa panelin kendi icine tiklamak bile menuyu kapatirdi.
  useEffect(() => {
    if (!islemlerAcik) return;
    function disariTiklaninca(e) {
      const tetikleyiciIcinde = islemlerRef.current?.contains(e.target);
      const panelIcinde = islemlerPanelRef.current?.contains(e.target);
      if (!tetikleyiciIcinde && !panelIcinde) setIslemlerAcik(false);
    }
    document.addEventListener("mousedown", disariTiklaninca);
    return () => document.removeEventListener("mousedown", disariTiklaninca);
  }, [islemlerAcik]);

  // Portal'a tasinan panelin konumu: tetikleyici butonun altina, sag
  // kenari butonun sag kenariyla hizali (eski `absolute right-0`un ayni
  // gorsel davranisi) - TarihSaatGirisi.jsx'teki AYNI flip/clamp deseni
  // (ekranin altina sigmiyorsa butonun ustune doner, kenarlara tasmaz).
  useLayoutEffect(() => {
    if (!islemlerAcik) return;
    const buton = islemlerRef.current;
    const panel = islemlerPanelRef.current;
    if (!buton) return;
    const butonKutu = buton.getBoundingClientRect();
    const kenarPayi = 8;
    const panelYuksekligi = panel ? panel.offsetHeight : 160;
    const panelGenisligi = panel ? panel.offsetWidth : 192;
    let top = butonKutu.bottom + 8;
    if (top + panelYuksekligi > window.innerHeight - kenarPayi) {
      top = butonKutu.top - panelYuksekligi - 8;
    }
    if (top < kenarPayi) top = kenarPayi;
    let left = butonKutu.right - panelGenisligi;
    if (left < kenarPayi) left = kenarPayi;
    if (left + panelGenisligi > window.innerWidth - kenarPayi) {
      left = window.innerWidth - panelGenisligi - kenarPayi;
    }
    setIslemlerKonum({ top, left });
  }, [islemlerAcik]);

  function seciliSeferiBul() {
    return seferler.find((s) => s.id === seciliSeferId) || null;
  }

  function seciliSeferinHatti() {
    const sefer = seciliSeferiBul();
    return hatlar.find((h) => h.id === sefer?.hat_id) || null;
  }

  function hatAdi(hatId) {
    return hatlar.find((h) => h.id === hatId)?.ad || `Hat #${hatId}`;
  }

  function personelAdi(personelId) {
    return personel.find((p) => p.id === personelId)?.ad_soyad || null;
  }

  async function koltukBiletRezVerisiniYenile(seferId) {
    // 5 Ekim 2026 (Ege, "bilet satilmis ama sol sefer kartinda hala 0/36
    // gorunuyor" hatasi): sol paneldeki doluluk rozeti (satilan_koltuk_sayisi)
    // Context'teki `seferler` listesinden geliyor - o liste sadece sayfa
    // acilisinda cekiliyordu, bilet kes/iptal/satisa donustur sonrasi
    // yenilenmiyordu. Burada hafif bir /seferler cagrisi (tum temel verileri
    // degil, sadece sefer listesi) AYNI Promise.all'a eklendi - bilet/
    // rezervasyon degistiren TUM akislar zaten bu fonksiyonu cagiriyor.
    const [koltukYaniti, biletYaniti, rezYaniti, seferYaniti] = await Promise.all([
      apiFetch(`/seferler/${seferId}/koltuklar`),
      apiFetch(`/seferler/${seferId}/biletler`),
      apiFetch(`/rezervasyonlar?sefer_id=${seferId}`),
      apiFetch("/seferler"),
    ]);
    if (koltukYaniti.ok) setKoltuklar(await koltukYaniti.json());
    if (biletYaniti.ok) setBiletler(await biletYaniti.json());
    if (rezYaniti.ok) setRezervasyonlar(await rezYaniti.json());
    if (seferYaniti.ok) setSeferler(await seferYaniti.json());
  }

  function seferSec(seferId) {
    setSeciliSeferId(seferId);
    setAktifSekme("biletler");
    setKoltuklar(null);
    setBiletler([]);
    setRezervasyonlar([]);
    setKilitlerim({});
    setKargolar([]);
    setUetdsBildirimler([]);
    setEylemSeciciKoltuk(null);
    setFormAcikKoltuk(null);
    setGosterilenBilet(null);
    setIptalFormAcik(false);
    setIptalAciklamasi("");
    setGelmediFormAcik(false);
    setGelmediAciklamasi("");
    setYeniFormKoltuk(null);
    setSatisFormRezervasyonId(null);
    setKargoModalAcik(false);
    setHata("");
    setBasariMesaji("");

    const sefer = seferler.find((s) => s.id === seferId);
    setAtamaAracId(sefer?.arac_id ?? "");
    setAtamaSoforId(sefer?.sofor_id ?? "");
    setAtamaMuavinId(sefer?.muavin_id ?? "");
    setAtamaMesaji("");
    setAtamaHata("");

    koltukBiletRezVerisiniYenile(seferId);
  }

  async function atamayiKaydet(e) {
    e.preventDefault();
    setAtamaMesaji("");
    setAtamaHata("");

    const gonderilecek = {};
    if (atamaAracId !== "") gonderilecek.arac_id = Number(atamaAracId);
    if (atamaSoforId !== "") gonderilecek.sofor_id = Number(atamaSoforId);
    if (atamaMuavinId !== "") gonderilecek.muavin_id = Number(atamaMuavinId);

    const yanit = await apiFetch(`/seferler/${seciliSeferId}/atama`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(gonderilecek),
    });
    if (!yanit.ok) {
      const detay = await yanit.json().catch(() => null);
      setAtamaHata(hataMesajiCikar(detay, "Atama kaydedilemedi."));
      return;
    }

    setAtamaMesaji("Atama kaydedildi.");
    await temelVerileriYukle();
    if (gonderilecek.arac_id) {
      await koltukBiletRezVerisiniYenile(seciliSeferId);
    }
  }

  // 1 Ekim 2026 (Ege: "ana sayfada sefer olusturuldugunda secilen arabanin
  // kaptani otomatikmen kaptan secileneginde belirsin... ama farkli bir
  // kaptan da secilebilir olsun"): Arac.kaptan_id (Filo/Otobus Detay'daki
  // TEK murettebat alani artik, bkz. o sayfanin ayni turdaki sadelesme notu)
  // o aracin varsayilan kaptanini temsil ediyor. Plaka degisince Kaptan
  // alani buna otomatik esitlenir - ama normal bir <select> oldugu icin
  // kullanici dilerse hemen ardindan BASKA bir kaptan secebilir, Kaydet'e
  // basana kadar hicbir sey backend'e yazilmaz.
  function aracSeciminiGuncelle(deger) {
    setAtamaAracId(deger);
    const secilenArac = araclar.find((a) => String(a.id) === String(deger));
    setAtamaSoforId(secilenArac?.kaptan_id != null ? String(secilenArac.kaptan_id) : "");
  }

  function hesapKesModaliniAc() {
    setHesapKesModalAcik(true);
    setHesapKesHata("");
    // Kargolar sekmesi hic acilmadiysa `kargolar` state'i bos kalir - ozet
    // dogru gorunsun diye burada da (tab hala "kargo" degilken) yukleniyor.
    if (aktifSekme !== "kargo") kargolariYukle();
  }

  // 23 Eylul 2026 (Ege: "hesap kesildiği anda direkt bir sonraki [sefer]
  // gelsin"): eskiden bu buton sadece `setBasariMesaji(...)` deyip modali
  // kapatiyordu (bkz. yukaridaki eski not, "henuz kalici bir kayit
  // olusturmuyor") - artik GERCEKTEN PATCH /seferler/{id}/hesap-kesildi
  // cagiriyor (bkz. backend/app/models/operasyon.py::Sefer.hesap_kesildi_mi).
  // Basarili olunca `seciliSeferId`'yi BILEREK null'a cekiyoruz - asagidaki
  // otomatik-secim useEffect'inin guard'i (`if (... || seciliSeferId)
  // return`) tam olarak bunun icin var: sefer secili degilken tetiklenip
  // enUygunOtomatikSeferiBul'u tekrar calistirarak (artik bu sefer
  // hesap_kesildi_mi=true oldugu icin) bir sonraki uygun sefere geciyor.
  async function hesapKesIsaretle() {
    if (!seciliSeferId) return;
    setHesapKesIsleniyor(true);
    setHesapKesHata("");
    try {
      const yanit = await apiFetch(`/seferler/${seciliSeferId}/hesap-kesildi`, {
        method: "PATCH",
      });
      if (yanit.ok) {
        setHesapKesModalAcik(false);
        await temelVerileriYukle();
        setSeciliSeferId(null);
      } else {
        const detay = await yanit.json().catch(() => null);
        setHesapKesHata(hataMesajiCikar(detay, "Hesap kesildi olarak işaretlenemedi."));
      }
    } catch (hataNesnesi) {
      console.error("Hesap kesildi isaretlenirken beklenmeyen hata:", hataNesnesi);
      setHesapKesHata("Hesap kesildi işaretlenirken beklenmeyen bir hata oluştu. Lütfen tekrar deneyin.");
    } finally {
      setHesapKesIsleniyor(false);
    }
  }

  async function seferiIptalEt(e) {
    e.preventDefault();
    setHata("");
    // 22 Eylul 2026 (Ege: "Seferi İptal Et" butonu beyaz ekran/crash
    // veriyordu). GERCEK KOK SEBEP Safari konsolundan bulundu: backend'in
    // SeferIptal semasi iptal_aciklamasi'ni ZORUNLU tutuyor, ama bu form
    // "(opsiyonel)" etiketliydi - bos birakilip gonderilince backend 422
    // donuyordu ve o 422'nin govdesi (bir nesne dizisi, duz metin degil)
    // dogrudan render edilmeye calisilinca sayfa cokuyordu. Asil duzeltme
    // asagidaki `required` + bu ikinci (JS seviyesinde) kontrol - artik bos
    // aciklamayla istek backend'e hic gitmiyor. Butun govde yine de
    // try/catch icinde kaliyor (ag hatasi, JSON parse hatasi gibi baska
    // beklenmeyen durumlar icin savunmaci katman).
    if (seferIptalAciklamasi.trim() === "") {
      setHata("İptal açıklaması zorunludur.");
      return;
    }
    try {
      const yanit = await apiFetch(`/seferler/${seciliSeferId}/iptal`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ iptal_aciklamasi: seferIptalAciklamasi.trim() }),
      });
      if (yanit.ok) {
        // 22 Eylul 2026 (Ege: satılmış bilet sahipleriyle iletişime geçilmesi
        // gerektiği durumun ANINDA görünmesi istegi): backend artik bu
        // yanitta `etkilenen_bilet_sayisi` donduruyor (bkz. schemas.py::
        // SeferIptalYaniti) - 0'dan buyukse sadece "iptal edildi" demek
        // yerine, aranmasi gereken yolcu sayisini vurgulayan ayri bir
        // bildirim kutusu gosteriliyor (asagida, hataMesajiCikar'in hemen
        // ustunde render ediliyor).
        const sonuc = await yanit.json().catch(() => null);
        const etkilenenSayisi = sonuc?.etkilenen_bilet_sayisi ?? 0;
        if (etkilenenSayisi > 0) {
          setIptalBildirimi({ etkilenenSayisi });
        } else {
          setBasariMesaji("Sefer iptal edildi.");
        }
        setSeferIptalFormAcik(false);
        setSeferIptalAciklamasi("");
        await temelVerileriYukle();
        await koltukBiletRezVerisiniYenile(seciliSeferId);
      } else {
        const detay = await yanit.json().catch(() => null);
        setHata(hataMesajiCikar(detay, "Sefer iptal edilemedi."));
      }
    } catch (hataNesnesi) {
      console.error("Sefer iptal edilirken beklenmeyen hata:", hataNesnesi);
      setHata("Sefer iptal edilirken beklenmeyen bir hata oluştu. Lütfen tekrar deneyin.");
    }
  }

  function seferEkleModaliniAc() {
    setSeferEkleForm(bosSeferEkleFormu);
    setSeferEkleMesaji("");
    setSeferEkleModalAcik(true);
  }

  function seferEkleFormAlaniDegisti(alan, deger) {
    setSeferEkleForm({ ...seferEkleForm, [alan]: deger });
  }

  async function seferEkle(e) {
    e.preventDefault();
    setSeferEkleMesaji("");
    if (!seferEkleForm.hat_id || !seferEkleForm.kalkis_zamani) {
      setSeferEkleMesaji("Hat ve kalkış zamanı zorunlu.");
      return;
    }
    const yanit = await apiFetch("/seferler", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        hat_id: Number(seferEkleForm.hat_id),
        kalkis_zamani: new Date(seferEkleForm.kalkis_zamani).toISOString(),
        arac_id: null,
        // Arac atamasi burada degil, sefer olusturulduktan sonra orta
        // paneldeki Plaka Ata alanindan yapiliyor (bkz. bosSeferEkleFormu).
      }),
    });
    if (yanit.ok) {
      const yeniSefer = await yanit.json();
      setBasariMesaji("Sefer eklendi.");
      setSeferEkleModalAcik(false);
      setSeferEkleForm(bosSeferEkleFormu);
      await temelVerileriYukle();
      seferSec(yeniSefer.id);
    } else {
      const detay = await yanit.json().catch(() => null);
      setSeferEkleMesaji(hataMesajiCikar(detay, "Sefer eklenemedi."));
    }
  }

  function acikRezervasyon(koltukNo) {
    return rezervasyonlar.find((r) => r.koltuk_no === koltukNo && r.durum === "acik");
  }

  // 22 Eylul 2026 (Ege, rakip bir SaaS'in acik/modern temasini ornek
  // gostererek): custom "koltuk koltuk-*" siniflari yerine dogrudan Tailwind
  // utility class'lari donduruluyor (KoltukHaritasi.jsx artik bunlari
  // BIREBIR uyguluyor, kendi rengi yok). Satilmis bir koltuk artik ilgili
  // aktif biletin cinsiyetine gore ayri renklendiriliyor (kadin/erkek) - bu
  // veri zaten biletler state'inde var (koltukBiletRezVerisiniYenile HER
  // sefer secildiginde biletleri de cekiyor, sadece Biletler sekmesi acikken
  // degil), backend'e YENI bir alan/uc eklenmedi.
  // 22 Eylul 2026 (Ege, erisilebilirlik: "40-50 yas arasi personel icin
  // koltuk renkleri daha belirgin olmali"): soluk pastel (bg-*-50 +
  // border-*-300) renkler yerine YUKSEK KONTRASTLI dolu (solid) Tailwind
  // siniflari - KoltukHaritasi.jsx'teki lejantla (renkSinif) BIREBIR ayni
  // doygunluk. Secili/kilitlenmis-benim vurgusu (indigo-600) degismedi.
  function koltukSinifiBelirle(koltuk) {
    if (koltuk.koltuk_no === formAcikKoltuk || (koltuk.durum === "kilitli" && kilitlerim[koltuk.koltuk_no])) {
      return "border-indigo-600 bg-indigo-600 text-white shadow-sm";
    }
    if (koltuk.durum === "satildi") {
      const bilet = biletler.find((b) => b.koltuk_no === koltuk.koltuk_no && b.durum === "aktif");
      if (bilet?.cinsiyet === "K") return "border-transparent bg-pink-500 text-white shadow-sm";
      if (bilet?.cinsiyet === "E") return "border-transparent bg-blue-500 text-white shadow-sm";
      return "border-slate-300 bg-slate-100 text-slate-500";
    }
    if (acikRezervasyon(koltuk.koltuk_no)) return "border-transparent bg-purple-500 text-white shadow-sm";
    if (koltuk.durum === "kilitli")
      return "border-transparent bg-amber-500 text-white shadow-sm cursor-not-allowed";
    if (koltuk.durum === "bos" && seciliSeferGecmisMi)
      return "border-slate-200 bg-white text-slate-300 cursor-not-allowed";
    return "border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50";
  }

  function biletDetayiniAc(bilet) {
    setFormAcikKoltuk(null);
    setEylemSeciciKoltuk(null);
    setGosterilenBilet(bilet);
    setIptalFormAcik(false);
    setIptalAciklamasi("");
    setGelmediFormAcik(false);
    setGelmediAciklamasi("");
  }

  async function koltukTiklandi(koltuk) {
    setHata("");
    setBasariMesaji("");

    if (koltuk.durum === "satildi") {
      const bilet = biletler.find((b) => b.koltuk_no === koltuk.koltuk_no && b.durum === "aktif");
      biletDetayiniAc(bilet || null);
      return;
    }

    // Acik bir rezervasyonu olan koltuklar bilinçli olarak haritadan degil,
    // Rezervasyonlar sekmesindeki tablodan yonetiliyor (satisa donustur/iptal).
    if (acikRezervasyon(koltuk.koltuk_no)) {
      setBasariMesaji("Bu koltuk rezerve - işlem yapmak için Rezervasyonlar sekmesine geçin.");
      return;
    }

    if (koltuk.durum === "bos") {
      if (seciliSeferGecmisMi) {
        setBasariMesaji("Bu sefer geçmiş - artık bilet satışı veya rezervasyon yapılamaz.");
        return;
      }
      setEylemSeciciKoltuk(koltuk.koltuk_no);
      return;
    }

    if (koltuk.durum === "kilitli" && kilitlerim[koltuk.koltuk_no]) {
      biletFormunuAc(koltuk.koltuk_no);
      return;
    }

    setHata(`Koltuk ${koltuk.koltuk_no} şu anda başka biri tarafından kilitli.`);
  }

  function biletFormunuAc(koltukNo) {
    const hat = seciliSeferinHatti();
    const duraklar = hat?.duraklar || [];
    // 22 Eylul 2026 (Ege, pazarlik ozelligi): sefer icin bir "Taban Bilet
    // Fiyatı" tanimliysa (bkz. atamaFormuGoster), satis formu ACILIR
    // ACILMAZ fiyat alanini onunla doldurur - gise silip kendi pazarlikli
    // rakamini yazabilir.
    //
    // 28 Eylul 2026 (Ege, "Fiyatlandirmayi dinamiklestir" istegi - kritik
    // hata raporu): eskiden burada alan hala bossa GET /hatlar/{id}/ucret
    // (Ucret tablosu, durak cifti+kanal bazli) sorgulanip dolduruluyordu -
    // COGU hatta tanimli bir Ucret satiri olmadigi icin bu sorgu istemin
    // sonraki bir adiminda (biletiKes) ayni tabloya bakan backend'in "Bu
    // durak cifti ve kanal icin tanimli bir ucret bulunamadi" hatasiyla
    // AYNI kok nedene isaret ediyordu. O mantik TAMAMEN kaldirildi -
    // Sefer.taban_fiyat yoksa artik Hat.standart_fiyat varsayilan olarak
    // kullaniliyor (bkz. migration 0039 / HatYonetimi.jsx "Standart Bilet
    // Fiyatı" alani), o da yoksa alan bos acilir ve gise elle girer.
    const tabanFiyat = seciliSefer?.taban_fiyat;
    const varsayilanFiyat = tabanFiyat != null ? tabanFiyat : hat?.standart_fiyat;
    setBiletFormu({
      ...bosBiletFormu,
      binis_durak_id: duraklar[0]?.id ?? "",
      inis_durak_id: duraklar[duraklar.length - 1]?.id ?? "",
      fiyat: varsayilanFiyat != null ? String(varsayilanFiyat) : "",
    });
    setGosterilenBilet(null);
    setEylemSeciciKoltuk(null);
    setFormAcikKoltuk(koltukNo);
  }

  async function eylemSeciciBiletKesSecildi() {
    const koltukNo = eylemSeciciKoltuk;
    // 28 Eylul 2026 (Ege, "Bilet Kesme Fonksiyonunun Cokmesi" - Defensive
    // Programming istegi): seciliSeferId/koltukNo bir sekilde bos gelirse
    // (orn. sefer secimi kaybolmus/sayfa hala yukleniyor) API'ye eksik bir
    // istek atmak yerine erkenden acik bir hata gosteriyoruz.
    if (!seciliSeferId || !koltukNo) {
      setHata("Sefer veya koltuk secimi bulunamadi, lutfen tekrar deneyin.");
      setEylemSeciciKoltuk(null);
      return;
    }
    const yanit = await apiFetch(
      `/seferler/${seciliSeferId}/koltuklar/${koltukNo}/kilitle`,
      { method: "POST" }
    );
    if (yanit.ok) {
      const veri = await yanit.json();
      setKilitlerim((onceki) => ({ ...onceki, [koltukNo]: veri.kilit_id }));
      await koltukBiletRezVerisiniYenile(seciliSeferId);
      biletFormunuAc(koltukNo);
    } else {
      const detay = await yanit.json().catch(() => null);
      setHata(hataMesajiCikar(detay, "Koltuk kilitlenemedi."));
      setEylemSeciciKoltuk(null);
    }
  }

  function eylemSeciciRezervasyonSecildi() {
    const koltukNo = eylemSeciciKoltuk;
    setEylemSeciciKoltuk(null);
    setYeniFormKoltuk(koltukNo);
    setYeniForm(bosYeniRezForm);
  }

  async function biletFormunuVazgec() {
    const koltukNo = formAcikKoltuk;
    const kilitId = kilitlerim[koltukNo];
    if (kilitId) {
      await apiFetch(
        `/seferler/${seciliSeferId}/koltuklar/${koltukNo}/kilit?kilit_id=${encodeURIComponent(kilitId)}`,
        { method: "DELETE" }
      );
      setKilitlerim((onceki) => {
        const kalanlar = { ...onceki };
        delete kalanlar[koltukNo];
        return kalanlar;
      });
    }
    setFormAcikKoltuk(null);
    await koltukBiletRezVerisiniYenile(seciliSeferId);
  }

  // 22 Eylul 2026 (Ege, pazarlik ozelligi): `fiyatiSorgula` artik SADECE
  // "kanal fiyati" onizlemesini (fiyatOnizleme, referans olarak gosterilmeye
  // devam ediyor) degil, opsiyonel olarak cagiranin KENDI fiyat alanini da
  // doldurabiliyor - `fiyatAlaniniDoldur` verilirse VE sorgu bir fiyat
  // donduruyorsa cagrilir. Cagiran taraf (bkz. biletFormAlaniDegisti/
  // satisFormAlaniDegisti) bu fonksiyonu SADECE gise/operasyon henuz kendi
  // eliyle bir pazarlik fiyati YAZMAMISSA gecirir (bos alan kontrolu orada).
  async function fiyatiSorgula(hatId, binisId, inisId, kanal, fiyatAlaniniDoldur) {
    if (!hatId || !binisId || !inisId || binisId === inisId) {
      setFiyatOnizleme(null);
      return;
    }
    const parametreler = new URLSearchParams({ binis_durak_id: binisId, inis_durak_id: inisId, kanal });
    const yanit = await apiFetch(`/hatlar/${hatId}/ucret?${parametreler}`);
    const fiyat = yanit.ok ? (await yanit.json()).fiyat : null;
    setFiyatOnizleme(fiyat);
    if (fiyat !== null && fiyatAlaniniDoldur) fiyatAlaniniDoldur(fiyat);
  }

  // 28 Eylul 2026 (Ege, "Fiyatlandirmayi dinamiklestir" istegi): eskiden
  // binis/inis duragi ya da kanal degistiginde GET /hatlar/{id}/ucret (Ucret
  // tablosu) sorgulanip fiyat alani otomatik dolduruluyordu - bilet_kes'i
  // cokerten AYNI statik fiyat mantigi (bkz. biletFormunuAc/biletiKes
  // yorumlari). Artik fiyat SADECE acilista (biletFormunuAc) Hat.standart_fiyat
  // / Sefer.taban_fiyat ile bir kere dolduruluyor, sonrasinda tamamen gise'nin
  // elindeki duzenlenebilir bir alan - durak/kanal degisikligi fiyati bir
  // daha OTOMATIK EZMIYOR.
  function biletFormAlaniDegisti(alan, deger) {
    setBiletFormu((onceki) => ({ ...onceki, [alan]: deger }));
  }

  async function biletiKes(olay) {
    olay.preventDefault();
    setHata("");

    // 28 Eylul 2026 (Ege, "Bilet Kesme Fonksiyonunun Cokmesi" - kritik hata
    // raporu, "Defensive Programming" istegi): sunucuya gitmeden ONCE, satisi
    // olusturan her parcayi tek tek dogruluyoruz. Buradaki en kritik alan
    // kilitId: formAcikKoltuk acikken koltugun kilidi bir sekilde
    // duşmuşse/hic alinamamissa (orn. kilitle cagrisi sirasinda gecici bir
    // hata, sekme arka planda kalip kilit suresi dolmasi vb.) kilitlerim
    // haritasinda o koltuk icin artik bir kayit OLMAYABILIR - bu durumda
    // kilit_id JSON.stringify tarafindan sessizce ATLANIR (undefined alanlar
    // JSON'a hic yazilmaz) ve backend "kilit_id alani zorunlu" seklinde
    // anlasilmasi zor bir 422 doner. Burada erkenden yakalayip acik bir
    // mesajla kesiyoruz.
    if (!seciliSeferId || !formAcikKoltuk) {
      setHata("Sefer veya koltuk secimi kayboldu, lutfen koltugu tekrar secin.");
      return;
    }
    const kilitId = kilitlerim[formAcikKoltuk];
    if (!kilitId) {
      setHata(
        "Bu koltuk icin kilidiniz bulunamadi (suresi dolmus olabilir) - " +
          "lutfen formu kapatip koltugu tekrar secin."
      );
      return;
    }
    if (!biletFormu.binis_durak_id || !biletFormu.inis_durak_id) {
      setHata("Binis ve inis duragi secilmelidir.");
      return;
    }
    if (biletFormu.binis_durak_id === biletFormu.inis_durak_id) {
      setHata("Binis ve inis duragi ayni olamaz.");
      return;
    }
    if (!biletFormu.yolcu_ad_soyad?.trim()) {
      setHata("Yolcu ad soyad zorunludur.");
      return;
    }
    if (!biletFormu.yolcu_tc_kimlik_no?.trim()) {
      setHata("TC kimlik no zorunludur.");
      return;
    }
    // 28 Eylul 2026 (Ege, "Musteri modulu" istegi, madde 5 - "Kesin Satis
    // Blokaji"): backend (kara_liste_kontrolu.kontrol_et, bilet.py icinde)
    // ZATEN sunucu tarafinda bu kontrolu yapiyor ve 403 donuyor - burasi
    // sadece ON SAVUNMA (defense-in-depth): kullaniciya submit butonuna
    // basmadan/agi beklemeden ANINDA net bir mesaj gostermek icin. Asagidaki
    // JSX'teki disabled={} de AYNI tcKaraListedeMi() sonucunu kullaniyor.
    const biletKaraListeKontrolu = tcKaraListedeMi(biletFormu.yolcu_tc_kimlik_no.trim());
    if (biletKaraListeKontrolu) {
      setHata(
        `Bu yolcu kara listededir (Sebep: ${biletKaraListeKontrolu.neden}). Bilet kesilemez!`
      );
      return;
    }
    if (biletFormu.cinsiyet !== "E" && biletFormu.cinsiyet !== "K") {
      setHata("Cinsiyet secilmelidir.");
      return;
    }
    // 28 Eylul 2026 (Ege, "Fiyatlandirmayi dinamiklestir" istegi): backend
    // artik fiyat icin HICBIR fallback'e (Ucret tablosu) sahip degil - bos
    // gonderilirse net bir 400 doner (bkz. bilet_kes docstring'i), ama daha
    // iyisi bunu sunucuya hic gondermeden burada yakalamak.
    if (biletFormu.fiyat === "" || Number.isNaN(Number(biletFormu.fiyat)) || Number(biletFormu.fiyat) <= 0) {
      setHata("Fiyat girilmelidir (sifirdan buyuk gecerli bir sayi).");
      return;
    }

    const yanit = await apiFetch(
      `/seferler/${seciliSeferId}/koltuklar/${formAcikKoltuk}/bilet-kes`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kilit_id: kilitId,
          binis_durak_id: Number(biletFormu.binis_durak_id),
          inis_durak_id: Number(biletFormu.inis_durak_id),
          kanal: biletFormu.kanal,
          odeme_yontemi: biletFormu.odeme_yontemi,
          yolcu_ad_soyad: biletFormu.yolcu_ad_soyad,
          yolcu_telefon: biletFormu.yolcu_telefon || null,
          yolcu_tc_kimlik_no: biletFormu.yolcu_tc_kimlik_no,
          cinsiyet: biletFormu.cinsiyet,
          // 22 Eylul 2026 (Ege, pazarlik ozelligi): dolu ise Ucret
          // tablosundaki kanal fiyati yerine bu AYNEN kullanilir (bkz.
          // backend BiletKes.fiyat docstring'i).
          fiyat: biletFormu.fiyat === "" ? null : Number(biletFormu.fiyat),
        }),
      }
    );

    if (yanit.ok) {
      const bilet = await yanit.json();
      setBasariMesaji(`Bilet kesildi: ${bilet.bilet_no} (${bilet.fiyat} TL)`);
      setKilitlerim((onceki) => {
        const kalanlar = { ...onceki };
        delete kalanlar[formAcikKoltuk];
        return kalanlar;
      });
      setFormAcikKoltuk(null);
      await koltukBiletRezVerisiniYenile(seciliSeferId);
    } else {
      const detay = await yanit.json().catch(() => null);
      setHata(hataMesajiCikar(detay, "Bilet kesilemedi."));
    }
  }

  async function biletiIptalEt() {
    if (!gosterilenBilet) return;
    setHata("");
    const yanit = await apiFetch(
      `/seferler/${seciliSeferId}/koltuklar/${gosterilenBilet.koltuk_no}/bilet-iptal`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ iptal_aciklamasi: iptalAciklamasi || null }),
      }
    );
    if (yanit.ok) {
      setBasariMesaji(`Bilet iptal edildi: ${gosterilenBilet.bilet_no}`);
      setGosterilenBilet(null);
      setIptalFormAcik(false);
      setIptalAciklamasi("");
      await koltukBiletRezVerisiniYenile(seciliSeferId);
    } else {
      const detay = await yanit.json().catch(() => null);
      setHata(hataMesajiCikar(detay, "Bilet iptal edilemedi."));
    }
  }

  async function yolcuGelmediIsaretle() {
    if (!gosterilenBilet) return;
    setHata("");
    const yanit = await apiFetch(
      `/seferler/${seciliSeferId}/koltuklar/${gosterilenBilet.koltuk_no}/gelmedi`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ aciklama: gelmediAciklamasi || null }),
      }
    );
    if (yanit.ok) {
      const guncelBilet = await yanit.json();
      setBasariMesaji(`Koltuk ${guncelBilet.koltuk_no} icin yolcu "gelmedi" olarak isaretlendi.`);
      setGosterilenBilet(guncelBilet);
      setGelmediFormAcik(false);
      setGelmediAciklamasi("");
      setBiletler((onceki) => onceki.map((b) => (b.id === guncelBilet.id ? guncelBilet : b)));
    } else {
      const detay = await yanit.json().catch(() => null);
      setHata(hataMesajiCikar(detay, "Yolcu 'gelmedi' olarak isaretlenemedi."));
    }
  }

  // 28 Eylul 2026 (Ege, "Musteri modulu" istegi, madde 4): gercek /kara-liste
  // ucune POST atan VeriContext::karaListeyeEkle() cagriliyor - basarili
  // olunca Context'teki karaListe de tazelenir, bu yuzden blokaj (madde 5)
  // ANINDA aktif olur.
  async function karaListeyeEkleyiOnayla() {
    if (!gosterilenBilet?.yolcu_tc_kimlik_no) return;
    if (!karaListeNeden.trim()) {
      setKaraListeMesaj("Sebep zorunlu.");
      return;
    }
    setKaraListeGonderiliyor(true);
    setKaraListeMesaj("");
    try {
      await karaListeyeEkle({
        tip: "tc",
        kimlik: gosterilenBilet.yolcu_tc_kimlik_no,
        neden: karaListeNeden.trim(),
      });
      setKaraListeFormAcik(false);
      setKaraListeNeden("");
      setBasariMesaji("Yolcu kara listeye eklendi.");
    } catch (hataNesnesi) {
      setKaraListeMesaj(hataNesnesi.message);
    }
    setKaraListeGonderiliyor(false);
  }

  async function rezervasyonOlustur(e) {
    e.preventDefault();
    setHata("");
    if (!yeniForm.yolcu_ad_soyad.trim()) {
      setHata("Yolcu ad soyad zorunlu.");
      return;
    }
    // 4 Ekim 2026 (Ege istegi): TC/cinsiyet artik biletFormu ile AYNI
    // sekilde rezervasyon asamasinda ZORUNLU - bkz. backend
    // schemas.py::RezervasyonOlustur.
    if (!yeniForm.yolcu_tc_kimlik_no.trim()) {
      setHata("TC kimlik no zorunlu.");
      return;
    }
    if (!yeniForm.cinsiyet) {
      setHata("Cinsiyet zorunlu.");
      return;
    }
    const rezKaraListeKontrolu = tcKaraListedeMi(yeniForm.yolcu_tc_kimlik_no.trim());
    if (rezKaraListeKontrolu) {
      setHata(`Bu yolcu kara listededir (Sebep: ${rezKaraListeKontrolu.neden}). Rezervasyon oluşturulamaz!`);
      return;
    }
    const yanit = await apiFetch(
      `/seferler/${seciliSeferId}/koltuklar/${yeniFormKoltuk}/rezervasyon-olustur`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          yolcu_ad_soyad: yeniForm.yolcu_ad_soyad,
          yolcu_telefon: yeniForm.yolcu_telefon || null,
          yolcu_tc_kimlik_no: yeniForm.yolcu_tc_kimlik_no,
          cinsiyet: yeniForm.cinsiyet,
          gecerlilik_saat: yeniForm.gecerlilik_saat ? Number(yeniForm.gecerlilik_saat) : null,
        }),
      },
    );
    if (yanit.ok) {
      setBasariMesaji("Rezervasyon oluşturuldu.");
      setYeniFormKoltuk(null);
      koltukBiletRezVerisiniYenile(seciliSeferId);
    } else {
      const detay = await yanit.json().catch(() => null);
      setHata(hataMesajiCikar(detay, "Rezervasyon oluşturulamadı."));
    }
  }

  async function rezervasyonIptalEt(rezervasyonId) {
    setHata("");
    const yanit = await apiFetch(`/rezervasyonlar/${rezervasyonId}/iptal-et`, { method: "POST" });
    if (yanit.ok) {
      setBasariMesaji("Rezervasyon iptal edildi.");
      koltukBiletRezVerisiniYenile(seciliSeferId);
    } else {
      const detay = await yanit.json().catch(() => null);
      setHata(hataMesajiCikar(detay, "İptal edilemedi."));
    }
  }

  function satisaDonusturFormunuAc(rezervasyon) {
    setBasariMesaji("");
    setSatisFormRezervasyonId(rezervasyon.id);
    // 1 Ekim 2026 (Ege, ekran goruntusuyle: "Fiyat normal Bilet Kes
    // ekranindaki gibi otomatik gelmeli; Binis/Inis Duragi secimine de
    // gerek yok, zaten sefer ve rezerve edilen koltuk belli" - kritik hata
    // raporu): biletFormunuAc ile TAMAMEN AYNI varsayilan mantik. Binis/inis
    // artik hattin ilk/son duragina OTOMATIK atanıyor (kullaniciya hic
    // SORULMUYOR - bkz. asagida JSX'ten kaldirilan Biniş/İniş Durağı
    // secimleri), fiyat da Sefer.taban_fiyat (varsa) yoksa Hat.standart_fiyat
    // ile dolduruluyor - eskiden SADECE taban_fiyat'a bakiliyordu,
    // standart_fiyat fallback'i eksikti, bu yuzden Fiyat cogu zaman bos
    // aciliyordu. Backend tarafi da ayni turda duzeltildi - bkz.
    // rezervasyon.py::rezervasyon_satisa_donustur (Ucret tablosu sorgusu
    // tamamen kaldirildi, bilet_kes'teki 28 Eylul fix'iyle artik TAM ayni).
    const hat = seciliSeferinHatti();
    const duraklarListesi = hat?.duraklar || [];
    const tabanFiyat = seciliSefer?.taban_fiyat;
    const varsayilanFiyat = tabanFiyat != null ? tabanFiyat : hat?.standart_fiyat;
    // 4 Ekim 2026 (Ege, "rezervasyon asamasinda toplanan bilgiler satisa
    // donustururken TEKRAR sorulmamali, sadece degistirilebilir sekilde
    // ekranda cikmali" istegi): ad soyad/telefon/TC/cinsiyet artik BOS
    // acilmiyor - rezervasyonun kendi degerleriyle ONCEDEN DOLU (gise
    // isterse asagidaki formda duzenleyebiliyor). Eski (bu degisiklikten
    // once olusturulmus) rezervasyonlarda tc/cinsiyet null olabilir - o
    // durumda alanlar bos acilir, gise burada tamamlayabilir.
    setSatisForm({
      ...bosSatisFormu,
      yolcu_ad_soyad: rezervasyon.yolcu_ad_soyad || "",
      yolcu_telefon: rezervasyon.yolcu_telefon || "",
      yolcu_tc_kimlik_no: rezervasyon.yolcu_tc_kimlik_no || "",
      cinsiyet: rezervasyon.cinsiyet || "",
      binis_durak_id: duraklarListesi[0]?.id ?? "",
      inis_durak_id: duraklarListesi[duraklarListesi.length - 1]?.id ?? "",
      fiyat: varsayilanFiyat != null ? String(varsayilanFiyat) : "",
    });
    setFiyatOnizleme(null);
  }

  function satisFormAlaniDegisti(alan, deger) {
    setSatisForm((f) => ({ ...f, [alan]: deger }));
  }

  async function satisaDonustur(e) {
    e.preventDefault();
    setHata("");
    // 4 Ekim 2026: ad soyad/TC/cinsiyet bu formda artik duzenlenebilir
    // (eskiden salt-okunurdu/hic yoktu) - gise yanlislikla bosaltirsa net
    // bir hata versin, backend'in ciplak 422'sine dusmesin.
    if (!satisForm.yolcu_ad_soyad.trim()) {
      setHata("Yolcu ad soyad zorunlu.");
      return;
    }
    if (!satisForm.yolcu_tc_kimlik_no.trim()) {
      setHata("TC kimlik no zorunlu.");
      return;
    }
    if (!satisForm.cinsiyet) {
      setHata("Cinsiyet zorunlu.");
      return;
    }
    // 28 Eylul 2026 (Ege, "Musteri modulu" istegi, madde 5): biletiKes()
    // ile AYNI defense-in-depth guard - bkz. o fonksiyondaki yorum.
    const satisKaraListeKontrolu = tcKaraListedeMi(satisForm.yolcu_tc_kimlik_no?.trim());
    if (satisKaraListeKontrolu) {
      setHata(
        `Bu yolcu kara listededir (Sebep: ${satisKaraListeKontrolu.neden}). Bilet kesilemez!`
      );
      return;
    }
    const yanit = await apiFetch(`/rezervasyonlar/${satisFormRezervasyonId}/satisa-donustur`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        // 4 Ekim 2026: ad soyad/telefon artik rezervasyondan sessizce
        // kopyalanmiyor, bu formda (onceden dolu + duzenlenebilir) ne
        // varsa o gonderiliyor - bkz. schemas.py::RezervasyonSatisaDonustur.
        yolcu_ad_soyad: satisForm.yolcu_ad_soyad,
        yolcu_telefon: satisForm.yolcu_telefon || null,
        binis_durak_id: Number(satisForm.binis_durak_id),
        inis_durak_id: Number(satisForm.inis_durak_id),
        kanal: satisForm.kanal,
        odeme_yontemi: satisForm.odeme_yontemi,
        yolcu_tc_kimlik_no: satisForm.yolcu_tc_kimlik_no,
        cinsiyet: satisForm.cinsiyet,
        fiyat: satisForm.fiyat === "" ? null : Number(satisForm.fiyat),
      }),
    });
    if (yanit.ok) {
      const bilet = await yanit.json();
      setBasariMesaji(`Satışa dönüştürüldü: ${bilet.bilet_no} (${bilet.fiyat} TL)`);
      setSatisFormRezervasyonId(null);
      koltukBiletRezVerisiniYenile(seciliSeferId);
    } else {
      const detay = await yanit.json().catch(() => null);
      setHata(hataMesajiCikar(detay, "Satışa dönüştürülemedi."));
    }
  }

  async function kargolariYukle() {
    setKargoYukleniyor(true);
    const yanit = await apiFetch(`/kargolar?sefer_id=${seciliSeferId}`);
    if (yanit.ok) {
      setKargolar(await yanit.json());
    } else {
      setHata("Kargo listesi yüklenemedi.");
      setKargolar([]);
    }
    setKargoYukleniyor(false);
  }

  async function kargoOlustur(e) {
    e.preventDefault();
    setKargoMesaji("");
    if (
      !kargoForm.gonderen_ad_soyad ||
      !kargoForm.gonderen_telefon ||
      !kargoForm.alici_ad_soyad ||
      !kargoForm.alici_telefon ||
      !kargoForm.icerik_aciklamasi ||
      !kargoForm.ucret
    ) {
      setKargoMesaji("Tüm alanlar zorunlu.");
      return;
    }
    const yanit = await apiFetch("/kargolar", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...kargoForm, sefer_id: seciliSeferId }),
    });
    if (yanit.ok) {
      const olusturulan = await yanit.json();
      setBasariMesaji(`Kargo oluşturuldu: ${olusturulan.kargo_no}`);
      setKargoForm(bosKargoFormu);
      setKargoModalAcik(false);
      kargolariYukle();
    } else {
      const detay = await yanit.json().catch(() => null);
      setKargoMesaji(hataMesajiCikar(detay, "Kargo oluşturulamadı."));
    }
  }

  async function kargoTeslimEt(kargoId) {
    const yanit = await apiFetch(`/kargolar/${kargoId}/teslim-et`, { method: "PATCH" });
    if (yanit.ok) {
      kargolariYukle();
    } else {
      const detay = await yanit.json().catch(() => null);
      setHata(hataMesajiCikar(detay, "Teslim işlemi başarısız."));
    }
  }

  async function uetdsYukle(durum) {
    setUetdsYukleniyor(true);
    const parametreler = new URLSearchParams({ sefer_id: seciliSeferId });
    if (durum) parametreler.set("durum", durum);
    const yanit = await apiFetch(`/uetds/bildirimler?${parametreler}`);
    if (yanit.ok) {
      setUetdsBildirimler(await yanit.json());
    } else {
      setUetdsBildirimler([]);
    }
    setUetdsYukleniyor(false);
  }

  function ilgiliKayit(bildirim) {
    if (bildirim.bilet_id) return `Bilet #${bildirim.bilet_id}`;
    if (bildirim.personel_id) return `Personel #${bildirim.personel_id}`;
    return "—";
  }

  // Sol paneldeki gun-bazli gruplama: secili gunun seferleri, kalkis saatine
  // gore siralanip "gecmis" (kalkisi simdiden once) / "yaklasan" (simdi ve
  // sonrasi) olarak ikiye ayriliyor - Oasis'in kendi sol panelindeki "N
  // GECMIS SEFER" / "YAKLASAN" gruplamasiyla birebir ayni.
  const gunSeferleri = seferler
    .filter((s) => gununBaslangici(s.kalkis_zamani).getTime() === seciliGun.getTime())
    .sort((a, b) => new Date(a.kalkis_zamani) - new Date(b.kalkis_zamani));
  const simdi = new Date();
  const gecmisSeferler = gunSeferleri.filter((s) => new Date(s.kalkis_zamani) < simdi);
  const yaklasanSeferler = gunSeferleri.filter((s) => new Date(s.kalkis_zamani) >= simdi);

  // 22 Eylul 2026 (Ege, rakip bir SaaS'in acik/modern temasini ornek
  // gostererek): sefer karti custom CSS'ten (.sefer-satiri*) Tailwind'e
  // gecti - saat artik en buyuk/en belirgin eleman, guzergah arada bir ok
  // IKONUYLA (sadece "→" karakteri degil) gosteriliyor (hat adi zaten
  // "Ankara → Kırıkkale" formatinda kaydediliyor - bkz. seed.py, bu yuzden
  // "→" isaretinden ikiye bolunuyor), durum/detay metni kucuk/soluk gri.
  // `kompakt` (Ana Sayfa) modda kart biraz daha sikisik - eskiden bunu
  // `.operasyon-merkezi-kompakt .sefer-satiri` CSS override'i yapiyordu,
  // artik statik Tailwind class'lari yerine bu bilesenin KENDI `kompakt`
  // prop'una gore secim yapiyor (SeferOperasyonMerkezi.jsx'in tepesinden
  // geliyor, closure ile erisiliyor).
  function seferSatiriOlustur(sefer, grup) {
    const secili = sefer.id === seciliSeferId;
    const gecmisMi = grup === "gecmis";
    const [kalkisNoktasi, varisNoktasi] = hatAdi(sefer.hat_id).split("→").map((p) => p.trim());
    // 28 Eylul 2026 (Ege, "Sefer Kartlarinda Erken Uyari" istegi): kalkisina
    // 2 saatten AZ kalmis VE arac ya da sofor henuz atanmamis seferler icin
    // "acil mudahale" uyarisi - kalkisi zaten gecmis (kalanMs <= 0) ya da
    // iptal edilmis seferler kapsam disi (onlarin zaten kendi rozetleri var).
    const kalkisaKalanMs = new Date(sefer.kalkis_zamani) - simdi;
    const atamaEksikRiski =
      sefer.durum !== "iptal" &&
      kalkisaKalanMs > 0 &&
      kalkisaKalanMs < 2 * 60 * 60 * 1000 &&
      (!sefer.arac_id || !sefer.sofor_id);
    // 23 Eylul 2026 (Ege, "ileri düzey operasyon paneli" görsel revizyonu -
    // "her bir sefer kartının sağ orta/üst kısmına doluluk oranını gösteren
    // estetik bir rozet ekle" istegi): kapasite GET /seferler'in yanitinda
    // yok (backend'de bilerek tutulmadi, bkz. schemas.py::SeferListeYaniti
    // dokstring'i) - burada zaten yuklu olan `araclar` listesinden
    // sefer.arac_id'ye bakip buluyoruz. Arac henuz atanmamissa (kapasite
    // bilinmiyor) rozet HIC gosterilmiyor - "0/bilinmiyor" gibi anlamsiz bir
    // seye gerek yok, zaten kartin altinda "Araç atanmamış" notu zaten var.
    const dolulukAraci = sefer.arac_id ? araclar.find((a) => a.id === sefer.arac_id) : null;
    const dolulukKapasite = dolulukAraci?.koltuk_sayisi ?? null;
    const dolulukSatilan = sefer.satilan_koltuk_sayisi ?? 0;
    // 21 Eylul 2026'daki "gecmis/yaklasan seferleri renklendirmekten
    // cekinme" istegi korunuyor - sadece kart zemini/kenarligi ustunde
    // (kirmizimsi/yesilimsi bir ton), saat metni ARTIK HER ZAMAN koyu/notr
    // (22 Eylul'deki yeni tipografi spesifikasyonu: "saat text-slate-900
    // olsun" - bu daha yeni, daha spesifik talimat rengi metinden kaldirip
    // karta tasidi).
    // 24 Eylul 2026 (Ege, ekran goruntusuyle: "11:27 gecmis ama kirmizi
    // olmamis, gecen seferler kirmizi olsun"): eskiden `secili` durumu
    // gecmisMi'nin UZERINE tamamen kazaniyordu - bir gecmis sefer SECILINCE
    // kirmizi/rose tonu tamamen kayboluyor, standart indigo secili
    // rengine donuyordu (ekran goruntusundeki durum tam olarak buydu,
    // sefer zaten secili oldugu icin kirmizi hic gorunmuyordu). Artik
    // ONCE gecmisMi renk AILESINI (rose/kirmizi) belirliyor, secili durum
    // sadece o aile icinde DAHA KOYU/vurgulu bir tona + ring'e donusuyor -
    // yani gecmis bir sefer secilse BILE kirmizi kalmaya devam ediyor.
    // Ayrica rose tonu biraz belirginlestirildi (bg-rose-50/40 -> /70,
    // border-rose-200 -> -300) - eskisi cok soluk kaliyordu.
    // 30 Eylul 2026 (Ege: "secili kart mor oluyor, hosuma gitmedi - kirmizi
    // ise daha koyu kirmizi, yesil ise daha koyu yesil olsun"): gecmis
    // (rose) dalinda zaten TAM olarak bu desen vardi (secilince rose-300 ->
    // rose-500'e koyulasiyordu) - yaklasan (emerald) dali ise tutarsiz
    // sekilde ALAKASIZ bir renge (indigo) atliyordu. Artik ikisi de AYNI
    // desende: kendi renk ailesinde kalip secilince koyulasiyor + ring ile
    // vurgulaniyor.
    const durumSinifi = gecmisMi
      ? secili
        ? "border-rose-500 bg-rose-100 ring-1 ring-rose-500"
        : "border-rose-300 bg-rose-50/70 hover:border-rose-400"
      : secili
      ? "border-emerald-500 bg-emerald-100 ring-1 ring-emerald-500"
      : "border-emerald-200 bg-emerald-50/30 hover:border-emerald-300";
    return (
      <button
        key={sefer.id}
        onClick={() => seferSec(sefer.id)}
        className={`w-full rounded-lg border text-left transition-colors ${
          kompakt ? "px-3 py-2" : "px-4 py-3"
        } ${durumSinifi}`}
      >
        <div className="flex items-center justify-between gap-2">
          <span
            className={`flex items-center gap-1.5 font-bold text-slate-900 ${kompakt ? "text-base" : "text-lg"}`}
          >
            <Clock size={kompakt ? 13 : 15} strokeWidth={2.2} className="text-slate-400" />
            {new Date(sefer.kalkis_zamani).toLocaleTimeString("tr-TR", {
              hour: "2-digit",
              minute: "2-digit",
              hour12: false,
            })}
            {atamaEksikRiski && (
              // span sarmalayici: SVG'nin kendi "title" attribute'u tarayicida
              // tooltip GOSTERMEZ (SVG2'de bu sadece bir <title> COCUK
              // elemanla calisir) - HTML spanin title'i guvenilir sekilde calisir.
              <span title="Acil: kalkışa 2 saatten az kaldı, araç/şoför ataması eksik">
                <AlertTriangle
                  size={kompakt ? 14 : 16}
                  strokeWidth={2.4}
                  className="animate-pulse text-red-600"
                />
              </span>
            )}
          </span>
          <div className="flex items-center gap-1.5">
            {dolulukKapasite !== null && (
              <span className="rounded-md bg-slate-100 px-2 py-1 text-xs font-semibold text-slate-600">
                {dolulukSatilan}/{dolulukKapasite}
              </span>
            )}
            {/* 23 Eylul 2026 (Ege, akilli otomatik sefer secimi istegi):
                gecmis + hesabi kesilmemis bir sefer otomatik secimde
                "takilip kaliyor" - bu rozet NEDEN oldugunu aciklıyor,
                yoksa personel bunun bir hata sandigi bir dururm olur. */}
            {gecmisMi && sefer.durum !== "iptal" && !sefer.hesap_kesildi_mi && (
              <span className="rounded-md bg-amber-100 px-2 py-1 text-xs font-semibold text-amber-700">
                Hesap bekliyor
              </span>
            )}
            {sefer.durum === "iptal" && <span className="durum-etiketi durum-reddedildi">İptal</span>}
          </div>
        </div>
        <div className={`mt-0.5 flex items-center gap-1.5 font-semibold text-slate-700 ${kompakt ? "text-xs" : "text-sm"}`}>
          {varisNoktasi ? (
            <>
              <span className="truncate">{kalkisNoktasi}</span>
              <ArrowRight size={12} strokeWidth={2.5} className="shrink-0 text-slate-400" />
              <span className="truncate">{varisNoktasi}</span>
            </>
          ) : (
            <span className="truncate">{kalkisNoktasi}</span>
          )}
        </div>
        <div className={`mt-1 text-slate-400 ${kompakt ? "text-[11px]" : "text-xs"}`}>
          {sefer.arac_id ? "Araç atanmış" : "Araç atanmamış"}
          {sefer.sofor_id ? ` · ${personelAdi(sefer.sofor_id)}` : ""}
        </div>
      </button>
    );
  }

  const seciliSefer = seciliSeferiBul();
  // 1 Ekim 2026 (Ege ekran goruntusuyle: "gecmis sefer acikken koltuk
  // haritasina basilinca Bilet Kes/Rezervasyon secici yine aciliyor, bu
  // kesinlikle bloklaniyor olmasi uzerine tiklanmiyor olmasi lazim"): bos
  // bir koltuga tiklaninca secici acilan mantik (asagida koltukTiklandi)
  // sefer GECMIS mi diye HIC bakmiyordu - sadece koltugun kendi durumuna
  // bakiyordu. `gunSeferleri`nin kendi "gecmis" grubunu (bkz. yukarida
  // gecmisSeferler) hesaplarken kullandigi AYNI `kalkis_zamani < simdi`
  // kontrolu, artik SECILI sefer icin de burada turetiliyor - koltukTiklandi
  // (asagida) ve koltukSinifiBelirle (yukarida) ikisi de bunu kullaniyor.
  const seciliSeferGecmisMi = !!seciliSefer && new Date(seciliSefer.kalkis_zamani) < simdi;
  // 28 Eylul 2026 (Ege, "Atama Butonu Dirty-State Zekasi" istegi):
  // formdaki secimler (atamaAracId/SoforId/MuavinId) seciliSefer'in
  // GERCEKTEN kayitli atamasiyla birebir ayni mi - String() ile
  // karsilastiriliyor cunku atamaXId state'leri baslangicta seferSec()'te
  // sayi (Number) olarak set ediliyor, kullanici degistirdikce ise select'in
  // kendi onChange'i her zaman string donduruyor (e.target.value) - iki
  // farkli tip arasinda === kullanmak yanlis pozitif/negatif verirdi.
  const mevcutAtamaAracId = seciliSefer?.arac_id != null ? String(seciliSefer.arac_id) : "";
  const mevcutAtamaSoforId = seciliSefer?.sofor_id != null ? String(seciliSefer.sofor_id) : "";
  const mevcutAtamaMuavinId = seciliSefer?.muavin_id != null ? String(seciliSefer.muavin_id) : "";
  const atamaDegisti =
    String(atamaAracId) !== mevcutAtamaAracId ||
    String(atamaSoforId) !== mevcutAtamaSoforId ||
    String(atamaMuavinId) !== mevcutAtamaMuavinId;
  const hat = seciliSeferinHatti();
  const duraklar = hat?.duraklar || [];

  // 22 Eylul 2026, 2. ince ayar turu (Ege ekran goruntusuyle: "AŞTİ -
  // Kırıkkale - 22.09.2026 18:30" basligi tamamen ayni boyutta/sikici
  // duruyor - sehir isimleri buyuk/koyu, aralarinda ok, tarih kucuk gri,
  // saat vurgulu bir rozet olsun") - baslik tek duz metin yerine asagida
  // (JSX) hiyerarsik parcalara ayriliyor, degerler burada hazirlaniyor.
  const [seciliSeferKalkis, seciliSeferVaris] = seciliSefer
    ? hatAdi(seciliSefer.hat_id).split("→").map((p) => p.trim())
    : [undefined, undefined];
  const seciliSeferSaati = seciliSefer
    ? new Date(seciliSefer.kalkis_zamani).toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit", hour12: false })
    : "";
  const seciliSeferTarihi = seciliSefer
    ? new Date(seciliSefer.kalkis_zamani).toLocaleDateString("tr-TR", { day: "2-digit", month: "2-digit", year: "numeric" })
    : "";

  const toplamKoltuk = koltuklar?.length || 0;
  const satilanKoltuk = koltuklar ? koltuklar.filter((k) => k.durum === "satildi").length : 0;
  const kilitliKoltuk = koltuklar ? koltuklar.filter((k) => k.durum === "kilitli").length : 0;
  const rezerveKoltuk = rezervasyonlar.filter((r) => r.durum === "acik").length;
  const bosKoltuk = Math.max(toplamKoltuk - satilanKoltuk - kilitliKoltuk - rezerveKoltuk, 0);

  // Hesap Kes ozeti - bu sefere ait AKTIF biletler odeme yontemine gore
  // (nakit/pos), iptal edilenler ayri "iade" satirinda, + kargo toplami.
  // Oasis'teki Kontor/Acik Para/Puan/OTA/Diger Sube satirlari bizde henuz
  // karsiligi olmayan alanlar oldugu icin bilincli olarak eklenmedi.
  const aktifBiletlerListesi = biletler.filter((b) => b.durum === "aktif");
  const iptalBiletlerListesi = biletler.filter((b) => b.durum !== "aktif");
  const nakitSatislar = aktifBiletlerListesi.filter((b) => b.odeme_yontemi === "nakit");
  const posSatislar = aktifBiletlerListesi.filter((b) => b.odeme_yontemi === "pos");
  const nakitToplam = nakitSatislar.reduce((t, b) => t + Number(b.fiyat), 0);
  const posToplam = posSatislar.reduce((t, b) => t + Number(b.fiyat), 0);
  const iadeToplam = iptalBiletlerListesi.reduce((t, b) => t + Number(b.fiyat), 0);
  const biletSatisToplami = nakitToplam + posToplam;
  const kargoToplami = kargolar.reduce((t, k) => t + Number(k.ucret), 0);
  const hesapKesGenelToplam = biletSatisToplami + kargoToplami;

  // 28 Eylul 2026, 2. tur (Ege, "Sefer Cirosunun Vurgulanmasi" istegi):
  // eskiden sol alt koltuk istatistikleri listesinde bir satirdi ("oraya
  // ait degil" denilip KALDIRILDI, bkz. asagidaki operasyon-ozet-dikey) -
  // artik orta panelin EN USTUNDE, sefer basligiyla AYNI satirda, belirgin
  // yesil bir rozet. Hem kompakt (Ana Sayfa) hem standalone /gise
  // basligina tek bir yerden baglaniyor (asagida iki kez kullaniliyor).
  // 30 Eylul 2026 (Ege, "Kompakt Operasyon Modu" istegi, madde 3): rozet
  // artik `ml-auto` ile de saga sabitleniyor (disaridaki flex satirinin
  // `justify-between`ine ek bir guvence) ve fontu/paddingi bir tik
  // kuculdu (text-sm/px-3 py-1.5 -> text-xs/px-2.5 py-1) - dar ekranlarda
  // baslik/tarih metniyle CAKISMAMASI icin.
  const ciroRozeti = (
    <span className="ml-auto inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-green-100 px-2.5 py-1 text-xs font-bold text-green-800">
      <Wallet size={13} strokeWidth={2.4} className="text-green-700" />
      {paraFormatla(biletSatisToplami)}
    </span>
  );

  const gorunurSekmeler = SEKMELER.filter((s) => !s.sahipOzel || sahipMi);

  // 23 Eylul 2026 (Ege, hızlı arama çubuğu istegi): Biletler/Rezervasyonlar
  // tablolarinin ISTEMCI TARAFINDA filtrelenmis hali - yolcu adi/soyadi,
  // koltuk numarasi (metne cevirip icinde araniyor) ve (sadece Biletler'de)
  // bilet_no (PNR) uzerinden, buyuk/kucuk harf duyarsiz. Arama kutusu bossa
  // orijinal liste degismeden donuyor.
  const aramaSorgusu = aramaMetni.trim().toLocaleLowerCase("tr-TR");
  const gorunurBiletler = !aramaSorgusu
    ? biletler
    : biletler.filter((b) =>
        [b.yolcu_ad_soyad, b.koltuk_no, b.bilet_no]
          .filter(Boolean)
          .some((deger) => String(deger).toLocaleLowerCase("tr-TR").includes(aramaSorgusu))
      );
  const gorunurRezervasyonlar = !aramaSorgusu
    ? rezervasyonlar
    : rezervasyonlar.filter((r) =>
        [r.yolcu_ad_soyad, r.koltuk_no]
          .filter(Boolean)
          .some((deger) => String(deger).toLocaleLowerCase("tr-TR").includes(aramaSorgusu))
      );

  // 22 Eylul 2026 (Ege, Oasis'in Ana Sayfa ekran goruntusunu paylasarak):
  // Plaka/Kaptan/Muavin atama formu kompakt (Ana Sayfa) modda artik sol
  // panelde degil, Oasis'teki gibi orta panelde koltuk haritasinin USTUNDE
  // gosteriliyor (standalone /gise'de ise eskisi gibi sol panelde kaliyor -
  // bkz. asagidaki iki kullanim yeri). Ayni formu iki farkli yerde/sinifla
  // tekrar yazmamak icin buraya, tek bir yardimci fonksiyona cikarildi -
  // state/handler'lar (atamaAracId, atamayiKaydet vb.) zaten yukarida
  // component govdesinde tanimli, closure ile erisiliyor.
  // 22 Eylul 2026 (Ege, rakip bir SaaS'in acik/modern temasini ornek
  // gostererek, "Modern Butonlar ve Girdiler" istegi): kompakt (Ana Sayfa)
  // dalinda artik dogrudan Tailwind class'lari var - standalone /gise
  // dalinda (formSinifi="atama-formu") eski CSS/JSX BILINCLI OLARAK
  // degismedi, bu tur SADECE Ana Sayfa + koltuk haritasi kapsaminda (Ege'ye
  // de ayni sekilde soylendi - diger ekranlar/goruntuler ayri bir turda).
  function atamaFormuGoster(formSinifi) {
    if (kompakt) {
      // 22 Eylul 2026, 3. ince ayar turu (Ege, form alanlari modernizasyonu):
      // etiketler kucuk/profesyonel (text-xs uppercase tracking-wider),
      // input'lar temiz beyaz zemin + ince kenarlik + odaklaninca (focus)
      // modern bir indigo ring efekti.
      // 24 Eylul 2026, 2. tur (Ege: "Plaka/Kaptan/Muavin/Kaydet formunu
      // 2x2 grid'e al, alt alta cok fazla yer kaplamasin"): `grid
      // grid-cols-2` - 3 secim + 1 buton tam 4 hucreye oturuyor (2 satir).
      // 24 Eylul 2026, 5. tur ("tek satira yay" - grid-cols-4) DENENDI,
      // AYNI MESAJDA (mid-turn) Ege bunu da begenmeyip ferah/bloklu 2x2
      // stabile GERI DONULMESINI istedi - grid-cols-4/h-8 deneme HIC
      // COMMIT EDILMEDEN grid-cols-2'ye geri alindi.
      // 28 Eylul 2026 (Ege, "Ezilme Sorunu" istegi, KESIN OLARAK): 2x2
      // grid, dar orta kolonde Plaka/Kaptan alanlarinin yan yana ezilmesine
      // yol aciyordu - Ege bu kez TAMAMEN dikey (`flex flex-col gap-3`)
      // bir form istedi, 2x2 karara BILINCLI OLARAK GERI DONULMEDI (bu,
      // onceki turlardaki AYNI kararin tersine cevrilmesi - standing not:
      // Ege bazen kendi onceki net kararini degistirebiliyor, en son
      // talimat gecerli). Etiket/secici/buton stilleri (zaten hepsi
      // w-full) DEGISMEDI, sadece disaridaki `<form>`in duzen sinifi
      // grid'den flex-col'a cevrildi.
      // 30 Eylul 2026 (Ege: "yine sigmamis koltuklar... sigmiyorsa
      // koltuklarin alanini buyut, ust tarafindaki atamalari kucult, bence
      // en mantiklisi bu cunku zaten atamalarin bu kadar buyuk olmasina
      // gerek de yok"): her alan artik etiket+select AYNI SATIRDA (once
      // etiket ustte, select altta iki satirliydi) - etiket kisa sabit
      // genislikte solda (`w-24 shrink-0`), select `flex-1` ile kalan
      // yatay alani dolduruyor. Bu koltuk haritasinin UZERINDEKI orta
      // panel kartinda tek `flex-1` cocuk oldugu icin (bkz. asagida
      // koltuk haritasi sarmalayicisi), buradan kazanilan HER piksel
      // dogrudan koltuk alanina gidiyor - form dikeyde ~3 satir alan yer
      // kaplamasi kucultuluyor.
      const etiketSinifi = "flex items-center gap-2";
      const baslikSinifi =
        "flex w-24 shrink-0 items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500";
      const secimSinifi =
        "min-w-0 flex-1 rounded-md border border-slate-200 bg-white px-2.5 py-0.5 text-sm text-slate-900 shadow-sm transition-shadow focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/50";
      return (
        <form className="flex flex-col gap-1" onSubmit={atamayiKaydet}>
          <label className={etiketSinifi}>
            <span className={baslikSinifi}>
              <Bus size={12} strokeWidth={2.2} className="text-slate-400" />
              Plaka
            </span>
            <select value={atamaAracId} onChange={(e) => aracSeciminiGuncelle(e.target.value)} className={secimSinifi}>
              <option value="">— seçilmedi —</option>
              {araclar.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.plaka}
                </option>
              ))}
            </select>
          </label>
          <label className={etiketSinifi}>
            <span className={baslikSinifi}>
              <User size={12} strokeWidth={2.2} className="text-slate-400" />
              Kaptan
            </span>
            <select value={atamaSoforId} onChange={(e) => setAtamaSoforId(e.target.value)} className={secimSinifi}>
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
          <label className={etiketSinifi}>
            <span className={baslikSinifi}>
              <User size={12} strokeWidth={2.2} className="text-slate-400" />
              Muavin
            </span>
            <select value={atamaMuavinId} onChange={(e) => setAtamaMuavinId(e.target.value)} className={secimSinifi}>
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
          {/* 28 Eylul 2026 (Ege, "Atama Butonu Dirty-State Zekasi" istegi):
              form seciliSefer'in mevcut atamasiyla AYNIYSA buton
              disabled + soluk gri ("Guncel / Atama Kaydedildi"), kullanici
              bir seyi degistirir degistirmez ANINDA aktif + canli
              indigo'ya donup "Degisiklikleri Kaydet" metnine geciyor -
              atamaDegisti yukarida (seciliSefer tanimindan hemen sonra)
              hesaplaniyor, closure ile buraya erisiliyor. 30 Eylul 2026:
              dikey yer kazanmak icin py-1.5 -> py-1. */}
          <button
            type="submit"
            disabled={!atamaDegisti}
            className={
              atamaDegisti
                ? "w-full rounded-md bg-indigo-600 px-3 py-0.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-indigo-700"
                : "w-full cursor-not-allowed rounded-md bg-gray-200 px-3 py-0.5 text-sm font-semibold text-gray-500 shadow-sm"
            }
          >
            {atamaDegisti ? "Değişiklikleri Kaydet" : "Güncel / Atama Kaydedildi"}
          </button>
        </form>
      );
    }
    return (
      <form className={formSinifi} onSubmit={atamayiKaydet}>
        <label>
          {/* 23 Eylul 2026 (Ege, "ileri düzey operasyon paneli" görsel
              revizyonu - ikonografi istegi): standalone /gise ekraninin
              geri kalani BILINCLI OLARAK eski duz CSS'te kaliyor (bkz. 22
              Eylul'deki not), ama Ege bu turda ozellikle bu uc etiketi
              adlandirdigi icin ikonlar plain-CSS dalinda da eklendi -
              Tailwind utility class'lari (text-slate-400) global olarak
              zaten yukleniyor, sadece bu 3 span'da kullanildi.
              */}
          <span className="inline-flex items-center gap-1">
            <Bus size={13} strokeWidth={2.2} className="text-slate-400" />
            Plaka Ata
          </span>
          <select value={atamaAracId} onChange={(e) => aracSeciminiGuncelle(e.target.value)}>
            <option value="">— seçilmedi —</option>
            {araclar.map((a) => (
              <option key={a.id} value={a.id}>
                {a.plaka}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="inline-flex items-center gap-1">
            <User size={13} strokeWidth={2.2} className="text-slate-400" />
            Kaptan (Şoför) Ata
          </span>
          <select value={atamaSoforId} onChange={(e) => setAtamaSoforId(e.target.value)}>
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
        <label>
          <span className="inline-flex items-center gap-1">
            <User size={13} strokeWidth={2.2} className="text-slate-400" />
            Muavin Ata
          </span>
          <select value={atamaMuavinId} onChange={(e) => setAtamaMuavinId(e.target.value)}>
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
        <button type="submit">Atamayı Kaydet</button>
      </form>
    );
  }

  // 22 Eylul 2026 (Ege: "hesap kes ve islemler hala kaydirmali sekilde
  // sayfanin altina gidiyor, koltuk haritasinin altinda degil de yanina
  // sag tarafina deneyelim bi de nasil durcak"): Hesap Kes butonu +
  // Islemler acilir menusu ayni JSX'i iki farkli yerde/duzende
  // kullanabilmek icin (kompakt modda koltuk haritasinin SAGINDA dikey bir
  // sutun, standalone /gise'de eskisi gibi koltuk haritasinin ALTINDA yatay
  // bir satir) atamaFormuGoster ile ayni desenle tek bir yardimci
  // fonksiyona cikarildi.
  // 22 Eylul 2026 (Ege, rakip bir SaaS'in acik/modern temasini ornek
  // gostererek, "Modern Butonlar ve Girdiler" istegi): eski .hesap-kes-
  // buton/.islemler-* custom CSS'ten Tailwind'e gecti. Bu fonksiyon HEM
  // kompakt (dikey sutun) HEM standalone /gise (yatay satir) modda AYNI
  // sekilde cagriliyor (sadece diski saran .operasyon-alt-eylemler-dikey /
  // .operasyon-alt-eylemler CSS'i pozisyonu degistiriyor) - yani bu
  // butonlarin modern gorunumu BILINCLI olarak iki tarafta da gecerli,
  // ayrica bir kompakt kosulu eklenmedi.
  function altEylemlerGoster(kucuk = false) {
    // 24 Eylul 2026, 2. tur (Ege: "orta panelin tepe barini TEK SATIRA
    // birlestir"): kompakt modun baslik satirinda (dar orta panel icinde,
    // saat rozetinin yaninda) bu iki buton standalone /gise'deki tam
    // genislikli halinden DAHA KUCUK olmali ki satir hicbir zaman ikinci
    // satira kirilmasin (flex-nowrap). `kucuk=true` cagrildiginda SADECE
    // Hesap Kes/Islemler butonlarinin kendi padding/font boyutu kuculuyor -
    // standalone /gise cagrisi (satir 2110 civari) hala `kucuk` GECMIYOR,
    // orada eskisi gibi buyuk kaliyorlar (orada yatay alan sikintisi yok).
    const butonSinifi = kucuk
      ? "rounded-md bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-blue-700"
      : "rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-blue-700";
    const islemlerButonSinifi = kucuk
      ? "flex h-full w-full items-center justify-center gap-1 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-sm transition-colors hover:bg-slate-50"
      : "flex h-full w-full items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-sm transition-colors hover:bg-slate-50";
    return (
      <>
        {/* 22 Eylul 2026, 2. ince ayar turu (Ege: "butonların renkleri...
            çok çiğ ve doygun kalmış, daha profesyonel indigo/kurumsal
            maviye çek"): emerald-600 -> blue-600. "Atamayı Kaydet" zaten
            indigo-600 idi, kasten aynı renk verilmedi (iki farklı eylem
            yan yana aynı renkte olunca ayırt edilmesi zorlaşır) - ikisi de
            aynı kurumsal mavi/indigo aile içinde kalıyor. */}
        <button type="button" onClick={hesapKesModaliniAc} className={butonSinifi}>
          Hesap Kes
        </button>
        <div className="relative" ref={islemlerRef}>
          <button
            type="button"
            onClick={() => setIslemlerAcik((acik) => !acik)}
            className={islemlerButonSinifi}
          >
            İşlemler <ChevronDown size={kucuk ? 12 : 14} strokeWidth={2} />
          </button>
          {islemlerAcik &&
            createPortal(
              // 22 Eylul 2026 + 30 Eylul 2026 (Kurumsal SaaS ince ayar):
              // kapsayici overflow-hidden + rounded-md ile kendi ic kose
              // yuvarlamasini yonetiyor, butonlarin KENDI rounded-md'si/gap'i
              // yok (edge-to-edge, klasik dropdown deseni). 30 Eylul'de kesin
              // class listesi verildi: bg-white + shadow-lg + border-gray-100,
              // standart ogeler text-gray-800 + hover:bg-gray-50 (eskiden
              // slate-700/slate-50 + hover:text-indigo-600 vardi, kaldirildi).
              // "Seferi İptal Et" tek kritik/destructive islem - digerlerinden
              // ust-cizgiyle ayrisiyor, text-red-600 + hover:bg-red-50.
              // 4 Ekim 2026 (kirpilma duzeltmesi, bkz. islemlerPanelRef
              // tanimindaki ust yorum): `absolute right-0 mt-2` yerine artik
              // portal'a tasindigi icin `position:fixed` + yukarida
              // hesaplanan `islemlerKonum` kullaniliyor - gorsel sonuc
              // (butonun hemen altinda, sag kenari hizali) AYNI kaldi.
              <div
                ref={islemlerPanelRef}
                style={{ position: "fixed", top: islemlerKonum.top, left: islemlerKonum.left }}
                className="z-[110] w-48 overflow-hidden rounded-md border border-gray-100 bg-white shadow-lg"
              >
                <button
                  type="button"
                  onClick={() => {
                    setAktifSekme("rezervasyonlar");
                    setIslemlerAcik(false);
                  }}
                  className="w-full px-4 py-2 text-left text-sm text-gray-800 transition-colors hover:bg-gray-50"
                >
                  Rezervasyonlar
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAktifSekme("kargo");
                    setIslemlerAcik(false);
                  }}
                  className="w-full px-4 py-2 text-left text-sm text-gray-800 transition-colors hover:bg-gray-50"
                >
                  Kargolar
                </button>
                {sahipMi && (
                  <button
                    type="button"
                    onClick={() => {
                      setAktifSekme("uetds");
                      setIslemlerAcik(false);
                    }}
                    className="w-full px-4 py-2 text-left text-sm text-gray-800 transition-colors hover:bg-gray-50"
                  >
                    U-ETDS Bildirimleri
                  </button>
                )}
                {seferYonetebilirMi && seciliSefer?.durum !== "iptal" && (
                  <button
                    type="button"
                    onClick={() => {
                      setSeferIptalFormAcik(true);
                      setIslemlerAcik(false);
                    }}
                    className="w-full border-t border-slate-100 px-4 py-2 text-left text-sm text-red-600 transition-colors hover:bg-red-50"
                  >
                    Seferi İptal Et
                  </button>
                )}
              </div>,
              document.body
            )}
        </div>
      </>
    );
  }

  return (
    // 22 Eylul 2026 (Ege, "Seferi İptal Et" beyaz ekran hatasi icin "hata
    // sınırları" istegi): butun render agaci artik HataSiniri (React Error
    // Boundary) ile sarili - herhangi bir alt bilesende yakalanmamis bir
    // hata olursa artik butun sayfa cokup beyaz ekrana dusmuyor, yerine
    // HataSiniri'nin dusen ekrani gosteriliyor.
    <HataSiniri>
      <div className={kompakt ? "operasyon-merkezi-kompakt" : ""}>
      {!kompakt && (
        <div className="form-butonlari-yatay" style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
          <div>
            <h1>Sefer Operasyon Merkezi</h1>
            <p className="bilgi-notu">
              Bir sefer seçin - koltuk haritası, bilet satışı, rezervasyon, kargo,
              araç/kaptan ataması ve U-ETDS bildirim geçmişi bu sefer için tek
              ekranda. Genel/tüm seferler arası kargo takibi ve U-ETDS denetimi
              ayrı sayfalarda (Kargo, Ayarlar) korunmaya devam ediyor.
            </p>
          </div>
          {seferYonetebilirMi && (
            <button type="button" className="birincil-buton" onClick={seferEkleModaliniAc}>
              + Sefer Ekle
            </button>
          )}
        </div>
      )}

      {hata && <p className="hata-mesaji">{hata}</p>}
      {basariMesaji && <p className="basari-mesaji">{basariMesaji}</p>}

      {iptalBildirimi && (
        <div className="mb-3 flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 p-3">
          <AlertTriangle size={18} strokeWidth={2} className="mt-0.5 shrink-0 text-amber-500" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-amber-800">Sefer iptal edildi</p>
            <p className="text-sm text-amber-700">
              {iptalBildirimi.etkilenenSayisi} satılmış bilet için yolcuyla iletişime geçilmesi gerekiyor.
            </p>
          </div>
          <Link
            to="/satis/iade-degisim"
            className="shrink-0 rounded-md bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-amber-700"
            onClick={() => setIptalBildirimi(null)}
          >
            Listeye Git
          </Link>
          <button
            type="button"
            onClick={() => setIptalBildirimi(null)}
            className="shrink-0 rounded-md p-1 text-amber-500 transition-colors hover:bg-amber-100"
            aria-label="Kapat"
          >
            ×
          </button>
        </div>
      )}

      {yukleniyor && <p>Yükleniyor...</p>}
      {!yukleniyor && seferler.length === 0 && (
        <p className="bilgi-notu">
          {kompakt
            ? "Henüz planlanmış bir sefer yok."
            : 'Henüz planlanmış bir sefer yok - sağ üstten "+ Sefer Ekle" ile başlayın.'}
        </p>
      )}

      <div className="operasyon-merkezi-govde">
        <div className={`operasyon-sol-panel${kompakt ? " min-h-0 overflow-y-auto" : ""}`}>
          {/* 22 Eylul 2026 (Ege, rakip bir SaaS'in acik/modern temasini ornek
              gostererek): .sefer-sidebar/.sefer-satiri* custom CSS'ten
              Tailwind'e gecti - daha ferah dolgu/bosluk, kart bazli sefer
              satirlari (bkz. yukaridaki seferSatiriOlustur). kompakt (Ana
              Sayfa) modda eskiden `.operasyon-merkezi-kompakt .sefer-sidebar`
              CSS override'i daha siki dolgu + max-height kilidini kapatiyordu -
              artik ayni secim burada `kompakt` prop'una gore dogrudan
              yapiliyor. */}
          <div
            className={`flex flex-col rounded-xl border border-slate-200 bg-white shadow-sm ${
              kompakt ? "gap-1.5 p-2.5" : "max-h-[80vh] gap-3 overflow-y-auto p-4"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-slate-900">Seferler</h2>
              {kompakt && seferYonetebilirMi && (
                <button
                  type="button"
                  onClick={seferEkleModaliniAc}
                  className="flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-600 shadow-sm transition-colors hover:bg-indigo-100"
                >
                  <Plus size={13} strokeWidth={2.5} />
                  Ekle
                </button>
              )}
            </div>

            {/* 23 Eylul 2026, 5. tur (Ege ekran goruntusuyle: "oklardaki
                griligi begenmedim daha guzel bir renk yap"): bu iki butonun
                acik gri/kalin native tarayici gorunumu ("bezel") aslinda bir
                tasarim tercihi degil, bir eksiklikti - `corePlugins.preflight:
                false` oldugu icin (bkz. tailwind.config.js) `<button>`
                elemanlari ACIKCA bir arkaplan/kenarlik VERILMEDIGI surece
                Safari'nin varsayilan gri dugme gorunumunu koruyor; bu iki
                butonda sadece hover:bg-slate-200 vardi, DINLENME halinde
                hicbir arkaplan/appearance-none set edilmemisti. `appearance-
                none border-0 bg-transparent` ile native gorunum tamamen
                kaldirildi, ikon rengi de notr griden markanin indigo
                vurgusuna (text-slate-400 -> hover'da indigo-50/indigo-600)
                cekildi - digerlerinde (+ Ekle butonu gibi) zaten kullanilan
                aile ile tutarli. */}
            <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1">
              <button
                type="button"
                onClick={() => setSeciliGun((g) => gunEkle(g, -1))}
                aria-label="Önceki gün"
                className="flex appearance-none items-center justify-center rounded-md border-0 bg-transparent p-1 text-slate-400 transition-colors hover:bg-indigo-50 hover:text-indigo-600"
              >
                <ChevronLeft size={16} strokeWidth={2.2} />
              </button>
              <span className="flex items-center gap-1.5 text-sm font-semibold text-slate-600">
                <Calendar size={14} strokeWidth={2.2} className="text-slate-400" />
                {gunEtiketiUzun(seciliGun)}
              </span>
              <button
                type="button"
                onClick={() => setSeciliGun((g) => gunEkle(g, 1))}
                aria-label="Sonraki gün"
                className="flex appearance-none items-center justify-center rounded-md border-0 bg-transparent p-1 text-slate-400 transition-colors hover:bg-indigo-50 hover:text-indigo-600"
              >
                <ChevronRight size={16} strokeWidth={2.2} />
              </button>
            </div>

            {gunSeferleri.length === 0 && (
              <p className="py-2 text-center text-sm text-slate-400">Bu tarihte planlanmış sefer yok.</p>
            )}
            {gecmisSeferler.length > 0 && (
              <div className="flex flex-col gap-1.5">
                <div className="text-[11px] font-bold uppercase tracking-wide text-slate-400">
                  {gecmisSeferler.length} GEÇMİŞ SEFER
                </div>
                {gecmisSeferler.map((s) => seferSatiriOlustur(s, "gecmis"))}
              </div>
            )}
            {yaklasanSeferler.length > 0 && (
              <div className="flex flex-col gap-1.5">
                <div className="text-[11px] font-bold uppercase tracking-wide text-slate-400">YAKLAŞAN</div>
                {yaklasanSeferler.map((s) => seferSatiriOlustur(s, "yaklasan"))}
              </div>
            )}
          </div>

          {/* 21 Eylul 2026 (Ege: "atama ekranini seferler kisminin altina
              koy, koltuk haritasi tam sigsin"): Plaka/Kaptan/Muavin atama
              formu orta panelden buraya tasindi - Seferler listesinin hemen
              altinda. .atama-formu KENDI dogal dikey (flex-column) duzenini
              kullaniyor artik (eskiden orta panelde .form-butonlari-yatay ile
              yatay zorlanmisti, dar sol panelde buna gerek yoktu/sigmiyordu).
              22 Eylul 2026: bu SADECE standalone /gise'de gecerli artik -
              kompakt (Ana Sayfa) modda atama formu orta panelde, koltuk
              haritasinin ustunde (bkz. asagida, Oasis'in Ana Sayfa duzenine
              gore) - bkz. dosya basindaki atamaFormuGoster() notu. */}
          {!kompakt && seciliSeferId && seciliSefer && seferYonetebilirMi && (
            <div className="operasyon-atama-paneli">
              <h3>Atama</h3>
              {atamaFormuGoster("atama-formu")}
              {atamaMesaji && <p className="basari-mesaji">{atamaMesaji}</p>}
              {atamaHata && <p className="hata-mesaji">{atamaHata}</p>}
            </div>
          )}

          {/* 19 Eylul 2026 (Ege: "toplam koltuk falan ustuste binmis, onlari
              dikey sekilde seferlerin altina/sol tarafa eklesen"): bu 5 ozet
              kart eskiden orta panelde yatay bir sirada, sag panel
              genisleyince sikisip ustuste binmeye basladi - artik sol
              panelde, seferler listesinin altinda dikey bir liste. */}
          {seciliSeferId && seciliSefer && (
            <div className="operasyon-ozet-dikey">
              <div className="operasyon-ozet-satiri">
                <span className="operasyon-ozet-etiket">
                  <span className="ozet-nokta" style={{ background: "#1f4e78" }} />
                  Toplam Koltuk
                </span>
                <strong>{toplamKoltuk}</strong>
              </div>
              <div className="operasyon-ozet-satiri">
                <span className="operasyon-ozet-etiket">
                  <span className="ozet-nokta" style={{ background: "#16a34a" }} />
                  Boş
                </span>
                <strong>{bosKoltuk}</strong>
              </div>
              <div className="operasyon-ozet-satiri">
                <span className="operasyon-ozet-etiket">
                  <span className="ozet-nokta" style={{ background: "#7c3aed" }} />
                  Rezerve
                </span>
                <strong>{rezerveKoltuk}</strong>
              </div>
              <div className="operasyon-ozet-satiri">
                <span className="operasyon-ozet-etiket">
                  <span className="ozet-nokta" style={{ background: "#d97706" }} />
                  Kilitli
                </span>
                <strong>{kilitliKoltuk}</strong>
              </div>
              <div className="operasyon-ozet-satiri">
                <span className="operasyon-ozet-etiket">
                  <span className="ozet-nokta" style={{ background: "#dc2626" }} />
                  Satıldı
                </span>
                <strong>{satilanKoltuk}</strong>
              </div>
            </div>
          )}

          {/* 1 Ekim 2026 (Ege, ekran goruntusuyle: "atama ekrani istedigim
              yere gelmemis, Toplam Koltuk/Bos/... kutusunun ALTINA yeni bir
              kutu acilsin, o kutuda SADECE atama islemleri olsun"): kompakt
              (Ana Sayfa) modda atama formu artik BURADA - standalone
              /gise'nin zaten kullandigi AYNI `.operasyon-atama-paneli` kart
              stili, ozet kutusunun hemen altinda, sol panelde. Onceki iki
              deneme (orta panelde koltuk haritasinin ustunde / altinda)
              TERK EDILDI - bu yuzden orta panelde artik SADECE koltuk
              haritasi var (tekrar tek flex-1/scrollable cocuk, bkz. yukarida). */}
          {kompakt && seciliSeferId && seciliSefer && seferYonetebilirMi && (
            <div className="operasyon-atama-paneli">
              <h3>Atama</h3>
              {atamaFormuGoster("atama-formu")}
              {atamaMesaji && <p className="basari-mesaji">{atamaMesaji}</p>}
              {atamaHata && <p className="hata-mesaji">{atamaHata}</p>}
            </div>
          )}
        </div>

        <div className={`operasyon-orta-panel${kompakt ? " min-h-0 overflow-hidden" : ""}`}>
          {!seciliSeferId && (
            // 23 Eylul 2026, 2. tur (Ege: beyaz kartlar ekranin altina kadar
            // uzanmiyor): `flex-1` eklendi - .operasyon-orta-panel bir flex
            // column (index.css), bu kart TEK cocuguysa (sefer secili
            // degilken hep boyle) kalan tum yuksekligi doldurur.
            <div className={`flex-1 rounded-xl border border-slate-100 bg-white shadow-sm ${kompakt ? "p-3.5" : "p-5"}`}>
              <p className="bilgi-notu">Soldan bir sefer seçin.</p>
            </div>
          )}

          {seciliSeferId && seciliSefer && (
            <>
              {/* 21 Eylul 2026 (Ege: "koltuk haritası başlığı ve açıklaması
                  gereksiz yer kaplıyor, direkt silersen yer kalır; sefer
                  başlığıyla koltuk haritası ayrı kutu değil de birleşik
                  ama aralarında ince bir çizgi olsun istiyorum"): iki ayrı
                  kutu TEK kutuya birlesti - .operasyon-koltuk-bolumu (asagida
                  Tailwind border-top ile) ince bir ust cizgiyle ayiriyor.
                  "Koltuk Haritasi" basligi + aciklama metni SADECE kompakt
                  (Ana Sayfa) modda gizli - standalone /gise sayfasinda hala
                  gorunuyor (oradaki alan kisitli degil).
                  22 Eylul 2026, 2. ince ayar turu ("border fatigue" +
                  baslik tipografisi): dis kutu eski .ayarlar-paneli'den
                  (global, diger sayfalarda hala kullaniliyor - ORAYA
                  dokunulmadi) dogrudan Tailwind'e gecti, cok ince
                  border-slate-100 + shadow-sm ile (koyu border-slate-200
                  yerine) - sag/sol paneldeki kartlarla ayni yumusak dil.
                  Baslik da tek duz metin yerine hiyerarsik parcalara
                  ayrildi: sehirler buyuk/koyu + ok ikonu, tarih kucuk gri,
                  saat vurgulu bir rozet icinde (degerler yukarida
                  hazirlaniyor: seciliSeferKalkis/Varis/Saati/Tarihi). */}
              {/* 23 Eylul 2026, 2. tur (Ege: beyaz kartlar ekranin altina
                  kadar uzanmiyor, alt tarafta devasa bosluklar kaliyor):
                  `flex-1` eklendi - .operasyon-orta-panel flex column
                  (index.css) icinde bu kart, standalone modda
                  .operasyon-alt-eylemler ile birlikte iki cocuktan biri;
                  flex-1 sayesinde SADECE bu kart buyuyor, alt-eylemler
                  (Hesap Kes/Islemler satiri) kendi dogal boyunda kalip en
                  altta sabit duruyor. Kompakt modda zaten tek cocuk oldugu
                  icin kalan tum yuksekligi doldurur. */}
              {/* 30 Eylul 2026 (Ege, "Kompakt Operasyon Modu" 2. tur):
                  kompaktta bu kart artik KENDI ic flex-column'u (`flex
                  min-h-0 flex-1 flex-col`) - alttaki koltuk haritasi
                  sarmalayicisi (`flex-1 overflow-y-auto`) sayesinde SADECE
                  koltuk alani esner/gerekirse kendi icinde kayar, baslik/
                  atama formu satirlari hep sabit/tam gorunur kalir.
                  Standalone /gise (kompakt=false) eski `flex-1 p-5` halinde
                  DOKUNULMADAN kaldi. */}
              <div
                className={`rounded-xl border border-slate-100 bg-white shadow-sm ${
                  kompakt ? "flex min-h-0 flex-1 flex-col p-2.5" : "flex-1 p-5"
                }`}
              >
                {/* 24 Eylul 2026 (Ege: "plaka rozeti kendi basina koca bir
                    satir kaplayip koltuklari asagi itiyor, onu en ustteki
                    baslik satirina tasi, dikey alandan tasarruf et"): plaka
                    rozeti (eskiden asagida, "arac atanmadi" uyarisinin
                    yerine gecen AYRI bir satirdi - bkz. asagidaki eski yorum
                    kalintisi) artik BURADA, baslik satirinin SOL grubunun
                    icinde, guzergah+tarih'in hemen yaninda - `justify-
                    between` sayesinde saat rozeti hala en sagda. Kendi CSS
                    class'inin (`.arac-plaka-etiketi`, index.css) varsayilan
                    dikey margin'i (`0.5rem 0 0.75rem 0` / kompakt `0.35rem
                    0 0.5rem 0`) BURADA ISTENMIYOR (satir ici hizalamayi
                    bozar) - `!m-0` ile eziliyor, aradaki bosluk artik
                    disaridaki flex satirinin kendi `gap-3`'unden geliyor. */}
                {/* 24 Eylul 2026, 6. tur (Ege: "5. tur denemesi de bozdu,
                    daha once begendigim ferah/bloklu STABIL hale kesin
                    olarak geri donuyoruz - 3 net satir"): 5. tur (baslik+
                    butonlar ayni satirda, plaka+saat ikinci satirda,
                    grid-cols-4 form) HIC COMMIT EDILMEDEN bu yapiya geri
                    alindi. Kompakt daldaki 3 satir ARTIK: (1) SADECE
                    baslik, baska HICBIR SEY yok; (2) `justify-between` -
                    SOLDA sadece plaka rozeti, SAGDA saat+Hesap Kes+
                    Islemler; (3) atama formu (asagida, grid-cols-2 2x2'ye
                    GERI DONDU). Standalone /gise'nin tek-satirlik hali
                    (asagida, !kompakt dalinda) yine DOKUNULMADAN korundu. */}
                {kompakt ? (
                  <>
                    {/* 28 Eylul 2026, 2. tur (Ege, "Sefer Cirosunun
                        Vurgulanmasi" istegi): ciroRozeti basligin AYNI
                        satirinda, en sagda - justify-between ile. */}
                    <div className="flex w-full items-baseline justify-between gap-2">
                      {/* 1 Ekim 2026 (Ege: "yukarida tarih oldugundan sefer tam
                          belli olmuyor, Afyonkarahisar yazisi kesiliyor,
                          yeterli alanimiz var rahatca sigdirabilirsin"):
                          `overflow-hidden`/`truncate` kaldirildi - guzergah
                          adi artik hicbir zaman kirpilmiyor. */}
                      <h2 className="flex min-w-0 flex-1 items-baseline gap-1.5 text-lg font-bold text-slate-800">
                        <span className="inline-flex items-center gap-1">
                          {seciliSeferVaris ? (
                            <>
                              {seciliSeferKalkis}
                              <ArrowRight size={14} strokeWidth={2.5} className="inline-block shrink-0 text-slate-400" />
                              {seciliSeferVaris}
                            </>
                          ) : (
                            seciliSeferKalkis
                          )}
                        </span>
                        <span className="shrink-0 whitespace-nowrap text-sm font-normal text-slate-400">
                          {seciliSeferTarihi}
                        </span>
                      </h2>
                      {ciroRozeti}
                    </div>

                    {/* 24 Eylul 2026, 7. tur (Ege, ekran goruntusuyle:
                        "birkac prompt once boyle yapmistin, buna geri
                        don"): Ege'nin gosterdigi goruntude plaka rozeti
                        saat/butonlarla AYNI satirda degil, KENDI BASINA
                        ayri bir satirda duruyordu (justify-between ile tek
                        satirda birlestirme - bir onceki commit, 3e3adc8 -
                        TERK EDILDI). Artik plaka kendi satirinda (varsa),
                        saat+Hesap Kes+Islemler onun ALTINDA ayrica kendi
                        satirinda, sola yasli bir kume (`justify-between`
                        yok, sadece `gap-2`). */}
                    {/* 1 Ekim 2026 (Ege: "plaka kismi alt satira cok yakin,
                        uste de cok uzak, ortalamayi unutma"): basliktan
                        plakaya (mt-2) ve plakadan saat satirina (mt-2)
                        gidecek bosluklar ESITLENDI - eskiden ikisi de mt-1
                        idi ama baslik satirinin kendi (daha buyuk font)
                        satir yuksekligi, plakayi gorsel olarak asagiya
                        yakin gosteriyordu. */}
                    {seciliSefer.arac_id && (
                      <div className="mt-2 shrink-0 whitespace-nowrap">
                        <div className="arac-plaka-etiketi !m-0">
                          <span className="arac-plaka-serit">TR</span>
                          <span className="arac-plaka-metni">
                            {araclar.find((a) => a.id === seciliSefer.arac_id)?.plaka || "—"}
                          </span>
                        </div>
                      </div>
                    )}
                    <div className="mt-2 flex w-full flex-wrap items-center gap-2">
                      <span className="shrink-0 whitespace-nowrap rounded-md bg-slate-100 px-3 py-1 text-sm font-semibold text-slate-700">
                        {seciliSeferSaati}
                      </span>
                      {altEylemlerGoster(true)}
                    </div>
                  </>
                ) : (
                  <div className="flex w-full items-center justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <h2 className="flex min-w-0 items-center gap-1.5 truncate text-base font-bold text-slate-800 md:text-lg">
                        {seciliSeferVaris ? (
                          <>
                            <span className="truncate">{seciliSeferKalkis}</span>
                            <ArrowRight size={14} strokeWidth={2.5} className="shrink-0 text-slate-400" />
                            <span className="truncate">{seciliSeferVaris}</span>
                          </>
                        ) : (
                          <span className="truncate">{seciliSeferKalkis}</span>
                        )}
                        <span className="shrink-0 whitespace-nowrap text-sm font-normal text-slate-400">
                          {seciliSeferTarihi}
                        </span>
                      </h2>
                      {seciliSefer.arac_id && (
                        <div className="shrink-0 whitespace-nowrap">
                          <div className="arac-plaka-etiketi !m-0">
                            <span className="arac-plaka-serit">TR</span>
                            <span className="arac-plaka-metni">
                              {araclar.find((a) => a.id === seciliSefer.arac_id)?.plaka || "—"}
                            </span>
                          </div>
                        </div>
                      )}
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <span className="shrink-0 whitespace-nowrap rounded-md bg-slate-100 px-3 py-1 text-sm font-semibold text-slate-700">
                        {seciliSeferSaati}
                      </span>
                      {ciroRozeti}
                    </div>
                  </div>
                )}
                {!seciliSefer.arac_id && (
                  <p className="uyari-etiketi">Bu sefere henüz araç atanmadı.</p>
                )}

                {/* 1 Ekim 2026 (Ege: "atama kismini koltuk haritasinin
                    ALTINA tasi - boylece yukarida acilan bosluk koltuk
                    haritasina/lejantina gidip scroll'suz sigsin"): atama
                    formu burada (koltuk haritasinin USTUNDE) render
                    EDILMIYOR artik - asagida, koltuk haritasindan SONRA,
                    kompakt dalinin icinde render ediliyor. Bkz. asagidaki
                    yeni yorum. */}

                {/* Koltuk haritasinin altta/yanda konumlandirilmasi 22
                    Eylul'de birkac tur degisti (once alt alta, sonra
                    Hesap Kes/Islemler'i yaninda dar bir `w-44` sutunda
                    gosterecek sekilde). 24 Eylul 2026 (Ege: "Hesap Kes/
                    Islemler orta panelin sag boslugunda yatayda cok fazla
                    yer isgal ediyor, onlari basliktaki satira tasi, koltuk
                    haritasi kendi dar panelinde ortalanmis (mx-auto)
                    kalsin"): o `w-44` yan sutun TAMAMEN KALDIRILDI - Hesap
                    Kes/Islemler artik yukarida, baslik satirinda (saat
                    rozetinin yaninda); koltuk haritasi artik tam genislikte
                    tek bir satirda, kendi icinde `mx-auto` ile ortalaniyor
                    (orta panel de asagida index.css'te daraltildigi icin
                    bu artik dogal olarak dar/kompakt bir alan). Standalone
                    /gise'de bu deneyim degismedi - orada Hesap Kes/Islemler
                    hala koltuk haritasinin altinda, tam genislikte
                    (`.operasyon-alt-eylemler`, orada yatay alan sikintisi
                    yok). */}
                {/* 24 Eylul 2026, 3. tur (Ege: "koltuk haritasinin
                    ustundeki dis bosluklari tamamen sifirla"): mt-3 pt-3 ->
                    mt-0 pt-1 (ust cizgiyi tamamen bitistirmemek icin sadece
                    1 birimlik pt birakildi, mt tamamen kaldirildi). */}
                {/* 30 Eylul 2026 (Ege, "Kompakt Operasyon Modu" 2. tur):
                    ilk versiyon - koltuk haritasi `flex-1 overflow-y-auto`
                    ile KALAN alani dolduruyordu, atama formu USTTE sabitti.
                    1 Ekim 2026 (Ege, ekran goruntusuyle: koltuk haritasi +
                    lejant hala scroll gerektiriyordu - "atama kismini koltuk
                    durumlarinin altina tasi, yukarida acilan bosluk koltuk
                    haritasina gitsin"): roller TERS CEVRILDI. Koltuk haritasi
                    artik `shrink-0` - HER ZAMAN kendi dogal/tam boyutunda
                    render edilir, hicbir zaman kendi ici kaydirmaya
                    ZORLANMAZ (garanti tam gorunurluk - Ege'nin istedigi asil
                    sonuc buydu). Atama formu artik koltuk haritasinin
                    ALTINDA, `min-h-0 flex-1 overflow-y-auto` rolunu O
                    devraldi - alan gercekten yetmezse (3 basit select
                    alani oldugu icin pratikte pek olasi degil) sadece O
                    kendi icinde kayar, koltuk haritasinin onune GECMEZ. */}
                {kompakt ? (
                  <div className="mt-0 min-h-0 flex-1 overflow-y-auto border-t border-slate-100 pt-1">
                    {/* 1 Ekim 2026 (Ege: "kutuda bos alan kaldi, koltuk
                        haritasini buyutebilirsin"): max-w-xs (320px) ->
                        max-w-sm (384px), KoltukHaritasi.jsx'teki hucre/
                        bosluk buyumesiyle birlikte yatay bos alan azaldi. */}
                    <div className="mx-auto max-w-sm">
                      {koltuklar && (
                        <KoltukHaritasi
                          koltuklar={koltuklar}
                          sinifBelirle={koltukSinifiBelirle}
                          onKoltukTiklandi={koltukTiklandi}
                          kompakt
                        />
                      )}
                      {!koltuklar && seciliSefer.arac_id && <p>Yükleniyor...</p>}
                    </div>
                  </div>
                ) : (
                  <>
                    {koltuklar && (
                      <div className="mt-4 border-t border-slate-100 pt-4">
                        <h2 className="text-base font-bold text-slate-900">Koltuk Haritası</h2>
                        <p className="bilgi-notu">
                          Boş bir koltuğa tıklayın - "Bilet Kes" ya da "Rezervasyon
                          Oluştur" seçebilirsiniz. Satılmış (gri) bir koltuğa
                          tıklarsan bilet bilgisini görürsün. Rezerve (mor)
                          koltuklar Rezervasyonlar sekmesinden yönetilir.
                        </p>
                        <KoltukHaritasi
                          koltuklar={koltuklar}
                          sinifBelirle={koltukSinifiBelirle}
                          onKoltukTiklandi={koltukTiklandi}
                        />
                      </div>
                    )}
                    {!koltuklar && seciliSefer.arac_id && (
                      <div className="mt-4 border-t border-slate-100 pt-4">
                        <p>Yükleniyor...</p>
                      </div>
                    )}
                  </>
                )}
              </div>

              {/* 21 Eylul 2026 (Ege, Oasis'in koltuk haritasi altindaki
                  Hesap Kes/Islemler satirini istedi): "Hesap Kes" bu sefere
                  ait bilet+kargo kayitlarindan anlik hesaplanan bir ozet acar
                  (bkz. asagidaki modal). "Islemler" acilir menusu - sidebar
                  flyout'uyla AYNI gorsel dil (koyu zemin) - zaten var olan
                  sekmelere kisayol + Seferi Iptal Et (POST /seferler/{id}/
                  iptal, Hafta 21'den beri hazirdi, hic frontend'e
                  baglanmamisti). Oasis'teki Seferi Kopyala/Toplu SMS/Plaka
                  Degistir/Toplu Transfer/Dokumler gibi maddeler bilincli
                  olarak eklenmedi - hicbirinin karsiligi bir backend ucu yok,
                  sahte bir buton koymak yerine ATLANDI. 22 Eylul 2026: bu
                  blok artik SADECE standalone /gise'de render ediliyor -
                  kompakt modda ayni JSX yukarida koltuk haritasinin saginda
                  gosteriliyor. */}
              {!kompakt && (
                <div className="operasyon-alt-eylemler">{altEylemlerGoster()}</div>
              )}
            </>
          )}
        </div>

        {/* 22 Eylul 2026, 2. ince ayar turu ("border fatigue" geri
            bildirimi): .operasyon-sag-panel custom CSS'ten Tailwind'e
            gecti - koyu border-slate-200 yerine cok ince border-slate-100
            + shadow-sm, sol paneldeki Seferler karti ve ustteki sefer
            basligi kartiyla AYNI yumusak dil. */}
        {/* "operasyon-sag-panel" sinifi gorsel bir stil TASIMIYOR artik
            (onceki background/border/padding/shadow Tailwind'e tasindi,
            asagida) - SADECE index.css'teki
            ".operasyon-sag-panel .rapor-tablosu th/td" (bu panele ozel
            daha ferah tablo satiri araligi) icin bir kanca olarak
            birakildi, silinmedi. */}
        {/* 25 Eylul 2026 (Ege, "KESIN CSS COZUMU" istegi - onceki iki turun
            grid-satirini `min-height`/`align-items:stretch` ile dolayli
            olarak buyutme yaklasimi Ege'nin ekraninda hala yetersizdi):
            artik dolayli degil, DOGRUDAN bu karta (en dis beyaz kutuya)
            `min-h-[calc(100vh-250px)]` veriliyor - grid'in/ebeveynin nasil
            boyutlandigina bagli kalmadan panel HER ZAMAN en az bu kadar
            yuksek. `h-full` de KORUNDU (grid satiri daha da uzunsa - orta
            koltuk haritasi kartindan - `align-items:stretch` sayesinde
            panel ONA da uzayabiliyor, min-height sadece bir TABAN).
            Kompakt (Ana Sayfa widget'i) modda BU YENI taban KASITLI OLARAK
            uygulanmiyor - o mod zaten `.operasyon-merkezi-govde`'nin grid
            satirindan (align-items:stretch + min-height, yukarida index.css
            ~satir 1591) yeterli bir yukseklik miras aliyor, Ege'nin bu turki
            sikayeti standalone /gise sayfasiyla ilgiliydi.

            28 Eylul 2026 (Ege, "Biletler tablosu erken kesiliyor" - kritik
            arayuz hatasi raporu): kompakt moddaki eski `max-h-[46vh]` sinirini
            (index.css .operasyon-merkezi-kompakt .tab-panel-icerik) veren
            kural TAMAMEN KALDIRILDI - grid satiri zaten gercek/kesin bir
            yukseklik veriyordu, o 46vh sadece .tab-panel-icerik'i bu gercek
            yukseklikten cok daha erken kesip altinda bos alan birakiyordu.
            Detay icin bkz. index.css'teki ayni tarihli not. */}
        <div
          className={`operasyon-sag-panel flex h-full flex-col rounded-xl border border-slate-100 bg-white shadow-sm ${
            kompakt ? "min-h-0 gap-3 p-3.5" : "min-h-[calc(100vh-250px)] gap-4 p-5"
          }`}
        >
          {/* 22 Eylul 2026, 3. ince ayar turu (Ege: "sağ üst sekmeler basit
              alti cizgili duruyor, modern bir hap/pill tasarimina gecir"):
              .sekme-cubugu/.sekme-butonu (asagidaki ikinci - UETDS ic filtre
              - kullanimda hala gecerli, ORAYA DOKUNULMADI) yerine burada
              dogrudan Tailwind "segmented control" - gri hap kapsayici
              icinde, aktif sekme beyaz+golgeli+indigo yazi.
              22 Eylul 2026, 4. ince ayar turu (Ege: "kapsayicinin grisi hala
              agir/camurlu duruyor"): bg-slate-100/70 -> duz bg-slate-100
              (opacity modifier kaldirildi, daha temiz/hafif ton), pasif
              sekmeye ayrica ACIKCA bg-transparent verildi (once implicit
              transparan idi, artik Ege'nin spesifikasyonuyla birebir).
              23 Eylul 2026, 2.-3. tur (kondanse): sekmeler once yatay
              kaydirmayla (`overflow-x-auto` + gizli scrollbar,
              `.sekme-kaydirici`) tek satirda tutulmaya calisildi - dar
              ekranda kirilmasin diye.
              24 Eylul 2026 (Ege, "sag panele 2 yeni sekme" turu - 40-50 yas
              arasi saha personeli kullanacagi icin ACIKCA belirtildi:
              "gizli menuler veya yatay kaydirma UX acisindan kesinlikle
              uygun degil, her sey gorunur olmali"): bu, bir onceki turun
              yatay-kaydirma yaklasimini DOGRUDAN TERSINE CEVIRIYOR - artik
              6 sekme var (2 yenisiyle), yatay kaydirmak yerine sigmayan
              sekmeler ACIKCA alt satira gecsin isteniyor. `flex-nowrap` +
              `whitespace-nowrap` + `overflow-x-auto` KALDIRILDI, yerine
              `flex-wrap` + satirlar arasi `gap-y-2` geldi - artik butun
              sekmeler HER ZAMAN aninda gorunur, hicbir tanesi kaydirmayla
              gizlenmiyor. `.sekme-kaydirici` (index.css) artik JSX'te
              KULLANILMIYOR (dead, not birakildi). */}
          {/* 24 Eylul 2026, 2. tur (Ege: "sekmeler cok sisman, koltuk
              haritasi 30. koltukta kesiliyor"): wrap davranisi (bir onceki
              tur) korunuyor ama sekmeler kendi ici cok daha kompakt -
              px-3 py-2 -> px-2.5 py-1.5, text-sm -> text-xs, satir arasi
              bosluk gap-y-2 -> gap-y-1, ikon 14 -> 13. */}
          <div className="flex w-full max-w-full flex-wrap items-center gap-x-1 gap-y-1 self-start rounded-lg bg-slate-100 p-1">
            {gorunurSekmeler.map((sekme) => (
              <button
                key={sekme.anahtar}
                type="button"
                onClick={() => setAktifSekme(sekme.anahtar)}
                className={
                  aktifSekme === sekme.anahtar
                    ? "flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md bg-white px-2.5 py-1.5 text-xs font-semibold text-indigo-600 shadow-sm transition-all"
                    : "flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md bg-transparent px-2.5 py-1.5 text-xs font-medium text-slate-500 transition-all hover:bg-slate-200/50 hover:text-slate-700"
                }
              >
                <sekme.Ikon
                  size={13}
                  strokeWidth={2.2}
                  className={aktifSekme === sekme.anahtar ? "text-indigo-500" : "text-slate-400"}
                />
                {sekme.etiket}
              </button>
            ))}
          </div>

          {!seciliSeferId && <p className="bilgi-notu">Bir sefer seçince detaylar burada görünecek.</p>}

          {/* 23 Eylul 2026 (Ege, "ileri düzey operasyon paneli" görsel
              revizyonu - "sağ taraftaki Biletler/Rezervasyonlar
              sekmelerinin hemen altına... geniş ve modern bir arama
              çubuğu ekle" istegi): sadece bu iki sekmede gorunuyor, Kargo/
              U-ETDS'de arama istenmedi. Filtreleme mantigi yukarida
              (gorunurBiletler/gorunurRezervasyonlar), burada sadece giris
              alani. */}
          {/* 23 Eylul 2026, 2. tur (Ege ekran goruntusuyle: "arama cubugu
              alttaki tabloya cok yapisik duruyor"): kapsayiciya `mb-4`
              eklendi - tablo/bos-durum kartinin USTUNDE nefes alan bir
              bosluk birakiyor. */}
          {seciliSeferId && (aktifSekme === "biletler" || aktifSekme === "rezervasyonlar") && (
            <div className="relative mb-4">
              {/* 23 Eylul 2026, 4. tur (Ege ekran goruntusuyle: "buyutec
                  yerine hala duz 'Q' harfi cikiyor") - bir onceki turde
                  lucide-react'in KENDI Search bileseni zaten burada
                  kullaniliyordu, node uzerinde ReactDOMServer ile statik
                  render edilip DOGRU buyutec SVG'sini (daire+capraz cizgi,
                  "lucide-search" class'i) urettigi teyit edildi - yani sorun
                  bu dosyanin KODUNDA hic olmamis olabilir (muhtemelen
                  Ege'nin tarayicisinda eski/onbellege alinmis bir derleme
                  calisiyor). Yine de Ege'nin istedigi gibi, herhangi bir
                  ikon kutuphanesi CIHAZ/DERLEME sorunu ihtimalini TAMAMEN
                  ortadan kaldirmak icin lucide-react'e bagimliligi olmayan,
                  Ege'nin verdigi HAM SVG koduna gecildi - artik build/
                  tree-shaking/versiyon gibi hicbir sey bu ikonu
                  etkileyemez. */}
              <svg
                xmlns="http://www.w3.org/2000/svg"
                className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
                />
              </svg>
              <input
                type="text"
                value={aramaMetni}
                onChange={(e) => setAramaMetni(e.target.value)}
                placeholder="Yolcu, PNR veya koltuk ara..."
                className="w-full rounded-md border border-slate-200 bg-white py-2 pl-10 pr-4 text-sm shadow-sm transition-shadow focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          )}

          {seciliSeferId && aktifSekme === "biletler" && (
            <div className="tab-panel-icerik min-h-0 flex-1 overflow-y-auto">
              {biletler.length === 0 && (
                <BosDurum mesaj="Bu sefer için henüz bilet kesilmedi." />
              )}
              {biletler.length > 0 && gorunurBiletler.length === 0 && (
                <BosDurum mesaj="Aramanızla eşleşen bilet bulunamadı." />
              )}
              {gorunurBiletler.length > 0 && (
                <div className="tablo-sarici">
                  <table className="rapor-tablosu">
                    <thead>
                      <tr>
                        <th>Koltuk</th>
                        <th>Yolcu</th>
                        <th>Fiyat</th>
                        <th>Durum</th>
                        <th></th>
                      </tr>
                    </thead>
                    <tbody>
                      {gorunurBiletler.map((b) => (
                        <tr key={b.id}>
                          <td>{b.koltuk_no}</td>
                          <td className="hucre-kisalt" title={b.yolcu_ad_soyad}>
                            {b.yolcu_ad_soyad}
                          </td>
                          <td>{Number(b.fiyat).toLocaleString("tr-TR", { minimumFractionDigits: 2 })} TL</td>
                          <td>
                            <BiletDurumRozetiTablo bilet={b} />
                          </td>
                          <td>
                            {/* 23 Eylul 2026 (Ege: "ghost button" istegi) -
                                `!` (Tailwind important) onekleri bilinçli:
                                index.css'teki eski/genel `.rapor-tablosu
                                button` kuralı (bkz. o dosyadaki not) TÜM
                                rapor-tablosu butonlarına koyu lacivert
                                arkaplan/kenarlık zorluyor ve daha yüksek CSS
                                özgüllüğüne sahip (aynen üst çubuktaki "Bilet
                                Bul" bug'ının ailesi) - bu buton "koyu/ağır"
                                görünmesinin asıl sebebi de zaten buydu. O
                                genel kural `.rapor-tablosu` kullanan diğer
                                ~10 ekranda hâlâ gerekli olduğu için
                                SİLİNMEDİ, sadece BU butonda `!important` ile
                                bilinçli olarak eziliyor. */}
                            <button
                              type="button"
                              onClick={() => biletDetayiniAc(b)}
                              className="inline-flex items-center gap-1 rounded-md !border !border-slate-200 !bg-white px-3 py-1.5 text-xs font-medium !text-slate-600 transition-colors hover:!bg-slate-50 hover:!text-indigo-600"
                            >
                              Detay
                              <ChevronRight size={13} strokeWidth={2} />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* 24 Eylul 2026 (Ege, "operasyonel olarak daha kapsamlı" istegi
              - yeni "İptaller" sekmesi): YENİ bir backend ucu/filtre
              GEREKMEDİ - `iptalBiletlerListesi` (durum !== "aktif") zaten
              yukarida Hesap Kes modalinin ozet tablosu icin hesaplaniyordu,
              burada sadece ayrica bir sekme olarak gosteriliyor. Detay
              butonu Biletler sekmesiyle AYNI `biletDetayiniAc` akisini
              kullaniyor (iptal aciklamasi/tarihi zaten o detay panelinde
              gosteriliyor). */}
          {seciliSeferId && aktifSekme === "iptaller" && (
            <div className="tab-panel-icerik min-h-0 flex-1 overflow-y-auto">
              {iptalBiletlerListesi.length === 0 && (
                <BosDurum mesaj="Bu sefer için iptal edilmiş bilet yok." />
              )}
              {iptalBiletlerListesi.length > 0 && (
                <div className="tablo-sarici">
                  <table className="rapor-tablosu">
                    <thead>
                      <tr>
                        <th>Koltuk</th>
                        <th>Yolcu</th>
                        <th>Fiyat</th>
                        <th>İptal Tarihi</th>
                        <th></th>
                      </tr>
                    </thead>
                    <tbody>
                      {iptalBiletlerListesi.map((b) => (
                        <tr key={b.id}>
                          <td>{b.koltuk_no}</td>
                          <td className="hucre-kisalt" title={b.yolcu_ad_soyad}>
                            {b.yolcu_ad_soyad}
                          </td>
                          <td>{Number(b.fiyat).toLocaleString("tr-TR", { minimumFractionDigits: 2 })} TL</td>
                          <td>{b.iptal_tarihi ? tarihiFormatla(b.iptal_tarihi) : "—"}</td>
                          <td>
                            <button
                              type="button"
                              onClick={() => biletDetayiniAc(b)}
                              className="inline-flex items-center gap-1 rounded-md !border !border-slate-200 !bg-white px-3 py-1.5 text-xs font-medium !text-slate-600 transition-colors hover:!bg-slate-50 hover:!text-indigo-600"
                            >
                              Detay
                              <ChevronRight size={13} strokeWidth={2} />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {seciliSeferId && aktifSekme === "rezervasyonlar" && (
            <div className="tab-panel-icerik min-h-0 flex-1 overflow-y-auto">
              {rezervasyonlar.length === 0 && (
                <BosDurum mesaj="Bu sefer için henüz rezervasyon yok." />
              )}
              {rezervasyonlar.length > 0 && gorunurRezervasyonlar.length === 0 && (
                <BosDurum mesaj="Aramanızla eşleşen rezervasyon bulunamadı." />
              )}
              {gorunurRezervasyonlar.length > 0 && (
                <div className="tablo-sarici">
                  <table className="rapor-tablosu">
                    <thead>
                      <tr>
                        <th>Koltuk</th>
                        <th>Yolcu</th>
                        <th>Süre Bitiş</th>
                        <th>Durum</th>
                        <th></th>
                      </tr>
                    </thead>
                    <tbody>
                      {gorunurRezervasyonlar.map((r) => (
                        <tr key={r.id}>
                          <td>{r.koltuk_no}</td>
                          <td className="hucre-kisalt" title={r.yolcu_ad_soyad}>
                            {r.yolcu_ad_soyad}
                          </td>
                          <td>{tarihiFormatla(r.sure_bitis)}</td>
                          <td>
                            <RezervasyonDurumEtiketi durum={r.durum} />
                          </td>
                          <td>
                            {r.durum === "acik" && (
                              <div className="bilet-islem-butonlari">
                                <button type="button" onClick={() => satisaDonusturFormunuAc(r)}>
                                  Satışa Dönüştür
                                </button>
                                <button
                                  type="button"
                                  className="tehlike-butonu"
                                  onClick={() => rezervasyonIptalEt(r.id)}
                                >
                                  İptal Et
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* 24 Eylul 2026 (Ege, yeni "Geçmiş Seferler" sekmesi): YENİ bir
              backend cagrisi EKLENMEDİ - `gecmisSeferler` (secili gunun
              gecmis seferleri) zaten sol panelde hesaplaniyordu, burada
              AYNI kart bileseni (`seferSatiriOlustur`) sag panelin daha
              genis alaninda tekrar kullaniliyor - personel tek tek sol
              panelde kaydirmadan, o gunun tum gecmis seferlerini daha
              genis/okunakli bir listede gorebiliyor. Bir karta tiklamak
              (seferSatiriOlustur zaten `seferSec`'e bagli) o seferi secip
              orta paneli guncelliyor - sol panelle BIREBIR ayni davranis. */}
          {seciliSeferId && aktifSekme === "gecmis-seferler" && (
            <div className="tab-panel-icerik min-h-0 flex-1 overflow-y-auto">
              {gecmisSeferler.length === 0 && (
                <BosDurum mesaj="Bu tarihte geçmiş sefer yok." />
              )}
              {gecmisSeferler.length > 0 && (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {gecmisSeferler.map((s) => seferSatiriOlustur(s, "gecmis"))}
                </div>
              )}
            </div>
          )}

          {seciliSeferId && aktifSekme === "kargo" && (
            <div className="tab-panel-icerik min-h-0 flex-1 overflow-y-auto">
              <div className="form-butonlari-yatay">
                <button type="button" className="birincil-buton" onClick={() => setKargoModalAcik(true)}>
                  + Yeni Kargo
                </button>
              </div>
              {kargoYukleniyor && <p>Yükleniyor...</p>}
              {!kargoYukleniyor && kargolar.length === 0 && (
                <BosDurum mesaj="Bu sefer için kargo kaydı yok." />
              )}
              {!kargoYukleniyor && kargolar.length > 0 && (
                <div className="tablo-sarici">
                  <table className="rapor-tablosu">
                    <thead>
                      <tr>
                        <th>Kargo No</th>
                        <th>Gönderen</th>
                        <th>Alıcı</th>
                        <th>Ücret</th>
                        <th>Durum</th>
                        <th></th>
                      </tr>
                    </thead>
                    <tbody>
                      {kargolar.map((kargo) => (
                        <tr key={kargo.id}>
                          <td>{kargo.kargo_no}</td>
                          <td className="hucre-kisalt" title={kargo.gonderen_ad_soyad}>
                            {kargo.gonderen_ad_soyad}
                          </td>
                          <td className="hucre-kisalt" title={kargo.alici_ad_soyad}>
                            {kargo.alici_ad_soyad}
                          </td>
                          <td>{Number(kargo.ucret).toLocaleString("tr-TR", { minimumFractionDigits: 2 })} TL</td>
                          <td>
                            <span
                              className={`durum-etiketi ${kargo.durum === "teslim_edildi" ? "durum-onaylandi" : "durum-bekliyor"}`}
                            >
                              {kargo.durum === "beklemede" ? "Beklemede" : "Teslim Edildi"}
                            </span>
                          </td>
                          <td>
                            {kargo.durum === "beklemede" && (
                              <button type="button" onClick={() => kargoTeslimEt(kargo.id)}>
                                Teslim Et
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {seciliSeferId && aktifSekme === "uetds" && sahipMi && (
            <div className="tab-panel-icerik min-h-0 flex-1 overflow-y-auto">
              <div className="sekme-cubugu">
                <button
                  className={`sekme-butonu ${uetdsDurumFiltresi === "" ? "aktif" : ""}`}
                  onClick={() => setUetdsDurumFiltresi("")}
                >
                  Tümü
                </button>
                <button
                  className={`sekme-butonu ${uetdsDurumFiltresi === "basarili" ? "aktif" : ""}`}
                  onClick={() => setUetdsDurumFiltresi("basarili")}
                >
                  Başarılı
                </button>
                <button
                  className={`sekme-butonu ${uetdsDurumFiltresi === "hata" ? "aktif" : ""}`}
                  onClick={() => setUetdsDurumFiltresi("hata")}
                >
                  Hata
                </button>
              </div>

              {uetdsYukleniyor && <p>Yükleniyor...</p>}
              {!uetdsYukleniyor && uetdsBildirimler.length === 0 && (
                <BosDurum mesaj="Bu sefer için bu filtreyle eşleşen bir bildirim yok." />
              )}
              {uetdsBildirimler.length > 0 && (
                <div className="tablo-sarici">
                  <table className="rapor-tablosu">
                    <thead>
                      <tr>
                        <th>Tarih</th>
                        <th>Tür</th>
                        <th>Durum</th>
                        <th>Hata Mesajı</th>
                      </tr>
                    </thead>
                    <tbody>
                      {uetdsBildirimler.map((b) => (
                        <tr key={b.id}>
                          <td>{tarihiFormatla(b.olusturulma_tarihi)}</td>
                          <td>{TUR_ETIKETLERI[b.tur] || b.tur}</td>
                          <td>
                            <span
                              className={`durum-etiketi ${b.durum === "basarili" ? "durum-onaylandi" : "durum-reddedildi"}`}
                            >
                              {b.durum === "basarili" ? "Başarılı" : "Hata"}
                            </span>
                          </td>
                          <td>{b.hata_mesaji || "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {seferEkleModalAcik && (
        <Modal baslik="Sefer Ekle" onKapat={() => setSeferEkleModalAcik(false)}>
          <form onSubmit={seferEkle}>
            <label>
              Hat
              <select
                value={seferEkleForm.hat_id}
                onChange={(e) => seferEkleFormAlaniDegisti("hat_id", e.target.value)}
              >
                <option value="">Seç...</option>
                {hatlar.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.ad}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Kalkış Zamanı
              {/* 28 Eylul 2026: native datetime-local + lang="tr" bazi Chrome/OS
                  ortamlarinda hala AM/PM gosterebildigi icin TarihSaatGirisi
                  bilesenine gecildi (tarih + ayri Saat/Dakika select'leri) -
                  bkz. components/TarihSaatGirisi.jsx ust yorumu. value hala
                  ayni ISO "YYYY-MM-DDTHH:mm" string formatinda. */}
              <TarihSaatGirisi
                value={seferEkleForm.kalkis_zamani}
                onChange={(deger) => seferEkleFormAlaniDegisti("kalkis_zamani", deger)}
              />
            </label>
            {seferEkleMesaji && <p className="hata-mesaji">{seferEkleMesaji}</p>}
            <button type="submit">Sefer Ekle</button>
          </form>
        </Modal>
      )}

      {eylemSeciciKoltuk && (
        <Modal
          baslik={`Koltuk ${eylemSeciciKoltuk}`}
          aciklama="Ne yapmak istiyorsun?"
          onKapat={() => setEylemSeciciKoltuk(null)}
        >
          <div className="form-butonlari-yatay">
            <button type="button" className="birincil-buton" onClick={eylemSeciciBiletKesSecildi}>
              Bilet Kes (Gişe)
            </button>
            <button type="button" onClick={eylemSeciciRezervasyonSecildi}>
              Rezervasyon Oluştur
            </button>
          </div>
        </Modal>
      )}

      {formAcikKoltuk && (
        <Modal baslik={`Koltuk ${formAcikKoltuk} — Bilet Kes`} onKapat={biletFormunuVazgec}>
          <form onSubmit={biletiKes}>
            {/* 4 Ekim 2026 (Ege, ekran goruntusuyle: "istedigim hata kismi
                arka kisimda cikiyor" - tavan fiyat/%30 taban hatasi gibi
                UZUN/onemli hatalar sayfa en ustundeki global {hata} banner'ina
                (satir ~2142) yaziliyordu, modal acikken bu banner modal'in
                ARKASINDA kaliyor, kullanici gormuyor/yari gormus oluyordu.
                Modal'in KENDI govdesinde de ayni {hata} state'ini gostererek
                duzeltildi - global banner KALDIRILMADI (modal kapaliyken olan
                hatalar icin hala gerekli), bu sadece EK/yerel bir gosterim. */}
            {hata && <p className="hata-mesaji">{hata}</p>}

            {/* 2 Ekim 2026 (Ege: "Koltuk sectikten sonra nereden nereye
                oldugunu secmene gerek yok, zaten oraya giden otobusu ve
                bir koltugunu zaten sectin" - satisaDonusturFormunuAc'ta
                1 Ekim'de ayni gerekceyle zaten yapilan AYNI sadelestirme):
                Binis/Inis Duragi secimleri JSX'ten KALDIRILDI - deger
                biletFormunuAc'ta (yukarida) zaten hattin ilk/son duragina
                otomatik atanıyor, kullaniciya hic SORULMUYOR. biletFormu.
                binis_durak_id/inis_durak_id state'i ve biletiKes'in
                backend'e gonderdigi alanlar DEGISMEDI - sadece bu iki
                secim kutusu goruntuden cikti. */}

            <label className={modernEtiketSinifi}>
              Fiyat
              <div className="relative mt-1">
                <input
                  type="number"
                  min="0"
                  // 22 Eylul 2026 (Ege, satis anindaki pazarlik icin ok
                  // tuslariyla 5'er TL artir/azalt istegi):
                  step="5"
                  inputMode="decimal"
                  value={biletFormu.fiyat}
                  onChange={(e) => biletFormAlaniDegisti("fiyat", e.target.value)}
                  className={modernGirdiSinifiFiyat}
                />
                <span className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-3 text-slate-400">
                  ₺
                </span>
              </div>
              {/* 28 Eylul 2026 (Ege, "Fiyatlandirmayi dinamiklestir" istegi):
                  eskiden burada fiyatOnizleme (Ucret tablosu sorgusu, artik
                  bu formda hic cagrilmiyor) referans olarak gosteriliyordu -
                  yerine dogrudan Hat.standart_fiyat/Sefer.taban_fiyat
                  gosteriliyor, fiyat alani ondan farkliysa. */}
              {(() => {
                const referansFiyat = seciliSefer?.taban_fiyat ?? seciliSeferinHatti()?.standart_fiyat ?? null;
                return referansFiyat != null && Number(biletFormu.fiyat) !== Number(referansFiyat) ? (
                  <span className="mt-1 block text-xs text-slate-400">
                    Standart fiyat: {referansFiyat} TL
                  </span>
                ) : null;
              })()}
            </label>

            <label className={modernEtiketSinifi}>
              Yolcu Ad Soyad
              <input
                required
                value={biletFormu.yolcu_ad_soyad}
                onChange={(e) =>
                  biletFormAlaniDegisti("yolcu_ad_soyad", sadeceHarfMetni(e.target.value))
                }
                className={modernGirdiSinifi}
              />
            </label>

            <label className={modernEtiketSinifi}>
              {/* 2 Ekim 2026 (Ege: "Ana sayfada bilet kesme islemlerinde
                  telefon opsiyonel olmasin, numara alinimi zorunlu olsun"):
                  Faz 3/Hafta 18'de yolcu_tc_kimlik_no + cinsiyet icin
                  yapilan ayni "opsiyonel -> zorunlu" gecisi simdi telefon
                  icin de yapildi - `required` asagida EKLENDI, backend
                  semasi da (BiletKes.yolcu_telefon, schemas.py) ayni turde
                  Optional'dan zorunluya cevrildi. */}
              Telefon
              <input
                required
                value={biletFormu.yolcu_telefon}
                onChange={(e) =>
                  biletFormAlaniDegisti("yolcu_telefon", sadeceTelefonKarakterleri(e.target.value))
                }
                className={modernGirdiSinifi}
              />
            </label>

            <label className={modernEtiketSinifi}>
              {/* 4 Ekim 2026 (Ege istegi): yabanci yolcularin pasaport
                  numaralarini da kabul edebilsin diye etiket + maxLength
                  genisletildi - bkz. sadeceTcPasaportKarakterleri. */}
              TC Kimlik No / Pasaport No
              <input
                required
                maxLength={20}
                value={biletFormu.yolcu_tc_kimlik_no}
                onChange={(e) =>
                  biletFormAlaniDegisti(
                    "yolcu_tc_kimlik_no",
                    sadeceTcPasaportKarakterleri(e.target.value)
                  )
                }
                className={modernGirdiSinifi}
              />
            </label>
            {/* 28 Eylul 2026 (Ege, "Musteri modulu" istegi, madde 5 - birebir
                metin): TC girildikce ANINDA (ayri bir istek atmadan,
                Context'teki karaListe zaten yuklu) kontrol ediliyor. */}
            {tcKaraListedeMi(biletFormu.yolcu_tc_kimlik_no) && (
              <p className="mt-1 rounded-md bg-red-50 px-2.5 py-2 text-xs font-semibold text-red-600">
                Bu yolcu kara listededir (Sebep:{" "}
                {tcKaraListedeMi(biletFormu.yolcu_tc_kimlik_no).neden}). Bilet kesilemez!
              </p>
            )}

            <label className={modernEtiketSinifi}>
              Cinsiyet
              <select
                required
                value={biletFormu.cinsiyet}
                onChange={(e) => biletFormAlaniDegisti("cinsiyet", e.target.value)}
                className={modernGirdiSinifi}
              >
                <option value="" disabled>
                  Seçiniz
                </option>
                <option value="E">Erkek</option>
                <option value="K">Kadın</option>
              </select>
            </label>

            <label className={modernEtiketSinifi}>
              Ödeme Yöntemi
              <select
                value={biletFormu.odeme_yontemi}
                onChange={(e) => biletFormAlaniDegisti("odeme_yontemi", e.target.value)}
                className={modernGirdiSinifi}
              >
                <option value="nakit">Nakit</option>
                <option value="pos">POS</option>
              </select>
            </label>

            <button
              type="submit"
              disabled={!!tcKaraListedeMi(biletFormu.yolcu_tc_kimlik_no)}
              className={modernSubmitSinifi}
            >
              Bileti Kes
            </button>
          </form>
        </Modal>
      )}

      {gosterilenBilet && (
        <Modal
          baslik={`Koltuk ${gosterilenBilet.koltuk_no}`}
          onKapat={() => setGosterilenBilet(null)}
        >
          <p>
            <strong>Bilet No:</strong> {gosterilenBilet.bilet_no}
          </p>
          <p>
            <strong>Yolcu:</strong> {gosterilenBilet.yolcu_ad_soyad}
          </p>
          <p>
            <strong>Fiyat:</strong> {gosterilenBilet.fiyat} TL
          </p>
          <p>
            <strong>Ödeme:</strong> {gosterilenBilet.odeme_yontemi === "nakit" ? "Nakit" : "POS"}
          </p>
          <p>
            <strong>Durum:</strong> <BiletDurumRozeti bilet={gosterilenBilet} />
          </p>

          {gosterilenBilet.yolcu_gelmedi_mi && gosterilenBilet.yolcu_gelmedi_aciklamasi && (
            <p className="uyari-etiketi">{gosterilenBilet.yolcu_gelmedi_aciklamasi}</p>
          )}

          {gosterilenBilet.durum === "aktif" && !iptalFormAcik && !gelmediFormAcik && (
            <div className="bilet-islem-butonlari">
              {/* 28 Eylul 2026 (Ege, "Bilet Iptal Butonu UI Duzeltmesi"
                  istegi): eskiden .tehlike-butonu (duz kirmizi dolgu,
                  hover olmadan cok cig duruyordu) - artik sadece BU
                  butonda (diger tehlike-butonu kullanimlarina, ornegin
                  asagidaki "Iptali Onayla"ya DOKUNULMADI) Tailwind
                  outline stili. */}
              <button
                type="button"
                className="rounded border border-red-500 px-4 py-2 font-semibold text-red-600 transition-colors hover:bg-red-50 hover:text-red-700"
                onClick={() => setIptalFormAcik(true)}
              >
                Bileti İptal Et
              </button>
              {!gosterilenBilet.yolcu_gelmedi_mi && (
                <button type="button" onClick={() => setGelmediFormAcik(true)}>
                  Yolcu Gelmedi
                </button>
              )}
            </div>
          )}

          {iptalFormAcik && (
            <div className="onay-formu">
              <label>
                İptal Açıklaması (opsiyonel)
                <textarea
                  rows={2}
                  value={iptalAciklamasi}
                  onChange={(e) => setIptalAciklamasi(e.target.value)}
                  placeholder="örn. yolcu telefonla iptal istedi"
                />
              </label>
              <div className="form-butonlari">
                <button type="button" className="tehlike-butonu" onClick={biletiIptalEt}>
                  İptali Onayla
                </button>
                <button type="button" onClick={() => { setIptalFormAcik(false); setIptalAciklamasi(""); }}>
                  Vazgeç
                </button>
              </div>
            </div>
          )}

          {gelmediFormAcik && (
            <div className="onay-formu">
              <label>
                Açıklama (opsiyonel)
                <textarea
                  rows={2}
                  value={gelmediAciklamasi}
                  onChange={(e) => setGelmediAciklamasi(e.target.value)}
                  placeholder="örn. otobüs kalkışında koltuk boştu"
                />
              </label>
              <div className="form-butonlari">
                <button type="button" onClick={yolcuGelmediIsaretle}>
                  Onayla
                </button>
                <button type="button" onClick={() => { setGelmediFormAcik(false); setGelmediAciklamasi(""); }}>
                  Vazgeç
                </button>
              </div>
            </div>
          )}

          {/* 28 Eylul 2026 (Ege, "Musteri modulu" istegi, madde 4 - global
              "Kara Listeye Ekle" butonu birebir): sadece TC bilgisi olan VE
              henuz aktif kara listede OLMAYAN biletlerde gorunur. */}
          {gosterilenBilet.yolcu_tc_kimlik_no && !tcKaraListedeMi(gosterilenBilet.yolcu_tc_kimlik_no) && !karaListeFormAcik && (
            <div className="bilet-islem-butonlari" style={{ marginTop: "0.75rem" }}>
              <button
                type="button"
                className="rounded border border-red-500 px-4 py-2 font-semibold text-red-600 transition-colors hover:bg-red-50 hover:text-red-700"
                onClick={() => { setKaraListeFormAcik(true); setKaraListeMesaj(""); }}
              >
                ⛔ Kara Listeye Ekle
              </button>
            </div>
          )}

          {karaListeFormAcik && (
            <div className="onay-formu">
              <label>
                Kara Listeye Ekleme Sebebi
                <textarea
                  rows={2}
                  value={karaListeNeden}
                  onChange={(e) => setKaraListeNeden(e.target.value)}
                  placeholder="örn. sahte kimlikle bilet aldı"
                />
              </label>
              {karaListeMesaj && <p className="hata-mesaji">{karaListeMesaj}</p>}
              <div className="form-butonlari">
                <button
                  type="button"
                  className="tehlike-butonu"
                  disabled={karaListeGonderiliyor}
                  onClick={karaListeyeEkleyiOnayla}
                >
                  {karaListeGonderiliyor ? "Ekleniyor..." : "Onayla ve Ekle"}
                </button>
                <button
                  type="button"
                  onClick={() => { setKaraListeFormAcik(false); setKaraListeNeden(""); setKaraListeMesaj(""); }}
                >
                  Vazgeç
                </button>
              </div>
            </div>
          )}
        </Modal>
      )}

      {yeniFormKoltuk && (
        <Modal
          baslik={`Koltuk ${yeniFormKoltuk} - Rezervasyon Oluştur`}
          onKapat={() => setYeniFormKoltuk(null)}
        >
          <form onSubmit={rezervasyonOlustur}>
            {/* 4 Ekim 2026 (Ege, ekran goruntusuyle: "istedigim hata kismi
                arka kisimda cikiyor" - tavan fiyat/%30 taban hatasi gibi
                UZUN/onemli hatalar sayfa en ustundeki global {hata} banner'ina
                (satir ~2142) yaziliyordu, modal acikken bu banner modal'in
                ARKASINDA kaliyor, kullanici gormuyor/yari gormus oluyordu.
                Modal'in KENDI govdesinde de ayni {hata} state'ini gostererek
                duzeltildi - global banner KALDIRILMADI (modal kapaliyken olan
                hatalar icin hala gerekli), bu sadece EK/yerel bir gosterim. */}
            {hata && <p className="hata-mesaji">{hata}</p>}

            <label className={modernEtiketSinifi}>
              Yolcu Ad Soyad
              <input
                type="text"
                value={yeniForm.yolcu_ad_soyad}
                onChange={(e) =>
                  setYeniForm({ ...yeniForm, yolcu_ad_soyad: sadeceHarfMetni(e.target.value) })
                }
                className={modernGirdiSinifi}
              />
            </label>
            <label className={modernEtiketSinifi}>
              Telefon
              <input
                type="text"
                value={yeniForm.yolcu_telefon}
                onChange={(e) =>
                  setYeniForm({ ...yeniForm, yolcu_telefon: sadeceTelefonKarakterleri(e.target.value) })
                }
                className={modernGirdiSinifi}
              />
            </label>
            {/* 4 Ekim 2026 (Ege istegi): TC Kimlik No + Cinsiyet artik
                rezervasyon ASAMASINDA toplaniyor - satisa donusturulurken
                tekrar sorulmuyor, bkz. asagidaki Satışa Dönüştür formu +
                backend schemas.py::RezervasyonOlustur. Etiket + maxLength
                yabanci yolcularin pasaport numaralarini da kabul etsin diye
                genisletildi - bkz. sadeceTcPasaportKarakterleri. */}
            <label className={modernEtiketSinifi}>
              TC Kimlik No / Pasaport No
              <input
                type="text"
                required
                maxLength={20}
                value={yeniForm.yolcu_tc_kimlik_no}
                onChange={(e) =>
                  setYeniForm({
                    ...yeniForm,
                    yolcu_tc_kimlik_no: sadeceTcPasaportKarakterleri(e.target.value),
                  })
                }
                className={modernGirdiSinifi}
              />
            </label>
            {/* 28 Eylul 2026 (Ege, "Musteri modulu" istegi, madde 5) ile
                AYNI canli kara liste kontrolu - biletFormu/satisForm'daki
                TC alanlariyla birebir tutarli. */}
            {tcKaraListedeMi(yeniForm.yolcu_tc_kimlik_no) && (
              <p className="mt-1 rounded-md bg-red-50 px-2.5 py-2 text-xs font-semibold text-red-600">
                Bu yolcu kara listededir (Sebep:{" "}
                {tcKaraListedeMi(yeniForm.yolcu_tc_kimlik_no).neden}). Rezervasyon oluşturulamaz!
              </p>
            )}
            <label className={modernEtiketSinifi}>
              Cinsiyet
              <select
                required
                value={yeniForm.cinsiyet}
                onChange={(e) => setYeniForm({ ...yeniForm, cinsiyet: e.target.value })}
                className={modernGirdiSinifi}
              >
                <option value="" disabled>
                  Seçiniz
                </option>
                <option value="E">Erkek</option>
                <option value="K">Kadın</option>
              </select>
            </label>
            <label className={modernEtiketSinifi}>
              Geçerlilik Süresi (saat, boş bırakılırsa 4 saat)
              <input
                type="number"
                value={yeniForm.gecerlilik_saat}
                onChange={(e) => setYeniForm({ ...yeniForm, gecerlilik_saat: e.target.value })}
                className={modernGirdiSinifi}
              />
            </label>
            <button
              type="submit"
              disabled={!!tcKaraListedeMi(yeniForm.yolcu_tc_kimlik_no)}
              className={modernSubmitSinifi}
            >
              Oluştur
            </button>
          </form>
        </Modal>
      )}

      {satisFormRezervasyonId && (
        <Modal baslik="Satışa Dönüştür" onKapat={() => setSatisFormRezervasyonId(null)}>
          {/* 1 Ekim 2026 (Ege: "iniş/biniş seçme kısmına gerek yok, sefer
              ve rezerve edilen koltuk zaten belli"): Biniş/İniş Durağı
              secimleri KALDIRILDI - degerler satisaDonusturFormunuAc'ta
              hattin ilk/son duragina otomatik ataniyor, kullaniciya
              SORULMUYOR. */}
          <form onSubmit={satisaDonustur}>
            {/* 4 Ekim 2026 (Ege, ekran goruntusuyle: "istedigim hata kismi
                arka kisimda cikiyor" - tavan fiyat/%30 taban hatasi gibi
                UZUN/onemli hatalar sayfa en ustundeki global {hata} banner'ina
                (satir ~2142) yaziliyordu, modal acikken bu banner modal'in
                ARKASINDA kaliyor, kullanici gormuyor/yari gormus oluyordu.
                Modal'in KENDI govdesinde de ayni {hata} state'ini gostererek
                duzeltildi - global banner KALDIRILMADI (modal kapaliyken olan
                hatalar icin hala gerekli), bu sadece EK/yerel bir gosterim. */}
            {hata && <p className="hata-mesaji">{hata}</p>}

            {/* 4 Ekim 2026 (Ege, "rezervasyon asamasinda toplanan bilgiler
                satisa donustururken TEKRAR sorulmamali, sadece
                degistirilebilir sekilde ekranda cikmali" istegi): ad soyad/
                telefon ESKIDEN burada hic YOKTU - rezervasyondan sessizce
                kopyalaniyordu, gise gormuyordu/degistiremiyordu. Artik
                satisaDonusturFormunuAc tarafindan rezervasyonun kendi
                degerleriyle ONCEDEN DOLU aciliyor, gise isterse duzeltiyor. */}
            <label className={modernEtiketSinifi}>
              Yolcu Ad Soyad
              <input
                type="text"
                required
                value={satisForm.yolcu_ad_soyad}
                onChange={(e) =>
                  setSatisForm({ ...satisForm, yolcu_ad_soyad: sadeceHarfMetni(e.target.value) })
                }
                className={modernGirdiSinifi}
              />
            </label>
            <label className={modernEtiketSinifi}>
              Telefon
              <input
                type="text"
                value={satisForm.yolcu_telefon}
                onChange={(e) =>
                  setSatisForm({ ...satisForm, yolcu_telefon: sadeceTelefonKarakterleri(e.target.value) })
                }
                className={modernGirdiSinifi}
              />
            </label>
            <label className={modernEtiketSinifi}>
              Ödeme Yöntemi
              <select
                value={satisForm.odeme_yontemi}
                onChange={(e) => setSatisForm({ ...satisForm, odeme_yontemi: e.target.value })}
                className={modernGirdiSinifi}
              >
                <option value="nakit">Nakit</option>
                <option value="pos">POS</option>
              </select>
            </label>
            <label className={modernEtiketSinifi}>
              {/* 4 Ekim 2026 (Ege istegi): etiket + maxLength yabanci
                  yolcularin pasaport numaralarini da kabul etsin diye
                  genisletildi - bkz. sadeceTcPasaportKarakterleri. */}
              TC Kimlik No / Pasaport No
              <input
                type="text"
                required
                maxLength={20}
                value={satisForm.yolcu_tc_kimlik_no}
                onChange={(e) =>
                  setSatisForm({
                    ...satisForm,
                    yolcu_tc_kimlik_no: sadeceTcPasaportKarakterleri(e.target.value),
                  })
                }
                className={modernGirdiSinifi}
              />
            </label>
            {/* 28 Eylul 2026 (Ege, "Musteri modulu" istegi, madde 5) -
                biletFormu'ndaki TC alaniyla AYNI canli kontrol. */}
            {tcKaraListedeMi(satisForm.yolcu_tc_kimlik_no) && (
              <p className="mt-1 rounded-md bg-red-50 px-2.5 py-2 text-xs font-semibold text-red-600">
                Bu yolcu kara listededir (Sebep:{" "}
                {tcKaraListedeMi(satisForm.yolcu_tc_kimlik_no).neden}). Bilet kesilemez!
              </p>
            )}
            <label className={modernEtiketSinifi}>
              Cinsiyet
              <select
                required
                value={satisForm.cinsiyet}
                onChange={(e) => setSatisForm({ ...satisForm, cinsiyet: e.target.value })}
                className={modernGirdiSinifi}
              >
                <option value="" disabled>
                  Seçiniz
                </option>
                <option value="E">Erkek</option>
                <option value="K">Kadın</option>
              </select>
            </label>
            <label className={modernEtiketSinifi}>
              Fiyat
              <div className="relative mt-1">
                <input
                  type="number"
                  min="0"
                  // 22 Eylul 2026 (Ege, satis anindaki pazarlik icin ok
                  // tuslariyla 5'er TL artir/azalt istegi):
                  step="5"
                  inputMode="decimal"
                  value={satisForm.fiyat}
                  onChange={(e) => satisFormAlaniDegisti("fiyat", e.target.value)}
                  className={modernGirdiSinifiFiyat}
                />
                <span className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-3 text-slate-400">
                  ₺
                </span>
              </div>
            </label>
            <button
              type="submit"
              disabled={!!tcKaraListedeMi(satisForm.yolcu_tc_kimlik_no)}
              className={modernSubmitSinifi}
            >
              Bileti Kes
            </button>
          </form>
        </Modal>
      )}

      {kargoModalAcik && (
        <Modal baslik="Yeni Kargo Kaydı" onKapat={() => setKargoModalAcik(false)}>
          <form className="gg-form kargo-form" onSubmit={kargoOlustur}>
            <label>
              Gönderen Ad Soyad
              <input
                type="text"
                value={kargoForm.gonderen_ad_soyad}
                onChange={(e) => setKargoForm({ ...kargoForm, gonderen_ad_soyad: e.target.value })}
              />
            </label>
            <label>
              Gönderen Telefon
              <input
                type="text"
                value={kargoForm.gonderen_telefon}
                onChange={(e) => setKargoForm({ ...kargoForm, gonderen_telefon: e.target.value })}
              />
            </label>
            <label>
              Alıcı Ad Soyad
              <input
                type="text"
                value={kargoForm.alici_ad_soyad}
                onChange={(e) => setKargoForm({ ...kargoForm, alici_ad_soyad: e.target.value })}
              />
            </label>
            <label>
              Alıcı Telefon
              <input
                type="text"
                value={kargoForm.alici_telefon}
                onChange={(e) => setKargoForm({ ...kargoForm, alici_telefon: e.target.value })}
              />
            </label>
            <label>
              İçerik
              <input
                type="text"
                placeholder="örn. 1 koli - kitap"
                value={kargoForm.icerik_aciklamasi}
                onChange={(e) => setKargoForm({ ...kargoForm, icerik_aciklamasi: e.target.value })}
              />
            </label>
            <label>
              Ücret (TL)
              <input
                type="number"
                step="0.01"
                value={kargoForm.ucret}
                onChange={(e) => setKargoForm({ ...kargoForm, ucret: e.target.value })}
              />
            </label>
            <button type="submit">Kargoyu Kaydet</button>
            {kargoMesaji && <p className="bilgi-notu">{kargoMesaji}</p>}
          </form>
        </Modal>
      )}

      {hesapKesModalAcik && seciliSefer && (
        <Modal
          baslik="Hesap Kes"
          aciklama={`${hatAdi(seciliSefer.hat_id)} — ${tarihiFormatla(seciliSefer.kalkis_zamani)}${
            seciliSefer.arac_id
              ? ` · Plaka: ${araclar.find((a) => a.id === seciliSefer.arac_id)?.plaka || "—"}`
              : ""
          }`}
          onKapat={() => setHesapKesModalAcik(false)}
        >
          {/* 1 Ekim 2026 (Ege): bu modal ONCE Oasis'ten kopyalanan bir
              "Kesintiler" (Aciklama/Sofore Odenen) kolonuyla iki-kolonlu
              tasarlanmisti, o kolon backend'e hic baglanmamisti (yazilan
              deger hicbir yere kaydedilmiyordu) - Ege'nin onayiyla tamamen
              kaldirildi. Bu yuzden modal artik tek kolon/standart genislikte
              (genis prop'u kaldirildi), sadece asagidaki ozet tablosu var. */}
          <h3 className="hesap-kes-tablo-baslik">Bilet Satış Toplamları</h3>
          <table className="rapor-tablosu hesap-kes-tablosu">
            <thead>
              <tr>
                <th></th>
                <th>Adet</th>
                <th>Toplam</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>Nakit Satışlarımız</td>
                <td>{nakitSatislar.length}</td>
                <td>{paraFormatla(nakitToplam)}</td>
              </tr>
              <tr>
                <td>POS ile Satışlarımız</td>
                <td>{posSatislar.length}</td>
                <td>{paraFormatla(posToplam)}</td>
              </tr>
              <tr>
                <td>İadeler</td>
                <td>{iptalBiletlerListesi.length}</td>
                <td>{paraFormatla(iadeToplam)}</td>
              </tr>
              <tr className="hesap-kes-alt-toplam">
                <td>
                  <strong>Bilet Satış Toplamları</strong>
                </td>
                <td>
                  <strong>{aktifBiletlerListesi.length}</strong>
                </td>
                <td>
                  <strong>{paraFormatla(biletSatisToplami)}</strong>
                </td>
              </tr>
              <tr>
                <td>Kargolar</td>
                <td>{kargolar.length}</td>
                <td>{paraFormatla(kargoToplami)}</td>
              </tr>
              <tr className="hesap-kes-genel-toplam">
                <td>
                  <strong>Toplam Satışlar</strong>
                </td>
                <td></td>
                <td>
                  <strong>{paraFormatla(hesapKesGenelToplam)}</strong>
                </td>
              </tr>
            </tbody>
          </table>

          <p className="bilgi-notu">
            Bu özet, bu sefere ait bilet ve kargo kayıtlarından anlık hesaplanır.
            "Hesap Kes" butonuna basınca bu sefer kalıcı olarak "hesabı kesildi"
            işaretlenir ve otomatik sefer seçimi bir sonraki sefere geçer.
          </p>

          {hesapKesHata && <p className="hata-mesaji">{hesapKesHata}</p>}

          <div className="modal-eylem-satiri">
            <button type="button" onClick={() => setHesapKesModalAcik(false)}>
              Kapat
            </button>
            <button
              type="button"
              className="hesap-kes-kaydet-buton"
              onClick={hesapKesIsaretle}
              disabled={hesapKesIsleniyor}
            >
              {hesapKesIsleniyor ? "İşleniyor..." : "Hesap Kes"}
            </button>
          </div>
        </Modal>
      )}

      {seferIptalFormAcik && seciliSefer && (
        <Modal
          baslik="Seferi İptal Et"
          aciklama="Bu sefer ve buna bağlı tüm aktif biletler iptal edilecek. Bu işlem geri alınamaz."
          onKapat={() => setSeferIptalFormAcik(false)}
        >
          <form onSubmit={seferiIptalEt}>
            {/* 22 Eylul 2026 (gercek kok sebep - Safari konsolundan bulundu):
                bu alan "(opsiyonel)" etiketliydi ama backend'deki SeferIptal
                semasi iptal_aciklamasi'ni ZORUNLU tutuyor (U-ETDS'nin
                seferIptal metodu bir aciklama istiyor + is kurali: butun
                seferi iptal etmek buyuk/geri alinamaz bir islem, bir sebep
                girilmesi gerekiyor - bkz. backend/app/schemas.py SeferIptal
                docstring'i). Bos birakilip gonderilince backend 422 donuyordu,
                o 422'nin govdesi de (hataMesajiCikar'a bakin) sayfayi
                cokertiyordu. Backend'in bu KASITLI karari degistirilmedi -
                frontend backend'e uyduruldu: etiket "(zorunlu)" oldu, HTML
                `required` eklendi VE submit'te bos deger gonderilmesi asagida
                ayrica engelleniyor (tarayicinin kendi dogrulamasina
                guvenmek yerine, cift katman). */}
            <label>
              İptal Açıklaması (zorunlu)
              <textarea
                rows={2}
                required
                value={seferIptalAciklamasi}
                onChange={(e) => setSeferIptalAciklamasi(e.target.value)}
                placeholder="örn. hava durumu, araç arızası"
              />
            </label>
            <div className="form-butonlari">
              <button type="submit" className="tehlike-butonu">
                İptali Onayla
              </button>
              <button
                type="button"
                onClick={() => {
                  setSeferIptalFormAcik(false);
                  setSeferIptalAciklamasi("");
                }}
              >
                Vazgeç
              </button>
            </div>
          </form>
        </Modal>
      )}
      </div>
    </HataSiniri>
  );
}
