# Anlık bildirimler / Push notifications

Türkçe önce, English below. Kod: `apps/api/src/modules/push`, yönetim ekranı: `/admin/push` (Anlık bildirimler).

---

## TR: Ürün sahibi için kılavuz

### 1. Nasıl çalışır (kısaca)

1. Haber kaynakları hızlı taranır: en güvenilir kaynaklar 90 sn - 5 dk arasında (kaynağın ne kadar sık haber verdiğine göre) taranır, yeni haber geldikten ~2 sn sonra bildirim motoru uyanır (ayrıca her 20 sn).
2. Motor, aynı olayı kaç kaynağın verdiğine, kaynakların ağırlığına, anahtar kelimelere (ör. deprem, yangın, kaza), yayılma hızına ve KKTC ilgisine bakar. Eşik aşılırsa "son dakika" adayı oluşur.
3. İsterseniz aday önce size gelir (onay adımı): süre dolunca kendiliğinden gider, siz reddederseniz gitmez.
4. Bildirim, her cihazın kendi ayarlarına göre filtrelenir (konu, ilçe, sessiz saatler, günlük sınır, aynı haber tekrar yok). Telefona gitmeyen her bildirim yine de uygulamadaki **Bildirimler** kutusuna düşer: kimse bir haberi kaçırmaz.

### 2. Önem dereceleri

| Derece | Ne zaman | Davranış |
|---|---|---|
| Son dakika | Birçok kaynak aynı anda verdi / resmi kaynak / anahtar kelime | Hemen gider, günlük sınıra takılmaz, iOS'ta "zamana duyarlı" |
| Önemli haber | Gün içinde öne çıkan haberler | Günlük sınır ve aralık kuralı geçerli |
| Özet | Sabah / akşam özeti | Sessiz kanal |

### 3. Canlıya alma (üç adım)

Varsayılan **deneme modudur**: hiçbir şey telefona gitmez, yalnızca kaydedilir ve uygulama içi kutuya düşer. Panelde "Canlıya geçiş" kartı neyin eksik olduğunu gösterir.

1. **Expo (iOS + Android)**: <https://expo.dev> hesabında projeyi açın, *Access tokens* bölümünden bir anahtar üretip `.env` içine `EXPO_ACCESS_TOKEN=...` yazın. iOS için Apple Developer hesabında APNs anahtarı (Keys > Apple Push Notifications), Android için Firebase projesinde `google-services.json` ve FCM v1 hizmet hesabı gerekir; ikisini de `eas credentials` komutu ile Expo'ya yüklersiniz (bkz. `docs/RELEASE-IOS.md`, `docs/RELEASE-ANDROID.md`).
2. **Web push (VAPID)**: `npx web-push generate-vapid-keys` çıktısını `.env` içine `ADA_VAPID_PUBLIC_KEY`, `ADA_VAPID_PRIVATE_KEY` ve `ADA_VAPID_SUBJECT=mailto:siz@alanadi.com` olarak yazın.
3. **Canlı anahtar**: `ADA_PUSH_ENABLED=true` yapıp API'yi yeniden başlatın.

Hızlı tarama ayarları (isteğe bağlı): `ADA_FAST_TIER` (0/1), `ADA_FAST_TIER_FLOOR_SEC` (90), `ADA_FAST_TIER_MAX_SEC` (300), `ADA_FAST_TIER_MIN_WEIGHT` (0.8), `ADA_FAST_TIER_MAX_FEEDS` (30).

### 4. Test etme

1. Yönetim > Anlık bildirimler > **Yeni bildirim** > "Test cihazları" kartı: bir ad yazıp **Kod üret** deyin (6 haneli, süreli).
2. Telefonda uygulama: Ben > Bildirimler > **Test cihazı kodu** alanına kodu yazın. Telefon test listesine girer.
3. Yeni bildirimde "Yalnızca test cihazları"nı açın, gönderin. Sağdaki telefon önizlemesi iPhone/Android ve açık/koyu temayı gösterir.
4. Deneme modunda bile bildirim uygulamadaki **Bildirimler** kutusunda görünür; canlı modda telefonunuza düşer ve **Geçmiş** sekmesinde teslim/açılma sayıları artar.

### 5. Yeni bildirim (elle gönderme)

Başlık (en çok 80), metin (en çok 240), isteğe bağlı görsel, İngilizce sürüm. Tıklayınca: bir haber (bizim haber sayfamız; hukuki kapı uygulanır), özel bağlantı veya hiçbiri. Kimlere: herkes, platform, dil, ilçe, bölge, konu, bir kaynağı/konuyu takip edenler veya yalnızca test cihazları; altta kaç kişiye gideceği tahmin edilir. Hemen gönder ya da ileri bir saat seç. Her gönderim denetim kaydına (kim, ne, ne zaman) yazılır.

### 6. Kurallar sekmesi (otomatik bildirimler)

