from datetime import UTC, datetime

import jwt
from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app import giris_korumasi, iki_adim
from app.ayar_gizlilik import gizli_degeri_coz, metni_sifrele
from app.db import get_db
from app.deps import get_current_user, rol_gerekli
from app.models import GirisDenemesi, KurtarmaKodu, Tenant, User, YetkiGrubu
from app.oturum_cerezi import cerezi_ayarla, cerezi_sil
from app.schemas import (
    GirisDenemesiYaniti,
    IkiAdimGerekliYaniti,
    IkiAdimGirisDogrula,
    IkiAdimIslem,
    IkiAdimKod,
    IkiAdimKurtarmaYaniti,
    IkiAdimKurulumYaniti,
    KullaniciBenYaniti,
    SifreDegistir,
    TokenYaniti,
)
from app.security import (
    iki_adim_token_olustur,
    sahte_sifre_dogrula,
    sifre_dogrula,
    sifre_hashle,
    token_coz,
    token_olustur,
)

router = APIRouter(prefix="/auth", tags=["Kimlik Dogrulama"])


async def _denemeyi_kaydet(
    db: AsyncSession,
    denenen_email: str,
    basarili_mi: bool,
    olay_tipi: str,
    kullanici: User | None,
) -> None:
    """16 Eylul 2026 (Oasis sentezi): HER giris denemesi (basarili/basarisiz)
    burada kaydedilir - bkz. app/models/giris_denemesi.py modul docstring'i
    (KVKK bilinciyle veri-minimize). Login akisinin kendisini ASLA
    engellemez/geri almaz - "dene" desenindeki diger entegrasyon
    kancalarindan (kasa_entegrasyon, uetds_bildirim vb.) FARKLI olarak burada
    HER ZAMAN bir kayit birakilir (audit log'un butun amaci bu), ama commit
    HALA ayri/best-effort tutuluyor ki bir DB sorunu asla giris yapmayi
    engellemesin."""
    try:
        db.add(
            GirisDenemesi(
                tenant_id=kullanici.tenant_id if kullanici else None,
                user_id=kullanici.id if kullanici else None,
                denenen_email=denenen_email,
                basarili_mi=basarili_mi,
                olay_tipi=olay_tipi,
            )
        )
        await db.commit()
    except Exception:
        await db.rollback()


async def _firma_aktif_mi(db: AsyncSession, kullanici: User, denenen_email: str) -> None:
    """8 Ekim 2026: askiya alinmis firmanin kullanicilari giris yapamaz (acik oturumlari
    get_current_user zaten reddeder)."""
    tenant = await db.get(Tenant, kullanici.tenant_id)
    if tenant is None or not tenant.aktif_mi:
        await _denemeyi_kaydet(db, denenen_email, False, "firma_askida", kullanici)
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Firma hesabi askiya alindi, platform yoneticisiyle iletisime gecin",
        )


@router.post("/login", response_model=TokenYaniti | IkiAdimGerekliYaniti)
async def giris_yap(
    request: Request,
    response: Response,
    form_data: OAuth2PasswordRequestForm = Depends(),
    db: AsyncSession = Depends(get_db),
):
    """E-posta + sifre ile giris yapar, basarili olursa bir JWT (access token) doner.
    Swagger UI'da form_data.username alanina e-posta yazilir (OAuth2 standardi boyle)."""
    ip = request.client.host if request.client else "bilinmiyor"

    kalan = await giris_korumasi.kilit_suresi(form_data.username, ip)
    if kalan is not None:
        await _denemeyi_kaydet(db, form_data.username, False, "hesap_kilitli", None)
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Cok fazla basarisiz deneme. {-(-kalan // 60)} dakika sonra tekrar deneyin.",
            headers={"Retry-After": str(kalan)},
        )

    sonuc = await db.execute(select(User).where(User.email == form_data.username))
    kullanici = sonuc.scalar_one_or_none()

    if kullanici is None:
        sahte_sifre_dogrula(form_data.password)  # zamanlama farki e-posta varligini sizdirmasin
        await giris_korumasi.basarisiz_say(form_data.username, ip)
        await _denemeyi_kaydet(db, form_data.username, False, "kullanici_yok", None)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="E-posta veya sifre hatali",
        )
    if not sifre_dogrula(form_data.password, kullanici.hashed_password):
        await giris_korumasi.basarisiz_say(form_data.username, ip)
        await _denemeyi_kaydet(db, form_data.username, False, "hatali_sifre", kullanici)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="E-posta veya sifre hatali",
        )
    if not kullanici.aktif_mi:
        await _denemeyi_kaydet(db, form_data.username, False, "hesap_pasif", kullanici)
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Hesap pasif")
    await _firma_aktif_mi(db, kullanici, form_data.username)

    if kullanici.iki_adim_aktif:
        # Sifre dogru, ama oturum ancak ikinci adimdan (Authenticator kodu) sonra acilir.
        # Basarisiz-deneme sayaci BURADA sifirlanmaz: aksi halde sifreyi bilen biri her
        # turda sayaci sifirlayip 6 haneli kodu sinirsiz deneyebilirdi.
        await _denemeyi_kaydet(db, form_data.username, False, "ikinci_adim_bekl", kullanici)
        return IkiAdimGerekliYaniti(gecici_token=iki_adim_token_olustur(kullanici.id))

    await giris_korumasi.basarili_temizle(form_data.username, ip)
    await _denemeyi_kaydet(db, form_data.username, True, "basarili", kullanici)
    token = token_olustur(kullanici.id, kullanici.tenant_id, kullanici.rol, kullanici.token_surumu)
    cerezi_ayarla(response, token)
    return TokenYaniti(access_token=token)


