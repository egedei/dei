import { useState } from "react";
import { ShieldCheck, ShieldAlert } from "lucide-react";
import { apiFetch } from "../api.js";
import { useAuth } from "../auth/AuthContext.jsx";

// 6 Ekim 2026: kullanicinin kendi hesabi icin iki adimli dogrulama (2FA) yonetimi.
// Akis: Kurulumu baslat -> QR'i Authenticator'a okut -> ilk kodu gir -> kurtarma kodlarini kaydet.

async function jsonIstek(yol, govde) {
  const res = await apiFetch(yol, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: govde ? JSON.stringify(govde) : undefined,
  });
  if (!res.ok) {
    const hata = await res.json().catch(() => ({}));
    throw new Error(typeof hata.detail === "string" ? hata.detail : "Islem basarisiz");
  }
  return res.status === 204 ? null : res.json();
}

const KART = "mt-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm";
const GIRDI = "w-full rounded-md border border-slate-300 px-3 py-2 text-sm";
const BUTON =
  "rounded-md bg-slate-800 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-700 disabled:opacity-50";
const BUTON_TEHLIKE =
  "rounded-md bg-red-700 px-4 py-2 text-sm font-semibold text-white hover:bg-red-600 disabled:opacity-50";

export default function Guvenlik() {
  const { user, kullaniciyiYukle } = useAuth();
  // Kurulum sirasinda ve kurtarma kodlari gosterilirken user.iki_adim_aktif degisse bile
  // ekran bozulmasin diye bu bolumler kendi yerel durumunu kullanir.
  const [kurulum, setKurulum] = useState(null); // { gizli, qr_svg }
  const [kurtarmaKodlari, setKurtarmaKodlari] = useState(null);

  async function bitir() {
    setKurulum(null);
    setKurtarmaKodlari(null);
    await kullaniciyiYukle();
  }

  return (
    <div className="h-full overflow-y-auto">
      <h1>Güvenlik</h1>
      <p className="bilgi-notu">
        Hesabına şifrenin yanında telefondaki Authenticator uygulamasından bir kod da
        istenmesini sağlar. Şifren çalınsa bile hesabın korunur.
      </p>

      {kurtarmaKodlari ? (
        <KurtarmaKodlariKarti kodlar={kurtarmaKodlari} onBitir={bitir} />
      ) : user?.iki_adim_aktif ? (
        <AktifDurumKarti
          user={user}
          onKurtarmaYenilendi={setKurtarmaKodlari}
          onKapatildi={bitir}
        />
      ) : kurulum ? (
        <KurulumKarti
          kurulum={kurulum}
          onIptal={() => setKurulum(null)}
          onEtkinlesti={setKurtarmaKodlari}
        />
      ) : (
        <KapaliKart onBaslat={setKurulum} />
      )}
    </div>
  );
}

function KapaliKart({ onBaslat }) {
  const [hata, setHata] = useState("");
  const [bekle, setBekle] = useState(false);

  async function baslat() {
    setHata("");
    setBekle(true);
    try {
      onBaslat(await jsonIstek("/auth/2fa/kurulum"));
    } catch (err) {
      setHata(err.message);
    } finally {
      setBekle(false);
    }
  }

  return (
    <div className={KART}>
      <div className="flex items-center gap-2">
        <ShieldAlert size={18} strokeWidth={2.2} className="text-amber-600" />
        <h2 className="text-sm font-bold text-slate-800">İki adımlı doğrulama KAPALI</h2>
      </div>
      <p className="mt-1 text-sm text-slate-500">
        Başlamadan önce telefonuna bir Authenticator uygulaması kur (Google Authenticator,
        Microsoft Authenticator, 1Password vb.).
      </p>
      {hata && <p className="mt-2 text-sm text-red-700">{hata}</p>}
      <button type="button" className={`${BUTON} mt-4`} onClick={baslat} disabled={bekle}>
        {bekle ? "Hazırlanıyor..." : "Kurulumu başlat"}
      </button>
    </div>
  );
}

