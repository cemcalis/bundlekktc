# Sahibi için rehber (Türkçe)

Bu rehber kod bilmeyen ürün sahibi içindir. Teknik ayrıntı için ilgili belgelere bağlantı verilir. Ürünün şimdilik adı **Ada**dır; her yerde `brand.ts` üzerinden geçer ve tek komutla değişir.

İçindekiler: 1 Nedir · 2 Yerelde çalıştırma · 3 Kaynak eklemek · 4 Yapay zekâyı açmak · 5 Instagram/Facebook/WhatsApp · 6 Sunucuya kurulum · 7 Mobil uygulama · 8 İsim değiştirme · 9 Seçim modu · 10 Yasal alanlar · 11 Maliyet ve anahtarlar · 12 Yapılmayanlar ve doğrulanmayanlar · 13 Sorun giderme

## 1. Ürün nedir?

KKTC haber kaynaklarını (gazeteler, portallar, resmi kurumlar) otomatik toplar; aynı olayı anlatan haberleri **tek hikâyede** birleştirir (kim ilk duyurdu, başlıklar nasıl farklı). Habere tıklayan kişi **ürünün kendi sayfasında** (arama motorunda indekslenir) başlık, kısa özet, küçük görsel ve **orijinal habere bağlantı** görür; haberin tamamı kopyalanmaz. Ayrıca Rehber (hava, döviz, altın, namaz vakitleri, nöbetçi eczane, tatiller, acil numaralar, kesintiler), günlük kısa bülten, bildirimler, Instagram/WhatsApp/Facebook için hazır kartlar ve açık/koyu tema vardır. Hesap açma yoktur.

Üç ayrı parça aynı veriyi kullanır: API (`apps/api`), web sitesi (`apps/web`), iOS/Android uygulaması (`apps/mobile`).

## 2. Yerelde çalıştırma (5 komut)

```sh
corepack enable
pnpm install
cp .env.example .env
pnpm --filter @ada/api pipeline:once     # gerçek haberler (yaklaşık 80 sn); hızlı sahte veri için: pnpm seed:demo
pnpm dev                                  # web: http://localhost:3000   API: http://localhost:4000/docs
```

- Yönetim paneli: http://localhost:3000/admin . Giriş için `.env` içinde `ADA_ADMIN_TOKEN=` (en az 16 karakterlik bir parola) ve `ADA_SESSION_SECRET=` (en az 32 karakter) tanımlayın; panel girişi bu parolayı ister. Boş bırakırsanız yönetim kapalıdır.
- Mobil uygulama: `pnpm mobile`, telefonunuza Expo Go kurup aynı Wi-Fi'dan açın. `apps/mobile/.env` içinde `EXPO_PUBLIC_API_URL=http://<bilgisayar-IP>:4000` olmalıdır.
- Veritabanı tek dosyadır (`apps/api/data/ada.db`). Silerseniz sıfırdan başlar.

## 3. Kaynak eklemek

Haber kaynakları RSS/Atom akışlarıdır. Hazır katalog `apps/api/data/sources/*.json` içindedir (yerel gazeteler, portallar, resmi kurumlar, İngilizce yayınlar). **Sizin eklediğiniz** kaynaklar `user.json` dosyasına yazılır ve kataloğa göre önceliklidir.

**Komut satırı** (site adresini verin, akışı kendisi bulur ve dener):

```sh
pnpm --filter @ada/api sources:add https://ornekgazete.com https://baskaportal.com
pnpm --filter @ada/api sources:add https://ornekgazete.com --dry     # yalnızca dene, yazma
```

**Yönetim paneli**: `/admin` > Kaynaklar: sağlık durumu, son çekim, açma/kapama, lisans/politika. Yeni kaynak eklerken önce `--dry` ile deneyin.

Kurallar (özet): her kaynağın bir **yeniden kullanım politikası** vardır (`link-only`, `snippet+link`, `snippet+ai+link`, `snippet+ai+social`). Varsayılan en güvenlisi `snippet+link`dir: başlık + kısa özet + bağlantı. Bir yayıncı yazılı olarak "bağlantı dışında hiçbir şey" derse `link-only` yapın. robots.txt ve yayıncı itirazları kodda uygulanır (`docs/CONTENT-POLICY.md`). Yayıncıların başvuru ve kaldırma formları sitede hazırdır (`/yayinci-basvuru`, `/icerik-kaldirma-ve-telif`).

## 4. Yapay zekâ: ücretsiz, anahtarsız, yerel (Ollama)