def _ip(request: Request) -> str:
    return request.client.host if request.client else "bilinmiyor"


async def _kilit_kontrol(email: str, ip: str) -> None:
    kalan = await giris_korumasi.kilit_suresi(email, ip)
    if kalan is not None:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Cok fazla basarisiz deneme. {-(-kalan // 60)} dakika sonra tekrar deneyin.",
            headers={"Retry-After": str(kalan)},
        )


async def _kodu_tuket(db: AsyncSession, kullanici: User, kod: str) -> bool:
    """Girilen kod (6 haneli TOTP ya da kurtarma kodu) gecerliyse TUKETIR (tekrar kullanilamaz)
    ve True doner; commit'i cagiran yapar."""
    if iki_adim.kurtarma_kodu_gibi_mi(kod):
        sonuc = await db.execute(
            select(KurtarmaKodu)
            .where(
                KurtarmaKodu.user_id == kullanici.id,
                KurtarmaKodu.kod_ozeti == iki_adim.kurtarma_kodu_ozeti(kod),
                KurtarmaKodu.kullanildi_tarihi.is_(None),
            )
            .with_for_update()
        )
        satir = sonuc.scalar_one_or_none()
        if satir is None:
            return False
        satir.kullanildi_tarihi = datetime.now(UTC)
        return True
    if not kullanici.iki_adim_gizli:
        return False
    adim = iki_adim.kod_dogrula(
        gizli_degeri_coz(kullanici.iki_adim_gizli), kod, kullanici.iki_adim_son_adim
    )
    if adim is None:
        return False
    kullanici.iki_adim_son_adim = adim
    return True


@router.post("/giris-ikinci-adim", response_model=TokenYaniti)
async def giris_ikinci_adim(
    veri: IkiAdimGirisDogrula,
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db),
):
    """6 Ekim 2026: 2FA'li hesapta giris 2. adimi - /auth/login'in verdigi gecici_token +
    Authenticator kodu (ya da kurtarma kodu). Dogruysa oturum cerezi acilir."""
    gecersiz = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Gecersiz veya suresi dolmus giris, e-posta ve sifreyle tekrar giris yapin",
    )
    try:
        payload = token_coz(veri.gecici_token)
        if payload.get("amac") != "2fa":
            raise gecersiz
        kullanici_id = int(payload["sub"])
    except (jwt.PyJWTError, KeyError, TypeError, ValueError):
        raise gecersiz from None

    sonuc = await db.execute(select(User).where(User.id == kullanici_id).with_for_update())
    kullanici = sonuc.scalar_one_or_none()
    if kullanici is None or not kullanici.aktif_mi or not kullanici.iki_adim_aktif:
        raise gecersiz
    await _firma_aktif_mi(db, kullanici, kullanici.email)

    ip = _ip(request)
    await _kilit_kontrol(kullanici.email, ip)

    if not await _kodu_tuket(db, kullanici, veri.kod):
        await giris_korumasi.basarisiz_say(kullanici.email, ip)
        await _denemeyi_kaydet(db, kullanici.email, False, "ikinci_adim_hata", kullanici)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED, detail="Dogrulama kodu hatali"
        )

    await db.commit()
    await giris_korumasi.basarili_temizle(kullanici.email, ip)
    await _denemeyi_kaydet(db, kullanici.email, True, "basarili", kullanici)
    token = token_olustur(kullanici.id, kullanici.tenant_id, kullanici.rol, kullanici.token_surumu)
    cerezi_ayarla(response, token)
    return TokenYaniti(access_token=token)


