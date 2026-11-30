import { Link, NavLink, Navigate, Outlet } from "react-router-dom";
import {
  Building2,
  LayoutDashboard,
  LogOut,
  Megaphone,
  ScrollText,
  Server,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { useAuth } from "../../auth/AuthContext.jsx";

// 8 Ekim 2026 (platform yonetimi): sistemi isleten tarafin (firma calisani degil) paneli.
// Yalniz platform_yoneticisi hesaplari gorebilir; 2FA ACIK olmadan hicbir sayfa yuklenmez
// (backend de ayni kurali dayatir - bkz. app/deps.py::platform_gerekli).

const MENU = [
  { yol: "/platform", etiket: "Özet", Ikon: LayoutDashboard, tam: true },
  { yol: "/platform/firmalar", etiket: "Firmalar", Ikon: Building2 },
  { yol: "/platform/duyurular", etiket: "Duyurular", Ikon: Megaphone },
  { yol: "/platform/giris-izleme", etiket: "Giriş İzleme", Ikon: ShieldAlert },
  { yol: "/platform/denetim", etiket: "Denetim Kaydı", Ikon: ScrollText },
  { yol: "/platform/sistem", etiket: "Sistem", Ikon: Server },
];

function menuSinifi({ isActive }) {
  return `flex items-center gap-2.5 rounded-md px-3 py-2 text-sm no-underline ${
    isActive ? "bg-slate-700 text-white" : "text-slate-300 hover:bg-slate-800 hover:text-white"
  }`;
}

export default function PlatformLayout() {
  const { user, cikisYap } = useAuth();

  if (!user?.platform_yoneticisi) return <Navigate to="/" replace />;

  if (!user.iki_adim_aktif) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-100 p-4">
        <div className="max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <ShieldAlert size={32} className="text-amber-600" />
          <h1 className="m-0 mt-3 text-lg font-semibold text-slate-900">
            Önce 2FA'yı açmalısınız
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            Platform yönetimi tüm firmaları yönettiği için iki adımlı doğrulama (Authenticator
            uygulaması) <b>zorunludur</b>. Güvenlik sayfasından 2FA'yı açtıktan sonra bu panel
            açılır.
          </p>
          <div className="mt-4 flex gap-2">
            <Link
              to="/guvenlik"
              className="rounded-md bg-slate-800 px-4 py-2 text-sm font-semibold text-white no-underline"
            >
              Güvenlik sayfasına git
            </Link>
            <button
              type="button"
              onClick={cikisYap}
              className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 cursor-pointer"
            >
              Çıkış
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-slate-100 md:flex-row">
      <aside className="flex shrink-0 flex-col bg-slate-900 p-3 md:w-56">
        <div className="mb-3 px-2 pt-1">
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Platform
          </div>
          <div className="text-base font-semibold text-white">Yönetim Paneli</div>
        </div>
        <nav className="flex gap-1 overflow-x-auto md:flex-col md:overflow-visible">
          {MENU.map(({ yol, etiket, Ikon, tam }) => (
            <NavLink key={yol} to={yol} end={tam} className={menuSinifi}>
              <Ikon size={16} />
              <span className="whitespace-nowrap">{etiket}</span>
            </NavLink>
          ))}
        </nav>
        <div className="mt-2 border-t border-slate-800 pt-2 md:mt-auto">
          <NavLink to="/guvenlik" className={menuSinifi}>
            <ShieldCheck size={16} />
            <span className="whitespace-nowrap">Hesap güvenliği</span>
          </NavLink>
          <div className="px-3 pb-1 pt-2 text-xs text-slate-500">{user.email}</div>
          <button
            type="button"
            onClick={cikisYap}
            className="flex w-full items-center gap-2.5 rounded-md border-0 bg-transparent px-3 py-2 text-left text-sm text-slate-300 cursor-pointer hover:bg-slate-800 hover:text-white"
          >
            <LogOut size={16} />
            Çıkış
          </button>
        </div>
      </aside>
      <main className="min-w-0 flex-1 overflow-y-auto p-4 md:p-6">
        <Outlet />
      </main>
    </div>
  );
}
