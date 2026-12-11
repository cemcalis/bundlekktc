/**
 * Copy for the growth features (docs/GROWTH.md): gentle prompts, the widget guide, the account screen.
 * tr + en; the other locales fall back to en (logged in docs/DEVIATIONS.md). Rules: short, warm, specific,
 * no countdowns, no guilt; every prompt says what the person gets and can be closed or switched off.
 */
export const growthEntries = {
  "growth.later": ["Şimdi değil", "Not now"],
  "growth.never": ["Bir daha gösterme", "Don't show again"],
  "growth.close": ["Kapat", "Close"],
  "growth.findLater": [
    "İstediğin zaman Ayarlar bölümünde bulabilirsin.",
    "You can always find this in Settings.",
  ],

  "growth.widget.title": ["Haberler ana ekranında dursun", "Keep the news on your home screen"],
  "growth.widget.body": [
    "Ada widget'ı en güncel başlıkları uygulamayı açmadan gösterir.",
    "The Ada widget shows the latest headlines without opening the app.",
  ],
  "growth.widget.cta": ["Nasıl eklenir?", "How to add it"],
  "growth.widget.ctaAndroid": ["Widget ekle", "Add widget"],

  "growth.storyWidget.title": ["Bu haberi widget'ta takip et", "Follow this story in a widget"],
  "growth.storyWidget.body": [
    "Haberde yeni bir gelişme olursa ana ekranında görürsün.",
    "If there is a new development, you will see it on your home screen.",
  ],
  "growth.storyWidget.cta": ["Widget ekle", "Add widget"],

  "growth.account.title": ["Kaydettiklerin her cihazda seninle", "Your saved stories, on every device"],
  "growth.account.body": [
    "Ücretsiz hesapla kayıtların ve takiplerin telefonda ve bilgisayarda aynı kalır. Şifre yok.",
    "With a free account, your saved stories and follows stay the same on phone and computer. No password.",
  ],
  "growth.account.cta": ["Hesap oluştur", "Create account"],
  "growth.account.save.title": ["Bu haberi kaybetme", "Don't lose this story"],
  "growth.account.save.body": [
    "Hesap açarsan kaydettiklerin diğer cihazlarında da hazır olur. Şifre yok.",
    "With an account, what you save is ready on your other devices too. No password.",
  ],
  "growth.account.follow.title": ["Takip ettiklerin hep yanında", "What you follow, always with you"],
  "growth.account.follow.body": [
    "Hesapla takip ettiğin konu ve kaynaklar her cihazda aynı olur. Şifre yok.",
    "With an account, the topics and sources you follow are the same on every device. No password.",
  ],
  "growth.account.push.title": ["Bildirim ayarların güvende kalsın", "Keep your alert settings safe"],
  "growth.account.push.body": [
    "Hesapla ayarların telefonunu değiştirsen de seninle gelir.",
    "With an account your settings come with you when you change phones.",
  ],

  // widget guide screen
  "growth.guide.title": ["Widget'lar ve ana ekran", "Widgets and home screen"],
  "growth.guide.intro": [
    "Haberler ana ekranında ve kilit ekranında güncel kalsın. Hepsi ücretsiz.",
    "Keep the news fresh on your home and lock screen. All free.",
  ],
  "growth.guide.iosTitle": ["iPhone ve iPad", "iPhone and iPad"],
  "growth.guide.ios1": [
    "Ana ekranda boş bir yere uzun bas.",
    "Touch and hold an empty spot on your home screen.",
  ],
  "growth.guide.ios2": ["Sol üstteki + düğmesine dokun.", "Tap the + button at the top left."],
  "growth.guide.ios3": ["Listeden Ada'yı bul ve bir boyut seç.", "Find Ada in the list and pick a size."],
  "growth.guide.ios4": ["“Widget Ekle”ye dokun.", "Tap “Add Widget”."],
  "growth.guide.iosLock": [
    "Kilit ekranı için: kilit ekranına uzun bas, “Özelleştir”e, sonra “Widget ekle”ye dokun.",
    "For the lock screen: touch and hold it, tap “Customize”, then “Add widget”.",
  ],
  "growth.guide.androidTitle": ["Android", "Android"],
  "growth.guide.android1": ["Aşağıdaki düğmeye dokun.", "Tap the button below."],
  "growth.guide.android2": ["Açılan pencerede “Ekle”ye dokun.", "Tap “Add” in the window that opens."],
  "growth.guide.android3": [
    "Olmadı mı? Ana ekrana uzun bas, “Widget'lar”a dokun ve Ada'yı sürükle.",
    "Did not work? Touch and hold the home screen, tap “Widgets” and drag Ada.",
  ],
  "growth.guide.androidHub": [
    "İpucu: “Haber Merkezi” widget'ını en soldaki ana ekrana koyarsan, sola kaydırınca haberler açılır.",
    "Tip: put the “News Hub” widget on the leftmost home screen to open the news with a swipe left.",
  ],
  "growth.guide.addNews": ["Haber widget'ı ekle", "Add news widget"],
  "growth.guide.addHub": ["Haber Merkezi widget'ı ekle", "Add News Hub widget"],
  "growth.guide.added": ["Widget ana ekranda", "Widget is on your home screen"],
  "growth.guide.step": ["Adım {n}", "Step {n}"],
  "growth.guide.anim": ["Adımları gösteren kısa animasyon", "Short animation showing the steps"],
  "growth.guide.settingsRow": ["Widget'lar ve ana ekran", "Widgets and home screen"],
  "growth.guide.done": ["Anladım", "Got it"],

  // account screen
  "growth.acc.title": ["Hesap", "Account"],
  "growth.acc.settingsRow": ["Hesap ve eşitleme", "Account and sync"],
  "growth.acc.intro": [
    "Hesap isteğe bağlı. Açarsan kayıtların ve takiplerin cihazlar arasında eşitlenir. Şifre yok.",
    "An account is optional. If you open one, your saved stories and follows sync across devices. No password.",
  ],
  "growth.acc.emailLabel": ["E-posta adresin", "Your email address"],
  "growth.acc.emailPlaceholder": ["ad@ornek.com", "name@example.com"],
  "growth.acc.sendCode": ["Kod gönder", "Send code"],
  "growth.acc.codeSent": [
    "{hint} adresine 6 haneli bir kod gönderdik. 10 dakika geçerli.",
    "We sent a 6-digit code to {hint}. It is valid for 10 minutes.",
  ],
  "growth.acc.codeLabel": ["6 haneli kod", "6-digit code"],
  "growth.acc.verify": ["Giriş yap", "Sign in"],
  "growth.acc.resend": ["Kodu tekrar gönder", "Send the code again"],
  "growth.acc.changeEmail": ["E-postayı değiştir", "Change email"],
  "growth.acc.wrongCode": [
    "Kod yanlış ya da süresi dolmuş. Yeni bir kod isteyebilirsin.",
    "The code is wrong or expired. You can ask for a new one.",
  ],
  "growth.acc.tooMany": [
    "Çok sık denendi. Birkaç dakika sonra tekrar dene.",
    "Too many tries. Try again in a few minutes.",
  ],
  "growth.acc.failed": [
    "Bir sorun oldu. Biraz sonra tekrar dene.",
    "Something went wrong. Please try again shortly.",
  ],
  "growth.acc.emailOff": ["E-posta ile giriş şu an kapalı.", "Email sign-in is switched off right now."],
  "growth.acc.privacy": [
    "E-posta adresin sunucuda düz metin olarak saklanmaz. Hesabı istediğin zaman silebilirsin.",
    "Your email address is not stored in plain text. You can delete the account whenever you like.",
  ],
  "growth.acc.welcome": ["Hesap açıldı. Hoş geldin!", "Account created. Welcome!"],
  "growth.acc.signedIn": ["Giriş yapıldı", "Signed in"],
  "growth.acc.merged": [
    "{bookmarks} kayıt ve {follows} takip hesabına eklendi.",
    "{bookmarks} saved stories and {follows} follows were added to your account.",
  ],
  "growth.acc.yours": ["Hesabın", "Your account"],
  "growth.acc.devices": ["Giriş yapılan cihazlar", "Signed-in devices"],
  "growth.acc.thisDevice": ["Bu cihaz", "This device"],
  "growth.acc.lastUsed": ["Son kullanım: {time}", "Last used: {time}"],
  "growth.acc.signOutDevice": ["Çıkış yap", "Sign out"],
  "growth.acc.signOut": ["Bu cihazdan çıkış yap", "Sign out of this device"],
  "growth.acc.signOutAll": ["Tüm cihazlardan çıkış yap", "Sign out everywhere"],
  "growth.acc.signOutNote": [
    "Çıkış yapsan da kayıtların hesabında kalır.",
    "Your saved stories stay in your account when you sign out.",
  ],
  "growth.acc.dataTitle": ["Verilerin", "Your data"],
  "growth.acc.export": ["Verilerimi paylaş / kaydet", "Share or save my data"],
  "growth.acc.exportNote": [
    "Hesabının ve eşitlenen kayıtlarının bir kopyası (JSON).",
    "A copy of your account and synced items (JSON).",
  ],
  "growth.acc.deleteTitle": ["Hesabı silelim mi?", "Delete the account?"],
  "growth.acc.deleteBody": [
    "Hesabın, oturumların, geçiş anahtarların ve eşitlenen kayıtlar ile takipler silinir. Bu geri alınamaz. Bu cihazdaki anonim profilin kalır.",
    "Your account, sessions, passkeys and synced saved items and follows are deleted. This cannot be undone. The anonymous profile on this device stays.",
  ],
  "growth.acc.delete": ["Hesabı sil", "Delete account"],
  "growth.acc.deleteConfirm": ["Evet, hesabı sil", "Yes, delete account"],
  "growth.acc.keep": ["Vazgeç", "Keep it"],
  "growth.acc.deleted": ["Hesabın silindi.", "Your account was deleted."],
  "growth.acc.loading": ["Yükleniyor", "Loading"],

  // onboarding extras step
  "growth.ob.title": ["Ada seninle kalsın", "Keep Ada close"],
  "growth.ob.body": [
    "İki küçük şey, ikisi de isteğe bağlı. İstersen atla; Ayarlar'dan her zaman bulursun.",
    "Two small things, both optional. Skip if you like; you can always find them in Settings.",
  ],
  "growth.ob.widgetTitle": ["Ana ekran widget'ı", "Home screen widget"],
  "growth.ob.widgetBody": [
    "Başlıklar uygulamayı açmadan görünür.",
    "Headlines show without opening the app.",
  ],
  "growth.ob.accountTitle": ["Ücretsiz hesap", "Free account"],
  "growth.ob.accountBody": [
    "Kayıtların her cihazda. Şifre yok.",
    "Your saved stories everywhere. No password.",
  ],
  "growth.ob.skip": ["Şimdilik geç", "Skip for now"],
  "growth.ob.next": ["Devam", "Continue"],
} as const satisfies Record<string, readonly [string, string]>;
