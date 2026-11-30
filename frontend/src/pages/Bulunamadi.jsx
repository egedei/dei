import { Link } from "react-router-dom";

// Olmayan bir adrese gidildiginde gosterilen 404 sayfasi (menu ve ust cubuk yerinde kalir).
export default function Bulunamadi() {
  return (
    <div className="mx-auto max-w-md py-20 text-center">
      <div className="text-6xl font-bold text-slate-300">404</div>
      <h1 className="mt-4 text-xl font-semibold">Sayfa bulunamadı</h1>
      <p className="mt-2 text-sm text-slate-500">
        Aradığınız sayfa taşınmış, silinmiş ya da adres yanlış yazılmış olabilir.
      </p>
      <Link to="/" className="mt-6 inline-block rounded-md bg-slate-800 px-4 py-2 text-sm text-white">
        Ana sayfaya dön
      </Link>
    </div>
  );
}