**Sizden istenen bir şey yok.** Ürün, ücretli API ve anahtar olmadan çalışır: haber özetleri, başlık sadeleştirme, "neden önemli" ve çift haber tespiti bu Mac'teki **Ollama** sunucusunda çalışan açık modellerle üretilir (özet için `qwen3:8b`, benzerlik için `bge-m3`). Anthropic anahtarı yalnızca isteğe bağlı yükseltmedir (`ANTHROPIC_API_KEY` varsa yüksek öncelikli haberlerde Claude kullanılır).

**Nasıl çalışır?** Her haber kümesi için model kısa özet ve ana noktalar yazar. Sonra sayı, isim, yer ve tarih doğrulaması (kapılar G1-G9) metni kaynak makalelerle karşılaştırır; kanıt yoksa metin yayımlanmaz. Kapıdan geçemeyen veya izin verilmeyen haber (hassas konu, bağlantı-only kaynak, "AI kısıtlı" kaynak) güvenli **çıkarım (extractive)** özetle gösterilir. Kaynak bazında yapay zekâ varsayılan olarak, politikası alıntıya/YZ'ye izin veren kaynaklarda **açıktır** (bu sizin kararınızdır; `docs/DEVIATIONS.md` içinde kayıtlı; `/admin` > Ayarlar > "Yapay zekâ" kartından ve kaynak bazında kapatılabilir).

**Neyi çalışır tutmalısınız?**
1. Ollama açık olsun: `brew services start ollama` (Mac açılınca kendiliğinden başlar). Modeller yüklü: `ollama list` ile bakın; yoksa `ollama pull qwen3:8b` ve `ollama pull bge-m3`.
2. API sunucusu aynı makinede ya da Ollama'ya erişebilen bir makinede çalışsın (`ADA_LLM_BASE_URL`, varsayılan `http://127.0.0.1:11434`).
3. Kendiliğinden yapar: arka plandaki iş sırası haberleri öncelik sırasıyla (son dakika, çok kaynaklı, en yeni) işler. Elle toplu çalıştırmak için: `pnpm --filter @ada/api ai:worker --minutes 60`.

**Mac kapalıysa ne olur?** Site ve API çökmez. Yeni haberler **çıkarım özetiyle** yayımlanır, yapay zekâ metni yoktur; çift haber tespiti yalnızca algoritmik kurallarla çalışır (daha az tam, daha çok kopya görünebilir). Mac açılınca kuyruk kaldığı yerden devam eder; kaçan haberler öncelik sırasıyla sonradan işlenir. Hiçbir şey elle onarmanız gerekmez.

**Kapasite.** Ölçülen: haber başına yaklaşık 39 saniye, saatte 70-93 haber; günde yaklaşık 1.700 (web sunucusu bütçesiyle) ile 2.200 haber (ayrılmış çalışan makine). Haber akışı yoğun günlerde 1.500-2.000 olduğundan bir Mac en yoğun günde sınırdadır. Büyütmek için: her zaman açık bir Mac mini ya da kiralık bir GPU makinesi; kod aynı, yalnızca `ADA_LLM_BASE_URL` ve `ADA_LLM_MODEL` değişir (`docs/LOCAL-AI.md` bölüm 5).

**Dürüst kalite notu.** Bağımsız okumada (30 haber) doğruluk 4,1/5, akıcılık 3,5/5, tarafsızlık 4,7/5, yararlılık 2,9/5 çıktı. Claude'dan belirgin biçimde zayıf: üçte birinde küçük bir çarpıtma veya uydurma ayrıntı var, Türkçe zaman zaman kaba. Kapılar rakam/isim/tarih uydurmasını yakalar ama anlam kaymasını yakalayamaz. Daha iyisi için daha büyük bir model (GPU makinesi) ya da Claude anahtarı gerekir (`docs/LOCAL-AI.md` 6.2 ve 6.4). Son turda eklenen ek kapılar (iddia kontrolü, tutarlılık kapısı, yeni istem) için 20 yeni çıktı tek tek okundu (2026-12-08, yayımlanan 16 çıktıda doğruluk 3,4, akıcılık 2,9, tarafsızlık 4,8, yararlılık 2,5; 4 çıktı kapıda elendi ve çıkarım metnine döndü): iyileşme **kanıtlanamadı**, küçük örneklemde sonuç eskisinden iyi değil. Bilinen tehlikeli hata: İngilizce kaynaktaki "three per cent" ifadesi başlıkta "üçte bir" olarak çıktı ve hiçbir kapı yakalamadı (kapılar yalnızca rakamları karşılaştırır). Yani yapay zekâ metni yayımlanmadan önce kendi gözünüzle örnek okumadan "çok iyi" diye sunmayın (`docs/STATUS.md`).

