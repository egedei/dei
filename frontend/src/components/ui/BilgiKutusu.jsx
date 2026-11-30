import { Info } from "lucide-react";

// 28 Eylul 2026 (Ege, "Müşteri modülü - UI/UX kritik estetik düzenlemeler"
// istegi, madde 2): sayfa basliklarinin altindaki duz aciklama metinlerini
// sarmalayan, yeniden kullanilabilir bir "Bilgi Kutusu" (Info Alert) -
// ConfirmDialog.jsx'teki AYNI ilke: tamamen "controlled", kendi icinde state
// tutmuyor, sadece children'i verilen stille cerceveliyor. Ege'nin tarif
// ettigi birebir stil: mavi sol serit + acik mavi zemin.
export default function BilgiKutusu({ children }) {
  return (
    <div className="mt-4 flex shrink-0 items-start gap-2.5 rounded-r-md border-l-4 border-blue-500 bg-blue-50 p-4 text-sm text-blue-700">
      <Info size={16} strokeWidth={2.2} className="mt-0.5 shrink-0 text-blue-500" />
      <div>{children}</div>
    </div>
  );
}
