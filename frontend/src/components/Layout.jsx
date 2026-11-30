import { useEffect, useRef, useState } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import {
  Home,
  Radar,
  Wallet,
  Package,
  Bus,
  Users,
  Calculator,
  Building2,
  ShieldCheck,
  Settings,
  Route,
  ClipboardList,
  ChevronDown,
  ChevronRight,
  Search,
  RefreshCw,
  Bell,
  LogOut,
  UserCog,
  LogIn,
  Building,
  Satellite,
  ListChecks,
  MapPin,
  Tag,
  FileCheck,
  FileText,
  ClipboardCheck,
  Clock,
  X,
  ArrowLeftRight,
  Ticket,
  Banknote,
  TrendingUp,
  TrendingDown,
  UserCheck,
  Ban,
} from "lucide-react";
import { useAuth } from "../auth/AuthContext.jsx";
import { apiFetch } from "../api.js";
// 23 Eylul 2026 (Ege: "bilet bul ve kargo bul a basınca bizde de böyle bir
// şey çıksın ve buradan bulunsun istiyorum ama bizim şuankinde sefer
// opersayon merkezine atıyor bunu hemen düzelt") - asagidaki iki buton
// artik /gise'ye Link vermek yerine bu modalleri aciyor.
import BiletBulModal from "./BiletBulModal.jsx";
import KargoBulModal from "./KargoBulModal.jsx";
import { useVeri } from "../context/VeriContext.jsx";

// Ust cubuktaki "Hesabim" panelinde rol daha okunakli gorunsun diye - ayni
// kisaltma her yerde ("sahip"/"gise" vb.) tekrar tekrar kullaniliyordu,
// burada sadece etiket amacli, yetki/rol mantigini ETKILEMIYOR.
const ROL_ETIKETLERI = {
  sahip: "Sahip",
  gise: "Gişe",
  operasyon: "Operasyon",
  muhasebe: "Muhasebe",
};

// 25 Eylul 2026 (Ege, "Acil Durum Bildirimi (Kriz Zekasi)" istegi):
// Raporlar.jsx'teki Kritik Aksiyonlar tablosunun AYNI onem->renk sozlugu -
// burada bir tablo hucresi yerine bildirim satirinin sol tarafinda kucuk
// bir nokta/etiket olarak kullaniliyor, gorsel dil tutarli kalsin diye.
const BILDIRIM_ONEM_SINIFI = { yuksek: "durum-etiketi durum-reddedildi", orta: "durum-etiketi durum-bekliyor" };

function bildirimSaatiFormatla(iso) {
  return new Date(iso).toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit", hour12: false });
}

// 4 Ekim 2026 (Ege, bildirim zilindeki "Sefer #89 (2026-10-04T19:00:00+00:00)"
// gibi "bilgisayar dili" metinleri insan-okunur hale getirme istegi):
// surucu_belgesi_suresi turu icin - 30 gunluk bir pencere taradigindan
// (bugun-kapsamli degil) sadece saat degil, gun.ay.yil da lazim.
function bildirimTarihiFormatla(iso) {
  return new Date(iso).toLocaleDateString("tr-TR", { day: "2-digit", month: "2-digit", year: "numeric" });
}

// 21 Eylul 2026 gece (Ege, ust cubuk/avatar revizyonu): kullanicinin ilk
// harflerinden ("Test Sahip" -> "TS") 1-2 karakterlik bir avatar rozeti -
// backend'e hicbir degisiklik gerekmiyor, sadece ad_soyad'dan turetiliyor.
function baslangicHarfleriniAl(adSoyad) {
  if (!adSoyad) return "?";
  const kelimeler = adSoyad.trim().split(/\s+/).filter(Boolean);
  if (kelimeler.length === 0) return "?";
  if (kelimeler.length === 1) return kelimeler[0].slice(0, 2).toUpperCase();
  return (kelimeler[0][0] + kelimeler[kelimeler.length - 1][0]).toUpperCase();
}

// Kullaniciyi ayirt etmek icin "renkli" (Ege'nin istegi) ama her acilista
// AYNI kalan bir avatar rengi - ad_soyad metninin karakter kodlari toplamina
// gore sabit bir palet indeksi seciliyor (rastgele degil, deterministik).
const AVATAR_RENK_PALETI = ["#1f4e78", "#7c3aed", "#b45309", "#15803d", "#be185d", "#0f766e"];
function avatarRengi(anahtar) {
  if (!anahtar) return AVATAR_RENK_PALETI[0];
  let toplam = 0;
  for (let i = 0; i < anahtar.length; i += 1) toplam += anahtar.charCodeAt(i);
  return AVATAR_RENK_PALETI[toplam % AVATAR_RENK_PALETI.length];
}