function KurulumKarti({ kurulum, onIptal, onEtkinlesti }) {
  const [kod, setKod] = useState("");
  const [hata, setHata] = useState("");
  const [bekle, setBekle] = useState(false);
  const qrAdresi = `data:image/svg+xml;utf8,${encodeURIComponent(kurulum.qr_svg)}`;

  async function onayla(e) {
    e.preventDefault();
    setHata("");
    setBekle(true);
    try {
      const yanit = await jsonIstek("/auth/2fa/etkinlestir", { kod: kod.trim() });
      onEtkinlesti(yanit.kurtarma_kodlari);
    } catch (err) {
      setHata(err.message);
    } finally {
      setBekle(false);
    }
  }

  return (
    <form className={KART} onSubmit={onayla}>
      <h2 className="text-sm font-bold text-slate-800">1) QR kodu okut</h2>
      <p className="mt-1 text-sm text-slate-500">
        Authenticator uygulamasında "hesap ekle" / "QR kodu tara" seçeneğiyle okut.
      </p>
      <img src={qrAdresi} alt="2FA QR kodu" className="mt-3 h-52 w-52 rounded border border-slate-200" />
      <p className="mt-3 text-xs text-slate-500">
        QR okutulamıyorsa anahtarı elle gir (zaman tabanlı / TOTP):
      </p>
      <code className="mt-1 block select-all break-all rounded bg-slate-100 px-3 py-2 text-sm">
        {kurulum.gizli}
      </code>

      <h2 className="mt-5 text-sm font-bold text-slate-800">2) Uygulamadaki 6 haneli kodu gir</h2>
      <input
        className={`${GIRDI} mt-2 max-w-xs`}
        inputMode="numeric"
        autoComplete="one-time-code"
        placeholder="123456"
        value={kod}
        onChange={(e) => setKod(e.target.value)}
        required
      />
      {hata && <p className="mt-2 text-sm text-red-700">{hata}</p>}
      <div className="mt-4 flex gap-2">
        <button type="submit" className={BUTON} disabled={bekle}>
          {bekle ? "Doğrulanıyor..." : "Doğrula ve aç"}
        </button>
        <button
          type="button"
          className="rounded-md border border-slate-300 px-4 py-2 text-sm"
          onClick={onIptal}
        >
          Vazgeç
        </button>
      </div>
    </form>
  );
}

function KurtarmaKodlariKarti({ kodlar, onBitir }) {
  const [kaydettim, setKaydettim] = useState(false);
  const [kopyalandi, setKopyalandi] = useState(false);
  const metin = kodlar.join("\n");

  async function kopyala() {
    try {
      await navigator.clipboard.writeText(metin);
      setKopyalandi(true);
    } catch {
      /* pano erisimi yoksa kullanici kodlari elle secip kopyalar */
    }
  }

  return (
    <div className={KART}>
      <div className="flex items-center gap-2">
        <ShieldCheck size={18} strokeWidth={2.2} className="text-emerald-600" />
        <h2 className="text-sm font-bold text-slate-800">Kurtarma kodların</h2>
      </div>
      <p className="mt-1 text-sm text-slate-500">
        Telefonunu kaybedersen bu kodlardan biriyle giriş yapabilirsin. Her kod{" "}
        <strong>yalnızca bir kez</strong> çalışır ve bu liste <strong>bir daha gösterilmez</strong>.
        Şimdi şifre yöneticine (ya da güvenli bir yere) kaydet.
      </p>
      <pre className="mt-3 select-all rounded bg-slate-100 p-3 text-sm leading-6">{metin}</pre>
      <div className="mt-3 flex gap-2">
        <button type="button" className="rounded-md border border-slate-300 px-3 py-1.5 text-sm" onClick={kopyala}>
          {kopyalandi ? "Kopyalandı" : "Kopyala"}
        </button>
      </div>
      <label className="mt-4 flex items-center gap-2 text-sm text-slate-700">
        <input type="checkbox" checked={kaydettim} onChange={(e) => setKaydettim(e.target.checked)} />
        Kodları güvenli bir yere kaydettim
      </label>
      <button type="button" className={`${BUTON} mt-3`} disabled={!kaydettim} onClick={onBitir}>
        Bitti
      </button>
    </div>
  );
}

