/**
 * App-local strings (Turkish = source of truth; the key type comes from here). Cross-platform copy
 * lives in @ada/shared; screens add their own keys under their own prefix (a.<screen>.*).
 * Use full-sentence templates: never concatenate fragments (Turkish suffix harmony).
 */
export const appTr = {
  "a.common.close": "Kapat",
  "a.common.back": "Geri",
  "a.common.more": "Daha fazla",
  "a.common.loading": "Yükleniyor",
  "a.common.dismiss": "Gizle",
  "a.common.copy": "Kopyala",

  "a.story.cardLabel": "{title}. {source}, {time}. {count, plural, one {# kaynak} other {# kaynak}}",
  "a.story.sponsored": "Sponsorlu",
  "a.story.sponsoredBy": "Sponsor: {name}",
  "a.story.bookmarkAdd": "Haberi kaydet",
  "a.story.bookmarkRemove": "Kaydedilenlerden çıkar",
  "a.story.updatedAt": "Güncellendi {time}",
  "a.story.firstReporterTag": "İLK HABER",
  "a.story.aiSummary": "AI özeti",
  "a.story.rank": "{rank}. sıra",
  "a.story.openOriginal": "Orijinali oku: {domain}",
  "a.story.stub": "Haber ayrıntı ekranı burada gösterilecek.",
  "a.story.articleStub": "Haber sayfası burada gösterilecek.",
  "a.story.skip": "Geç",

  "a.headline.original": "Orijinal başlık",
  "a.headline.originalShown": "Yayıncının başlığı gösteriliyor",
  "a.headline.neutralShown": "Tarafsız başlık gösteriliyor",

  "a.ai.explainerTitle": "AI özeti nasıl hazırlanır?",
  "a.ai.basedOn": "{count, plural, one {# kaynağa} other {# kaynağa}} göre",
  "a.ai.evidence": "Kanıt: {source}",
  "a.ai.showEvidence": "Kanıtı göster",
  "a.ai.hideEvidence": "Kanıtı gizle",
  "a.ai.feedbackQuestion": "Özet doğru mu?",
  "a.ai.feedbackUp": "Evet, doğru",
  "a.ai.feedbackDown": "Hayır, hatalı",
  "a.ai.keyPointsA11y": "{count, plural, one {# öne çıkan nokta} other {# öne çıkan nokta}}",

  "a.state.offlineTitle": "Çevrimdışısınız",
  "a.state.offlineBody": "Kayıtlı haberleri okuyabilirsiniz. Bağlantı gelince yenilenir.",
  "a.state.errorTitle": "Haberler yüklenemedi",
  "a.state.errorBody": "Bağlantınızı kontrol edip tekrar deneyin.",
  "a.state.emptyTitle": "Henüz bir şey yok",
  "a.state.emptyBody": "Yeni haberler geldikçe burada görünecek.",
  "a.state.stale": "Eski veri",
  "a.state.lastCheck": "Son kontrol {time}",
  "a.state.servingSaved": "Kayıtlı sürüm gösteriliyor. Son güncelleme: {time}",
  "a.state.endOfFeed": "Bugünlük bu kadar",

  "a.toast.saved": "Kaydedildi",
  "a.toast.removed": "Kaydedilenlerden çıkarıldı",
  "a.toast.undo": "Geri al",
  "a.toast.queued": "Çevrimdışısınız. Bağlantı gelince eşitlenecek.",
  "a.toast.failed": "İşlem tamamlanamadı. Tekrar deneyin.",
  "a.toast.copied": "Bağlantı kopyalandı",

  "a.feed.newStories": "{count, plural, one {# yeni haber} other {# yeni haber}}",
  "a.feed.stub": "Akış ekranı",
  "a.feed.sectionHighlights": "Öne çıkanlar",

  "a.sheet.grabber": "Kapatmak için aşağı kaydırın",

  "a.search.placeholder": "Haber, kaynak veya konu ara",
  "a.search.stub": "Arama ekranı",

  "a.discover.sources": "Kaynaklar",
  "a.discover.topics": "Konular",
  "a.discover.stub": "Keşfet ekranı",

  "a.rehber.intro": "Yerel hizmetler tek yerde.",
  "a.rehber.stub": "Rehber ekranı",
  "a.service.stub": "Hizmet ayrıntısı burada gösterilecek.",

  "a.me.title": "Ben",
  "a.me.saved": "Kaydedilenler",
  "a.me.history": "Geçmiş",
  "a.me.appearance": "Görünüm ve dil",
  "a.me.amoled": "Saf siyah (AMOLED)",
  "a.me.amoledHint": "Koyu temada OLED ekranlarda pil tasarrufu sağlar.",
  "a.me.languageAuto": "Sistem dili",
  "a.me.restartTitle": "Yeniden başlatma gerekli",
  "a.me.restartBody": "Yazı yönünün değişmesi için uygulamayı kapatıp yeniden açın.",
  "a.me.haptics": "Titreşim geri bildirimi",
  "a.me.headlineMode": "Başlık türü",
  "a.me.headlineNeutral": "Tarafsız",
  "a.me.headlineOriginal": "Orijinal",
  "a.me.version": "Sürüm {version}",
  "a.me.stub": "Profil ekranı",

  "a.player.mini": "Mini oynatıcı",
  "a.nav.settings": "Ayarlar",
  "a.a11y.tabBar": "Ana gezinme",
} as const;

export type AppKey = keyof typeof appTr;
