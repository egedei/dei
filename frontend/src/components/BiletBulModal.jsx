import { useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import Modal from "./Modal.jsx";
import { apiFetch } from "../api.js";
import { hataMesajiCikar, useDebouncedEffect } from "../utils.js";
import TarihGirisi from "./TarihGirisi.jsx";

// 23 Eylul 2026 (Ege: "bilet bul ve kargo bul a basınca bizde de böyle bir
// şey çıksın ve buradan bulunsun istiyorum ama bizim şuankinde sefer
// operasyon merkezine atıyor" - rakip Oasis demosundaki (demo21.
// enuygunoasis.com) "Bilet Bul" arama modaline karsilik). Ust cubuktaki
// "Bilet Bul" butonu ONCEDEN dogrudan /gise'ye Link veriyordu, artik bu
// modali aciyor (bkz. Layout.jsx). GET /biletler/ara ucunu kullanir (bkz.
// backend/app/routers/bilet.py) - tenant'taki TUM biletlerde PNR/yolcu/
// tarih kriterleriyle arar, sonuc satirina tiklaninca ilgili seferin Sefer
// Operasyon Merkezi ekranina (?sefer_id= deep-link, bkz. bbcad21) gecilir.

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

function fiyatiFormatla(fiyat) {
  return Number(fiyat).toLocaleString("tr-TR", { style: "currency", currency: "TRY" });
}

const bosFiltre = {
  bilet_no: "",
  yolcu_ad_soyad: "",
  yolcu_telefon: "",
  yolcu_tc_kimlik_no: "",
  durum: "",
  odeme_yontemi: "",
  baslangic_tarihi: "",
  bitis_tarihi: "",
};

export default function BiletBulModal({ onKapat }) {
  const navigate = useNavigate();
  const [filtre, setFiltre] = useState(bosFiltre);
  // null = henuz arama yapilmadi (bos-durum mesaji yerine "arama yap" ipucu gosterilir).
  const [sonuclar, setSonuclar] = useState(null);
  const [yukleniyor, setYukleniyor] = useState(false);
  const [hata, setHata] = useState("");
  // 23 Eylul 2026 (Ege: "kriterler değiştirildiğinde ara butonuna basmadan
  // direkt yenilensin"): asagidaki debounce'lu arama, birbiri ardina hizlica
  // degisen filtrelerde YANIT SIRASI garantili olmayabiliyor (ornegin once
  // "nakit" sonra hizlica "pos" secilirse, "nakit" cevabi ag gecikmesi
  // yuzunden DAHA SONRA gelip yanlislikla ekrani "nakit" sonuclarina
  // dondurebilir) - bu sayac her yeni aramada artiyor, bir cevap gelince
  // hala "en guncel" istek numarasiyla eslesiyor mu diye kontrol ediliyor,
  // eslesmiyorsa (daha yeni bir arama baslamissa) o eski cevap sessizce
  // gozardi ediliyor.
  const istekSayaciRef = useRef(0);

  function alanGuncelle(alan, deger) {
    setFiltre((onceki) => ({ ...onceki, [alan]: deger }));
  }

  async function aramayiCalistir(filtreDegerleri) {
    const buIstekNo = ++istekSayaciRef.current;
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

    const yanit = await apiFetch(`/biletler/ara?${parametreler.toString()}`);
    if (buIstekNo !== istekSayaciRef.current) return; // daha yeni bir arama basladi, bu cevap eskidi
    if (yanit.ok) {
      setSonuclar(await yanit.json());
    } else {
      const detay = await yanit.json().catch(() => null);
      setHata(hataMesajiCikar(detay, "Bilet araması yapılamadı."));
      setSonuclar(null);
    }
    setYukleniyor(false);
  }

  // 23 Eylul 2026 (Ege): her filtre degisikliginde (yazma dahil) 350ms
  // sonra otomatik arama tetikleniyor - "Ara" butonuna basmaya gerek yok.
  useDebouncedEffect(
    () => {
      aramayiCalistir(filtre);
    },
    [filtre],
    350
  );

  // "Ara" butonu/Enter - debounce'u BEKLEMEDEN aninda aratir, ayrica
  // hicbir kriter girilmemisse (otomatik aramanin sessizce atladigi
  // durum) burada acikca uyarir.
  async function formGonderildi(e) {
    e?.preventDefault();
    const doluAlanVarMi = Object.values(filtre).some((deger) => deger !== "");
    if (!doluAlanVarMi) {
      istekSayaciRef.current += 1; // bekleyen bir debounce cevabi varsa onu da gecersiz kil
      setHata("Arama yapmak için en az bir kriter girin.");
      setSonuclar(null);
      return;
    }
    await aramayiCalistir(filtre);
  }

  function sonucaGit(bilet) {
    onKapat();
    navigate(`/gise?sefer_id=${bilet.sefer_id}`);
  }

  return (
    <Modal
      baslik="Bilet Bul"
      aciklama="PNR, yolcu bilgisi ya da tarih aralığına göre satılmış biletleri arayın."
      onKapat={onKapat}
      genis
    >
      <form onSubmit={formGonderildi}>
        <div className="arama-modal-filtreler">
          <label>
            Bilet No / PNR
            <input
              value={filtre.bilet_no}
              onChange={(e) => alanGuncelle("bilet_no", e.target.value)}
              placeholder="BLT-000123"
            />
          </label>
          <label>
            Yolcu Adı Soyadı
            <input
              value={filtre.yolcu_ad_soyad}
              onChange={(e) => alanGuncelle("yolcu_ad_soyad", e.target.value)}
            />
          </label>
          <label>
            Telefon
            <input
              value={filtre.yolcu_telefon}
              onChange={(e) => alanGuncelle("yolcu_telefon", e.target.value)}
            />
          </label>
          <label>
            TC Kimlik No
            <input
              value={filtre.yolcu_tc_kimlik_no}
              onChange={(e) => alanGuncelle("yolcu_tc_kimlik_no", e.target.value)}
            />
          </label>
          <label>
            Durum
            <select value={filtre.durum} onChange={(e) => alanGuncelle("durum", e.target.value)}>
              <option value="">Hepsi</option>
              <option value="aktif">Aktif</option>
              <option value="iptal">İptal</option>
            </select>
          </label>
          <label>
            Ödeme Yöntemi
            <select
              value={filtre.odeme_yontemi}
              onChange={(e) => alanGuncelle("odeme_yontemi", e.target.value)}
            >
              <option value="">Hepsi</option>
              <option value="nakit">Nakit</option>
              <option value="pos">POS</option>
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
        <p className="bilgi-notu">Bu kriterlere uyan bilet bulunamadı.</p>
      )}
      {sonuclar !== null && sonuclar.length > 0 && (
        <>
          <table className="arama-modal-sonuc-tablosu">
            <thead>
              <tr>
                <th>Bilet No</th>
                <th>Yolcu</th>
                <th>Hat / Sefer</th>
                <th>Koltuk</th>
                <th>Durum</th>
                <th>Fiyat</th>
              </tr>
            </thead>
            <tbody>
              {sonuclar.map((bilet) => (
                <tr key={bilet.id} className="arama-modal-sonuc-satiri" onClick={() => sonucaGit(bilet)}>
                  <td>{bilet.bilet_no || "—"}</td>
                  <td>{bilet.yolcu_ad_soyad}</td>
                  <td>
                    {bilet.hat_adi} — {tarihiFormatla(bilet.sefer_kalkis_zamani)}
                  </td>
                  <td>{bilet.koltuk_no}</td>
                  <td>
                    <span
                      className={`durum-etiketi ${bilet.durum === "aktif" ? "durum-onaylandi" : "durum-reddedildi"}`}
                    >
                      {bilet.durum === "aktif" ? "Aktif" : "İptal"}
                    </span>
                  </td>
                  <td>{fiyatiFormatla(bilet.fiyat)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {sonuclar.length === 50 && (
            <p className="bilgi-notu">
              İlk 50 sonuç gösteriliyor — daha kesin bulmak için filtreleri daraltın.
            </p>
          )}
        </>
      )}
    </Modal>
  );
}
