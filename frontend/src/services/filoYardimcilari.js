// 25 Eylul 2026, 3. tur (Ege, "Filo Yönetimi modülü" istegi): Otobüsler +
// OtobusDetay arasinda PAYLASILAN kucuk yardimci sabitler/fonksiyonlar -
// durum rozeti gorsel dili ve tarih bicimlendirme. Iki dosyada da
// kopyalanmasin diye tek yerden.
//
// 27 Eylul 2026 (Ege, "Filo Modulleri Mimari Entegrasyonu" istegi):
// `otobusBakimUyariMi` (mock `otobusler.gelecekBakimTarihi` camelCase alanina
// ozel) SILINDI - Otobüsler artik gercek `araclar` state'i (migration 0038),
// bakim uyarisi asagidaki `tarihiYaklasiyorMu` ile (personel belge
// gecerliligiyle AYNI "7 gun" kurali, tek fonksiyon) hesaplaniyor - iki ayri
// ama ozdes kural tutmak yerine.
export const OTOBUS_DURUM_META = {
  aktif: { etiket: "Aktif", nokta: "bg-emerald-500", rozet: "bg-emerald-50 text-emerald-700" },
  bakimda: { etiket: "Bakımda", nokta: "bg-amber-500", rozet: "bg-amber-50 text-amber-700" },
  hizmet_disi: { etiket: "Hizmet Dışı", nokta: "bg-red-500", rozet: "bg-red-50 text-red-700" },
  emekli: { etiket: "Emekli", nokta: "bg-slate-400", rozet: "bg-slate-100 text-slate-500" },
};

export const OTOBUS_DURUM_SIRASI = ["aktif", "bakimda", "hizmet_disi", "emekli"];

// Ege'nin field listesinde ("Araç Takip Durumları" filtresi/sütunu icin)
// acikca adlandirilmamis ama madde 2'deki filtre + tablo sutunu bunu
// gerektirdigi icin BILINCLI OLARAK eklendi - GERCEK bir arac ozelligi
// DEGIL (migration 0038'e dahil edilmedi), madde 5'teki simule edilmis
// `telemetriServisi`nin urettigi `baglantiDurumu` alaninin gorsel dili.
export const ARAC_TAKIP_META = {
  bagli: { etiket: "Bağlı", nokta: "bg-emerald-500", rozet: "bg-emerald-50 text-emerald-700" },
  sinyal_zayif: { etiket: "Sinyal Zayıf", nokta: "bg-amber-500", rozet: "bg-amber-50 text-amber-700" },
  baglanti_yok: { etiket: "Bağlı Değil", nokta: "bg-red-500", rozet: "bg-red-50 text-red-700" },
};

