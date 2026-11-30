import { useEffect } from "react";

// 17 Eylul 2026 (tasarim/sadelestirme turu): Kasa modulunde tanitilan modal
// deseni - once acik/kapal duran formlar yerine, artik butun modullerde
// tekrar kullanilan paylasilan bilesen. Esc veya arka plana tiklama ile
// kapaniyor (arka plan div'i onClick, ic kutu stopPropagation ile bunu
// engelliyor).
// 23 Eylul 2026 (Ege, "Bilet Bul"/"Kargo Bul" arama modalleri istegi): yeni
// opsiyonel `genis` prop'u - arama modallerindeki filtre grid'i + sonuc
// tablosu standart 420px genislige sigmiyordu. Varsayilan `false` - butun
// mevcut Modal kullanimlari (Kasa/Kargo/Rezervasyon vb. formlari)
// ETKILENMEDI, sadece yeni `.modal-kutu-genis` class'ini isteyen cagiran
// tarafi bunu aliyor.
export default function Modal({ baslik, aciklama, onKapat, children, genis = false }) {
  useEffect(() => {
    function tusDinleyici(e) {
      if (e.key === "Escape") onKapat();
    }
    window.addEventListener("keydown", tusDinleyici);
    return () => window.removeEventListener("keydown", tusDinleyici);
  }, [onKapat]);

  return (
    <div className="modal-arkaplan" onClick={onKapat}>
      <div
        className={`modal-kutu${genis ? " modal-kutu-genis" : ""}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-baslik-satiri">
          <div>
            <h3>{baslik}</h3>
            {aciklama && <p className="bilgi-notu">{aciklama}</p>}
          </div>
          <button type="button" className="modal-kapat-butonu" onClick={onKapat}>
            ×
          </button>
        </div>
        <div className="modal-govde">{children}</div>
      </div>
    </div>
  );
}
