import { useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import Modal from "./Modal.jsx";
import { apiFetch } from "../api.js";
import { hataMesajiCikar, useDebouncedEffect } from "../utils.js";
import TarihGirisi from "./TarihGirisi.jsx";

// 23 Eylul 2026 (Ege: "bilet bul ve kargo bul a basınca bizde de böyle bir
// şey çıksın" - bkz. BiletBulModal.jsx docstring'i, ayni istegin kargo
// tarafi). "Kargo Bul" butonu Layout.jsx'te ONCEDEN HIC yoktu, bu turda
// eklendi. Mevcut GET /kargolar ucunu (arama icin genisletildi, bkz.
// backend/app/routers/kargo.py) kullanir - kargo_no/gonderen/alici/tarih
// kriterleriyle arar. KargoYaniti'nde hat adi/kalkis zamani YOK (Bilet
// tarafindaki gibi bir JOIN eklenmedi - kapsam disi tutuldu), bu yuzden
// sonuc tablosu sefer_id uzerinden dogrudan Sefer Operasyon Merkezi'ne
// (?sefer_id= deep-link, bkz. bbcad21) yonlendiriyor.

function tarihiFormatla(iso) {
  return new Date(iso).toLocaleString("tr-TR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

function ucretiFormatla(ucret) {
  return Number(ucret).toLocaleString("tr-TR", { style: "currency", currency: "TRY" });
}

const bosFiltre = {
  kargo_no: "",
  gonderen_ad_soyad: "",
  gonderen_telefon: "",
  alici_ad_soyad: "",
  alici_telefon: "",
  durum: "",
  baslangic_tarihi: "",
  bitis_tarihi: "",
};

export default function KargoBulModal({ onKapat }) {
  const navigate = useNavigate();
  const [filtre, setFiltre] = useState(bosFiltre);
  const [sonuclar, setSonuclar] = useState(null);
  const [yukleniyor, setYukleniyor] = useState(false);
  const [hata, setHata] = useState("");
  // 23 Eylul 2026 (Ege: "kriterler değiştirildiğinde ara butonuna basmadan
  // direkt yenilensin") - bkz. BiletBulModal.jsx'teki ayni deseni aciklayan
  // yorum: bu sayac, birbiri ardina hizli degisen filtrelerde ESKI bir
  // cevabin YENI bir aramanin sonucunu yanlislikla ezmesini engelliyor.
  const istekSayaciRef = useRef(0);

  function alanGuncelle(alan, deger) {
    setFiltre((onceki) => ({ ...onceki, [alan]: deger }));
  }

  async function aramayiCalistir(filtreDegerleri) {
    const buIstekNo = ++istekSayaciRef.current;
    // GET /kargolar sinirlandirilmadi (pages/Kargo.jsx sinirsiz bekliyor,
    // bkz. backend docstring'i) - o yuzden bos sorguyu (tum kargo tablosunu
    // dokmemek icin) burada, client tarafinda engelliyoruz.
    const doluAlanVarMi = Object.values(filtreDegerleri).some((deger) => deger !== "");
    if (!doluAlanVarMi) {
      setSonuclar(null);
      setHata("");
      return;
    }

    setYukleniyor(true);
    setHata("");
    const parametreler = new URLSearchParams();
    Object.entries(filtreDegerleri).forEach(([anahtar, deger]) => {
      if (deger) parametreler.set(anahtar, deger);
    });

    const yanit = await apiFetch(`/kargolar?${parametreler.toString()}`);
    if (buIstekNo !== istekSayaciRef.current) return; // daha yeni bir arama basladi, bu cevap eskidi
    if (yanit.ok) {
      setSonuclar(await yanit.json());
    } else {
      const detay = await yanit.json().catch(() => null);
      setHata(hataMesajiCikar(detay, "Kargo araması yapılamadı."));
      setSonuclar(null);
    }
    setYukleniyor(false);
  }

  // 23 Eylul 2026 (Ege): her filtre degisikliginde 350ms sonra otomatik
  // arama tetikleniyor - "Ara" butonuna basmaya gerek yok.
  useDebouncedEffect(
    () => {
      aramayiCalistir(filtre);
    },
    [filtre],
    350
  );

  // "Ara" butonu/Enter - debounce'u BEKLEMEDEN aninda aratir, ayrica
  // hicbir kriter girilmemisse acikca uyarir.
  async function formGonderildi(e) {
    e?.preventDefault();
    const doluAlanVarMi = Object.values(filtre).some((deger) => deger !== "");
    if (!doluAlanVarMi) {
      istekSayaciRef.current += 1;
      setHata("Arama yapmak için en az bir kriter girin.");
      setSonuclar(null);
      return;
    }
    await aramayiCalistir(filtre);
  }

  function sonucaGit(kargo) {
    onKapat();
    navigate(`/gise?sefer_id=${kargo.sefer_id}`);
  }

  return (
    <Modal
      baslik="Kargo Bul"
      aciklama="Kargo no, gönderen/alıcı bilgisi ya da tarih aralığına göre kargo kayıtlarını arayın."
      onKapat={onKapat}
      genis
    >
      <form onSubmit={formGonderildi}>
        <div className="arama-modal-filtreler">
          <label>
            Kargo No
            <input
              value={filtre.kargo_no}
              onChange={(e) => alanGuncelle("kargo_no", e.target.value)}
              placeholder="KRG-000123"
            />
          </label>
          <label>
            Gönderen Adı Soyadı
            <input
              value={filtre.gonderen_ad_soyad}
              onChange={(e) => alanGuncelle("gonderen_ad_soyad", e.target.value)}
            />
          </label>
          <label>
            Gönderen Telefon
            <input
              value={filtre.gonderen_telefon}
              onChange={(e) => alanGuncelle("gonderen_telefon", e.target.value)}
            />
          </label>
          <label>
            Alıcı Adı Soyadı
            <input
              value={filtre.alici_ad_soyad}
              onChange={(e) => alanGuncelle("alici_ad_soyad", e.target.value)}
            />
          </label>
          <label>
            Alıcı Telefon
            <input
              value={filtre.alici_telefon}
              onChange={(e) => alanGuncelle("alici_telefon", e.target.value)}
            />
          </label>
          <label>
            Durum
            <select value={filtre.durum} onChange={(e) => alanGuncelle("durum", e.target.value)}>
              <option value="">Hepsi</option>
              <option value="beklemede">Beklemede</option>
              <option value="teslim_edildi">Teslim Edildi</option>
            </select>
          </label>
          <label>
            Başlangıç Tarihi
            <TarihGirisi
              value={filtre.baslangic_tarihi}
              onChange={(yeniDeger) => alanGuncelle("baslangic_tarihi", yeniDeger)}
            />
          </label>
          <label>
            Bitiş Tarihi
            <TarihGirisi
              value={filtre.bitis_tarihi}
              onChange={(yeniDeger) => alanGuncelle("bitis_tarihi", yeniDeger)}
            />
          </label>
        </div>
        <div className="arama-modal-eylemler">
          <button type="submit" disabled={yukleniyor}>
            {yukleniyor ? "Aranıyor..." : "Ara"}
          </button>
        </div>
      </form>

      {hata && <p className="hata-mesaji">{hata}</p>}

      {sonuclar === null && !hata && (
        <p className="bilgi-notu">Sonuçları görmek için yukarıdaki kriterlerle arama yapın.</p>
      )}
      {sonuclar !== null && sonuclar.length === 0 && (
        <p className="bilgi-notu">Bu kriterlere uyan kargo kaydı bulunamadı.</p>
      )}
      {sonuclar !== null && sonuclar.length > 0 && (
        <table className="arama-modal-sonuc-tablosu">
          <thead>
            <tr>
              <th>Kargo No</th>
              <th>Gönderen</th>
              <th>Alıcı</th>
              <th>Durum</th>
              <th>Ücret</th>
              <th>Oluşturulma</th>
            </tr>
          </thead>
          <tbody>
            {sonuclar.map((kargo) => (
              <tr key={kargo.id} className="arama-modal-sonuc-satiri" onClick={() => sonucaGit(kargo)}>
                <td>{kargo.kargo_no || "—"}</td>
                <td>
                  {kargo.gonderen_ad_soyad}
                  <br />
                  <span className="arama-modal-alt-metin">{kargo.gonderen_telefon}</span>
                </td>
                <td>
                  {kargo.alici_ad_soyad}
                  <br />
                  <span className="arama-modal-alt-metin">{kargo.alici_telefon}</span>
                </td>
                <td>
                  <span
                    className={`durum-etiketi ${kargo.durum === "teslim_edildi" ? "durum-onaylandi" : "durum-bekliyor"}`}
                  >
                    {kargo.durum === "teslim_edildi" ? "Teslim Edildi" : "Beklemede"}
                  </span>
                </td>
                <td>{ucretiFormatla(kargo.ucret)}</td>
                <td>{tarihiFormatla(kargo.olusturulma_tarihi)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Modal>
  );
}