- **Otomatik bildirim**: ana şalter. Kapalıyken yalnızca elle gönderim yapılır.
- **Son dakika eşikleri**: en az kaç kaynak (`minSources`), kaç dakika içinde (`windowMin`), kaynak ağırlık toplamı, resmi/ajans kaynak varsa daha az kaynak yeter, hız kuralı (10 dk'da 4 kaynak), anahtar kelimeler, hangi bölgeler (KKTC, Türkiye, dünya), haber en fazla kaç saat eski olabilir.
- **Önemli haber**: en az kaynak, "ısı" puanı, günlük en çok kaç tane.
- **Kategoriler / kaynaklar / konular**: kapat, yasakla ya da "yalnızca bunlar".
- **Sınırlar**: saatte / günde en çok, aynı cihaza iki bildirim arası en az dakika.
- **Sessiz saatler (sunucu)**: Avrupa/Lefkoşa saati ile; son dakika isteğe bağlı olarak delebilir. Kullanıcının kendi sessiz saatleri her zaman geçerlidir.
- **Sakin metin**: BÜYÜK HARF, ünlem yığını ve emoji temizlenir; olgular asla değişmez.
- **Seçim modu**: normal / yalnızca resmi kaynak / otomatik bildirimleri durdur.
- **Onay adımı**: son dakika bildirimleri önce size sorulur; `N` saniye içinde reddetmezseniz gider.
- **Tüm bildirimleri durdur** (sağ üst): otomatik, planlı ve elle her gönderimi anında durdurur; neden yazmanız istenir.

### 7. Sorun giderme

- Panel "Kurulu değil" diyor: ilgili `.env` satırı eksik ya da API yeniden başlatılmadı.
- Telefonda gelmiyor ama kutuda var: bildirim izni kapalı (Ben > Bildirimler > Telefon ayarlarını aç), sessiz saat, günlük sınır ya da Expo Go kullanıyorsunuz (Expo Go uzaktan bildirim almaz; geliştirme/yayın derlemesi gerekir).
- "Geçersiz anahtar silindi": uygulaması silinen cihazların anahtarları otomatik temizlenir.

---

## EN: Owner guide

### 1. How it works

1. Sources are polled on a fast tier (90 s to 5 min, adaptive to source activity); the push engine wakes ~2 s after new articles land (plus every 20 s).
2. The engine looks at how many sources report the same story, their weights, keywords, velocity and KKTC relevance. Above the thresholds it creates a breaking candidate.
3. Optionally the candidate waits for your approval: it auto-sends when the countdown ends unless you reject it.
4. Each device filters by its own settings (topics, districts, quiet hours, daily cap, no duplicates). Anything not pushed still lands in the in-app **Bildirimler** inbox, so nothing is lost.

### 2. Going live

Default is **dry-run** (nothing reaches phones). Push Studio's "Canlıya geçiş" card shows what is missing.

1. **Expo**: create an access token at expo.dev and set `EXPO_ACCESS_TOKEN`. Upload the APNs key (iOS) and the FCM v1 service account (Android) with `eas credentials`.
2. **Web push**: `npx web-push generate-vapid-keys`, then set `ADA_VAPID_PUBLIC_KEY`, `ADA_VAPID_PRIVATE_KEY`, `ADA_VAPID_SUBJECT=mailto:you@domain`.
3. **Live switch**: `ADA_PUSH_ENABLED=true`, restart the API.

Fast-tier knobs: `ADA_FAST_TIER`, `ADA_FAST_TIER_FLOOR_SEC` (90), `ADA_FAST_TIER_MAX_SEC` (300), `ADA_FAST_TIER_MIN_WEIGHT` (0.8), `ADA_FAST_TIER_MAX_FEEDS` (30).

### 3. Testing

Push Studio > Compose > Test devices: generate a 6-character code, enter it in the app (Ben > Bildirimler > Test device code), then compose with "Test devices only". The phone preview shows iPhone/Android in light/dark. Opens are counted by an unguessable token in the payload (`POST /v1/push/opened`), which feeds the open rate.

### 4. Rules

Rules live in the settings table (`push.rules`) and are edited in Push Studio > Rules: auto switch, breaking thresholds (min sources, window, weight sum, authority, velocity, keywords, regions, max age), important tier, per-category / source / topic allow and deny, hourly and daily caps and per-device minimum gap, server quiet hours (Europe/Nicosia), calm text rewrite, election mode (normal / official-only / pause-auto) and the approval step. Every change is audited. The kill switch pauses everything instantly.

### 5. Technical notes

- Device endpoints: `GET/PUT /v1/push/settings`, `GET /v1/push/inbox`, `POST /v1/push/inbox/read`, `DELETE /v1/push/inbox`, `POST /v1/push/opened`, `POST /v1/push/pair`. Admin: `/v1/admin/push/*` (bearer; the web console uses the signed cookie + CSRF proxy).
- Payload: `channelId` = tier (Android channels breaking / important / digest), `categoryId: "story"` (actions Kaydet / Paylaş), `threadId` and `collapseId` per story, `badge` = unread inbox count, `interruptionLevel: time-sensitive` for breaking.
- Receipts: Expo tickets are checked later; `DeviceNotRegistered` tokens are pruned. Failed chunks retry with backoff. Web push 404/410 subscriptions are pruned.
