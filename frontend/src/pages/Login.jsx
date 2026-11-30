import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthContext.jsx";

export default function Login() {
  const { girisYap, ikiAdimDogrula } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [sifre, setSifre] = useState("");
  const [kod, setKod] = useState("");
  // 6 Ekim 2026: hesapta 2FA aciksa sifreden sonra ikinci adim (kod) sorulur.
  const [geciciToken, setGeciciToken] = useState(null);
  const [hata, setHata] = useState("");
  const [gonderiliyor, setGonderiliyor] = useState(false);

  async function gonder(e) {
    e.preventDefault();
    setHata("");
    setGonderiliyor(true);
    try {
      const sonuc = await girisYap(email, sifre);
      if (sonuc.ikiAdimGerekli) {
        setGeciciToken(sonuc.geciciToken);
        setSifre("");
      } else {
        navigate("/");
      }
    } catch (err) {
      setHata(err.message);
    } finally {
      setGonderiliyor(false);
    }
  }

  async function kodGonder(e) {
    e.preventDefault();
    setHata("");
    setGonderiliyor(true);
    try {
      await ikiAdimDogrula(geciciToken, kod.trim());
      navigate("/");
    } catch (err) {
      setHata(err.message);
      if (err.gecersizOturum) {
        // gecici token suresi doldu: bastan baslat
        setGeciciToken(null);
      }
      setKod("");
    } finally {
      setGonderiliyor(false);
    }
  }

  function geriDon() {
    setGeciciToken(null);
    setKod("");
    setHata("");
  }

  if (geciciToken) {
    return (
      <div className="giris-sayfasi">
        <form className="giris-kutu" onSubmit={kodGonder}>
          <h1>Iki Adimli Dogrulama</h1>
          <p className="bilgi-notu">
            Authenticator uygulamandaki 6 haneli kodu gir. Telefonuna erisemiyorsan kurtarma
            kodlarindan birini (XXXX-XXXX-XXXX) yazabilirsin.
          </p>
          {hata && <div className="hata-mesaji">{hata}</div>}
          <input
            type="text"
            inputMode="text"
            autoComplete="one-time-code"
            autoFocus
            placeholder="Dogrulama kodu"
            value={kod}
            onChange={(e) => setKod(e.target.value)}
            required
          />
          <button type="submit" disabled={gonderiliyor}>
            {gonderiliyor ? "Dogrulaniyor..." : "Dogrula"}
          </button>
          <button
            type="button"
            onClick={geriDon}
            style={{ marginTop: "0.5rem", background: "#6b7280" }}
          >
            Geri
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="giris-sayfasi">
      <form className="giris-kutu" onSubmit={gonder}>
        <h1>Otobus ERP - Giris</h1>
        {hata && <div className="hata-mesaji">{hata}</div>}
        <input
          type="email"
          placeholder="E-posta"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
        />
        <input
          type="password"
          placeholder="Sifre"
          value={sifre}
          onChange={(e) => setSifre(e.target.value)}
          required
        />
        <button type="submit" disabled={gonderiliyor}>
          {gonderiliyor ? "Giris yapiliyor..." : "Giris Yap"}
        </button>
      </form>
    </div>
  );
}