**Çift haber.** Aynı haberi birden fazla kanaldan çekip tek hikâyede birleştirmek için: kurallar + `bge-m3` anlam benzerliği + (Ollama açıksa) kısa bir yargıç çağrısı. Yanlış birleştirme çok nadirdir; kaçan kopyalar vardır (aynı olayın bazı haberleri hâlâ ayrı hikâye olarak görünebilir). Hikâye düzeyinde ikinci bir birleştirme geçişi vardır (her 5 dakikada; birleştirmeler geri alınabilir ve kayıt altındadır) ve akışlarda yakın kopyalar kazanan hikâyenin arkasına gizlenir. Yönetim web ekranında henüz "olası kopyalar" sayfası yoktur; liste ve tek tıkla birleştirme yalnızca yönetici API'sinde vardır (`GET /v1/admin/duplicates`, `POST /v1/admin/duplicates/merge`, geri alma: `POST /v1/admin/stories/:ref/unmerge`). Ayrıntı: `docs/DEDUPE.md` bölüm 7 ve 8.

**Kaynakta kapatma:** `/admin` > Kaynaklar'dan tek kaynak için "AI'ya izin ver" anahtarı veya toplu "AI'yı aç/kapat" (önce önizleme).

Yapay zekâ metinleri her yerde "YZ" etiketiyle işaretlenir, yalnızca başlık+kısa özetten üretilir. "Haberlere Sor" kullanıcı onayı ister. Mağaza metnindeki yapay zekâ paragrafını (`apps/mobile/store/`) yalnızca bu özellik gerçekten açıksa bırakın.

## 5. Instagram, Facebook, WhatsApp bağlantısı

Ayrıntılı kontrol listesi: **[docs/SOCIAL.md](SOCIAL.md)** ("Connecting the accounts"). Kısaca:

- Sistem kart görselleri (feed, story, kapak, bülten) ve açıklama metinleri üretir. **`ADA_DRY_RUN_SOCIAL=true` iken hiçbir şey yayınlanmaz**, sadece kayıt tutulur. Hesaplar doğrulanıp elle denenene kadar böyle bırakın.
- Meta (Instagram + Facebook): bir Meta geliştirici uygulaması, Business hesabı, Instagram Professional hesabı bir Facebook Sayfasına bağlı olmalı. `.env`: `META_APP_ID`, `META_APP_SECRET`, `META_PAGE_ID`, `META_PAGE_ACCESS_TOKEN`, `META_IG_USER_ID`. Meta uygulama incelemesi (App Review) süre alır ve işletme doğrulaması isteyebilir.
- WhatsApp: WhatsApp Cloud API (iş numarası, onaylı şablon mesajlar, kullanıcı **onayı** ile abonelik). `.env`: `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_VERIFY_TOKEN`, `WHATSAPP_BUSINESS_ACCOUNT_ID`. Webhook adresi: `https://alanadiniz/webhooks/whatsapp`.
- **Elle iş akışı** (hesap anahtarı gerekmez): haber sayfasında Paylaş > kartları indir, açıklamayı kopyala, kendiniz yayınlayın. Instagram'da bağlantı yalnızca story bağlantı çıkartmasında çalışır; yorum/açıklamadaki bağlantı tıklanmaz (`docs/SOCIAL.md`).
- Kısa bağlantılar `https://alanadiniz/l/<kod>` biçimindedir ve hangi kanaldan kaç tıklama geldiğini ölçer (yönetim paneli > Sosyal).
- Seçim döneminde otomatik paylaşım kapanır (bölüm 9).

## 6. Sunucuya kurulum

Tam adımlar: **[docs/DEPLOYMENT.md](DEPLOYMENT.md)**. Özet:

1. Bir VPS kiralayın (Ubuntu 24.04, 2 vCPU / 4 GB), Docker kurun.
2. Alan adını alın; `@`, `www` ve `api` için A kaydını sunucu IP'sine yönlendirin.
3. Projeyi sunucuya alın: `deploy/.env.production.example` dosyasını `deploy/.env.production` olarak kopyalayıp doldurun (parolaları `openssl rand -hex 32` ile üretin).
4. Yasal alanları doldurun (bölüm 10), sonra:
   ```sh
   docker compose -f deploy/docker-compose.yml --env-file deploy/.env.production up -d --build
   ```
5. Sertifikayı Caddy kendisi alır (HTTPS otomatik, `www` ana alana yönlenir). Kontrol: `node deploy/smoke.mjs --api-url https://api.alanadiniz --web-url https://alanadiniz`.
6. Her gece yedek: `deploy/backup-db.sh` (cron) ve yedekleri **başka bir yere kopyalayın**.
7. Google Search Console ve Bing'e `https://alanadiniz/sitemaps/index.xml` adresini verin.

