import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { apiFetch } from "../api.js";
import { useAuth } from "../auth/AuthContext.jsx";

// 8 Ekim 2026 (platform yonetimi): davet baglantisi sayfasi (giris GEREKTIRMEZ). Kisi burada
// sifresini kendisi belirler. yeni_kullanici: hesap acilir, oturum acilir, 2FA kurulumuna
// yonlendirilir. sifre_sifirla: sifre degisir, kisi normal girise yonlendirilir.

const SART = "Şifre en az 8 karakter olmalı ve en az bir harf ile bir rakam içermeli.";

export default function DavetKabul() {
  const { token } = useParams();
  const { kullaniciyiYukle } = useAuth();
  const navigate = useNavigate();
  const [bilgi, setBilgi] = useState(null);
  const [yukleniyor, setYukleniyor] = useState(true);
  const [gecersiz, setGecersiz] = useState(false);
  const [sifre, setSifre] = useState("");
  const [tekrar, setTekrar] = useState("");
  const [hata, setHata] = useState("");
  const [gonderiliyor, setGonderiliyor] = useState(false);

  useEffect(() => {
    let iptal = false;
    apiFetch(`/auth/davet/${encodeURIComponent(token)}`)
      .then(async (res) => {
        if (iptal) return;
        if (!res.ok) setGecersiz(true);
        else setBilgi(await res.json());
      })
      .catch(() => !iptal && setGecersiz(true))
      .finally(() => !iptal && setYukleniyor(false));
    return () => {
      iptal = true;
    };
  }, [token]);

  async function gonder(e) {
    e.preventDefault();
    setHata("");
    if (sifre !== tekrar) {
      setHata("İki şifre aynı değil.");
      return;
    }
    setGonderiliyor(true);
    try {
      const res = await apiFetch(`/auth/davet/${encodeURIComponent(token)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sifre }),
      });
      if (!res.ok) {
        const g = await res.json().catch(() => ({}));
        let mesaj = "İşlem başarısız";
        if (typeof g.detail === "string") mesaj = g.detail;
        else if (Array.isArray(g.detail) && g.detail[0]?.msg) {
          mesaj = String(g.detail[0].msg).replace(/^Value error, /, "");
        }
        throw new Error(mesaj);
      }
      const sonuc = await res.json();
      if (sonuc.giris_yapildi) {
        await kullaniciyiYukle();
        // Yeni hesap: hemen 2FA kurulumuna; sifre sifirlama: ana sayfaya
        navigate(bilgi.tip === "yeni_kullanici" ? "/guvenlik" : "/", { replace: true });
      } else {
        navigate("/login", { replace: true });
      }
    } catch (err) {
      setHata(err.message);
    } finally {
      setGonderiliyor(false);
    }
  }

  if (yukleniyor) {
    return (
      <div className="giris-sayfasi">
        <p>Yükleniyor...</p>
      </div>
    );
  }

  if (gecersiz) {
    return (
      <div className="giris-sayfasi">
        <div className="giris-kutu">
          <h1>Bağlantı geçersiz</h1>
          <p className="bilgi-notu">
            Bu davet bağlantısı geçersiz, kullanılmış veya süresi dolmuş. Yeni bir bağlantı için
            sizi davet eden kişiyle iletişime geçin.
          </p>
        </div>
      </div>
    );
  }

  const yeni = bilgi.tip === "yeni_kullanici";
  return (
    <div className="giris-sayfasi">
      <form className="giris-kutu" onSubmit={gonder}>
        <h1>{yeni ? "Hesabını oluştur" : "Yeni şifre belirle"}</h1>
        <p className="bilgi-notu">
          <b>{bilgi.firma_adi}</b>
          <br />
          {bilgi.ad_soyad} · {bilgi.email}
        </p>
        {bilgi.iki_adim_sifirlanacak && (
          <p className="bilgi-notu">Bu işlemle iki adımlı doğrulamanız da sıfırlanır; sonra yeniden kurabilirsiniz.</p>
        )}
        <p className="bilgi-notu">{SART}</p>
        {hata && <div className="hata-mesaji">{hata}</div>}
        <input
          type="password"
          autoComplete="new-password"
          placeholder="Yeni şifre"
          value={sifre}
          onChange={(e) => setSifre(e.target.value)}
          required
        />
        <input
          type="password"
          autoComplete="new-password"
          placeholder="Şifre (tekrar)"
          value={tekrar}
          onChange={(e) => setTekrar(e.target.value)}
          required
        />
        <button type="submit" disabled={gonderiliyor}>
          {gonderiliyor ? "Kaydediliyor..." : yeni ? "Hesabı oluştur" : "Şifreyi kaydet"}
        </button>
        {yeni && (
          <p className="bilgi-notu" style={{ marginTop: "0.75rem" }}>
            Sonraki adımda telefonunuza Authenticator uygulamasıyla ikinci doğrulamayı kuracaksınız.
          </p>
        )}
      </form>
    </div>
  );
}