// 1 Ekim 2026 (Ege: "otobus ekleme formundaki Model secenekleri gercek
// Turkiye sehirlerarasi filosunda kullanilan marka/modelleri kapsasin, HER
// BIRINI ekle, atlama - ve model secilince koltuk duzeni/sayisi da
// otomatik degissin"): eskiden 5 adet duz metin ("Mercedes-Benz Travego"
// gibi) vardi, koltuk_duzeni/koltuk_sayisi'yla HICBIR baglantisi yoktu -
// `otobusuEkle()` koltuk_duzeni'ni backend'e HIC GONDERMIYORDU bile (bkz.
// Filo.jsx), bu yuzden eklenen her arac AracOlustur semasinin "2+1"
// varsayilanina duseyordu, secilen model 2+2 olsa bile - sessiz bir
// tutarsizlikti, bu turda duzeltildi.
//
// Asagidaki katalog web arastirmasiyla dogrulanan (uretici teknik
// sayfalari + Metro Turizm/Kamil Koc filo sayfalari + BiletAll/Turna
// "2+1 VIP vs 2+2 Standart" aciklamalari) marka/model/duzen/kapasite
// kombinasyonlarini icerir. Bazi kapasiteler kaynaklar arasinda hafif
// farklilik gosterdigi icin (ozellikle MAN/Neoplan/Isuzu VIP donusumleri,
// Temsa Safir 12) en guvenilir/temsili rakam secildi - bunlar sadece
// FORM ON-DOLUMU (varsayilan deger), kullanici Koltuk Duzeni/Sayisi
// alanlarini elle degistirebilir, hicbir sey kilitli degil. Volvo 9700
// (eski listede vardi) bu turda CIKARILDI - Turkiye'ye ozgu dogrulanmis
// bir koltuk duzeni/kapasite rakami bulunamadi (bkz. proje "uydurma veri
// EKLEME" ilkesi) - Ege gercek rakami verirse kolayca eklenebilir.
export const OTOBUS_MODEL_KATALOGU = [
  {
    marka: "Mercedes-Benz",
    varyantlar: [
      { model: "Travego 15 SHD", koltukDuzeni: "2+2", koltukSayisi: 42 },
      { model: "Travego 15 SHD", koltukDuzeni: "2+2", koltukSayisi: 46 },
      { model: "Travego 16 SHD", koltukDuzeni: "2+1", koltukSayisi: 35 },
      { model: "Travego 16 SHD", koltukDuzeni: "2+1", koltukSayisi: 38 },
      { model: "Travego 16 SHD", koltukDuzeni: "2+1", koltukSayisi: 41 },
      { model: "Tourismo 15 RHD", koltukDuzeni: "2+2", koltukSayisi: 42 },
      { model: "Tourismo 15 RHD", koltukDuzeni: "2+2", koltukSayisi: 46 },
      { model: "Tourismo 15 RHD", koltukDuzeni: "2+2", koltukSayisi: 50 },
      { model: "Tourismo 16 RHD", koltukDuzeni: "2+2", koltukSayisi: 54 },
      { model: "Tourismo 16 RHD VIP", koltukDuzeni: "2+1", koltukSayisi: 35 },
      { model: "Tourismo 16 RHD VIP", koltukDuzeni: "2+1", koltukSayisi: 38 },
      { model: "Tourismo 16 RHD VIP", koltukDuzeni: "2+1", koltukSayisi: 41 },
    ],
  },
  {
    marka: "MAN",
    varyantlar: [
      // Turkiye'de "Fortuna" / "Fortuna Mega" olarak da anilir (yerel alt markalama).
      { model: "Lion's Coach", koltukDuzeni: "2+2", koltukSayisi: 53 },
      { model: "Lion's Coach VIP", koltukDuzeni: "2+1", koltukSayisi: 38 },
      { model: "Lion's Coach C (2 Dingil)", koltukDuzeni: "2+2", koltukSayisi: 59 },
      { model: "Lion's Coach C (3 Dingil)", koltukDuzeni: "2+2", koltukSayisi: 57 },
      { model: "Lion's Coach L", koltukDuzeni: "2+2", koltukSayisi: 61 },
    ],
  },
  {
    marka: "Temsa",
    varyantlar: [
      { model: "Maraton 12", koltukDuzeni: "2+2", koltukSayisi: 53 },
      { model: "Maraton 13", koltukDuzeni: "2+2", koltukSayisi: 57 },
      { model: "Safir Plus", koltukDuzeni: "2+1", koltukSayisi: 41 },
      { model: "Safir 12", koltukDuzeni: "2+2", koltukSayisi: 50 },
    ],
  },
  {
    marka: "Neoplan",
    varyantlar: [
      { model: "Tourliner SHD", koltukDuzeni: "2+2", koltukSayisi: 46 },
      { model: "Tourliner SHDL", koltukDuzeni: "2+2", koltukSayisi: 54 },
      { model: "Tourliner VIP", koltukDuzeni: "2+1", koltukSayisi: 41 },
      { model: "Starliner SHDL", koltukDuzeni: "2+2", koltukSayisi: 54 },
      { model: "Cityliner", koltukDuzeni: "2+1", koltukSayisi: 38 },
    ],
  },
  {
    marka: "Setra",
    varyantlar: [
      { model: "S 416 GT-HD", koltukDuzeni: "2+2", koltukSayisi: 46 },
      { model: "S 417 HDH", koltukDuzeni: "2+2", koltukSayisi: 54 },
      { model: "S 431 DT (Çift Katlı)", koltukDuzeni: "2+2", koltukSayisi: 78 },
    ],
  },
  {
    marka: "Isuzu",
    varyantlar: [
      // Daha kucuk "midi-coach" - Visigo Interurban, 9.56m (tam boy 12-13.4m
      // modellerden belirgin sekilde kisa, kucuk/bolgesel operatorler icin).
      { model: "Visigo Interurban (Midi)", koltukDuzeni: "2+2", koltukSayisi: 37 },
    ],
  },
];

// Yukaridaki katalogdan DUZ (flat) secilebilir varyant listesi - her satir
// Yeni Otobüs Ekle formunda tek bir secenek (marka+model+duzen+kapasite
// birlikte). `id` React key + secim eslestirmesi icin, `etiket` dropdown'da
// gosterilen metin.
export const OTOBUS_MODEL_VARYANTLARI = OTOBUS_MODEL_KATALOGU.flatMap((grup) =>
  grup.varyantlar.map((v) => ({
    id: `${grup.marka}|${v.model}|${v.koltukDuzeni}|${v.koltukSayisi}`,
    marka: grup.marka,
    model: v.model,
    koltukDuzeni: v.koltukDuzeni,
    koltukSayisi: v.koltukSayisi,
    etiket: `${v.model} — ${v.koltukDuzeni}, ${v.koltukSayisi} Koltuk`,
  }))
);

