import { useAuth } from "../auth/AuthContext.jsx";
import SeferOperasyonMerkezi from "./SeferOperasyonMerkezi.jsx";

// 16 Eylul 2026 (konsolide frontend fazi, 7. modul): Genel Bakis Dashboard
// olarak baslandi - KPI/grafik/rapor kart uclari.
//
// 17-21 Eylul 2026: bircok tasarim turu (dikey grafikler, aylik/gunluk
// secici, kucuk bir "YaklasanSeferPaneli" widget'i, sonra bunun yerine tam
// <SeferOperasyonMerkezi /> gomulmesi, sonra bunun `kompakt` prop'uyla
// kucultulmesi + koltuk haritasinin da kompakt modda kuculmesi) - bu
// gecmisin tam detayi artik bu dosyada degil, proje hafizasinda ve
// Raporlar.jsx'in kendi degisiklik notunda.
//
// 21 Eylul 2026 (SON karar, Ege - Oasis'in "Raporlar > Genel Bakis" ekran
// goruntusunu paylasarak): "vazgectim ana sayfaya raporlari koyma,
// grafikleri de. Raporlar adi sol tarafta yeni bir ikon olsun orada da bu
// tarz grafikler olsun". Yani KPI/analiz bolumu (KpiKartlari, SatisTrendi,
// DolulukIsiHaritasi, PerformansSiralamasi, KritikAksiyonlar,
// EntegrasyonDurumu + yardimci DikeyBarGrafik/PeriyotSecici) BU DOSYADAN
// TAMAMEN CIKARILDI ve Raporlar.jsx'e (yeni "Genel Bakis" sekmesi, varsayilan/
// ilk sekme) tasindi - bkz. o dosyanin kendi degisiklik notu. Ana Sayfa
// artik SADECE Sefer Operasyon Merkezi'ni (kompakt) gosteriyor - dashboard.
// goruntule yetkisi artik bu sayfada hic kullanilmiyor (o yetki Raporlar'in
// erisimini kontrol ediyor, App.jsx route korumasinda).
//
// 24 Eylul 2026 (Ege: "Ana Sayfa'yi tam olarak eski, klasik/kaydirmasiz
// haline geri dondur"): Bir onceki turda buraya eklenen "Canli Radar" +
// "Aksiyon Merkezi" + "Finansal Isi Haritasi" bolumleri (91cf212) BURADAN
// CIKARILIP, TUM verileri gercek backend'den (mock DEGIL) canli hesaplayan
// ayri bir sayfaya (`KomutaMerkezi.jsx`, sidebar'da Ana Sayfa'nin hemen
// altinda, `/komuta-merkezi`) tasindi - bkz. o dosyanin kendi notu. Bu
// dosya artik BIREBIR 21 Eylul'deki haline geri donmustur.

export default function Dashboard() {
  const { user } = useAuth();
  const satisYapabilirMi = ["sahip", "gise", "operasyon"].includes(user?.rol);

  return (
    <div className="dashboard-kompakt">
      {satisYapabilirMi && <SeferOperasyonMerkezi kompakt />}

      {!satisYapabilirMi && (
        <>
          <h1>Genel Bakış</h1>
          <p className="bilgi-notu">Hoş geldin, {user?.ad_soyad}.</p>
          <p className="bilgi-notu">
            Günlük özet bilgiler ve analiz grafikleri artık Raporlar ekranında.
          </p>
        </>
      )}
    </div>
  );
}
