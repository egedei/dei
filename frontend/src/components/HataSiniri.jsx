// 22 Eylul 2026 (Ege: "Seferi İptal Et" butonu tiklaninca sayfa beyaz
// ekranda kaliyordu/cokuyordu - kok sebep statik kod incelemesiyle yuzde
// yuz kesin olarak izole edilemedi, bu yuzden Ege'nin kendi onerdigi
// savunmaci yaklasim uygulandi: "hata sınırları" (React Error Boundary).
// Sadece class component'ler componentDidCatch/getDerivedStateFromError
// uygulayabildigi icin bu bilesen bilerek bir class - projenin geri
// kalani fonksiyon bilesen kullansa da bu tek istisna gerekli.
// SeferOperasyonMerkezi.jsx'in en dis JSX govdesini sariyor: render
// sirasinda herhangi bir alt bilesende yakalanmamis bir hata firlarsa
// artik butun sayfa beyaz ekrana dusmuyor, bunun yerine asagidaki
// dusen ekran gosteriliyor.
// AYNI GUN, 2. tur (Ege ekran goruntusuyle: "hata alindiginda ekran
// goruntusu at falan demesin, musteriye gosterilecek sekilde profesyonel
// olsun"): metin tamamen musteri-yuzlu dile cevrildi - "ekran
// goruntusuyle bildirin" gibi ic gelistirme/debug dili KALDIRILDI,
// yerine sade "sayfayi yenileyin, sorun devam ederse destek ekibiyle
// iletisime gecin" mesaji geldi. Tasarim da sertlestirildi: kucuk bir
// kart yerine tam sayfa, ortalanmis, yumusak renkli (rose yerine slate +
// tek bir amber uyari ikonu) kurumsal bir "servis disi" ekrani.
import { Component } from "react";
import { AlertTriangle } from "lucide-react";

export default class HataSiniri extends Component {
  constructor(props) {
    super(props);
    this.state = { hataVarMi: false };
  }

  static getDerivedStateFromError() {
    return { hataVarMi: true };
  }

  componentDidCatch(hata, bilgi) {
    // Musteriye gosterilen ekranda hicbir teknik detay yok (bkz. asagida) -
    // ama gelistirme/teshis icin hata yine de konsola yaziliyor.
    console.error("HataSiniri yakaladi:", hata, bilgi);
  }

  render() {
    if (this.state.hataVarMi) {
      return (
        <div className="flex min-h-[420px] flex-col items-center justify-center gap-4 rounded-xl bg-white p-10 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-full bg-amber-50">
            <AlertTriangle size={26} strokeWidth={2} className="text-amber-500" />
          </div>
          <div className="space-y-1.5">
            <p className="text-base font-semibold text-slate-900">Bu sayfa şu anda açılamıyor</p>
            <p className="max-w-sm text-sm text-slate-500">
              Beklenmedik bir sorun oluştu. Sayfayı yenilemeniz genellikle sorunu çözer. Sorun devam ederse lütfen
              destek ekibimizle iletişime geçin.
            </p>
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="rounded-md bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-indigo-700"
            >
              Sayfayı Yenile
            </button>
            <button
              type="button"
              onClick={() => {
                window.location.href = "/";
              }}
              className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 shadow-sm transition-colors hover:bg-slate-50"
            >
              Ana Sayfaya Dön
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