async def _yeni_kurtarma_kodlari(db: AsyncSession, kullanici: User) -> list[str]:
    await db.execute(delete(KurtarmaKodu).where(KurtarmaKodu.user_id == kullanici.id))
    kodlar = iki_adim.kurtarma_kodlari_uret()
    for kod in kodlar:
        db.add(KurtarmaKodu(user_id=kullanici.id, kod_ozeti=iki_adim.kurtarma_kodu_ozeti(kod)))
    return kodlar


def _oturumu_yenile(response: Response, kullanici: User) -> None:
    """token_surumu artinca eski tum oturumlar duser; bu istegi yapan tarayici kopmasin diye
    yeni cerez verilir."""
    cerezi_ayarla(
        response,
        token_olustur(kullanici.id, kullanici.tenant_id, kullanici.rol, kullanici.token_surumu),
    )


@router.post("/2fa/kurulum", response_model=IkiAdimKurulumYaniti)
async def iki_adim_kurulum(
    kullanici: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """2FA kurulumunun 1. adimi: yeni gizli anahtar uretir (henuz AKTIF degil), QR kodu doner.
    Kullanici QR'i Authenticator uygulamasina okutup /auth/2fa/etkinlestir ile kodu onaylar.
    Tekrar cagrilirsa (yarim kalan kurulumda) yeni anahtar uretilir."""
    if kullanici.iki_adim_aktif:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="2FA zaten acik")
    gizli = iki_adim.gizli_uret()
    kullanici.iki_adim_gizli = metni_sifrele(gizli)
    kullanici.iki_adim_son_adim = None
    await db.commit()
    uri = iki_adim.otpauth_uri(gizli, kullanici.email)
    return IkiAdimKurulumYaniti(gizli=gizli, otpauth_uri=uri, qr_svg=iki_adim.qr_svg(uri))


@router.post("/2fa/etkinlestir", response_model=IkiAdimKurtarmaYaniti)
async def iki_adim_etkinlestir(
    veri: IkiAdimKod,
    response: Response,
    kullanici: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """2FA kurulumunun 2. adimi: uygulamadaki ilk kodu dogrular, 2FA'yi acar ve 10 kurtarma
    kodunu BIR KEZ gosterir (sonradan goruntulenemez; kaybolursa yenilenir)."""
    if kullanici.iki_adim_aktif:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="2FA zaten acik")
    if not kullanici.iki_adim_gizli:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail="Once 2FA kurulumunu baslatin"
        )
    adim = iki_adim.kod_dogrula(gizli_degeri_coz(kullanici.iki_adim_gizli), veri.kod, None)
    if adim is None:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Kod hatali")
    kullanici.iki_adim_aktif = True
    kullanici.iki_adim_son_adim = adim
    kullanici.token_surumu += 1
    kodlar = await _yeni_kurtarma_kodlari(db, kullanici)
    await db.commit()
    _oturumu_yenile(response, kullanici)
    return IkiAdimKurtarmaYaniti(kurtarma_kodlari=kodlar)


async def _islemi_dogrula(
    db: AsyncSession, kullanici: User, veri: IkiAdimIslem, request: Request
) -> None:
    """2FA'yi kapatma/kurtarma kodu yenileme gibi hassas islemler: sifre VE kod birlikte
    istenir (calinmis bir oturum tek basina 2FA'yi kapatamasin). Hatali denemeler
    giris korumasi sayacina islenir."""
    if not kullanici.iki_adim_aktif:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="2FA acik degil")
    ip = _ip(request)
    await _kilit_kontrol(kullanici.email, ip)
    sifre_dogru = sifre_dogrula(veri.sifre, kullanici.hashed_password)
    if not (sifre_dogru and await _kodu_tuket(db, kullanici, veri.kod)):
        await giris_korumasi.basarisiz_say(kullanici.email, ip)
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail="Sifre veya dogrulama kodu hatali"
        )
    await giris_korumasi.basarili_temizle(kullanici.email, ip)


