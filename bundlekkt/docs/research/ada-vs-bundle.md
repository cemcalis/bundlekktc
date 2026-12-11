# Ada vs Bundle — karşılaştırma (2026-11-27)

Kapsam ve sınırlar: Bundle'ın sunucu kodu görülemez; yalnızca web istemcisinin ağ trafiği, HTML/CSS, mağaza kaydı ve ekran görüntüleri incelendi. Mobil uygulama cihazda çalıştırılmadı (mağaza görselleri). Animasyonlar yalnızca CSS kural sayısıyla ölçüldü. Ada tarafı kod ve testlerden.

## Backend / veri
| Konu | Bundle (gözlenen) | Ada |
|---|---|---|
| API | İnce BFF: `/api/main/get-feed, get-popular, get-widget, get-currency, get-banner` (locale + page parametresi). Yanıtlar `Cache-Control` yok, gzip, ~100-180 ms. | `/v1/*` tipli (Zod) sözleşme, OpenAPI, ETag + s-maxage + stale-while-revalidate, p95 ~1-8 ms (yerel). |
| Veri modeli | Düz haber kaydı (rssDataId, title, link, imageLink, kanal, `translation`, `isReaded`). **Kümeleme yok**: aynı olay tekrar tekrar listelenir. | Article → Story kümeleme (kaynak sayısı, ilk haber veren, başlık karşılaştırma, zaman çizelgesi), ısı/son dakika/öne çıkan sıralaması. |
| Özet | Kart başına "Özet" (AI), isteğe bağlı. | 9 kapılı AI hattı (kaynak izni, hassas konu, seçim, kanıt, dayanak, kopya, boyut, tarafsızlık, atıf) + anahtarsız çıkarımsal özet. |
| Arama | Basit anahtar kelime. | Türkçe katlamalı FTS5 (ı/İ/ş/ğ), öneri, filtre. |
| Yerel hizmet | Döviz + hava rozeti. | Hava, döviz/altın, namaz, nöbetçi eczane, tatil, acil numara (KKTC). |
| Sosyal dağıtım | Yok (yalnızca paylaş). | Kart üretici (4 format), kısa link + UTM, kuyruk, IG/FB/WhatsApp bağdaştırıcıları (deneme modu). |
| Bildirim/profil | Son dakika push. | Anonim tembel profil, günlük 3 sınır, sessiz saat, silme/dışa aktarma. |
| Yönetim | Bilinmiyor. | /admin: kaynak politikası, moderasyon, kaldırma 24 s sayaç, seçim modu. |
| Kaynak ölçeği | "Binlerce kaynak", günde ~21 bin sayfa. | 29 doğrulanmış KKTC yayıncı (48 akış), Türkiye/Dünya kaynağı yok. **Ada'nın en büyük açığı.** |

## Web / SEO
| Konu | Bundle | Ada |
|---|---|---|
| Render | Ham HTML ince kabuk; akış istemciden `get-feed` ile gelir; NewsArticle JSON-LD hidrasyondan sonra. | Sunucuda tam HTML (h1/h2/gövde/JSON-LD/link). Home Lighthouse 100/98/96/100. |
| Sayfa sayısı | Her makale için sayfa (~21 bin/gün) | Makale + hikâye sayfaları, kalite politikası (ince sayfa noindex). **Hacim Bundle'dan çok düşük.** |
| Slug | `ı` siliniyor ("kasm") | Doğru çeviri (ı→i). |
| Dış bağlantı | `sponsored,nofollow`, UTM iki kez eklenmiş | Düz `noopener`, temiz UTM. |
| PWA / çevrimdışı | Manifest ve service worker yok | Manifest, SW, çevrimdışı sayfa. |
| Reklam | ~17 slot + vignette | Yok (reklama hazır alan P1). **Gelir modeli farkı.** |
| Diller | tr/en/de | 8 dil kodu; tr/en tam, diğerleri makine çevirisi. |

## UI/UX ve animasyon
- Bundle web: koyu varsayılan, sol ray, Swiper karusel, masonry, ~25 keyframe, ~20 geçiş kuralı. Mağaza ekranlarına göre mobilde alt sekme çubuğu görünmüyor, AI özeti alt sayfa.
- Ada: açık/koyu/AMOLED, tasarım sistemi (154 kontrast çifti 0 hata), kalıcı "Orijinal başlık" anahtarı, kanıt çekmecesi, 5 sekme, hareket azaltma desteği 19 dosyada, Reanimated 11 dosyada, haptik yalnızca 1 dosyada (**az**), web'de `motion` 2 dosyada.
- Ada'da **eksik/zayıf**: oyunlar (Bundle'da Wordle ve kelime oyunları; Ada'da yok), "Kısa Haber" kaydırma modu kapalı, sesli özet web'de tarayıcı TTS (Bundle sabit ses), kart-düzeyi kaydet düğmesi yok, tablet ekran görüntüsü alınmadı, gerçek cihaz/iOS testi yok.

## Kullanıcı akışı (özet diyagram)
Bundle: Kart → (kaynağa değil) kendi haber sayfası → AI özeti → "Siteye Git" → yayıncı.
Ada: Akış kartı (Story) → Story sayfası (özet, kanıtlı madde, kaynaklar, zaman çizelgesi) → her kaynağın Article sayfası → "Siteye git" (UTM) → yayıncı. Paylaşım: IG/WhatsApp/FB kartı + kısa link; Rehber: ilçe seç → hizmet.

## Öncelikli farklar (yapılacaklar)
1. Türkiye/Dünya ve çok daha fazla kaynak (hacim + içerik zenginliği).
2. Gerçek Anthropic anahtarı ile AI kalitesi testi.
3. Oyun/etkileşim özellikleri (kelime oyunu), Kısa Haber modu.
4. Haptik ve mikro animasyon cilası (mobil), iOS ve gerçek cihaz testi.
5. Reklam/sponsor gelir katmanı.
6. Web JS boyutu (~345 kB gzip/rota).
