# Ada (çalışma adı)

KKTC (Kuzey Kıbrıs) için yapay zekâ destekli haber derleyici: **API + web sitesi + iOS/Android uygulaması**. Instagram, WhatsApp ve Facebook'ta paylaşım için tasarlandı; her haber kendi indekslenebilir sayfasında açılır, her zaman kaynağına bağlıdır. Ürün adı geçicidir ve tek komutla değişir (aşağıda).

> Bu dosya sahibi içindir. Adım adım yönetim ve kurulum rehberi: **[docs/OWNER-GUIDE.tr.md](docs/OWNER-GUIDE.tr.md)**. Teknik kararlar: [docs/BRIEF.md](docs/BRIEF.md), [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Ne var?

| Parça | Konum | Ne yapar |
| --- | --- | --- |
| API | `apps/api` | Kaynakları toplar (RSS/Atom), aynı olayı tek hikâyede birleştirir, sıralar, arar, Rehber verilerini (hava, döviz, eczane...) sunar, sosyal medya kartlarını ve bildirimleri üretir, yönetim API'si |
| Web | `apps/web` | Next.js sitesi: Türkçe `/`, diğer diller `/en`, `/de`...; açık/koyu tema; arama motoru için tam SEO; `/admin` yönetim paneli |
| Mobil | `apps/mobile` | Tek Expo kodundan iOS + Android |
| Ortak | `packages/shared`, `packages/design-tokens` | Marka (`brand.ts`), çeviriler, API sözleşmesi, tasarım değerleri |
| Yayın | `deploy/`, `.github/workflows/` | Docker, Caddy (TLS), CI, EAS |

## Yerelde çalıştırma (5 komut)

Gerekli: Node 24, pnpm 10.27 (`corepack enable` ile gelir).

```sh
corepack enable
pnpm install
cp .env.example .env
pnpm --filter @ada/api pipeline:once      # gerçek haberleri çek + kümele + sırala (yaklaşık 80 sn). Hızlı deneme için: pnpm seed:demo
pnpm dev                                  # API http://localhost:4000, web http://localhost:3000
```

Mobil: `pnpm mobile` (Expo; telefonda Expo Go ile aynı ağdan açın, `EXPO_PUBLIC_API_URL` bilgisayarınızın yerel IP'si olmalı, bkz. `apps/mobile/README.md`).

Kontroller: `pnpm lint && pnpm typecheck && pnpm test && pnpm test:scripts`

## İsim değiştirme

```sh
pnpm rename-brand "Yeni Ad" --domain yenisite.com --bundle-id com.sirket.yeniad --dry-run   # önce ne değişecek bak
pnpm rename-brand "Yeni Ad" --domain yenisite.com --bundle-id com.sirket.yeniad
```
Marka dosyası, mobil ayarlar, mağaza metinleri, yasal taslaklar, bot adı ve logo/ikon PNG'leri güncellenir. Ayrıntı: OWNER-GUIDE bölüm 8.

## Özellikler (Bundle ile eşdeğer, ardından daha iyisi)

Haber akışı (Kıbrıs / Türkiye / Dünya), **Öne Çıkanlar**, **Popüler**, her kartta **Özet** düğmesi, çok kaynaklı **hikâye sayfası** (zaman çizelgesi, kanıtlı ana noktalar, "Bu haber neden önemli?"), tıklama tuzağı başlıklarına karşı tarafsız başlık (orijinali her zaman bir dokunuş uzakta), **Günün Özeti** (yazılı + sesli, hız ayarlı), **Sana özel** ve **Benim Ada'm** akışları, **İçerik Mağazası** (yayıncı ve konu paketleri), **Kısa** (kaydırmalı kısa kartlar), arama, **Okuyucu modu**, **çevrimdışı** okuma (web PWA + mobil indirmeler), son dakika bildirimi (mobil + web), döviz/hava göstergeleri, açık/koyu tema, yasal sayfalar, **oyunlar** (Kelime, Eşle, Haber Bilmecesi), uygulama yükleme çağrısı. KKTC'ye özel olarak **Rehber** (nöbetçi eczane, namaz vakitleri, resmî tatiller, acil numaralar, kesinti/uçuş/feribot) vardır.

Madde madde karşılaştırma, durum (tamam/kısmi/eksik), kanıt ve açık eksikler: **[docs/PARITY.md](docs/PARITY.md)**.

## Kalite kontrol (son kapı 6, 2026-12-05)

`pnpm -r typecheck`, `pnpm test` (**1581 test**: shared 152, mobil 151, web 177, api 1101; ayrıca `pnpm test:scripts` 30), `pnpm lint` (0 hata, 14 uyarı), `pnpm check:colors`, `check:logical-props` (web + 276 yerel dosya), karşıtlık betiği (**220 çift, 0 hata**), `pnpm build`, `pnpm smoke` (**86/86**) ve `expo export` (web, iOS, Android) yeşildir. Yeni temiz `expo prebuild` sonrası iOS Simülatör Debug derlemesi (`Adadev`) ve Android `assembleDebug` başarılı. Lighthouse mobil ana sayfa (varsayılan simüle): soğuk ilk ölçüm **0,90**, sonraki dört ölçüm 0,99-1,00; CLS 0. Not: demo veride fotoğraf yok, gerçek fotoğraflı ölçüm için `docs/PERFORMANCE.md`. Dürüst durum ve açık işler: **[docs/STATUS.md](docs/STATUS.md)**.

**Tasarım dili:** cam (glass) yüzeyler, yaylı (spring) hareketler, kart-hikâye geçişi, daire biçimli tema geçişi. Hepsi erişilebilirlik ayarlarına uyar: "hareketi azalt" açıksa animasyon çalışmaz, "saydamlığı azalt" veya "yüksek karşıtlık" açıksa (ve tarayıcı bulanıklaştırmayı desteklemiyorsa) yüzeyler düz ve opak olur. Mobilde iOS'ta Liquid Glass, Android'de bulanıklık (sahne arka planı üzerinde) veya düz yüzey seçilir.

## Yayına alma

- Sunucu (Docker + Caddy): [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)
- App Store / Google Play (EAS): [docs/RELEASE.md](docs/RELEASE.md)
- Instagram / Facebook / WhatsApp bağlantısı: [docs/SOCIAL.md](docs/SOCIAL.md)

## Dürüst durum

API, web ve mobil ekranlar yazıldı, testleri geçiyor (API testleri çevrimdışı çalışır) ve ekranlar simülatör/emülatörde görüldü. Ancak: Docker imajı hiç derlenmedi (Docker kurulu değil); mağaza imzalı paket üretilmedi (yalnızca hata ayıklama imzalı Android APK/AAB ve iOS Simülatör `.app`); gerçek iPhone/iPad ve gerçek cihazda bildirim (web push dahil) hiç denenmedi; iOS Simülatöründe dokunma/kaydırma/haptik akışları denenmedi (girdi aracı yoktu); yapay zekâ metinleri gerçek Anthropic anahtarıyla hiç üretilmedi; Meta/WhatsApp hesapları bağlanmadı; mağaza incelemesi yapılmadı; yasal metinler taslaktır (şirket bilgileri boş, avukat kontrolü gerekir); de/ru/ar/fa/el/fr çevirileri makine çevirisidir. Sahibin sıradaki adımları: **docs/STATUS.md**. Tam liste: OWNER-GUIDE bölüm 12 ve [docs/RELEASE.md](docs/RELEASE.md) bölüm 8.