function AktifDurumKarti({ user, onKurtarmaYenilendi, onKapatildi }) {
  const [islem, setIslem] = useState(null); // "yenile" | "kapat"
  const [sifre, setSifre] = useState("");
  const [kod, setKod] = useState("");
  const [hata, setHata] = useState("");
  const [bekle, setBekle] = useState(false);
  const kalan = user.kurtarma_kodu_kalan;

  function kapatFormu() {
    setIslem(null);
    setSifre("");
    setKod("");
    setHata("");
  }

  async function gonder(e) {
    e.preventDefault();
    setHata("");
    setBekle(true);
    try {
      if (islem === "yenile") {
        const yanit = await jsonIstek("/auth/2fa/kurtarma-kodlari-yenile", { sifre, kod: kod.trim() });
        kapatFormu();
        onKurtarmaYenilendi(yanit.kurtarma_kodlari);
      } else {
        await jsonIstek("/auth/2fa/kapat", { sifre, kod: kod.trim() });
        kapatFormu();
        await onKapatildi();
      }
    } catch (err) {
      setHata(err.message);
    } finally {
      setBekle(false);
    }
  }

  return (
    <div className={KART}>
      <div className="flex items-center gap-2">
        <ShieldCheck size={18} strokeWidth={2.2} className="text-emerald-600" />
        <h2 className="text-sm font-bold text-slate-800">İki adımlı doğrulama AÇIK</h2>
      </div>
      <p className="mt-1 text-sm text-slate-500">
        Giriş yaparken şifrenin yanında Authenticator kodu da istenir.
      </p>
      {kalan !== null && kalan !== undefined && (
        <p className={`mt-2 text-sm ${kalan <= 3 ? "font-semibold text-amber-700" : "text-slate-600"}`}>
          Kalan kurtarma kodu: {kalan}
          {kalan <= 3 && " - azaldı, yenilemeni öneririz."}
        </p>
      )}

      {!islem && (
        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            className="rounded-md border border-slate-300 px-4 py-2 text-sm"
            onClick={() => setIslem("yenile")}
          >
            Kurtarma kodlarını yenile
          </button>
          <button type="button" className={BUTON_TEHLIKE} onClick={() => setIslem("kapat")}>
            2FA'yı kapat
          </button>
        </div>
      )}

      {islem && (
        <form className="mt-4 max-w-sm" onSubmit={gonder}>
          <p className="text-sm text-slate-600">
            {islem === "yenile"
              ? "Eski kurtarma kodları geçersiz olur, 10 yenisi üretilir."
              : "2FA kapatılır, diğer tüm açık oturumlar sonlanır."}{" "}
            Onaylamak için şifreni ve geçerli bir kod gir.
          </p>
          <input
            className={`${GIRDI} mt-3`}
            type="password"
            placeholder="Şifre"
            autoComplete="current-password"
            value={sifre}
            onChange={(e) => setSifre(e.target.value)}
            required
          />
          <input
            className={`${GIRDI} mt-2`}
            placeholder="Authenticator kodu (6 hane) ya da kurtarma kodu"
            autoComplete="one-time-code"
            value={kod}
            onChange={(e) => setKod(e.target.value)}
            required
          />
          {hata && <p className="mt-2 text-sm text-red-700">{hata}</p>}
          <div className="mt-3 flex gap-2">
            <button type="submit" className={islem === "kapat" ? BUTON_TEHLIKE : BUTON} disabled={bekle}>
              {bekle ? "İşleniyor..." : islem === "kapat" ? "Kapat" : "Yenile"}
            </button>
            <button type="button" className="rounded-md border border-slate-300 px-4 py-2 text-sm" onClick={kapatFormu}>
              Vazgeç
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
