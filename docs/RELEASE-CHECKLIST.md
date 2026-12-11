# Yayın kontrol listesi (Türkçe, 2026-12-08)

Bu sayfa iki şeyi söyler: **ne bitti** ve **yalnızca sizin yapabileceğiniz her şey** (kesin adımlar, süre, maliyet). Her madde `[doğrulandı]` (bu makinede çalıştırıldı, kanıt yazılı) ya da `[doğrulanmadı]` (kodu ve testi var, gerçek hesapla/cihazla hiç denenmedi) diye işaretlidir. Fiyatlar yaklaşık ve değişebilir; satın almadan önce güncel fiyata bakın. Süreler "sizin harcayacağınız çalışma süresi" değil, bekleme dahil takvim süresidir.

"Ada" çalışma adıdır. Yapay zekâ, ücretli anahtar olmadan yerelde (Ollama) çalışır.

---

## A. Bitenler (sizden bir şey gerekmez)

| Alan | Durum | Kanıt |
|---|---|---|
| Tür/test/lint kapıları | `pnpm -r typecheck`, `pnpm test` (shared 154, mobil 152, web 179, api 1.384), `pnpm lint` (0 hata), `check:colors`, `pnpm smoke` 86/86, `pnpm release:check` yeşil [doğrulandı, 2026-12-08] | `.tmp/release-gate/` |
| Çift haber (gerçek veri, 9.575 haber) | Hikâye sayısı 6.444 -> 6.017; birleştirme kesinliği 0,990, 124 yüzeyde (ana sayfa, akışlar, konu, bölge, arama, RSS/JSON feed, site haritası, widget, ilgili haberler, bülten) tekrar eden hikâye kimliği/yol/başlık **0** [doğrulandı] | `docs/progress/release-gate.md`, `docs/DEDUPE.md` 8 |
| Aynı olayın hâlâ ayrı görünmesi | Yaklaşık 1.400 görünen hikâyede benim okumama göre **yaklaşık 9 gerçek çift** kaldı (yüzde 0,6); bağımsız dedektör 15 çift buldu, 12'si her gün tekrar eden biçimler (nöbetçi eczane, borsa açılışı), bunlar zaten ayrı haberlerdir [doğrulandı, el ile okuma] | aynı |
| SEO | Açılışta tarama sonrası dizine açılabilir hikâye 782/6.009; `seo-lint --sample 40` 0 hata, 2 uyarı (`/duzeltmeler` açıklaması kısa, JSON-LD yok) [doğrulandı] | `.tmp/release-gate/seo40.json` |
| Web hızı | Ana sayfa ve haber sayfası Lighthouse mobil 1.00 / erişilebilirlik 1.00 / SEO 1.00, LCP yaklaşık 1,8 s, CLS 0 (gerçek içerikli veritabanı kopyasında; fotoğraf dosyaları bu kopyada olmayabilir, gerçek fotoğrafla yeniden ölçün) [doğrulandı, web-polish] | `.tmp/web-polish/lh-*-final.json` |
| iOS simülatör | Gerçek dokunma/kaydırma ile 11 hata bulundu ve düzeltildi; widget'lar (küçük/orta/büyük) Ana Ekrana yerleştirildi, canlı veri gösterdi [doğrulandı] | `docs/progress/mobile-qa.md`, `.tmp/mobile-qa/shots/sheet-W.png` |
| Android emülatör | Açılış, ana sayfa, haber, Günün Özeti denendi [doğrulandı, kısmen] | aynı |
| Yerel yapay zekâ | Çalışıyor, ancak kalite sınırlı (aşağıda "Bilinen sorunlar") [doğrulandı] | `docs/LOCAL-AI.md` |

## B. Yalnızca sizin yapabileceğiniz işler (sırayla)