Not: Docker imajı henüz hiç derlenmedi (geliştirme makinesinde Docker yoktu). İlk derlemede küçük düzeltmeler gerekebilir.

## 7. Mobil uygulama (App Store / Google Play)

Tam adımlar ve hesap listesi: **[docs/RELEASE.md](RELEASE.md)**. Özet: Apple Developer hesabı (yıllık yaklaşık 99 USD, şirket adına ise D-U-N-S numarası gerekir), Google Play hesabı (tek sefer yaklaşık 25 USD; yeni kişisel hesaplarda üretime çıkmadan önce kapalı test şartı olabilir), Expo hesabı. Sonra:

```sh
cd apps/mobile
eas build --profile preview --platform android      # test APK
eas build --profile production --platform all
eas submit --profile production --platform ios --latest
eas submit --profile production --platform android --latest
```

Mağaza metinleri (TR/EN), gizlilik etiketi cevapları, ekran görüntüsü planı ve derin bağlantı dosyaları hazırdır. **Paket adı/bundle id bir kez yüklenince değişmez**: önce son adı ve alan adını belirleyin (bölüm 8).

## 8. İsim değiştirme

```sh
pnpm rename-brand "Yeni Ad" --domain yenisite.com --bundle-id com.sirket.yeniad [--slug yeni-ad] [--tagline-tr "..."] [--tagline-en "..."]
pnpm rename-brand "Yeni Ad" --domain yenisite.com --bundle-id com.sirket.yeniad --dry-run    # sadece göster
```

Güncellenenler: `packages/shared/src/brand.ts` (ad, alan adı, slug, bundle id, sosyal bağlantılar), mobil ayarlar (ad, şema, kimlikler), `eas.json` adresleri, bot kullanıcı aracısı (`AdaBot` gibi), web/mobil metinleri, mağaza metinleri, yasal taslaklardaki ad, `.env` örnekleri, logo/ikon/sosyal profil PNG'leri (yeniden üretilir). Aynı komutu ikinci kez çalıştırmak hiçbir şeyi değiştirmez. `--skip-assets` görselleri üretmez.

Sonra: `pnpm lint && pnpm typecheck && pnpm test`. Türkçe ek uyumunu elle kontrol edin: komut, "Ada’nın" gibi yerleri uyarı olarak listeler (örnek: yeni ad "Nabız" ise "Nabız’ın" doğru olur, "Nabız’nın" değil). Paket adları (`@ada/*`) ve ortam değişkeni önekleri (`ADA_*`) bilerek değiştirilmez; bunlar kullanıcıya görünmez. Alan adı `.example` uzantılıysa gerçek değildir: gerçek alan adını `--domain` ile verin.

## 9. Seçim modu

Seçim döneminde daha temkinli çalışır. Açmak için: yönetim paneli > Ayarlar > **Seçim modu**, ya da `.env` içinde `ADA_ELECTION_MODE=true`. Etkisi (kodda uygulanır): otomatik sosyal paylaşım durur, `siyaset` kategorisindeki haberler sosyal kuyruğa girmez, yapay zekâ metinleri yalnızca kaynaklardan özetlenir ve sitede/uygulamada bilgi şeridi görünür (metni panelden düzenlenebilir). Seçim yasalarına uyum konusunda yerel bir avukata danışın; yazılım hukuki güvence vermez.

## 10. Doldurmanız gereken yasal alanlar

`docs/legal/` altındaki metinler **taslaktır** ve şirket bilgisi olmadan yayınlanamaz (mağazalar gizlilik politikası adresi ister; siteyi işleten kişi/şirket belli olmalıdır). Alanlar `{{ALAN}}` biçimindedir ve sitede sarı işaretle görünür.

```sh
cp deploy/legal-values.example.json deploy/legal-values.json     # dosyayı doldurun (commit etmeyin)
node deploy/fill-legal.mjs deploy/legal-values.json
node deploy/fill-legal.mjs --check                              # açık kalan alanları listeler
```

Gerekenler: şirket/işleten adı, hukuki statü, adres, MERSİS ve ticaret sicil no (Türkiye şirketi ise), vergi dairesi/no, telefon, genel ve gizlilik e-postası, yayıncı/içerik kaldırma e-postası (`ADA_PUBLISHER_EMAIL` ile aynı olsun), KEP adresi, **KVKK sorumlusu/irtibat kişisi ve VERBİS durumu**, barındırma sağlayıcısı ve bölgesi, log saklama süresi, sorumluluk sınırı, yetkili mahkeme ve uygulanacak hukuk. KKTC'de işletilen bir şirket için hangi veri koruma mevzuatının geçerli olduğunu (KVKK, KKTC kişisel veri düzenlemesi, AB vatandaşları için GDPR) avukatınıza sorun. Metinleri doldurduktan sonra **web imajını yeniden derleyin** (metinler derleme sırasında sayfalara gömülür). Önemli: doldurmak metni "onaylanmış" yapmaz; yayımlamadan önce bir avukata gösterin ve `docs/legal` dosyalarındaki "DRAFT" notlarını kaldırın.

