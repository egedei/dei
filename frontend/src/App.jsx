import { Routes, Route, Navigate, useLocation } from "react-router-dom";
import { useAuth } from "./auth/AuthContext.jsx";
import ProtectedRoute from "./auth/ProtectedRoute.jsx";
import { VeriProvider } from "./context/VeriContext.jsx";
import Layout from "./components/Layout.jsx";
import Login from "./pages/Login.jsx";
import Dashboard from "./pages/Dashboard.jsx";
import SeferOperasyonMerkezi from "./pages/SeferOperasyonMerkezi.jsx";
import Filo from "./pages/Filo.jsx";
import OtobusDetay from "./pages/OtobusDetay.jsx";
import PersonelDetay from "./pages/PersonelDetay.jsx";
import Seferler from "./pages/Seferler.jsx";
import IadeDegisim from "./pages/IadeDegisim.jsx";
import HatYonetimi from "./pages/HatYonetimi.jsx";
import KomutaMerkezi from "./pages/KomutaMerkezi.jsx";
import Muhasebe from "./pages/Muhasebe.jsx";
import Raporlar from "./pages/Raporlar.jsx";
import Musteriler from "./pages/Musteriler.jsx";
import Biletler from "./pages/Biletler.jsx";
import Kargolar from "./pages/Kargolar.jsx";
import Ayarlar from "./pages/Ayarlar.jsx";
import YetkiGruplari from "./pages/YetkiGruplari.jsx";
import Kasa from "./pages/Kasa.jsx";
import KasaKategorileri from "./pages/KasaKategorileri.jsx";
import Kasam from "./pages/Kasam.jsx";
import MusteriProgramlari from "./pages/MusteriProgramlari.jsx";
import Aboneler from "./pages/Aboneler.jsx";
import KaraListe from "./pages/KaraListe.jsx";
import Yonetim from "./pages/Yonetim.jsx";
import Uetds from "./pages/Uetds.jsx";
import EBilet from "./pages/EBilet.jsx";
import Guvenlik from "./pages/Guvenlik.jsx";
import Entegrasyonlar from "./pages/Entegrasyonlar.jsx";
import Bulunamadi from "./pages/Bulunamadi.jsx";
import DavetKabul from "./pages/DavetKabul.jsx";
import PlatformLayout from "./pages/platform/PlatformLayout.jsx";
import PlatformOzet from "./pages/platform/Ozet.jsx";
import PlatformFirmalar from "./pages/platform/Firmalar.jsx";
import PlatformFirmaDetay from "./pages/platform/FirmaDetay.jsx";
import PlatformDuyurular from "./pages/platform/Duyurular.jsx";
import PlatformGirisIzleme from "./pages/platform/GirisIzleme.jsx";
import PlatformDenetim from "./pages/platform/Denetim.jsx";
import PlatformSistem from "./pages/platform/Sistem.jsx";

// 8 Ekim 2026 (platform yonetimi): platform yoneticisi giris yapinca firma ana sayfasi yerine
// kendi paneline gider (firma verisi olmayan ic hesabinin bos ekranlarini gormesin).
function AnaSayfa() {
  const { user } = useAuth();
  if (user?.platform_yoneticisi) return <Navigate to="/platform" replace />;
  return <Dashboard />;
}

// 8 Ekim 2026: platform yoneticisinin firma ekranlarina (gise, filo...) dusmesini engeller;
// hesabinin firma verisi yok. Sadece 2FA kurulumu icin Guvenlik sayfasi acik kalir.
function FirmaKorumasi({ children }) {
  const { user } = useAuth();
  const { pathname } = useLocation();
  if (user?.platform_yoneticisi && pathname !== "/guvenlik") {
    return <Navigate to="/platform" replace />;
  }
  return children;
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/davet/:token" element={<DavetKabul />} />
      <Route
        path="/platform"
        element={
          <ProtectedRoute>
            <PlatformLayout />
          </ProtectedRoute>
        }
      >
        <Route index element={<PlatformOzet />} />
        <Route path="firmalar" element={<PlatformFirmalar />} />
        <Route path="firmalar/:id" element={<PlatformFirmaDetay />} />
        <Route path="duyurular" element={<PlatformDuyurular />} />
        <Route path="giris-izleme" element={<PlatformGirisIzleme />} />
        <Route path="denetim" element={<PlatformDenetim />} />
        <Route path="sistem" element={<PlatformSistem />} />
      </Route>
      <Route
        path="/"
        element={
          <ProtectedRoute>
            <FirmaKorumasi>
              <VeriProvider>
                <Layout />
              </VeriProvider>
            </FirmaKorumasi>
          </ProtectedRoute>
        }
      >
        <Route index element={<AnaSayfa />} />
        <Route path="gise" element={<SeferOperasyonMerkezi />} />
        <Route path="filo" element={<Filo />} />
        {/* 25 Eylul 2026, 3. tur (Ege, "Filo Yönetimi modülü" istegi):
            projenin ILK ":id" parametreli route'u - diger sayfalar
            (Seferler.jsx/HatYonetimi.jsx) master-detail'i AYNI sayfa
            icinde state ile yapiyor, ama Ege OtobusDetay.jsx'i acikca AYRI
            bir "sayfa" (+ "< Otobüs Listesi" geri butonu) olarak tarif etti
            - bu da gercek/bookmarklanabilir bir route'u haklı kiliyor. */}
        <Route path="filo/otobus/:id" element={<OtobusDetay />} />
        {/* 1 Ekim 2026 (Ege, "Personeller" istegi): OtobusDetay'in ayni
            deseni - Personeller.jsx'teki satira tiklaninca acilan gercek/
            bookmarklanabilir detay sayfasi. */}
        <Route path="filo/personel/:id" element={<PersonelDetay />} />
        <Route path="seferler" element={<Seferler />} />
        <Route path="satis/iade-degisim" element={<IadeDegisim />} />
        <Route path="hatlar" element={<HatYonetimi />} />
        <Route path="komuta-merkezi" element={<KomutaMerkezi />} />
        <Route path="muhasebe" element={<Muhasebe />} />
        <Route path="raporlar" element={<Raporlar />} />
        <Route path="musteriler" element={<Musteriler />} />
        <Route path="satis/biletler" element={<Biletler />} />
        <Route path="satis/kargolar" element={<Kargolar />} />
        <Route path="ayarlar" element={<Ayarlar />} />
        <Route path="yetki-gruplari" element={<YetkiGruplari />} />
        <Route path="kasa" element={<Kasa />} />
        <Route path="kasa/kategoriler" element={<KasaKategorileri />} />
        <Route path="kasa/kasam" element={<Kasam />} />
        <Route path="musteri-programlari" element={<MusteriProgramlari />} />
        <Route path="musteri/aboneler" element={<Aboneler />} />
        <Route path="musteri/karaliste" element={<KaraListe />} />
        <Route path="yonetim" element={<Yonetim />} />
        <Route path="uetds" element={<Uetds />} />
        <Route path="e-bilet" element={<EBilet />} />
        <Route path="guvenlik" element={<Guvenlik />} />
        <Route path="entegrasyonlar" element={<Entegrasyonlar />} />
        <Route path="*" element={<Bulunamadi />} />
      </Route>
    </Routes>
  );
}