### 1. Marka adı ve alan adı
- **Neden sizde:** Adı ve parayı siz seçersiniz; paket kimliği (bundle id) ilk mağaza yüklemesinden sonra **değiştirilemez**.
- **Adımlar:** (1) Adı seçin; ticari marka/alan adı çakışmasını kontrol edin (TÜRKPATENT, KKTC marka sicili için avukat). (2) Alan adı alın (`.com` yaklaşık 10-20 USD/yıl). (3) `pnpm rename-brand "Ad" --domain alanadi.com --bundle-id com.sirket.ad --dry-run`, sonra `--dry-run` olmadan. (4) `pnpm lint && pnpm typecheck && pnpm test`. (5) `docs/design/logo/contact-sheet.png` dosyasına bakın.
- **Süre:** 1-3 gün (karar + alan adı). **Maliyet:** 10-20 USD/yıl (+ marka tescili için avukat ücreti).
- **Durum:** komut ve testi var [doğrulandı, kuru çalıştırma]; gerçek ad ile hiç çalıştırılmadı [doğrulanmadı].

### 2. Yasal inceleme (KVKK, basın hukuku, kullanım koşulları)
- **Neden sizde:** Yasal metinler taslaktır; sorumlu sizsiniz. Bu bir hukuk görüşü değildir.
- **Adımlar:** (1) `cp deploy/legal-values.example.json deploy/legal-values.json`, doldurun (şirket adı, adres, vergi no, veri sorumlusu, barındırma sağlayıcısı ve bölgesi). (2) `node deploy/fill-legal.mjs deploy/legal-values.json`, sonra `--check`. (3) Avukata gösterin: gizlilik politikası, kullanım koşulları, künye, düzeltme/hak talebi süreci, yapay zekâ bildirimi. KKTC ve Türkiye için ayrı sorun: basın/yayın sorumluluğu, kişisel veri (KVKK ve KKTC mevzuatı), derleme (aggregation) ve özet hakkı. (4) `ADA_CONTACT_EMAIL`, `ADA_ADS_EMAIL`, `ADA_PRIVACY_EMAIL`, `ADA_PUBLISHER_EMAIL` ortam değişkenlerini girin.
- **Süre:** 1-3 hafta. **Maliyet:** avukat ücreti (değişken, sizin pazarlığınız).
- **Durum:** araç ve şablon var; metinler **doğrulanmadı** (taslak), de/ru/ar/fa/el/fr çevirileri makine çevirisi.
- **Haber kaynağı hakları:** 28 kaynak için "yazılı izin önerilir", 15 kaynak bağlantı-yalnızca (kullanım koşulları bot/toplamayı yasaklıyor). Bildirim/izin mektuplarını `docs/REQUESTS.md` ve `docs/CONTENT-POLICY.md` ile gönderin; itiraz eden kaynağı `/admin > Kaynaklar` içinden kapatın. Politika: yalnızca özet/sentez, makale gövdesi kopyalanmaz, yapay zekâ kısıtlı ve bağlantı-yalnızca kaynaklar kapalı kalır [kodda uygulanıyor, doğrulandı].

### 3. Her zaman açık makine: yapay zekâ (Ollama) + API
- **Neden sizde:** Ücretsiz yapay zekâ bir makinede çalışmak zorunda. Mac kapanırsa site çökmez; yeni haberler çıkarım (özet olmayan) metniyle yayımlanır, kuyruk makine açılınca devam eder.
- **Seçenekler:** (a) **Her zaman açık Mac mini (M4, 16 GB)**: tek seferlik yaklaşık 600-700 USD, elektrik düşük; ölçülen hız yaklaşık 40-90 haber/saat, gün tepe 1.500-2.000 haber olduğundan sınırdadır. (b) **GPU'lu kiralık sunucu**: saatlik kiralama, kod aynı (`ADA_LLM_BASE_URL`, `ADA_LLM_MODEL`); fiyatı sağlayıcıya göre kontrol edin. (c) **Yalnızca CPU'lu VPS (5-15 USD/ay)**: 8 milyar parametreli model için pratikte çok yavaş; **doğrulanmadı**, önermiyorum.
- **Adımlar (a):** (1) Mac'e `brew install ollama && brew services start ollama`. (2) `ollama pull qwen3:8b && ollama pull bge-m3`. (3) API'yi aynı makinede ya da Tailscale/Cloudflare Tunnel (ücretsiz) ile ulaşılan bir makinede çalıştırın; `ADA_LLM_BASE_URL=http://127.0.0.1:11434`. (4) `ollama list` ile doğrulayın.
- **Süre:** yarım gün. **Maliyet:** 0 (mevcut Mac) ya da yaklaşık 600-700 USD; elektrik.
- **Durum:** Ollama bu Mac'te çalışıyor, qwen3:8b + bge-m3 ile 20 hikâyelik deneme koştu [doğrulandı]; uzun süre kesintisiz çalışma ve ağ tüneli **doğrulanmadı**.