Çerezler: site gerekli olmayan çerez kullanmaz; tema/dil tercihi yerel depoda tutulur. Reklam/analiz aracı eklerseniz çerez politikasını ve gizlilik etiketlerini güncelleyin.

## 11. Maliyet ve gerekli anahtarlar

Fiyatlar yaklaşık ve zamanla değişir; satın almadan önce güncel fiyatı kontrol edin.

| Kalem | Yaklaşık maliyet | Zorunlu mu? |
| --- | --- | --- |
| Sunucu (VPS 2 vCPU / 4 GB) | 5 - 15 USD/ay | evet |
| Alan adı | 10 - 20 USD/yıl | evet |
| Apple Developer | 99 USD/yıl | iOS için |
| Google Play | 25 USD tek sefer | Android için |
| Anthropic API (yapay zekâ) | sınır sizde: `ADA_AI_DAILY_BUDGET_USD`, varsayılan 2 USD/gün (en kötü ayda yaklaşık 60 USD); gerçek tüketim kaynak sayısına bağlıdır | hayır (kapalıyken 0) |
| Meta (Instagram/Facebook) API | ücretsiz | hayır |
| WhatsApp Cloud API | konuşma/şablon başına ücret (Meta fiyat listesi) | hayır |
| Expo / EAS | ücretsiz katman başlangıç için yeterli, ücretli planlar daha hızlı kuyruk | mobil için |
| Firebase (Android bildirimi) | ücretsiz | Android bildirimi için |
| Harici izleme (UptimeRobot vb.) | ücretsiz katman | önerilir |
| Avukat (yasal metin kontrolü) | değişken | **evet** |

Anahtar ve gizli değerlerin tam listesi `deploy/.env.production.example` içindedir: `ADA_ADMIN_TOKEN`, `ADA_SESSION_SECRET`, `ADA_IMAGE_SECRET`, `ADA_ANALYTICS_SECRET` (hepsi zorunlu, rastgele üretin), `ANTHROPIC_API_KEY`, `META_*`, `WHATSAPP_*`, `VAPID_*`, `EXPO_ACCESS_TOKEN`, `ADA_INDEXNOW_KEY`. Hiçbirini koda veya git'e yazmayın.

Haber kaynağı hakları: ürün haberleri kopyalamaz, bağlantı verir; yine de yayıncılarla ilişkiniz için `docs/CONTENT-POLICY.md` ve yayıncı başvuru sayfasını okuyun. Nöbetçi eczane listesi için KKTC Eczacılar Birliği'nden yazılı izin istenmesi öneriliyor (`docs/REQUESTS.md`, services).

## 12. Yapılmayanlar ve doğrulanmayanlar (dürüst liste)

Bu liste `docs/progress/*.md`, `docs/DEVIATIONS.md` ve `docs/REQUESTS.md` dosyalarından derlendi.

**Hiç denenmedi / yapılmadı**
- Docker imajları derlenmedi (Docker yoktu); compose/Caddy/Dockerfile yalnızca statik olarak denetlendi. Derlenmiş API ve web, Docker dışında duman testinden geçirildi.
- Mağazaya yüklenebilir (imzalı) paket üretilmedi: Apple/Google geliştirici hesapları yok. Elde yalnızca hata ayıklama anahtarıyla imzalı Android APK/AAB (`dist-release/android`, emülatörde açıldı) ve iOS Simülatör için Release `.app` var (Xcode 27.2 + CocoaPods ile derlendi). Gerçek cihaz `.ipa` dosyası ve TestFlight yok.
- Bildirimler gerçek cihazlara gönderilmedi (yalnızca sahte sağlayıcıyla test); web push (VAPID, bağımlılıksız gönderici) yazıldı ve testlerle doğrulandı ama gerçek bir tarayıcı/cihaza gönderim denenmedi; varsayılan prova modudur.
- Meta ve WhatsApp hesapları bağlanmadı; paylaşımlar yalnızca prova (dry-run) modunda denendi.
- Mobil: sesli bülten çalma, paylaşım sayfası, tarayıcıya çıkış, VoiceOver/TalkBack elle denenmedi; "Kısa" ve çevrimdışı indirmeler yazıldı, Expo-web üzerinde görüldü ama gerçek cihazda elle denenmedi. iOS simülatörü (yerel Debug/Release derleme; iPad ve sağdan sola dahil) ve Android emülatörü çalıştırıldı ve ekran görüntüleriyle denetlendi; simülatörde dokunma/kaydırma/haptik denenmedi (girdi aracı yoktu), gerçek iPhone/Android telefon hiç denenmedi. Veriler sahte (demo) veriydi.
- Mağaza ekran görüntüleri ve ayrı destek sayfası yok; mağaza kimlikleri (`ascAppId`, `appleTeamId`, bundle id) yer tutucudur.
- Çökme raporlama aracı eklenmedi.

