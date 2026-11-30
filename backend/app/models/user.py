from datetime import datetime
from typing import TYPE_CHECKING

from sqlalchemy import BigInteger, Boolean, DateTime, ForeignKey, Integer, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base

if TYPE_CHECKING:
    from app.models.sube import Sube
    from app.models.tenant import Tenant
    from app.models.yetki import YetkiGrubu


class User(Base):
    """Bir tenant'a (otobüs firmasına) bağlı kullanıcı hesabı.

    `rol` alanı (Hafta 4'ten beri) kaba RBAC için kullanılıyor (bkz.
    app/deps.py: rol_gerekli()). 15 Eylül 2026'dan (Oasis sentezi) itibaren
    `yetki_grubu_id` ile daha ince taneli, atomik izin tabanlı ikinci bir
    katman da eklendi (bkz. app/deps.py: yetki_gerekli()) — ikisi paralel
    çalışıyor, `rol` kaldırılmadı.
    """

    __tablename__ = "users"

    id: Mapped[int] = mapped_column(primary_key=True)
    tenant_id: Mapped[int] = mapped_column(ForeignKey("tenants.id"), nullable=False, index=True)
    email: Mapped[str] = mapped_column(String(255), nullable=False, unique=True, index=True)
    hashed_password: Mapped[str] = mapped_column(String(255), nullable=False)
    ad_soyad: Mapped[str] = mapped_column(String(255), nullable=False)
    rol: Mapped[str] = mapped_column(String(50), nullable=False, default="gise")
    # 15 Eylul 2026 (Oasis sentezi): atomik/ince taneli RBAC katmani - rol
    # alani BOZULMADAN yerinde duruyor, bu FK ona ek. None ise kullanici henuz
    # bu yeni sisteme gecmemis demektir (bkz. app/deps.py: yetki_gerekli()).
    yetki_grubu_id: Mapped[int | None] = mapped_column(
        ForeignKey("yetki_gruplari.id"), nullable=True
    )
    aktif_mi: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    # 16 Eylul 2026 (Oasis sentezi): bu personel hangi subede calisiyor -
    # bkz. app/models/sube.py modul docstring'indeki kapsam karari (Sefer/
    # Kasa/Bilet HENUZ subeye baglanmadi, sadece personel-sube iliskisi var).
    sube_id: Mapped[int | None] = mapped_column(ForeignKey("subeler.id"), nullable=True)
    olusturulma_tarihi: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    # 6 Ekim 2026: sifre degisince artar, eski JWT'leri gecersiz kilar (bkz. migration 0049).
    token_surumu: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default="0"
    )

    # 6 Ekim 2026: ikinci dogrulama (TOTP, bkz. app/iki_adim.py, migration 0051).
    # iki_adim_gizli Fernet ile sifreli ("enc:v1:..."); aktif olana kadar kurulum yarim.
    iki_adim_gizli: Mapped[str | None] = mapped_column(Text, nullable=True)
    iki_adim_aktif: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default="false"
    )
    iki_adim_son_adim: Mapped[int | None] = mapped_column(BigInteger, nullable=True)

    # 8 Ekim 2026 (platform yonetimi, migration 0052): platform yoneticisi (sistemi isleten taraf, firma calisani degil).
    # SADECE sunucudaki scripts/platform_yoneticisi_olustur.py ile verilir; hicbir API ucu bu
    # alani degistiremez. Ayrintilar: app/deps.py::platform_gerekli.
    platform_yoneticisi: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default="false"
    )

    tenant: Mapped["Tenant"] = relationship(back_populates="kullanicilar")
    yetki_grubu: Mapped["YetkiGrubu | None"] = relationship()
    sube: Mapped["Sube | None"] = relationship()