### 4. Sunucu (web + API)
- **Adımlar:** (1) VPS: Ubuntu 24.04, 2 vCPU / 4 GB, Docker. (2) DNS A kayıtları: `@`, `www`, `api`. (3) `deploy/.env.production` dosyasını örnekten oluşturun (`openssl rand -hex 32` ile gizli değerler: `ADA_ADMIN_TOKEN`, `ADA_SESSION_SECRET`, `ADA_IMAGE_SECRET`, `ADA_ANALYTICS_SECRET`). (4) `docker compose -f deploy/docker-compose.yml --env-file deploy/.env.production up -d --build`. (5) `node deploy/smoke.mjs --api-url https://api.alanadi.com --web-url https://alanadi.com`. (6) `/sitemaps/index.xml` adresini Google Search Console ve Bing'e verin. (7) Her gece `deploy/backup-db.sh` (cron) ve yedeği **başka yere** kopyalayın. (8) Gerçek fotoğraflarla Lighthouse'u yeniden ölçün.
- **Süre:** 1 gün. **Maliyet:** 5-15 USD/ay + alan adı.
- **Durum:** Docker bu makinede kurulu değil; **imaj derlemesi ve Caddy TLS hiç denenmedi** [doğrulanmadı]. Docker'sız çalıştırma (PM2/systemd) `docs/DEPLOYMENT.md` bölüm 6.

### 5. Apple Developer + Google Play hesapları, mağaza yayını
- **Adımlar:** (1) Apple Developer Program (yaklaşık 99 USD/yıl; **şirket adına ise D-U-N-S numarası gerekir: günler-haftalar**). (2) Google Play Console (yaklaşık 25 USD, bir kez; kimlik doğrulama; **yeni kişisel hesaplarda üretimden önce 12+ test kullanıcılı 14 günlük kapalı test gerekebilir**, konsolda doğrulayın). (3) expo.dev hesabı (ücretsiz başlangıç). (4) `cd apps/mobile && eas build --profile production --platform all`, sonra `eas submit`. (5) `eas.json` içine `ascAppId`, `appleTeamId`, Android imza parmak izini girin (`docs/RELEASE.md`). (6) Mağaza listesi metinleri ve gizlilik etiketleri: `docs/RELEASE.md` bölüm 4-5 (Apple Privacy Label, Google Data Safety gerçek veri akışlarına göre doldurulmuş). (7) Evrensel bağlantılar için alan adında `apple-app-site-association` ve `assetlinks.json` (`deploy/well-known`).
- **Süre:** 1-4 hafta (hesap onayı ve inceleme). **Maliyet:** 99 USD/yıl + 25 USD.
- **Durum:** simülatör Debug/Release ve Android Debug derlemeleri başarılı [doğrulandı]; **imzalı .ipa/AAB yok, mağaza incelemesi yok** [doğrulanmadı]. `eas-cli` bu makinede kurulu değil (`pnpm dlx eas-cli@latest`).