**Bilinen sorunlar (takipte)**
- Web: `/` üretim modunda 200 döner (yönlendirme döngüsü düzelmiş; `pnpm smoke` doğrular), `/tr` yalnızca `/` adresine 307 yönlendirir.
- API: Docker dışında `node dist/server.js` kaynak klasörünü yanlış yerde arıyor ve hiç kaynak yüklemiyor; Docker imajında geçici çözüm var (`docs/REQUESTS.md`, "release -> ingest/api owner").
- `hreflang` yalnızca tamamlanmış diller (tr, en) için sayfa başlığında yayınlanır; HTTP Link başlığı kapatıldı.
- **Yabancı haberin Türkçe çevirisi**: API rotası (`GET /v1/articles/:ref/translation`) ve web/mobil ekranı ("YZ ile çevrildi" + "Orijinalini gör") hazır; ancak yalnızca Anthropic anahtarı açıkken görünür. Anahtar olmadan çalışmadığı için gerçek çıktıyla doğrulanmadı. Bkz. docs/PARITY.md satır 14.
- Çok dilli arayüz: de, ru, ar, fa, el, fr için yalnızca ortak metinler (menü, düğmeler, durumlar, yapay zekâ etiketleri, Rehber başlıkları, ayarlar) çevrildi ve bu çeviriler **makine çevirisidir**, anadili konuşan biri incelemedi (`packages/shared/src/i18n/TRANSLATION_STATUS.md`). Ekran içi metinler Türkçe/İngilizce kalır; bu diller anahtar/hreflang açısından "tamamlanmış" sayılmaz. Arapça/Farsça düzen (sağdan sola) mantıksal CSS ile kuruldu ancak kapsamlı elle görsel denetim yapılmadı; Kiril/Yunan/Arap alfabesi için marka yazı tipi yok, sistem yazı tipi kullanılır.
- Küme/sıralama: gerçek canlı veri üzerinde uzun süreli kalite ayarı yapılmadı.
- Namaz vakitleri: KKTC Din İşleri'nin sitesine ulaşılamadı; Diyanet KKTC tablolarıyla karşılaştırıldı. Nöbetçi eczane listesi için resmî yeniden yayın izni belirsiz. Hava durumu için kullanıcı aracısındaki iletişim adresini gerçeğiyle değiştirin (MET Norway şartı).
- Analitik: aynı kişi KKTC gününün 00:00-03:00 aralığında iki kez sayılabilir (tuzlama günü UTC).
- Yasal metinler taslak; KVKK/VERBİS, KKTC mevzuatı ve mağaza yaş derecelendirmesi sorumluluğu sizde ve avukatınızda.

## 13. Yeni özellikler: ne işe yarar, nasıl açılır

Bunlar Bundle'daki işlevlerin karşılığıdır; ayrıntılı tablo [docs/PARITY.md](PARITY.md).