// Sadece marka+model (duzen/kapasite olmadan) - Otobüs Listesi filtresi ve
// OtobusDetay.jsx'teki basit "Model" duzenleme secicisi icin (o ekranlarda
// koltuk duzeni zaten degismiyor, bkz. OtobusDetay.jsx yorumu). Katalogdan
// turetilir, aralarinda tekrar eden model adlari (orn. Travego 15 SHD'nin
// 2 kapasite varyanti) TEK bir girdiye indirgenir.
export const OTOBUS_MODEL_SECENEKLERI = [
  ...new Set(OTOBUS_MODEL_KATALOGU.flatMap((grup) => grup.varyantlar.map((v) => `${grup.marka} ${v.model}`))),
];

export const OTOBUS_MULKIYET_SECENEKLERI = ["Kendi Malı", "Kiralık"];

export const OTOBUS_DONANIM_SECENEKLERI = ["WiFi", "Priz", "Klima", "USB Girişi", "Perde", "Tuvalet"];

// 27 Eylul 2026 (Filo Mimari Entegrasyonu, madde 2): Ege'nin istedigi
// "Kaptan / 2. Şoför / Host-Muavin" secimi - GERCEK `Personel.gorev`
// kolonunda sadece "sofor" | "muavin" var (bkz. Personel modeli, OtobusDetay
// zaten AYNI havuzdan Kaptan VE 2. Şoför'u dolduruyor). Bu yuzden "Kaptan" ve
// "2. Şoför" ikisi de `gorev: "sofor"`e yaziliyor - ayri bir gercek "kaptan"
// rolu YOK, sadece Personel Ekle formunda ikisini de secebilme rahatligi.
export const PERSONEL_GOREV_SECENEKLERI = [
  { etiket: "Kaptan", gorev: "sofor" },
  { etiket: "2. Şoför", gorev: "sofor" },
  { etiket: "Host / Muavin", gorev: "muavin" },
];

// Backend PersonelOlustur semasi `cinsiyet`i ZORUNLU tutuyor (U-ETDS
// personelEkle cagrisi icin, bkz. app/models/operasyon.py::Personel
// docstring'i) - Ege'nin madde 2 form listesinde YOKTU ama gercek uc bunsuz
// 400 doner, bu yuzden BILINCLI OLARAK forma eklendi.
export const CINSIYET_SECENEKLERI = [
  { etiket: "Erkek", kod: "E" },
  { etiket: "Kadın", kod: "K" },
];

export function tarihiKisaFormatla(iso) {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("tr-TR", { day: "2-digit", month: "2-digit", year: "numeric" });
}

// Tek, paylasilan "7 gün kuralı": hem arac bakim tarihi (araclar.gelecek_bakim_tarihi)
// hem personel belge gecerlilik tarihi (personeller.belge_gecerlilik_tarihi) icin
// AYNI esik - bugunden 7 gun sonrasina (dahil) kadar olan VE gecmis tarihler
// "yaklasti/gecti" sayilir. Tarih hic girilmemisse (null) uyarilmaz.
export function tarihiYaklasiyorMu(iso) {
  if (!iso) return false;
  const tarih = new Date(iso);
  const yediGunSonra = new Date();
  yediGunSonra.setHours(0, 0, 0, 0);
  yediGunSonra.setDate(yediGunSonra.getDate() + 7);
  return tarih <= yediGunSonra;
}

// 1 Ekim 2026 (Ege, "Personeller" istegi: detay sayfasinda yas gosterilsin):
// dogum tarihinden bugune gore tam yas - ay/gun farkini da hesaba katiyor
// (sadece yil farki degil), dogum gunu bu yil henuz gelmemisse bir eksik sayar.
export function yasHesapla(dogumTarihiIso) {
  if (!dogumTarihiIso) return null;
  const dogum = new Date(dogumTarihiIso);
  const bugun = new Date();
  let yas = bugun.getFullYear() - dogum.getFullYear();
  const ayFarki = bugun.getMonth() - dogum.getMonth();
  if (ayFarki < 0 || (ayFarki === 0 && bugun.getDate() < dogum.getDate())) {
    yas -= 1;
  }
  return yas;
}