// 23 Eylul 2026 (Ege: "sitenin herhangi bir yerine güncel tarih ve saati
// eklemen mümkün mü"): ust cubuktaki canli saat icin bicimlendirme -
// projedeki standart tarih/saat bicimiyle (gun.ay.yil + hour12: false)
// birebir ayni, bkz. BiletBulModal.jsx/KargoBulModal.jsx'teki tarihiFormatla.
function suankiZamanEtiketiOlustur(tarih) {
  const tarihMetni = tarih.toLocaleDateString("tr-TR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
  const saatMetni = tarih.toLocaleTimeString("tr-TR", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
  return `${tarihMetni} ${saatMetni}`;
}

// 17 Eylul 2026: Ege'nin "arayuzler karisik" geri bildirimi uzerine
// baslanan tasarim/sadelestirme turu - sidebar ilk adim. Duz 13 maddelik
// liste, gunluk kullanim sikligina/islevine gore gruplara ayrildi + her
// maddeye kucuk bir ikon eklendi (Oasis'in ikonlu sidebar'indan esinlenildi).
// Roller filtresi mantigi degismedi, sadece MENU artik grup->oge yapisinda.
//
// 19 Eylul 2026 (Ege, Oasis'in kendi sidebar ekran goruntusunu paylasarak):
// Kasa'nin kendi ic sayfasindaki sol liste (Kasam/Kullanici Kasalari/Devir
// Talepleri/Tahsilat Talepleri/Kategoriler) yerine, Oasis'teki gibi ANA
// sidebar'da acilir/kapanir bir alt menu istedi - "Gelir Ekle"/"Gider Ekle"
// da (eskiden sadece Kasam sekmesindeki modal butonlariydi) birer alt menu
// maddesi olarak eklendi. Bir menu ogesinin `altOgeler`i varsa artik tiklama
// navigasyon degil sadece ac/kapa (accordion) - gercek navigasyon alt
// maddelerin kendi Link'leri uzerinden, `/kasa?view=...` sorgu parametresiyle
// (Kasa.jsx bunu useSearchParams ile okuyor). Her alt maddenin kendi
// `yetki` alani var - Kasa.jsx'teki TUM_SEKMELER ile BIREBIR ayni ince-
// taneli yetki anahtarlarini kullaniyor (orn. "kasa.kendi_yonet"), boylece
// bir kullanicinin gormedigi bir Kasa alt-gorunumu sidebar'da da gizli kalir.
//
// 19 Eylul 2026 (gece, Ege'nin ikinci geri bildirimi - Oasis'in ust sidebar
// bolumunun tam ekran goruntusunu paylasarak "sol taraftaki siniflandirmayi
// (gunluk islemler...) begenmedim bu tarz olsun" dedi): eski gruplar
// (Gunluk Islemler / Operasyon / Musteri / Yonetim) is islevine gore degil,
// gunluk kullanim sikligina gore rastgele bir araya getirilmisti. Oasis'in
// kendi sidebar mantigina gore yeniden gruplandirildi - her grup TEK bir is
// islevini temsil ediyor: SEFERLER / SATIS / OPERASYON / RAPORLAR (+ bizim
// icin gerekli olan Musteri/Yonetim, Oasis'te birebir karsiligi yok).
//
// 21 Eylul 2026 (Ege x2, ayni gun): (1) sabah "ikon-only + hover/tiklama
// flyout" istendi, somut bir kapanma bug'iyla birlikte geldi (pinlenen
// flyout kapanmiyordu, ust uste biniyordu). (2) gece buyuk erisilebilirlik
// briefiyle BUNUN TAM TERSI istendi - "sadece ikon kafa karistirici, HER
// ZAMAN metin etiketi goster" - sidebar tamamen etiketli hale donduruldu.
//
// 21 Eylul 2026, GECE 2. TUR (Ege: "sidebarları gizleyeceğimize karar
// vermiştik onu yap") - ikon-only tasarima BIR KEZ DAHA donuluyor, ama bu
// sefer (1)'deki bug DUZGUN cozuluyor (bkz. Layout.jsx bilesen govdesindeki
// acikFlyout state'i + ilgili useEffect'ler): tek global state (ayni anda
// max bir flyout acik), hover+tiklama+disari-tiklama+rota-degisimi hepsi
// kapatiyor. MENU_GRUPLARI veri yapisi YINE degismedi, sadece render sekli:
// - Tek maddeli, alt menusu olmayan gruplar (Ana Sayfa, Sefer Operasyon
//   Merkezi, Raporlar) dogrudan bir ikon-link, hover'da .kenar-cubugu-ipucu
//   tooltip'i.
// - Coklu maddeli gruplar (Satis, Operasyon, Musteri, Yonetim) TEK bir grup
//   ikonuna (GRUP_IKONLARI) indirgeniyor, saga acilan bir flyout grup
//   basligi + maddeleri (Kasa/Seferler'in kendi ic accordion'u dahil,
//   degismeden) gosteriyor.
const GRUP_IKONLARI = {
  "Genel Bakış": Home,
  "Satış": Wallet,
  "Operasyon": Bus,
  "Kasa": Banknote,
  "Müşteri": Users,
  "Yönetim": Building2,
  "UETDS": Satellite,
  "e-Bilet": FileCheck,
};

// 8 Ekim 2026 (platform yonetimi): platform yoneticisi bir firmada opsiyonel modulu kapatirsa o
// modulun menu maddeleri gizlenir (sunucu da zaten 403 doner - bkz. backend app/moduller.py).
const MODUL_YOLLARI = [
  ["/satis/kargolar", "kargo"],
  ["/musteri/aboneler", "abone"],
  ["/musteri/karaliste", "kara_liste"],
  ["/kasa", "kasa"],
  ["/uetds", "uetds"],
  ["/e-bilet", "efatura"],
  ["/entegrasyonlar", "online_kanal"],
];

function modulAcikMi(yol, moduller) {
  const sade = yol.split("?")[0];
  const eslesen = MODUL_YOLLARI.find(([onek]) => sade === onek || sade.startsWith(`${onek}/`));
  return !eslesen || (moduller || []).includes(eslesen[1]);
}

const MENU_GRUPLARI = [
  {
    // 24 Eylul 2026 (Ege: "Ana Sayfa + Komuta Merkezi'ni kapsayan en usteki
    // ana menu ogesinin bir metni yok, 'Operasyon' gibi standart bir parent
    // olsun" istegi): grup zaten 2 maddeli oldugu icin (Ana Sayfa +
    // Komuta Merkezi) render tarafinda otomatik olarak standart akordeon/
    // flyout grup govdesini kullaniyordu (`tekMadde` sadece tek-maddeli
    // gruplar icin devreye giriyor) - eksik olan SADECE baslik metniydi.
    baslik: "Genel Bakış",
    ogeler: [
      { yol: "/", etiket: "Ana Sayfa", roller: null, Ikon: Home },
      // 24 Eylul 2026 (Ege: "Ana Sayfa'yi eski/klasik haline dondur, yeni
      // operasyonel ozellikleri (Canli Radar/Aksiyon Merkezi/Finansal Isi
      // Haritasi) ayri, TAMAMEN CANLI VERIYE bagli bir modul olarak tasi"):
      // bkz. KomutaMerkezi.jsx'in kendi notu.
      { yol: "/komuta-merkezi", etiket: "Komuta Merkezi", roller: ["sahip", "operasyon"], Ikon: Radar },
    ],
  },
  // 22 Eylul 2026 (Ege): "Seferler" grubu (tek maddesi /gise - Sefer
  // Operasyon Merkezi) sidebar'dan KALDIRILDI - Ana Sayfa, satis yapabilen
  // roller icin (sahip/gise/operasyon) zaten AYNI bileseni (kompakt modda,
  // bkz. Dashboard.jsx + SeferOperasyonMerkezi.jsx'teki `kompakt` prop'u)
  // gosteriyor, iki ayri sidebar maddesi olarak durmasi gereksiz tekrardi.
  // /gise route'unun KENDISI App.jsx'te BILINCLI OLARAK KORUNDU - genis/
  // rahat (kompakt olmayan) sefer ekranina hizlica atlamak icin hala
  // kullanisli (ornegin BiletBulModal/KargoBulModal'daki ?sefer_id=
  // deep-link'i, bkz. 23 Eylul 2026, asagida .ust-cubuk-eylemler). Sadece
  // KALICI sidebar maddesi kaldirildi, sayfanin kendisi degil.
  {
    baslik: "Operasyon",
    ogeler: [
      // 24 Eylul 2026 (Ege, "eski Hatlar sayfasini SIL, yeni Hat Yonetimi
      // artik ana modulumuz olsun" istegi): eski klasik "Hatlar" sayfasi
      // (Duraklar/Kurallar/Kesintiler/Sube sekmeleri, Hatlar.jsx) projeden
      // TAMAMEN kaldirildi (dosya silindi, App.jsx route'u kaldirildi). Bu
      // madde artik dogrudan /hatlar'a gidiyor - eskiden mock-data'yla
      // calisan bir "onizleme" (HatYonetimi.jsx, bkz. o dosyanin kendi
      // notu) olan bu sayfa artik TEK ve ana hat yonetim modulu.
      { yol: "/hatlar", etiket: "Hatlar", roller: ["sahip", "operasyon"], Ikon: MapPin },
      // 25 Eylul 2026, 3. tur (Ege, "Filo Yönetimi modülü" istegi): eskiden
      // duz bir madde olan "Filo" artik Kasa/Seferler'deki AYNI altOgeler
      // deseniyle acilir bir alt menu - 3 sekme (Otobüsler/Personeller/
      // Araç Takip), hepsi ayni /filo route'unu `?view=` sorgu parametresiyle
      // paylasiyor (Filo.jsx bunu useSearchParams ile okuyor). Rozet
      // (bakim bekleyen otobus sayisi) artik PARENT degil, "Otobüsler" alt
      // maddesinin kendisinde gorunuyor - bkz. rozetSayisiniGetir() ve
      // AltMenuAkordeonu'nun asagida eklenen rozet destegi.
      {
        yol: "/filo",
        etiket: "Filo",
        roller: ["sahip", "operasyon"],
        Ikon: Bus,
        altOgeler: [
          { yol: "/filo?view=otobusler", etiket: "Otobüsler", yetki: null },
          { yol: "/filo?view=personeller", etiket: "Personeller", yetki: null },
          { yol: "/filo?view=arac-takip", etiket: "Araç Takip", yetki: null },
        ],
      },
      // 24 Eylul 2026 (Ege: "Tum Seferler ve Iptal Bekleyenler alt basliklarini
      // TAMAMEN KALDIR, sadece ana baslik kalsin ve direkt seferler sayfasina
      // gitsin"): artik akordeon degil, dogrudan link - /seferler?view=tumu'a
      // gidiyor (Seferler.jsx zaten ?view= yoksa da "tumu"ya dusuyor, ama
      // digerleriyle tutarlilik icin acikca yazildi). "Iptal Bekleyenler"
      // gorunumunun KENDISI kaldirilmadi (route hala calisiyor, bkz.
      // IptalBekleyenlerSekmesi) - sadece sidebar'daki ayri alt-madde linki
      // kaldirildi; o goruntuye Bildirimler panelindeki "Incele ->"
      // deep-link'inden (asagida) hala ulasiliyor.
      { yol: "/seferler?view=tumu", etiket: "Seferler", roller: ["sahip", "operasyon"], Ikon: ClipboardList },
    ],
  },
  {
    // 28 Eylul 2026 (Ege, "Sidebar hiyerarşik düzenleme" istegi): Kasa
    // artik "Satış" grubunun icinde bir alt-madde degil, Operasyon ile
    // Satış arasinda KENDI BASINA bir ana baslik (grup) - MENU_GRUPLARI
    // dizisindeki sirasi da tam olarak bunu yansitiyor (Operasyon hemen
    // ustte, Satış hemen altta). Eskiden bu 4 madde + Kullanici Kasalari/
    // Devir Talepleri/Tahsilat Talepleri TEK bir "Kasa" accordion-oge'sinin
    // altOgeler'iydi (o eski yapi hala Kasa.jsx'in kendi ic TUM_SEKMELER'i
    // icin gecerli, sadece sidebar'daki temsili degisti). Kasa artik grubun
    // KENDISI oldugu icin altta sadece 4 DUZ (flat) madde var - ayrica bir
    // accordion-parent gerekmiyor. Kullanici Kasalari/Devir Talepleri/
    // Tahsilat Talepleri Ege'nin acik istegiyle sidebar'dan TAMAMEN
    // kaldirildi (route'lari Kasa.jsx icinde hala calisiyor ve calismaya
    // devam ediyor - SADECE sidebar linkleri silindi, bu sayfalara artik
    // dogrudan URL ile erisiliyor). Ince taneli yetki filtresi
    // (`kasa.kendi_yonet` vb.) artik DUZ (altOgeler'siz) maddeler icin de
    // calisiyor - bkz. gorunurGruplar'daki filter (asagida, `oge.yetki`
    // kontrolu eklendi, eskiden sadece altOgeler icin vardi).
    baslik: "Kasa",
    ogeler: [
      {
        yol: "/kasa/kasam?aksiyon=gelir",
        etiket: "Gelir Ekle",
        roller: ["sahip", "gise", "operasyon", "muhasebe"],
        yetki: "kasa.kendi_yonet",
        Ikon: TrendingUp,
      },
      {
        yol: "/kasa/kasam?aksiyon=gider",
        etiket: "Gider Ekle",
        roller: ["sahip", "gise", "operasyon", "muhasebe"],
        yetki: "kasa.kendi_yonet",
        Ikon: TrendingDown,
      },
      {
        yol: "/kasa/kategoriler",
        etiket: "Kasa Kategorileri",
        roller: ["sahip", "gise", "operasyon", "muhasebe"],
        yetki: null,
        Ikon: Tag,
      },
      {
        yol: "/kasa/kasam",
        etiket: "Kasam",
        roller: ["sahip", "gise", "operasyon", "muhasebe"],
        yetki: "kasa.kendi_yonet",
        Ikon: Wallet,
      },
    ],
  },
  {
    baslik: "Satış",
    ogeler: [
      { yol: "/satis/biletler", etiket: "Biletler", roller: ["sahip", "gise", "operasyon"], Ikon: Ticket },
      { yol: "/satis/kargolar", etiket: "Kargolar", roller: ["sahip", "gise", "operasyon"], Ikon: Package },
      // 25 Eylul 2026 (Ege, "İptal Bekleyenler Sayfasının Menüye Eklenmesi"
      // istegi): eskiden bu ekranin sidebar'da hic yeri yoktu, sadece
      // Bildirimler panelindeki "Incele ->" deep-link'inden ulasiliyordu -
      // bkz. IadeDegisim.jsx. Rozet sayisi (bekleyenIadeSayisi) render
      // sirasinda asagida (gorunurGruplar hesaplanirken degil, dogrudan JSX
      // icinde) VeriContext'ten okunuyor.
      { yol: "/satis/iade-degisim", etiket: "İade ve Değişim", roller: ["sahip", "gise", "operasyon"], Ikon: ArrowLeftRight },
    ],
  },
  {
    baslik: "Müşteri",
    ogeler: [
      // 28 Eylul 2026 (Ege, "Müşteri modülü" istegi, madde 1 - AskUserQuestion
      // sonrasi netlesen karar): Ege'nin istedigi yeni "Müşteri" ANA BASLIGI
      // aslinda ZATEN var olan bu grup - yeni bir tekrarli baslik acmak
      // yerine (kafa karistirir) Aboneler/Kara Liste buraya, mevcut
      // Müşteriler/Müşteri Programları'nin yanina eklendi. `yetki` filtresi
      // (roller'e EK) diger Kasa/Kasa Kategorileri gibi ince taneli
      // yetkilerle AYNI desende - gorunurlugu ABONE_GORUNTULE/KARA_LISTE_
      // GORUNTULE belirliyor.
      {
        yol: "/musteri/aboneler",
        etiket: "Aboneler",
        roller: ["sahip", "gise", "operasyon", "muhasebe"],
        yetki: "abone.goruntule",
        Ikon: UserCheck,
      },
      {
        yol: "/musteri/karaliste",
        etiket: "Kara Liste",
        roller: ["sahip", "gise", "operasyon", "muhasebe"],
        yetki: "kara_liste.goruntule",
        Ikon: Ban,
      },
    ],
  },
  {
    baslik: "Raporlar",
    ogeler: [
      // 30 Eylul 2026 (Ege, "Enterprise SaaS" revizyonu istegi - KESIN
      // OLARAK): ayri "/raporlar/genel-bakis" sayfasi (patron/muhasebe icin
      // sifir-mock ozet, 30 Eylul sabahi eklenmisti) TAMAMEN KALDIRILDI -
      // tum icerigi (tarih filtresi + KPI + kirilim kartlari) artik tek
      // sayfada, "/raporlar" -> "Finansal Ozet" sekmesinde yasiyor. Ayri
      // sidebar maddesi/route/dosya gerek kalmadi.
      //
      // 4 Ekim 2026 (Ege, "Raporlar'da karisiklik var, kategorilere ayir,
      // Hat Bazinda Kar Orani sekmesini de yukaridan alip sidebar'a alt
      // baslik olarak ekle" istegi): Raporlar.jsx'in KENDI ICINDEKI
      // sekme-cubugu (Finansal Ozet/Sefer Karlilik Analizi) kaldirildi.
      // ILK DENEMEDE bu 3 kategori tek bir "Raporlar" oge'sinin altOgeler'i
      // olarak eklenmisti (Filo deseni) - ama Filo'nun grubu "Operasyon"
      // (farkli bir isim), burada hem GRUP hem TEK oge "Raporlar" oldugu
      // icin AltMenuAkordeonu iki kez ust uste "Raporlar" basligi
      // gosteriyordu (Ege ekran goruntusuyle bildirdi, 4 Ekim 2026 2. tur).
      // Duzeltme: Kasa grubundaki AYNI desen - DUZ (altOgeler'siz) 3 madde,
      // tek baslik grup.baslik="Raporlar" zaten yetiyor.
      {
        yol: "/raporlar?view=genel-bakis",
        etiket: "Finansal Özet",
        roller: ["sahip", "operasyon", "muhasebe"],
        Ikon: Wallet,
      },
      {
        yol: "/raporlar?view=sefer-karlilik",
        etiket: "Sefer Karlılık Analizi",
        roller: ["sahip", "operasyon", "muhasebe"],
        Ikon: TrendingUp,
      },
      {
        yol: "/raporlar?view=sube-bazinda",
        etiket: "Şube Bazında",
        roller: ["sahip", "operasyon", "muhasebe"],
        Ikon: Building2,
      },
    ],
  },
  {
    // 21 Eylul 2026 (Oasis sentezi, Yonetim/UETDS/e-Bilet buyuk genislemesi):
    // Oasis'in tam YONETIM sidebar bolumu birebir buraya getirildi - eskiden
    // tek bir "/yonetim" ikonu altinda ic sekme cubuguyla gezilen Kullanicilar/
    // Giris Denemeleri/Subeler/Duyurular artik Kasa/Seferler'deki gibi ayri
    // altOgeler-siz DUZ maddeler (Yonetim.jsx artik bunlari `?view=` sorgu
    // parametresiyle okuyor, bkz. o dosyadaki GORUNUMLER). Roller aynen eski
    // "/yonetim" maddesindeki genis erisimle birebir korundu (["sahip","gise",
    // "operasyon","muhasebe"]) - ince taneli yetki filtresi zaten Yonetim.jsx
    // icindeki her Sekmesi bileseninde ayrica uygulaniyor, sidebar seviyesinde
    // daraltmak mevcut erisimi kisitlar.
    //
    // Oasis'teki ayri "Sistem" basligi altindaki Ayarlar + Internet Satis
    // Sitesi ikilisinden Internet Satis Sitesi TAMAMEN CIKARILDI (Ege'nin acik
    // talimati: "internet satis sitemiz olmayack sadece sirketlerin ynetici
    // ve calisanlar kullanacak").
    //
    // 4 Ekim 2026 (Ege, ekran goruntusu uzerinden istegi): Ayarlar burada
    // ("tek maddeli bir grup acmak gereksiz" gerekcesiyle) KALMIYOR artik -
    // kendi ana basligi olarak MENU_GRUPLARI'nin EN ALTINA tasindi (asagida).
    // Duyurular da BURADAN TAMAMEN KALDIRILDI - Kasa'daki "Kullanici
    // Kasalari/Devir Talepleri/Tahsilat Talepleri" oncelinde OLDUGU GIBI
    // (bkz. o grubun kendi notu), SADECE sidebar linki kaldirildi; route/
    // sayfa/backend AYNEN calismaya devam ediyor, sadece dogrudan URL'den
    // erisiliyor artik.
    baslik: "Yönetim",
    ogeler: [
      { yol: "/muhasebe", etiket: "Muhasebe", roller: ["sahip", "muhasebe"], Ikon: Calculator },
      // 2 Ekim 2026 (Ege'nin sorusu - "gisedeki adamla firmanin patronu
      // ayni seyleri gormuyor degil mi": Kullanicilar VE Giris Denemeleri
      // icin cevap eskiden HAYIR, gormeleri gerekiyordu ama GORMELERI
      // LAZIM DEGILDI - roller burada genis birakilmisti (Kasa/Seferler
      // gibi diger Yonetim maddeleriyle ayni kalibi taklit ederek) ama
      // backend/app/routers/kullanici.py VE app/routers/auth.py'deki GET
      // /kullanicilar + GET /auth/giris-denemeleri uclarinin ikisi de
      // BILINCLI OLARAK yetki_gerekli() DEGIL dogrudan rol_gerekli("sahip")
      // kullaniyor (bkz. Yonetim.jsx dosya basi notu - "bu ekranin kendisi
      // butun diger yetkilendirmenin kaynagi"). Sonuc: gise/operasyon/
      // muhasebe bu iki linki sidebar'da GORUYORDU ama tiklayinca backend'den
      // 403 hatasi aliyordu - tutarsiz/bozuk bir UX. Duzeltildi: roller
      // artik backend'deki gercek erisimle BIREBIR ayni (sadece "sahip").
      {
        yol: "/yonetim?view=kullanicilar",
        etiket: "Kullanıcılar",
        roller: ["sahip"],
        Ikon: UserCog,
      },
      {
        yol: "/yonetim?view=giris-denemeleri",
        etiket: "Giriş Denemeleri",
        roller: ["sahip"],
        Ikon: LogIn,
      },
      {
        yol: "/yonetim?view=subeler",
        etiket: "Şubeler",
        roller: ["sahip", "gise", "operasyon", "muhasebe"],
        Ikon: Building,
      },
      { yol: "/yetki-gruplari", etiket: "Yetki Grupları", roller: ["sahip"], Ikon: ShieldCheck },
    ],
  },
  {
    // 21 Eylul 2026: Oasis'in UETDS bolumu - Sorgulamalar (bildirim/gonderim
    // gecmisi, eskiden Ayarlar.jsx'teki UetdsBildirimGecmisi + UetdsBaglanti
    // Testi), UETDS Hatlari/Durakları/Fiyat Tarifeleri (YENI - gercek CRUD +
    // yeni backend referans tablolari, bkz. app/models/uetds_referans.py).
    // Tumu sahip-only - backend'deki tum /uetds/* uclari rol_gerekli("sahip").
    baslik: "UETDS",
    ogeler: [
      { yol: "/uetds?view=sorgulamalar", etiket: "Sorgulamalar", roller: ["sahip"], Ikon: ListChecks },
      { yol: "/uetds?view=hatlar", etiket: "UETDS Hatları", roller: ["sahip"], Ikon: Route },
      { yol: "/uetds?view=duraklar", etiket: "UETDS Durakları", roller: ["sahip"], Ikon: MapPin },
      { yol: "/uetds?view=tarifeler", etiket: "Fiyat Tarifeleri", roller: ["sahip"], Ikon: Tag },
    ],
  },
  {
    // 21 Eylul 2026: Oasis'in e-Bilet bolumu - e-Bilet Belgeleri (eskiden
    // Ayarlar.jsx'teki EFaturaGecmisi, degismeden tasindi) ve e-Bilet Yolcu
    // Listesi (YENI - bir seferin yolcu manifestosu, var olan
    // GET /seferler/{id}/biletler ucunu kullaniyor).
    baslik: "e-Bilet",
    ogeler: [
      { yol: "/e-bilet?view=belgeler", etiket: "e-Bilet Belgeleri", roller: ["sahip"], Ikon: FileText },
      {
        yol: "/e-bilet?view=yolcu-listesi",
        etiket: "e-Bilet Yolcu Listesi",
        roller: ["sahip"],
        Ikon: ClipboardCheck,
      },
    ],
  },
  {
    // 4 Ekim 2026 (Ege, ekran goruntusu uzerinden istegi): Ayarlar, Yonetim
    // grubundan CIKARILIP buraya, MENU_GRUPLARI'nin EN ALTINA kendi ana
    // basligi olarak eklendi - tek maddeli grup oldugu icin (tekMadde
    // kontrolu, asagida) Ana Sayfa ile AYNI sade NavLink olarak render
    // ediliyor, akordeon/flyout GEREKMIYOR.
    baslik: "Ayarlar",
    ogeler: [
      { yol: "/ayarlar", etiket: "Ayarlar", roller: ["sahip", "operasyon", "muhasebe"], Ikon: Settings },
      // 8 Ekim 2026: online satis platformu baglantilari - sadece "online_kanal" modulu acik firmalarda gorunur.
      { yol: "/entegrasyonlar", etiket: "Online Satış Kanalları", roller: ["sahip"], Ikon: Satellite },
    ],
  },
];

export default function Layout() {
  const { user, cikisYap } = useAuth();
  const location = useLocation();
  const yetkilerim = user?.yetkiler || [];
  // 25 Eylul 2026 (Ege, "Sidebar Dinamik Bildirim Rozetleri" istegi):
  // ikisi de VeriContext'te hesaplaniyor (bkz. o dosyadaki yorum) - burada
  // sadece OKUNUYOR, arka planda veri (bir iade islenmesi, yeni bir arac
  // bakim tarihi girilmesi vb.) degistikce VeriContext'in kendi
  // temelVerileriYukle() tazelemesiyle bu degerler ANINDA guncellenir.
  const { bekleyenIadeSayisi, bakimBekleyenAracSayisi, bakimBekleyenAraclar, riskliMusteriSayisi } = useVeri();

  // Rozet sayisini bir menu maddesinin `yol`una gore dondurur - su an
  // sadece iki madde icin anlamli, digerleri icin 0 (rozet gosterilmez).
  function rozetSayisiniGetir(yol) {
    if (yol === "/satis/iade-degisim") return bekleyenIadeSayisi;
    // 25 Eylul 2026, 3. tur: "Filo" artik altOgeler'li bir grup - "/filo"
    // (grubun KENDI yolu, Operasyon'un kumulatif rozet toplaminda hala
    // sayilmasi icin) VE "/filo?view=otobusler" (alt maddenin KENDI
    // rozeti, Ege'nin "Otobüsler yazisinin yanina" istegi icin) AYNI sayiyi
    // paylasiyor.
    if (yol === "/filo" || yol === "/filo?view=otobusler") return bakimBekleyenAracSayisi;
    // 28 Eylul 2026 (Ege, "Müşteri modülü" istegi, madde 2 - "kırmızı bir
    // bildirim rozeti" talebi birebir): riskliMusteriSayisi de digerleri
    // gibi VeriContext'te (aboneler analizinden) hesaplaniyor, burada
    // sadece okunuyor.
    if (yol === "/musteri/aboneler") return riskliMusteriSayisi;
    return 0;
  }

  // 25 Eylul 2026 (Ege, "Kumulatif Sidebar Bildirimleri (Parent Menu
  // Badges)" istegi): "Satis" akordeonu KAPALIYKEN (genis modda) icindeki
  // "Iade ve Degisim" rozeti gorunmuyordu - ayni sorun dar/ikon-only modda
  // da var (sidebar varsayilan olarak ZATEN dar - bkz. sidebarGenis'in
  // ilk degeri), oradaki grup ikonuna da hicbir rozet YOKTU, sadece hover
  // ile acilan flyout panelinde alt maddeler gorunuyordu. Asagidaki iki
  // fonksiyon HER İKİ modda da (genis akordeon basligi + dar ikon) ust
  // grup seviyesinde "toplam" bir rozet gostermek icin - grubun tum
  // duz maddelerindeki (altOgeler'siz) rozet sayilarini topluyor.
  function grupRozetSayisiniGetir(grup) {
    return grup.ogeler.reduce((toplam, oge) => toplam + rozetSayisiniGetir(oge.yol), 0);
  }

  // Su an bir grupta ayni anda hem kirmizi hem turuncu rozetli madde
  // birlesmiyor (Satis: sadece kirmizi, Operasyon: sadece turuncu) - ileride
  // birlesirse kirmizi (daha yuksek onem) kazanir.
  // 28 Eylul 2026 (Ege, "Müşteri modülü" istegi, madde 2): eskiden burada
  // TEK bir yol ("/satis/iade-degisim") hardcode'luydu - "Aboneler"deki
  // riskli musteri rozetinin de kirmizi olmasi gerektigi icin (Ege'nin
  // acik istegi) bir DIZI'ye genisletildi. Ayni anda iki kirmizi-tetikleyen
  // maddenin bir grupta birlesmesi durumu su an yok (Satis: sadece iade,
  // Musteri: sadece aboneler) - ileride birlesirse zaten "some" true donmeye
  // devam eder.
  const KIRMIZI_ROZET_YOLLARI = ["/satis/iade-degisim", "/musteri/aboneler"];

  function grupRozetRengi(grup) {
    const kirmiziMi = grup.ogeler.some(
      (oge) => KIRMIZI_ROZET_YOLLARI.includes(oge.yol) && rozetSayisiniGetir(oge.yol) > 0
    );
    return kirmiziMi ? "bg-red-500" : "bg-orange-500";
  }

  // 24 Eylul 2026 (Ege, "Sidebar UX kritik mantik hatalari" turu): eskiden
  // TEK bir acikFlyout state'i hem dar (ikon) hem genis (etiketli) modda
  // AYNI "saga firlama" (absolute flyout) mantigini kullaniyordu - genis
  // modda da bir flyout gibi davranip tiklama ile hover'in cakismasina
  // (aninda kapanma bug'i) sebep oluyordu. Artik iki mod TAMAMEN ayri
  // render yollarindan geciyor (bkz. asagidaki <aside> govdesi), bu yuzden
  // iki AYRI ac/kapa state'i var:
  // - acikAltMenu: Kasa/Seferler gibi kendi altOgeler'i olan bir maddenin
  //   ic akordeonu - HEM dar moddaki (flyout icinde) HEM genis moddaki
  //   (satir-ici) akordeon icin ORTAK kullaniliyor (ikisi ayni anda hic
  //   render edilmedigi icin cakisma yok).
  // - acikUstGrup: SADECE genis modda anlamli - Satis/Operasyon/... gibi
  //   coklu maddeli bir ust grubun kendi akordeonu. Dar modda bu hic
  //   kullanilmiyor, oradaki panel artik hicbir JS state'ine bagli degil,
  //   tamamen CSS `group-hover` ile aciliyor/kapaniyor (Ege'nin acik
  //   talebi: "onClick'e BAGLI OLMASIN, tamamen CSS group-hover mantigiyla
  //   calissin").
  const [acikAltMenu, setAcikAltMenu] = useState(null);
  const [acikUstGrup, setAcikUstGrup] = useState(null);

  // 22 Eylul 2026 (Ege, Oasis'in logo+ok butonunu ornek gostererek): sidebar
  // varsayilan olarak HALA dar ikon-only (21 Eylul'deki "ikon-only'e KESIN
  // donus" kararina dokunulmadi) - ama artik ustteki logo kutusuna tiklayarak
  // kullanici ELLE genisletip TUM baslikları/etiketleri gorebiliyor, tekrar
  // tiklayinca daraliyor. Sayfa yenilenince varsayilana (dar) doner - kalici
  // bir tercih olarak saklamiyoruz, bilincli basit tutuldu.
  const [sidebarGenis, setSidebarGenis] = useState(false);

  // 21 Eylul 2026 (Ege, Oasis'in ust cubugunu ornek gostererek): "Bildirimler"
  // ikonu SAHTE degil - zaten var olan /dashboard/kritik-aksiyonlar ucundan
  // (Raporlar > Genel Bakis'taki Kritik Aksiyonlar karti ile AYNI veri)
  // besleniyor. Yetkisi olmayan roller icin (403) sessizce bos kalir.
  const [kritikAksiyonlar, setKritikAksiyonlar] = useState([]);
  const [bildirimMenuAcik, setBildirimMenuAcik] = useState(false);
  const [hesapMenuAcik, setHesapMenuAcik] = useState(false);
  // 23 Eylul 2026 (Ege: "açılır kapanır her yerde (örnek: bildirimler) bir
  // kere basınca açılıyor, tekrar tıklamadan kapanmıyor, fareyle uzaklaşsam
  // bile - uzaklaştığımda kapanır şekilde olsun") - bu ikisi (Bildirimler ve
  // Hesabım) o zamana kadar disari tiklamayi hic dinlemiyordu, bkz. asagidaki
  // useEffect.
  const bildirimRef = useRef(null);
  const hesapRef = useRef(null);

  // 23 Eylul 2026 (Ege, "Bilet Bul"/"Kargo Bul" arama modalleri istegi).
  const [biletBulAcik, setBiletBulAcik] = useState(false);
  const [kargoBulAcik, setKargoBulAcik] = useState(false);

  // 23 Eylul 2026 (Ege: "sitenin herhangi bir yerine güncel tarih ve saati
  // eklemen mümkün mü"): ust cubukta canli (saniyede bir guncellenen) bir
  // saat/tarih gostergesi - personelin gun icinde "su an saat kac" diye
  // baska bir yere bakmasina gerek kalmasin diye. Sefer otomatik secimi
  // zaten HER ZAMAN `new Date()` (gercek "su an") kullaniyor (bkz.
  // SeferOperasyonMerkezi.jsx enUygunOtomatikSeferiBul cagrisi) - o kisim
  // icin ekstra bir degisiklik gerekmedi, sadece bu saat GORUNUR hale
  // getirildi.
  const [suankiZaman, setSuankiZaman] = useState(() => new Date());
  useEffect(() => {
    const zamanlayici = setInterval(() => setSuankiZaman(new Date()), 1000);
    return () => clearInterval(zamanlayici);
  }, []);

  // 25 Eylul 2026 (Ege, "Acil Durum Bildirimi (Kriz Zekasi)" istegi):
  // eskiden bu SADECE mount'ta (kullanici degistiginde) cekiliyordu -
  // artik VeriContext'teki gercek iptal islemleri sonrasi ("kritik-aksiyon-
  // yenile" event'i, bkz. Seferler.jsx::seferiIptalEt ve VeriContext.jsx::
  // updateSeferStatus) ayrica TEKRAR cekiliyor, boylece satilmis bileti
  // olan bir sefer iptal edildiginde zil, sayfa yenilenmeden ANINDA
  // guncelleniyor.
  useEffect(() => {
    if (!user) return undefined;
    function kritikAksiyonlariYukle() {
      apiFetch("/dashboard/kritik-aksiyonlar").then(async (yanit) => {
        if (yanit.ok) setKritikAksiyonlar(await yanit.json());
      });
    }
    kritikAksiyonlariYukle();
    window.addEventListener("kritik-aksiyon-yenile", kritikAksiyonlariYukle);
    return () => window.removeEventListener("kritik-aksiyon-yenile", kritikAksiyonlariYukle);
  }, [user]);

  // 25 Eylul 2026 (Ege, "Bildirimleri Temizleme" istegi): backend'de bir
  // "bildirimi kapat/goster" ucu YOK - /dashboard/kritik-aksiyonlar her
  // seferinde ayni kriterlere gore YENIDEN hesaplanan bir liste donduruyor
  // (bkz. yukaridaki not). Bu yuzden "temizleme" burada SADECE bu oturumdaki
  // yerel state'ten cikarma anlamina geliyor - sayfa yenilenince (veya
  // "Sayfayi Yenile" ikonuna basilinca) liste backend'den tekrar cekilip
  // ayni kritik aksiyonlar varsa yeniden gorunur; bu, Ege'ye raporda
  // belirtilecek bilincli bir sinirlama (kalici "okundu/gizlendi" durumu
  // icin backend'de bir alan/uc gerekir).
  function kritikAksiyonuKaldir(index) {
    setKritikAksiyonlar((onceki) => onceki.filter((_, i) => i !== index));
  }

  function tumBildirimleriTemizle() {
    setKritikAksiyonlar([]);
  }

  // 24 Eylul 2026 (Ege: "Sayfa yenilense bile aktif bir sayfadaysak ilgili
  // akordeon otomatik acik gelsin" istegi): rota degisince (VEYA ilk
  // yuklemede) hem ust-grup hem alt-menu seviyesini, o an icinde
  // bulundugumuz sayfaya gore ONCEDEN aciyor - boylece kullanici Sidebar'i
  // sonradan genisletse bile dogru akordeon(lar) zaten acik geliyor.
  // MENU_GRUPLARI (filtrelenmemis, sabit/modul-seviyesi referans)
  // kullaniliyor - asagidaki gorunurGruplar her render'da YENIDEN
  // hesaplandigi icin dependency olarak kullanilamaz (sonsuz donguye sebep
  // olurdu).
  useEffect(() => {
    const grupEslesen = MENU_GRUPLARI.find((grup) =>
      grup.ogeler.some((oge) => location.pathname === oge.yol.split("?")[0])
    );
    if (grupEslesen?.baslik) setAcikUstGrup(grupEslesen.baslik);

    const ogeEslesen = MENU_GRUPLARI.flatMap((g) => g.ogeler).find(
      (oge) => oge.altOgeler && location.pathname === oge.yol
    );
    if (ogeEslesen) setAcikAltMenu(ogeEslesen.yol);
  }, [location.pathname]);

  // 23 Eylul 2026 (Ege: "açılır kapanır her yerde (örnek: bildirimler) bir
  // kere basınca açılıyor, tekrar tıklamadan kapanmıyor, fareyle uzaklaşsam
  // bile - uzaklaştığımda kapanır şekilde olsun"): Bildirimler ve Hesabım
  // acilir menuleri disari tiklamayi hic dinlemiyordu - sol sidebar'in kendi
  // ac/kapa mantigindan (24 Eylul 2026 itibariyle tamamen CSS group-hover/
  // tiklamali akordeona gecti, bkz. <aside> govdesi) BAGIMSIZ ayni desen
  // (ref + mousedown disari-tiklama) burada da uygulandi. Ikisi tek
  // useEffect'te - hangisi aciksa sadece o kapatiliyor, digerine
  // dokunulmuyor.
  useEffect(() => {
    if (!bildirimMenuAcik && !hesapMenuAcik) return undefined;
    function disariTiklaninca(e) {
      if (bildirimMenuAcik && bildirimRef.current && !bildirimRef.current.contains(e.target)) {
        setBildirimMenuAcik(false);
      }
      if (hesapMenuAcik && hesapRef.current && !hesapRef.current.contains(e.target)) {
        setHesapMenuAcik(false);
      }
    }
    document.addEventListener("mousedown", disariTiklaninca);
    return () => document.removeEventListener("mousedown", disariTiklaninca);
  }, [bildirimMenuAcik, hesapMenuAcik]);

  const gorunurGruplar = MENU_GRUPLARI.map((grup) => ({
    ...grup,
    ogeler: grup.ogeler
      // 28 Eylul 2026 (Ege, "Sidebar hiyerarşik düzenleme" istegi - Kasa
      // ana baslik oldu): `oge.yetki` kontrolu eklendi - eskiden ince
      // taneli yetki filtresi SADECE altOgeler icin vardi (asagidaki
      // .map()), ama Kasa'nin yeni 4 duz maddesi (Gelir Ekle/Gider Ekle/
      // Kasam) kendi `kasa.kendi_yonet` yetkisini artik DUZ oge seviyesinde
      // tasiyor - bu satir olmadan yetkisi olmayan bir kullanici bu
      // maddeleri (Kasa Kategorileri haric, onun yetki'si zaten null)
      // sidebar'da gorurdu. Digerlerindeki `!oge.yetki ||` sayesinde
      // yetki alani olmayan (undefined) tum eski duz maddeler etkilenmedi.
      .filter(
        (oge) =>
          (!oge.roller || (user && oge.roller.includes(user.rol))) &&
          (!oge.yetki || yetkilerim.includes(oge.yetki)) &&
          modulAcikMi(oge.yol, user?.moduller)
      )
      .map((oge) =>
        oge.altOgeler
          ? { ...oge, altOgeler: oge.altOgeler.filter((alt) => !alt.yetki || yetkilerim.includes(alt.yetki)) }
          : oge
      ),
  })).filter((grup) => grup.ogeler.length > 0);

  // Bir maddenin (grup icindeki duz oge VEYA Kasa/Seferler tarzi alt oge)
  // "aktif" sayilmasi icin pathname + (varsa) sorgu parametrelerinin TAMAMEN
  // eslesmesi gerekiyor - NavLink'in kendi isActive'i sadece pathname'e
  // bakiyor, sorgu parametresi farkini ayirt edemiyor. Bu artik sadece
  // Kasa/Seferler'in altOgeler'i icin degil, Yonetim/UETDS/e-Bilet gibi ayni
  // pathname'i (orn. "/yonetim") birden fazla "?view=" maddesiyle paylasan
  // DUZ gruplar icin de gerekli (21 Eylul 2026, Oasis Yonetim/UETDS/e-Bilet
  // genislemesi) - bu yuzden hem "?" iceren hem icermeyen yollari destekliyor.
  function yolAktifMi(hedefYol) {
    const [yol, sorgu] = hedefYol.split("?");
    if (!sorgu) return location.pathname === yol;
    return location.pathname === yol && location.search === `?${sorgu}`;
  }

  // Rail'deki grup ikonunun "icindeyiz" vurgusu icin - gruptaki HERHANGI bir
  // maddenin sayfasindaysak (alt sayfalar dahil, sorgu farki onemsiz) ikon
  // vurgulanir.
  function grupIciAktifMi(grup) {
    return grup.ogeler.some((oge) => location.pathname === oge.yol.split("?")[0]);
  }

  const harfler = baslangicHarfleriniAl(user?.ad_soyad);

  return (
    <div className="uygulama-govde">
      {/* 24 Eylul 2026 (Ege, "Sidebar UX kritik mantik hatalari" turu -
          Tailwind'e gecirildi): iki mod artik TAMAMEN ayri render
          yollarindan geciyor, ortak bir "hem hover hem tiklama" mantigi
          YOK:
          1. GENIS mod (sidebarGenis): hicbir yerde absolute/flyout YOK -
             coklu maddeli bir grubun basligina tiklaninca alt maddeler
             AYNI SUTUNDA, asagi dogru (akordeon) aciliyor. Acik/kapali
             durumu acikUstGrup (grup seviyesi) + acikAltMenu (Kasa/Seferler
             gibi kendi alt maddesi olan bir ogenin ic seviyesi) state'leri
             tutuyor - rota degisince ilgili ikisi de otomatik aciliyor
             (bkz. yukaridaki useEffect).
          2. DAR mod: alt maddeler saga dogru ucan bir panel olarak aciliyor
             ama bu TAMAMEN CSS `group`/`group-hover` ile - hicbir JS
             state'ine bagli degil, bu yuzden ikona REFLEKS olarak
             tiklamak (eskiden acikFlyout'u kapatiyordu) artik hicbir sey
             yapmiyor, menu sadece fare gercekten oradan ayrilinca kapaniyor.
          Her iki modda da genislik/akordeon gecisleri
          transition-all duration-300 ease-in-out ile yumusatiliyor. */}
      <aside
        className={`flex h-full flex-shrink-0 flex-col bg-gray-800 py-4 text-white transition-all duration-300 ease-in-out ${
          sidebarGenis ? "w-60 px-3" : "w-[76px] items-center px-2"
        }`}
      >
        {/* 22 Eylul 2026 (Ege: "sol taraftaki ikonların olduğu kısım... en
            üste benim firmamın logosunu koycağımızı söylüyorduk oraya attığım
            ss deki gibi bir buton ekle ve ona basınca sol taraftaki sidebar
            açılabilir ve başlıklar görülebilir olsun"): logo kutusunun
            KENDİSİ artık tıklanabilir bir buton - sidebarGenis'i toggle
            ediyor. Gerçek firma logosu henüz gelmedi, Bus ikonlu rozet
            şimdilik yer tutucu. */}
        <button
          type="button"
          className={`group relative mb-4 flex h-12 flex-shrink-0 appearance-none items-center justify-center rounded-xl border-0 bg-gradient-to-br from-blue-600 to-blue-700 text-white shadow-md transition-all duration-300 ease-in-out ${
            sidebarGenis ? "w-full justify-start gap-3 px-3" : "w-12"
          }`}
          onClick={() => setSidebarGenis((acik) => !acik)}
          title={sidebarGenis ? "Menüyü daralt" : "Menüyü genişlet"}
        >
          <Bus size={20} strokeWidth={2.2} className="flex-shrink-0" />
          {sidebarGenis ? (
            <span className="text-sm font-semibold">Otobüs ERP</span>
          ) : (
            <span className="pointer-events-none absolute left-full top-1/2 z-[60] ml-2.5 -translate-y-1/2 whitespace-nowrap rounded-md bg-gray-900 px-2.5 py-1.5 text-xs font-medium text-white opacity-0 shadow-lg transition-opacity duration-150 group-hover:opacity-100">
              Otobüs ERP
            </span>
          )}
          <span className="absolute -bottom-1 -right-1 flex h-[17px] w-[17px] items-center justify-center rounded-full border-2 border-gray-800 bg-gray-900 text-gray-400">
            <ChevronRight
              size={11}
              strokeWidth={3}
              className={`transition-transform duration-300 ease-in-out ${sidebarGenis ? "rotate-180" : ""}`}
            />
          </span>
        </button>

        <nav className={`flex w-full flex-1 flex-col gap-1 ${sidebarGenis ? "" : "items-center"}`}>
          {gorunurGruplar.map((grup, index) => {
            const anahtar = grup.baslik || `grup-${index}`;
            const tekMadde = grup.ogeler.length === 1 && !grup.ogeler[0].altOgeler ? grup.ogeler[0] : null;

            // Tek maddeli, alt menusu olmayan gruplar (Ana Sayfa):
            // her iki modda da ayni bir NavLink - dar modda ikon+hover-
            // tooltip, genis modda ikon+etiket yan yana. (4 Ekim 2026:
            // Raporlar artik 3 DUZ maddeli bir grup - Kasa gibi akordeon/
            // flyout yolundan geciyor, tekMadde degil.)
            if (tekMadde) {
              return (
                <NavLink
                  key={anahtar}
                  to={tekMadde.yol}
                  end={tekMadde.yol === "/"}
                  // 24 Eylul 2026 (Ege, "sidebar dar modda herhangi bir ana
                  // menu ikonuna tiklaninca yumusakca acilsin" istegi): bu
                  // maddenin alt menusu olmadigi icin sadece sidebar'i
                  // genisletiyor - zaten genisse no-op.
                  onClick={() => setSidebarGenis(true)}
                  className={({ isActive }) =>
                    `group relative flex flex-shrink-0 items-center gap-3 rounded-lg bg-transparent transition-colors ${
                      sidebarGenis ? "w-full px-3 py-2.5" : "h-12 w-12 justify-center"
                    } ${isActive ? "bg-blue-600 text-white" : "text-slate-300 hover:bg-white/10 hover:text-white"}`
                  }
                >
                  {({ isActive }) => (
                    <>
                      <tekMadde.Ikon
                        size={20}
                        strokeWidth={1.9}
                        className={`flex-shrink-0 ${isActive ? "text-white" : "text-slate-300"}`}
                      />
                      {sidebarGenis ? (
                        <span className="truncate text-sm font-medium">{tekMadde.etiket}</span>
                      ) : (
                        <span className="pointer-events-none absolute left-full top-1/2 z-[60] ml-2.5 -translate-y-1/2 whitespace-nowrap rounded-md bg-gray-900 px-2.5 py-1.5 text-xs font-medium text-white opacity-0 shadow-lg transition-opacity duration-150 group-hover:opacity-100">
                          {tekMadde.etiket}
                        </span>
                      )}
                    </>
                  )}
                </NavLink>
              );
            }

            const GrupIkonu = GRUP_IKONLARI[grup.baslik] || grup.ogeler[0].Ikon;
            const grupAktif = grupIciAktifMi(grup);

            // === GENIS MOD: tam akordeon, ASLA saga firlayan panel yok ===
            if (sidebarGenis) {
              const grupAcik = acikUstGrup === anahtar;
              return (
                <div key={anahtar} className="w-full">
                  <button
                    type="button"
                    onClick={() => setAcikUstGrup((onceki) => (onceki === anahtar ? null : anahtar))}
                    className={`flex w-full appearance-none items-center gap-3 rounded-lg border-0 bg-transparent px-3 py-2.5 text-sm font-medium transition-colors hover:bg-white/10 hover:text-white ${
                      grupAktif ? "text-white" : "text-slate-300"
                    }`}
                  >
                    <GrupIkonu
                      size={20}
                      strokeWidth={1.9}
                      className={`flex-shrink-0 ${grupAktif ? "text-white" : "text-slate-300"}`}
                    />
                    <span className="flex-1 truncate text-left">{grup.baslik}</span>
                    {grupRozetSayisiniGetir(grup) > 0 && (
                      <span
                        className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-bold text-white ${grupRozetRengi(
                          grup
                        )}`}
                      >
                        {grupRozetSayisiniGetir(grup)}
                      </span>
                    )}
                    <ChevronDown
                      size={15}
                      strokeWidth={2}
                      className={`flex-shrink-0 text-gray-400 transition-transform duration-300 ease-in-out ${
                        grupAcik ? "rotate-180" : ""
                      }`}
                    />
                  </button>

                  {/* CSS-only yukseklik animasyonu (grid-template-rows
                      0fr<->1fr hilesi) - JS ile piksel yuksekligi olcmeye
                      gerek kalmadan puruzsuz acilip kapaniyor. */}
                  <div
                    className={`grid transition-all duration-300 ease-in-out ${
                      grupAcik ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"
                    }`}
                  >
                    <div className="overflow-hidden">
                      <div className="ml-4 mt-0.5 flex flex-col gap-0.5 border-l border-gray-700 pl-3">
                        {grup.ogeler.map((oge) =>
                          oge.altOgeler ? (
                            <AltMenuAkordeonu
                              key={oge.yol}
                              oge={oge}
                              acik={acikAltMenu === oge.yol}
                              aktifMi={location.pathname === oge.yol}
                              onBasligaTikla={() =>
                                setAcikAltMenu((onceki) => (onceki === oge.yol ? null : oge.yol))
                              }
                              yolAktifMi={yolAktifMi}
                              rozetSayisiniGetir={rozetSayisiniGetir}
                            />
                          ) : (
                            <Link
                              key={oge.yol}
                              to={oge.yol}
                              className={`flex items-center gap-2.5 rounded-md bg-transparent px-2.5 py-2 text-sm transition-colors ${
                                yolAktifMi(oge.yol)
                                  ? "bg-blue-600 text-white"
                                  : "text-slate-300 hover:bg-white/10 hover:text-white"
                              }`}
                            >
                              <oge.Ikon size={16} strokeWidth={1.9} className="flex-shrink-0" />
                              <span className="truncate">{oge.etiket}</span>
                              {rozetSayisiniGetir(oge.yol) > 0 && (
                                <span
                                  className={`ml-auto shrink-0 rounded-full px-2 py-0.5 text-xs font-bold text-white ${
                                    oge.yol === "/satis/iade-degisim" ? "bg-red-500" : "bg-orange-500"
                                  }`}
                                >
                                  {rozetSayisiniGetir(oge.yol)}
                                </span>
                              )}
                            </Link>
                          )
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              );
            }

            // === DAR MOD: ikon + tamamen CSS group-hover ile acilan panel ===
            // 24 Eylul 2026 (Ege, "herhangi bir ana menu ikonuna tiklaninca
            // sidebar acilsin, alt menusu varsa o akordeon da otomatik
            // genissin" istegi): bu ikonun kendi alt menusu (grup.ogeler)
            // oldugu icin tiklaninca hem sidebar genisliyor HEM DE genis
            // moddaki karsiligi olan ust-grup akordeonu (acikUstGrup) ayni
            // anda aciliyor - kullanici sidebar acildiginda alt maddeleri
            // tekrar tiklamadan hazir goruyor. Hover-flyout davranisi
            // (CSS group-hover) aynen korunuyor, bu SADECE ek bir tiklama
            // davranisi.
            return (
              <div key={anahtar} className="group relative flex w-full justify-center">
                <button
                  type="button"
                  onClick={() => {
                    setSidebarGenis(true);
                    setAcikUstGrup(anahtar);
                  }}
                  className={`relative flex h-12 w-12 flex-shrink-0 appearance-none items-center justify-center rounded-lg border-0 bg-transparent transition-colors hover:bg-white/10 hover:text-white ${
                    grupAktif ? "text-white" : "text-slate-300"
                  }`}
                >
                  <GrupIkonu size={20} strokeWidth={1.9} className={grupAktif ? "text-white" : "text-slate-300"} />
                  {/* 25 Eylul 2026 (Ege, "Kumulatif Sidebar Bildirimleri"
                      istegi): dar/ikon-only modda (sidebar'in VARSAYILAN
                      hali) grubun kendi metni yok, bu yuzden tam sayili hap
                      yerine ikonun kosesinde kucuk bir nokta - fare
                      gotururse zaten flyout panelinde tam sayi gorunuyor. */}
                  {grupRozetSayisiniGetir(grup) > 0 && (
                    <span
                      className={`absolute right-1.5 top-1.5 h-2.5 w-2.5 rounded-full ring-2 ring-gray-900 ${grupRozetRengi(
                        grup
                      )}`}
                    />
                  )}
                </button>

                {/* Saga acilan panel - tamamen CSS `group-hover` ile kontrol
                    ediliyor, hicbir JS state'ine bagli DEGIL (Ege'nin 24
                    Eylul talebi: ikona reflaks tiklama panel'i kapatmasin).
                    `pl-2` BILINCLI OLARAK margin degil padding - boylece fare
                    ikon ile panel arasindaki bosluktan gecerken de hala
                    `.group`'un kendi kutusunun icinde sayiliyor, panel erken
                    kapanmiyor (klasik "hover flyout gap" bug'inin cozumu). */}
                <div className="invisible absolute left-full top-0 z-50 w-60 pl-2 opacity-0 transition-all duration-150 ease-out group-hover:visible group-hover:opacity-100">
                  <div className="rounded-xl border border-gray-700 bg-gray-800 p-2 shadow-2xl">
                    <div className="px-2.5 pb-1.5 text-[0.68rem] font-semibold uppercase tracking-wider text-gray-500">
                      {grup.baslik}
                    </div>
                    <div className="flex flex-col gap-0.5">
                      {grup.ogeler.map((oge) =>
                        oge.altOgeler ? (
                          <AltMenuAkordeonu
                            key={oge.yol}
                            oge={oge}
                            acik={acikAltMenu === oge.yol}
                            aktifMi={location.pathname === oge.yol}
                            onBasligaTikla={() =>
                              setAcikAltMenu((onceki) => (onceki === oge.yol ? null : oge.yol))
                            }
                            yolAktifMi={yolAktifMi}
                            rozetSayisiniGetir={rozetSayisiniGetir}
                          />
                        ) : (
                          <Link
                            key={oge.yol}
                            to={oge.yol}
                            className={`flex items-center gap-2.5 rounded-md bg-transparent px-2.5 py-2 text-sm transition-colors ${
                              yolAktifMi(oge.yol)
                                ? "bg-blue-600 text-white"
                                : "text-slate-300 hover:bg-white/10 hover:text-white"
                            }`}
                          >
                            <oge.Ikon size={16} strokeWidth={1.9} className="flex-shrink-0" />
                            <span className="truncate">{oge.etiket}</span>
                            {rozetSayisiniGetir(oge.yol) > 0 && (
                              <span
                                className={`ml-auto shrink-0 rounded-full px-2 py-0.5 text-xs font-bold text-white ${
                                  oge.yol === "/satis/iade-degisim" ? "bg-red-500" : "bg-orange-500"
                                }`}
                              >
                                {rozetSayisiniGetir(oge.yol)}
                              </span>
                            )}
                          </Link>
                        )
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </nav>
      </aside>

      <div className="ana-icerik">
        {/* 21 Eylul 2026 (Ege, B2B SaaS header revizyonu - hedef kitle 30-50+
            yas operasyon personeli): ust cubuk artik bir hafif golge de
            tasiyor (mevcut border-bottom'a ek, index.css) + Bildirimler ile
            hesap/isyeri grubu arasinda ince bir ayrac + isyeri (tenant)
            rozeti (gercek Tenant.firma_adi, /auth/me'ye eklendi, bkz.
            backend/app/routers/auth.py) + hesap butonunda artik bir isim
            yerine baslangic-harfli renkli bir avatar rozeti var. */}
        <header className="ust-cubuk">
          {/* 23 Eylul 2026 (Ege: "bilet bul ve kargo bul a basınca bizde de
              böyle bir şey çıksın ve buradan bulunsun istiyorum ama bizim
              şuankinde sefer opersayon merkezine atıyor bunu hemen düzelt" -
              rakip Oasis demosundaki (demo21.enuygunoasis.com) arama
              modallerine karsilik). "Bilet Bul" ONCEDEN dogrudan /gise'ye
              Link veriyordu, artik BiletBulModal'i aciyor - "Kargo Bul" ise
              hic yoktu, bu turda eklendi (KargoBulModal). */}
          <div className="ust-cubuk-eylemler">
            <button type="button" className="ust-cubuk-eylem-birincil" onClick={() => setBiletBulAcik(true)}>
              <Search size={16} strokeWidth={2} />
              Bilet Bul
            </button>
            <button type="button" className="ust-cubuk-eylem-ikincil" onClick={() => setKargoBulAcik(true)}>
              <Package size={16} strokeWidth={2} />
              Kargo Bul
            </button>
          </div>

          <div className="ust-cubuk-sag">
            <div className="ust-cubuk-saat" title="Güncel tarih ve saat">
              <Clock size={15} strokeWidth={2} />
              <span>{suankiZamanEtiketiOlustur(suankiZaman)}</span>
            </div>

            <button
              type="button"
              className="ust-cubuk-ikon-buton"
              title="Sayfayı Yenile"
              onClick={() => window.location.reload()}
            >
              <RefreshCw size={17} strokeWidth={2} />
            </button>

            <div className="ust-cubuk-acilir" ref={bildirimRef}>
              <button
                type="button"
                className="ust-cubuk-ikon-buton ust-cubuk-bildirim-buton"
                title="Bildirimler"
                onClick={() => {
                  setBildirimMenuAcik((acik) => !acik);
                  setHesapMenuAcik(false);
                }}
              >
                <Bell size={17} strokeWidth={2} />
                {/* 25 Eylul 2026, 3. tur (Ege, "Bu sayıyı hem üst header'daki
                    bildirim çanına ... ekle" istegi): zilin ust rozeti
                    artik kritikAksiyonlar (sefer iptal/iade) + bakim
                    bekleyen otobus sayisinin TOPLAMI - asagida ayri, kendi
                    basligi olan bir blokta listeleniyor (kritikAksiyonlar'in
                    aksine bu blok tek-tek SILINEMEZ/dismiss edilemez, salt
                    bilgi amacli). */}
                {kritikAksiyonlar.length + bakimBekleyenAracSayisi > 0 && (
                  <span className="ust-cubuk-rozet">
                    {kritikAksiyonlar.length + bakimBekleyenAracSayisi}
                  </span>
                )}
              </button>
              {bildirimMenuAcik && (
                <div className="ust-cubuk-acilir-menu ust-cubuk-bildirim-menu">
                  <div className="ust-cubuk-acilir-baslik" style={{ marginBottom: 0 }}>
                    Kritik Aksiyonlar
                  </div>
                  {kritikAksiyonlar.length === 0 && (
                    <p className="bilgi-notu">Şu an bekleyen kritik bir aksiyon yok.</p>
                  )}
                  {kritikAksiyonlar.slice(0, 5).map((a, i) => (
                    <div key={`${a.tur}-${a.ilgili_id}-${i}`} className="ust-cubuk-bildirim-satiri">
                      <div className="ust-cubuk-bildirim-satiri-icerik">
                        <strong>
                          {BILDIRIM_ONEM_SINIFI[a.onem] && (
                            <span className={BILDIRIM_ONEM_SINIFI[a.onem]} style={{ marginRight: "6px" }}>
                              {a.onem === "yuksek" ? "Yüksek" : "Orta"}
                            </span>
                          )}
                          {a.baslik}
                        </strong>
                        {/* 25 Eylul 2026 (Ege, "Acil Durum Bildirimi (Kriz
                            Zekasi)" istegi - tam formati: "🚨 [Saat] [Hat
                            Adı] seferi iptal edildi. Aksiyon bekleyen
                            [Yolcu Sayısı] mağdur yolcu var!"): backend'in
                            duz metin `a.aciklama`'si yerine, bu tur icin
                            /dashboard/kritik-aksiyonlar'in artik verdigi
                            YAPILANDIRILMIS alanlardan (hat_adi/
                            sefer_kalkis_zamani/magdur_yolcu_sayisi) istenen
                            metin birebir burada, client-side, uygulamanin
                            zaten kullandigi hour12:false saat bicimiyle
                            olusturuluyor. */}
                        {a.tur === "iptal_takip_bekliyor" && a.sefer_kalkis_zamani ? (
                          <span>
                            🚨 {bildirimSaatiFormatla(a.sefer_kalkis_zamani)} {a.hat_adi} seferi iptal edildi.
                            Aksiyon bekleyen {a.magdur_yolcu_sayisi} mağdur yolcu var!
                          </span>
                        ) : (
                          <span>
                            {a.aciklama}
                            {(a.tur === "arac_eksik" || a.tur === "personel_eksik") &&
                              a.sefer_kalkis_zamani &&
                              ` (bugün saat ${bildirimSaatiFormatla(a.sefer_kalkis_zamani)})`}
                            {a.tur === "rezervasyon_suresi_yaklasiyor" &&
                              a.tarih &&
                              ` (saat ${bildirimSaatiFormatla(a.tarih)})`}
                            {a.tur === "surucu_belgesi_suresi" &&
                              a.tarih &&
                              ` (${bildirimTarihiFormatla(a.tarih)})`}
                          </span>
                        )}
                        {/* 22 Eylul 2026 (Ege: iptal edilen bilet bildirimi
                            "onaylanmadigi surece" burada kalmaya devam etsin,
                            ama sadece kalmasi yetmez - direkt sonuclandirilacagi
                            yere de goturmeli. Diger turlerin ("Tumunu Gor" artik
                            /komuta-merkezi'ne gidiyor, 4 Ekim 2026) aksine bu
                            turun kendi cozum ekrani var - /satis/iade-degisim,
                            IadeDegisim.jsx
                            (25 Eylul 2026: eskiden /seferler?view=iptal-
                            bekleyenler'e gidiyordu, o gorunum kaldirildi ve
                            kendi route'una tasindi, bkz. IadeDegisim.jsx). */}
                        {a.tur === "iptal_takip_bekliyor" && (
                          <Link
                            to="/satis/iade-degisim"
                            className="ust-cubuk-bildirim-satiri-link"
                            onClick={() => setBildirimMenuAcik(false)}
                          >
                            İncele →
                          </Link>
                        )}
                      </div>
                      <button
                        type="button"
                        title="Bildirimi kaldır"
                        onClick={() => kritikAksiyonuKaldir(i)}
                        className="ust-cubuk-bildirim-satiri-sil"
                      >
                        <X size={13} strokeWidth={2.2} />
                      </button>
                    </div>
                  ))}
                  {kritikAksiyonlar.length > 0 && (
                    <button
                      type="button"
                      onClick={tumBildirimleriTemizle}
                      className="appearance-none border-0 bg-transparent p-0 text-sm text-slate-500 hover:text-slate-700 cursor-pointer"
                      style={{ display: "block", width: "100%", textAlign: "center", marginTop: "4px" }}
                    >
                      Tümünü Temizle
                    </button>
                  )}
                  {kritikAksiyonlar.length > 0 && (
                    <Link
                      to="/komuta-merkezi"
                      className="ust-cubuk-tumunu-gor"
                      onClick={() => setBildirimMenuAcik(false)}
                    >
                      Tümünü Gör →
                    </Link>
                  )}

                  {/* 25 Eylul 2026, 3. tur (Ege, "Kümülatif Bildirimler"
                      istegi - Filo Yönetimi modülü): bakim bekleyen
                      otobüsler kritikAksiyonlar'dan AYRI, salt-bilgi bir
                      blok - dismiss/"Tümünü Temizle" YOK (o mekanizma sadece
                      backend'deki iptal_takip_bekliyor turu icin var), sadece
                      Otobüsler sekmesine goturen bir link. */}
                  {bakimBekleyenAracSayisi > 0 && (
                    <>
                      <div className="ust-cubuk-acilir-baslik" style={{ marginBottom: 0, marginTop: "10px" }}>
                        Bakım Bekleyen Araçlar
                      </div>
                      {bakimBekleyenAraclar.slice(0, 5).map((o) => (
                        <div key={o.id} className="ust-cubuk-bildirim-satiri">
                          <div className="ust-cubuk-bildirim-satiri-icerik">
                            <strong>
                              <span
                                className="durum-etiketi durum-reddedildi"
                                style={{ marginRight: "6px" }}
                              >
                                Bakım
                              </span>
                              {o.plaka}
                            </strong>
                            <span>
                              🔧 Gelecek bakım tarihi{" "}
                              {new Date(o.gelecek_bakim_tarihi).toLocaleDateString("tr-TR")} - yaklaştı/geçti.
                            </span>
                            <Link
                              to="/filo?view=otobusler"
                              className="ust-cubuk-bildirim-satiri-link"
                              onClick={() => setBildirimMenuAcik(false)}
                            >
                              İncele →
                            </Link>
                          </div>
                        </div>
                      ))}
                    </>
                  )}
                </div>
              )}
            </div>

            <div className="ust-cubuk-ayrac" />

            <div className="ust-cubuk-isyeri-etiketi" title={`${user?.firma_adi || ""} çalışma alanı`}>
              <span className="ust-cubuk-isyeri-rozeti">
                {(user?.firma_adi || "?").slice(0, 2).toUpperCase()}
              </span>
              <span className="ust-cubuk-isyeri-adi">{user?.firma_adi}</span>
            </div>

            <div className="ust-cubuk-acilir" ref={hesapRef}>
              <button
                type="button"
                className="ust-cubuk-ikon-buton ust-cubuk-hesap-buton"
                onClick={() => {
                  setHesapMenuAcik((acik) => !acik);
                  setBildirimMenuAcik(false);
                }}
              >
                <span className="ust-cubuk-avatar" style={{ background: avatarRengi(user?.ad_soyad) }}>
                  {harfler}
                </span>
                <span className="ust-cubuk-hesap-adi">{user?.ad_soyad}</span>
              </button>
              {hesapMenuAcik && (
                <div className="ust-cubuk-acilir-menu">
                  <div className="ust-cubuk-acilir-baslik">Hesabım</div>
                  <p className="ust-cubuk-hesap-satiri">
                    <strong>{user?.ad_soyad}</strong>
                  </p>
                  <p className="ust-cubuk-hesap-satiri">{ROL_ETIKETLERI[user?.rol] || user?.rol}</p>
                  <Link
                    to="/guvenlik"
                    className="ust-cubuk-hesap-baglanti"
                    onClick={() => setHesapMenuAcik(false)}
                  >
                    <ShieldCheck size={15} strokeWidth={2} />
                    Güvenlik (2FA)
                  </Link>
                  {/* 30 Eylul 2026 (Ege, ust cubuk sadelestirme istegi):
                      Cikis Yap artik disarida ayri/her zaman gorunen bir
                      ikon degil, bu menunun icinde - hem kritik bir eylemi
                      diger butonlarin arasindan cikarir, hem de bu menuye
                      (eskiden salt bilgi amacliydi) gercek bir islev katar. */}
                  <button
                    type="button"
                    className="ust-cubuk-hesap-cikis"
                    onClick={() => {
                      setHesapMenuAcik(false);
                      cikisYap();
                    }}
                  >
                    <LogOut size={15} strokeWidth={2} />
                    Çıkış Yap
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {user?.rol === "sahip" && !user?.iki_adim_aktif && location.pathname !== "/guvenlik" && (
          <div className="guvenlik-uyari-seridi">
            Hesabını korumak için iki adımlı doğrulamayı aç.{" "}
            <Link to="/guvenlik">Şimdi kur</Link>
          </div>
        )}

        <main className="sayfa-icerigi">
          <Outlet />
        </main>
      </div>

      {biletBulAcik && <BiletBulModal onKapat={() => setBiletBulAcik(false)} />}
      {kargoBulAcik && <KargoBulModal onKapat={() => setKargoBulAcik(false)} />}
    </div>
  );
}

// 24 Eylul 2026 (Ege, "Sidebar UX kritik mantik hatalari" turu): Kasa/
// Seferler gibi kendi altOgeler'i olan bir maddenin ic akordeonu - HEM dar
// moddaki (group-hover panel icinde) HEM genis moddaki (satir-ici) akordeon
// icin ORTAK kullaniliyor, ikisi asla ayni anda render edilmedigi icin tek
// bir bilesen yeterli. Acilip kapanmasi tamamen TIKLAMA ile (bu seviyede
// hover-mantigi YOK, cunku zaten ust panelin/akordeonun icinde) - `acik` ve
// `onBasligaTikla` disaridan (Layout) geliyor, acikAltMenu state'i orada
// tutuluyor.
function AltMenuAkordeonu({ oge, acik, aktifMi, onBasligaTikla, yolAktifMi, rozetSayisiniGetir }) {
  return (
    <div>
      <button
        type="button"
        onClick={onBasligaTikla}
        className={`flex w-full appearance-none items-center gap-2.5 rounded-md border-0 bg-transparent px-2.5 py-2 text-sm transition-colors hover:bg-white/10 hover:text-white ${
          aktifMi ? "text-white" : "text-slate-300"
        }`}
      >
        <oge.Ikon size={16} strokeWidth={1.9} className="flex-shrink-0" />
        <span className="flex-1 truncate text-left">{oge.etiket}</span>
        <ChevronDown
          size={13}
          strokeWidth={2}
          className={`flex-shrink-0 text-gray-400 transition-transform duration-300 ease-in-out ${
            acik ? "rotate-180" : ""
          }`}
        />
      </button>

      {/* Ayni grid-template-rows 0fr<->1fr hilesi - ust seviyedeki grup
          akordeonuyla birebir ayni gorsel dil/hiz. */}
      <div
        className={`grid transition-all duration-300 ease-in-out ${
          acik ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"
        }`}
      >
        <div className="overflow-hidden">
          {/* Ikinci seviye girinti - ust seviyenin (grup) kendi ml-4/pl-3
              girintisine EK olarak, hiyerarsiyi net gostersin diye. */}
          <div className="ml-3.5 mt-0.5 flex flex-col gap-0.5 border-l border-gray-700 pl-3">
            {oge.altOgeler.map((alt) => (
              <Link
                key={alt.yol}
                to={alt.yol}
                className={`flex items-center gap-2 truncate rounded-md bg-transparent px-2.5 py-1.5 text-[0.82rem] transition-colors ${
                  yolAktifMi(alt.yol)
                    ? "bg-blue-600 text-white"
                    : "text-slate-300 hover:bg-white/10 hover:text-white"
                }`}
              >
                <span className="truncate">{alt.etiket}</span>
                {/* 25 Eylul 2026, 3. tur (Ege, "Otobüsler yazisinin yanina
                    turuncu bir hap rozet" istegi): ilk kez bir ALT madde
                    (parent degil) rozet gosteriyor - rozetSayisiniGetir
                    disaridan (Layout) geliyor, Kasa'nin altOgeler'i icin
                    hep 0 donecegi icin onlarda goruntu degismiyor. */}
                {rozetSayisiniGetir(alt.yol) > 0 && (
                  <span className="ml-auto shrink-0 rounded-full bg-orange-500 px-1.5 py-0.5 text-[0.65rem] font-bold text-white">
                    {rozetSayisiniGetir(alt.yol)}
                  </span>
                )}
              </Link>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