@router.post("/2fa/kapat", status_code=status.HTTP_204_NO_CONTENT)
async def iki_adim_kapat(
    veri: IkiAdimIslem,
    request: Request,
    response: Response,
    kullanici: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    await _islemi_dogrula(db, kullanici, veri, request)
    kullanici.iki_adim_aktif = False
    kullanici.iki_adim_gizli = None
    kullanici.iki_adim_son_adim = None
    kullanici.token_surumu += 1
    await db.execute(delete(KurtarmaKodu).where(KurtarmaKodu.user_id == kullanici.id))
    await db.commit()
    _oturumu_yenile(response, kullanici)


@router.post("/2fa/kurtarma-kodlari-yenile", response_model=IkiAdimKurtarmaYaniti)
async def kurtarma_kodlarini_yenile(
    veri: IkiAdimIslem,
    request: Request,
    kullanici: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Eski kurtarma kodlarini gecersiz kilip 10 yenisini uretir (BIR KEZ gosterilir)."""
    await _islemi_dogrula(db, kullanici, veri, request)
    kodlar = await _yeni_kurtarma_kodlari(db, kullanici)
    await db.commit()
    return IkiAdimKurtarmaYaniti(kurtarma_kodlari=kodlar)


@router.post("/sifre-degistir", response_model=TokenYaniti)
async def sifre_degistir(
    veri: SifreDegistir,
    response: Response,
    kullanici: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """6 Ekim 2026: kullanicinin kendi sifresini degistirmesi. Mevcut sifre dogrulanir,
    token_surumu artirilir (diger cihazlardaki/calinmis tokenlar aninda duser) ve bu
    istegi yapan oturum kopmasin diye YENI bir token doner."""
    if not sifre_dogrula(veri.mevcut_sifre, kullanici.hashed_password):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Mevcut sifre hatali")
    kullanici.hashed_password = sifre_hashle(veri.yeni_sifre)
    kullanici.token_surumu += 1
    await db.commit()
    yeni_token = token_olustur(
        kullanici.id, kullanici.tenant_id, kullanici.rol, kullanici.token_surumu
    )
    cerezi_ayarla(response, yeni_token)
    return TokenYaniti(access_token=yeni_token)


@router.post("/cikis", status_code=status.HTTP_204_NO_CONTENT)
async def cikis_yap(response: Response):
    """Oturum cerezini siler (tarayicida cikis). Kimlik gerektirmez, tekrar cagrilabilir."""
    cerezi_sil(response)


@router.get("/giris-denemeleri", response_model=list[GirisDenemesiYaniti])
async def giris_denemelerini_listele(
    kullanici: User = Depends(rol_gerekli("sahip")),
    db: AsyncSession = Depends(get_db),
):
    """Oasis'teki 'Giris Denemeleri' ekrani - sadece sahip gorebilir (bkz.
    app/routers/kullanici.py docstring'i, ayni "kaynak ekran" gerekcesi)."""
    sonuc = await db.execute(
        select(GirisDenemesi)
        .where(GirisDenemesi.tenant_id == kullanici.tenant_id)
        .order_by(GirisDenemesi.tarih.desc())
        .limit(500)
    )
    return sonuc.scalars().all()


@router.get("/me", response_model=KullaniciBenYaniti)
async def ben_kimim(
    kullanici: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Gecerli token ile giris yapmis kullanicinin kendi bilgilerini doner - token'in
    gercekten calistigini test etmek icin en basit yol. 16 Eylul 2026'dan itibaren
    (konsolide frontend fazi) ayrica kullanicinin COZUMLENMIS yetkiler listesini de
    doner (yetki_gerekli()'nin app/deps.py'de yaptigi ayni cozumleme) - frontend
    sidebar/ekran gorunurlugunu buna gore ayarlayabilsin diye."""
    yetkiler: list[str] = []
    if kullanici.yetki_grubu_id is not None:
        grup = await db.get(YetkiGrubu, kullanici.yetki_grubu_id)
        if grup is not None and grup.aktif_mi:
            yetkiler = grup.yetkiler

    tenant = await db.get(Tenant, kullanici.tenant_id)

    kalan = None
    if kullanici.iki_adim_aktif:
        kalan = await db.scalar(
            select(func.count())
            .select_from(KurtarmaKodu)
            .where(KurtarmaKodu.user_id == kullanici.id, KurtarmaKodu.kullanildi_tarihi.is_(None))
        )

    return KullaniciBenYaniti(
        id=kullanici.id,
        tenant_id=kullanici.tenant_id,
        email=kullanici.email,
        ad_soyad=kullanici.ad_soyad,
        rol=kullanici.rol,
        aktif_mi=kullanici.aktif_mi,
        yetki_grubu_id=kullanici.yetki_grubu_id,
        sube_id=kullanici.sube_id,
        yetkiler=yetkiler,
        firma_adi=tenant.firma_adi if tenant else "—",
        iki_adim_aktif=kullanici.iki_adim_aktif,
        kurtarma_kodu_kalan=kalan,
        platform_yoneticisi=kullanici.platform_yoneticisi,
        moduller=(tenant.moduller or []) if tenant else [],
    )
