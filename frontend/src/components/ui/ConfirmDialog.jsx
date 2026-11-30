import { useEffect } from "react";
import { AlertTriangle } from "lucide-react";

// 25 Eylul 2026 (Ege, "Global ve Reusable Bileşenler (Silme Modalı)" istegi):
// sayfalara ozel, kod icine gomulu window.confirm() yapilarinin YERINE gecen
// global/tekrar kullanilabilir bir onay penceresi. Kasa/Rezervasyon gibi
// modullerin kullandigi CSS-class tabanli <Modal/> bilesenden (components/
// Modal.jsx) BILINCLI olarak AYRI: Ege ozellikle "şık bir Tailwind bileşeni"
// istedi, bu yuzden kendi Tailwind sinifi setiyle, HatYonetimi.jsx gibi zaten
// Tailwind agirlikli sayfalarla ayni gorsel dilde (rounded-xl/shadow/slate
// palet) kuruldu.
//
// Kullanim: <ConfirmDialog isOpen={acikMi} title="..." message="..."
//   onConfirm={...} onCancel={...} /> - onConfirm/onCancel disinda hicbir
// state bu bilesenin icinde tutulmuyor, tamamen "controlled" (acik/kapali
// durumu cagiran tarafta).
export default function ConfirmDialog({
  isOpen,
  title,
  message,
  confirmLabel = "Evet, Onayla",
  cancelLabel = "Vazgeç",
  destructive = true,
  isLoading = false,
  onConfirm,
  onCancel,
}) {
  useEffect(() => {
    if (!isOpen) return undefined;
    function tusDinleyici(e) {
      if (e.key === "Escape" && !isLoading) onCancel();
    }
    window.addEventListener("keydown", tusDinleyici);
    return () => window.removeEventListener("keydown", tusDinleyici);
  }, [isOpen, isLoading, onCancel]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      onClick={isLoading ? undefined : onCancel}
    >
      <div
        className="w-full max-w-sm rounded-xl bg-white p-5 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start gap-3">
          <span
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${
              destructive ? "bg-red-50 text-red-600" : "bg-amber-50 text-amber-600"
            }`}
          >
            <AlertTriangle size={18} strokeWidth={2.2} />
          </span>
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-slate-900">{title}</h3>
            {message && <p className="mt-1 text-sm text-slate-500">{message}</p>}
          </div>
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            disabled={isLoading}
            onClick={onCancel}
            className="appearance-none rounded-md border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-600 shadow-sm transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={isLoading}
            onClick={onConfirm}
            className={`appearance-none rounded-md border-0 px-3.5 py-2 text-sm font-semibold text-white shadow-sm transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${
              destructive ? "bg-red-600 hover:bg-red-700" : "bg-blue-600 hover:bg-blue-700"
            }`}
          >
            {isLoading ? "İşleniyor..." : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