| Özellik | Web adresi | Mobil | Not |
| --- | --- | --- | --- |
| **Kısa** (kaydırmalı kısa haber kartları) | `/kisa` | Akış üstündeki şimşek simgesi | Klavye (ok tuşları), dokunmatik kaydırma, "hareketi azalt" ayarına uyar. Mobilde alt sekme olarak açmak için API ayarında `tabs.kisa.enabled` bayrağını açın. |
| **Günün Özeti** (dinle) | `/ozet` | Akış üstündeki "Dinle" çubuğu | Sabah ve akşam bülteni; cihazın kendi sesiyle okur (ücretsiz), hız ayarı, WhatsApp'ta paylaşma. |
| **İçerik Mağazası** | `/icerik-magazasi` | Akış üstündeki mağaza simgesi | Yayıncı ve konu paketlerini tek dokunuşla takip ettirir. Paket içeriği `apps/api/data` kataloğundan gelir; boş kalan paketler için ilgili kategoriye kaynak ekleyin. |
| **Benim Ada'm / Sana özel** | Ana sayfada sekmeler, `/benim-adam` | "Benim Ada'm" ve "Sana özel" sekmeleri | Hesap yoktur; takipler anonim cihaz profilinde tutulur. |
| **Okuyucu modu** | Haber sayfasındaki "Okuyucu" düğmesi | Haberde "Okuyucu" | Yazı boyutu/tipi ayarlanır. |
| **Çevrimdışı** | Tarayıcıda "Uygulamayı yükle" (Ayarlar) | Mağaza > İndirilenler | Web servis çalışanı (service worker) son okunanları saklar. |
| **Bildirimler** | Ayarlar > Bildirimler | Onboarding + Ayarlar | Web için VAPID anahtarları gerekir: `npx web-push generate-vapid-keys`, sonra `.env` içinde `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `NEXT_PUBLIC_VAPID_PUBLIC_KEY`. Gerçek gönderim için `ADA_PUSH_ENABLED=true` (varsayılan prova). Mobil için `EXPO_ACCESS_TOKEN` isteğe bağlıdır. |
| **Oyunlar** | `/oyunlar` | Keşfet sekmesindeki kart | Kelime, Eşle, Haber Bilmecesi. Haber Bilmecesi için en az 6 uygun (hassas olmayan, seçimle ilgisiz) hikâye gerekir; uygun haber azsa o gün bilmece üretilemez. Cevaplar sunucuda doğrulanır. |
| **Tıklama tuzağı raporu** | Haber sayfası "Başlık yanıltıcı mı?" | Haberde bayrak simgesi | 3 rapordan sonra tarafsız başlık otomatik olarak orijinale döner. |
| **Haberlere Sor** | `/haberlere-sor` | Keşfet | `features.askNews` bayrağı ve Anthropic anahtarı olmadan kapalıdır; kullanıcıdan ilk kullanımda onay ister. |

**Üst menü**: masaüstünde ilk satırda Kısa, Özet, Mağaza, Oyunlar; telefonda kategori satırının sonunda. Alt bilgide İçerik Mağazası, Oyunlar, Benim Ada'm bağlantıları da vardır.

**"Bu haber neden önemli?" ve "Başlığı sadeleştir"** yalnızca Bölüm 4'teki yapay zekâ açıldığında metin üretir; kapalıyken bu bloklar görünmez, bu bir hata değildir.

**Görünüm ve erişilebilirlik (cam yüzeyler, hareket)**: Web ve mobilde başlık, sekme çubuğu, rozetler ve paneller cam efektlidir. Kullanıcının cihaz ayarları öncelikli sayılır: "Hareketi azalt" açıksa yaylı animasyonlar, tema geçişi ve kart-hikâye geçişi kapanır; "Saydamlığı azalt" veya "Yüksek karşıtlık" açıksa ya da tarayıcı bulanıklaştırmayı bilmiyorsa yüzeyler düz, opak ve çerçeveli olur. Yazı karşıtlığı her iki durumda AA düzeyinde sınanır (`node packages/design-tokens/scripts/contrast.mjs`, 220 çift). Telefonda denemek için cihazın Ayarlar > Erişilebilirlik bölümünden bu seçenekleri açıp kapatın.

**Kontrol komutları** (hepsi yeşil olmalı): `pnpm -r typecheck`, `pnpm test`, `pnpm lint`, `pnpm check:colors`, `pnpm smoke`. Smoke testi demo veri kullanır; son 48 saatte haber yoksa `news.xml` haber site haritası boş ama geçerli (HTTP 200) döner.

**Son kapı (2026-12-01)**: tüm kontroller yeşil (1356 test, 86/86 duman testi, 0 karşıtlık hatası). Lighthouse mobil ana sayfa: uygulanan kısıtlamayla 0,96-0,98, varsayılan simüle modda 0,81-0,86 (0,90 hedefi tutmuyor; nedeni ve çözüm adayları docs/PERFORMANCE.md'de). Sıradaki adımlar için **[docs/STATUS.md](STATUS.md)** dosyasındaki "Sahibin yapacakları" listesini izleyin.

## 13b. Push Studio, widget'lar, Kolay mod, Günün Özeti ve logo seti

**Push Studio (bildirimleri yönetme)**: Yönetim paneli (`/admin`) > Push. Dört iş yapılır: (1) *Panel*: son gönderimler, açılma oranı, "Canlıya geçiş" kartı (eksik anahtarları gösterir). (2) *Yaz*: haber seçin, başlığı ve metni düzenleyin, telefon önizlemesinde iPhone/Android, açık/koyu görünümü görün; "Yalnızca test cihazları" ile önce kendi telefonunuza gönderin (Ben > Bildirimler > Test cihaz kodu, 6 haneli kod). (3) *Kurallar*: otomatik son dakika eşikleri (kaç kaynak, süre, anahtar kelime, bölge), saatlik/günlük üst sınır, cihaz başına en kısa aralık, sessiz saatler (Kıbrıs saati), sakin metin, seçim modu ve onay adımı. Her değişiklik kayda geçer. (4) *Acil durdurma*: tüm bildirimleri anında durdurur. Varsayılan **deneme (dry-run)** modudur: gerçek telefona hiçbir şey gitmez. Canlıya almak için `ADA_PUSH_ENABLED=true` ve gerekli anahtarlar (Bölüm 11). **Dürüst not:** gerçek cihazda teslimat hiç denenmedi; ilk gün test cihazlarıyla deneyin. Ayrıntı: `docs/PUSH.md`.

**Widget'lar (ana ekran)**: Android'de 9 widget (öne çıkanlar, tek haber, Haber Merkezi ve yeni 6 widget: Gündem, En çok okunan, Son güncellemeler, Manşetler, Haber kartı, Piyasa; hepsinde "Günün Özeti" düğmesi), iOS'ta küçük/orta/büyük, kilit ekranı, piyasa ve özet widget'ları. Veri `GET /v1/widget/top` adresinden gelir; uygulama kapalıyken de yenilenir. Kullanıcı ana ekranı uzun basıp "Widget ekle" ile ekler. **Dürüst not:** iOS widget'ları gerçek ana ekranda denenmedi; Android'de emülatörde yerleştirildi. Ayrıntı: `docs/WIDGETS.md`.

**Kolay mod (büyük yazı, sade ekran)**: Ayarlar'da tek anahtar. Yazı ve düğmeler büyür, ikincil bölümler gizlenir, "Dinle" büyük düğme olur. Yaşlı kullanıcılar için; ilk açılışta da önerilir. Ayrıntı: `docs/ACCESSIBILITY.md`.

**Günün Özeti**: sabah (15:00'e kadar) ve akşam bülteni; her haber için iki cümlelik özet, kaynak etiketi, hız ayarı (0,75-2x), ilçe süzgeci. Ses cihazın kendi sesidir, sunucu maliyeti yoktur. Web: `/gunun-ozeti`; mobil: Akış üstündeki "Dinle". Yapay zekâ anahtarı yoksa özetler kaynağın kısa açıklamasından alınır ("Kaynağın kısa açıklaması" etiketiyle). Ayrıntı: `docs/BRIEFING.md`.

**Logo seti**: `docs/design/logo/contact-sheet.png` tüm boyutları ve arka planları gösterir. Ad değişince `pnpm rename-brand` logo ve ikonları yeniden üretir (`node scripts/build-brand-assets.mjs`). Mağazaya yüklemeden önce özet sayfaya bakıp harf aralıklarını kontrol edin; mağaza ikonunu (1024 px) yeniden yükleyin. Kurallar: `docs/BRAND.md`.

**Çalışmayan veya sahte rakam yok**: Oyunlar'da "şu kadar kişi oynuyor" gibi sayılar bilerek gösterilmez; yalnızca gerçek veri gösterilir, yoksa alan gizlenir.

## 14. Sorun giderme

| Belirti | Bakılacak yer |
| --- | --- |
| Sitede haber yok | `docker compose logs api`; `ADA_INGEST_ENABLED=true` mı; yönetim paneli > Kaynaklar sağlık durumu; ilk açılışta `ADA_INGEST_ON_BOOT=true` |
| Giriş yapılamıyor (/admin) | `ADA_ADMIN_TOKEN` ve `ADA_SESSION_SECRET` tanımlı mı (en az 16 / 32 karakter) |
| Sertifikasyon hatası | DNS kayıtları sunucuyu gösteriyor mu; 80/443 açık mı; `docker compose logs caddy` |
| Görseller yüklenmiyor | `ADA_IMAGE_SECRET` tanımlı mı; sunucunun internet erişimi; önbellek diski |
| Paylaşım yayınlanmıyor | `ADA_DRY_RUN_SOCIAL` hâlâ `true` olabilir (beklenen); `docs/SOCIAL.md` sorun giderme |
| Derin bağlantı uygulamayı açmıyor | `https://alanadiniz/.well-known/apple-app-site-association` ve `assetlinks.json` 200 dönüyor mu; Team ID ve imza parmak izi (RELEASE.md 3.4) |
| Yasal sayfada sarı `{{...}}` | `node deploy/fill-legal.mjs --check`, sonra web imajını yeniden derleyin |