### 6. Anlık bildirim anahtarları (APNs / FCM / Web push)
- **Adımlar:** (1) Expo hesabında *Access tokens* ile anahtar üretin, `EXPO_ACCESS_TOKEN`. (2) iOS: Apple Developer'da APNs anahtarı (Keys > Apple Push Notifications), EAS'a yükleyin. (3) Android: Firebase projesi, FCM v1 hizmet hesabı anahtarını EAS'a yükleyin, `google-services.json` ekleyin. (4) Web: `npx web-push generate-vapid-keys`, `ADA_VAPID_PUBLIC_KEY`, `ADA_VAPID_PRIVATE_KEY`, `ADA_VAPID_SUBJECT=mailto:...`, `NEXT_PUBLIC_VAPID_PUBLIC_KEY`. (5) Önce **yalnız test cihazlarıyla** Push Studio'dan deneyin, sonra `ADA_PUSH_ENABLED=true`.
- **Süre:** yarım gün (hesaplar hazırsa). **Maliyet:** 0 (Firebase/Expo ücretsiz katman).
- **Durum:** Push Studio, kurallar, günlük sınırlar, acil durdurma ve tekrar koruması sahte (fake) ile test edildi, varsayılan **deneme modu**; **gerçek bir telefona hiç bildirim gitmedi** [doğrulanmadı]. "Anında" bildirimin gerçek gecikmesi ölçülmedi.

### 7. Meta (Instagram/Facebook) ve WhatsApp Business
- **Adımlar:** `docs/SOCIAL.md` "Connecting the accounts": (1) Meta Business hesabı, Facebook Sayfası, Sayfaya bağlı Instagram **profesyonel** hesap. (2) developers.facebook.com'da uygulama, gerekli izinler ve uygulama incelemesi. (3) Uzun ömürlü belirteçler (`META_PAGE_ID`, `META_PAGE_ACCESS_TOKEN`, `META_IG_USER_ID`, `META_APP_ID`, `META_APP_SECRET`). (4) WhatsApp Cloud API: işletme hesabı, numara, şablon onayı, `WHATSAPP_*`, webhook `https://api.alanadi.com/webhooks/whatsapp`. (5) `/admin/social/posts` içinde deneme kayıtlarına bakın, sonra `ADA_DRY_RUN_SOCIAL=0`. İnsan onayı için `ADA_SOCIAL_AUTOAPPROVE` ayarsız kalsın.
- **Süre:** 1-3 hafta (Meta uygulama incelemesi). **Maliyet:** Instagram/Facebook API ücretsiz; WhatsApp konuşma/şablon başına ücret.
- **Durum:** yalnızca deneme modunda test edildi [doğrulanmadı]. Elle iş akışı (kartları indirip kendiniz paylaşma) hesap gerektirmez.

### 8. Gerçek cihaz turu
- **Adımlar:** (1) `eas build --profile preview` ile gerçek iPhone ve Android telefona kurun. (2) Günün Özeti oynatıcısı, haber kaydırma, konu sekmeleri, widget'lar (Ana Ekran **ve Kilit Ekranı**), Kolay mod, gerçek bir test bildirimi. (3) **VoiceOver ve TalkBack**'i ana akışlarda çalıştırın. (4) Kaydırma akıcılığı (60 fps) ve açılış süresini gerçek cihazda ölçün.
- **Süre:** 1 gün. **Maliyet:** 0.
- **Durum:** **hiç yapılmadı** [doğrulanmadı]: simülatör açılışı yaklaşık 2,5 s (ilk içerik), 3,4 s (tam); simülatörde dokunma testleri yapıldı ama haptik, gerçek bildirim ve ekran okuyucu yapılmadı.

### 9. Mağaza görselleri ve listeleri
- **Adımlar:** `docs/RELEASE.md` bölüm 6 "Screenshot plan": gerçek içerikle (demo veriyle değil) 6.7" ve 6.5" iPhone, 12.9" iPad (iPad destekleniyorsa), Android telefon/tablet ekran görüntüleri; mağaza metinleri `apps/mobile/store/`; yapay zekâ paragrafını yalnızca özellik gerçekten açıksa bırakın.
- **Süre:** 1-2 gün. **Maliyet:** 0.
- **Durum:** metin şablonları ve plan var; **mağaza görselleri üretilmedi** [doğrulanmadı].

### 10. İsteğe bağlı: ücretli anahtar
- Anthropic anahtarı (`ANTHROPIC_API_KEY`) gerekmez. Yalnızca yüksek öncelikli hikâyelerin kalitesini yükseltir; günlük tavan `ADA_AI_DAILY_BUDGET_USD` (varsayılan 2 USD). Anahtar eklemeden önce kaynak başına yapay zekâ iznini `/admin > Kaynaklar` içinde gözden geçirin.

## C. Bilinen sorunlar (dürüst liste, 2026-12-08)

1. **Yapay zekâ kalitesi:** Bu turun 20 yeni çıktısını ben okudum (qwen3:8b, yeni istem + iddia kapısı): yayımlanan 16 çıktıda doğruluk 3,4/5, akıcılık 2,9/5, tarafsızlık 4,8/5, yararlılık 2,5/5; 4/20 kapıda elendi. Önceki turdaki (30 çıktı) sonuçtan **iyi değil**, hatta biraz kötü (örneklem küçük, bu çalışma yük altında koştu, 75 s/haber). En kötü örnek: "three per cent" başlıkta "üçte bir" oldu ve hiçbir kapı yakalamadı (kapılar yalnızca rakam karşılaştırıyor). Çözüm adayı: sayı sözcüklerini (one/three, bir/üç) de karşılaştıran kapı, daha büyük model (GPU) ya da Claude anahtarı.
2. **Yapay zekâ ajanı ölçümleri eksik:** Önceki ajan Ollama kapalı olduğu için varlık/entailment yakalama oranı, gemma3:12b karşılaştırması ve "neden önemli" kapsamını ölçemedi; ben yalnızca 20 çıktıyı okudum.
3. **Aynı olayın ayrı görünmesi:** yaklaşık 9 çift (yüzde 0,6) kalıyor, özellikle spor maçı özetleri ve "kar tatili" gibi gelişen haberler. Özellikle aynı gün tekrar eden biçimler (nöbetçi eczane listeleri) bir ilçe akışında art arda görünebilir (doğru ama kalabalık).
4. **Yönetimde "olası kopyalar" ekranı yok;** liste ve tek tıkla birleştirme yalnızca yönetici API'sinde.
5. **Birleştirilmiş hikâyenin eski URL'si** önceki günün site haritasında 24 saate kadar kalabilir; sayfa kalıcı yönlendirme (308) verir.
6. **Eski `/digest` ekranı** Günün Özeti'nin yanında duruyor (iki sesli bülten); push `/ozet` eskiye gidiyor.
7. **Kilit Ekranı/Piyasa/Bülten widget'ları ve StandBy** simülatörde yerleştirilmedi; uygulamadan widget'a ayar aktarımı kanıtlanmadı.
8. **Sunucu performansı:** Bu turda ana iş parçacığını 7 saniye kilitleyen bir sorgu bulundu ve düzeltildi (sıralama hesabı, 7,0 s -> 65 ms). Benzer "ANALYZE'sız sorgu planı" hataları başka sorgularda olabilir; canlıya çıkınca ilk gün `rank`/`cluster` işlerinin süresini izleyin.
9. `/duzeltmeler` ve `/en/iletisim` SEO uyarısı (kısa açıklama, JSON-LD yok); Künye açıklaması şablon doldurulunca sabit bir cümleye çevrilmeli.
10. Gerçek push gecikmesi, ağ üzerinden Ollama, Docker imajı, gerçek Meta hesapları ve mağaza incelemesi denenmedi.

## D. Yayından önce son kontrol (komutlar)

```
pnpm -r typecheck && pnpm test && pnpm lint && pnpm check:colors && pnpm smoke && pnpm release:check
node scripts/seo-lint.mjs --base https://alanadi.com --api https://api.alanadi.com --sample 40
pnpm --filter @ada/api sources:check --all     # kaynak sağlığı
```
