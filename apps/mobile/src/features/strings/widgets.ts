import type { Entries } from "./define";

export const widgetStrings = {
  "hub.title": ["Haber Merkezi", "News Hub"],
  "hub.breaking": ["Son dakika", "Breaking"],
  "hub.latest": ["Gündem", "Latest"],
  "hub.district": ["İlçem", "My district"],
  "hub.empty": ["Şu an gösterilecek haber yok.", "No stories right now."],
  "hub.emptyDistrict": [
    "İlçeni seçersen buraya o bölgenin haberleri gelir.",
    "Pick your district and its news will show up here.",
  ],
  "hub.updated": ["Güncellendi {time}", "Updated {time}"],
  "widgets.title": ["Ana ekrana ekle", "Add to your home screen"],
  "widgets.intro": [
    "Haberleri uygulamayı açmadan gör: ana ekranda ve kilit ekranında.",
    "See the news without opening the app: on your home and lock screen.",
  ],
  "widgets.ios": [
    "Ana ekranda boş bir yere uzun bas, sol üstteki + işaretine dokun ve {brand} widget'ını seç. Kilit ekranı için kilit ekranına uzun bas.",
    "Touch and hold an empty spot on your Home Screen, tap + at the top left and choose the {brand} widget. For the Lock Screen, touch and hold the Lock Screen.",
  ],
  "widgets.addTop": ["Gündem widget'ı", "Top news widget"],
  "widgets.addStory": ["Tek haber widget'ı", "One-story widget"],
  "widgets.addHub": ["Haber Merkezi widget'ı", "News Hub widget"],
  "widgets.pinUnsupported": [
    "Telefonun otomatik eklemeyi desteklemiyor. Ana ekrana uzun basıp Widget'lar bölümünden ekleyebilirsin.",
    "Your phone cannot add it automatically. Touch and hold the home screen and pick it under Widgets.",
  ],
  "widgets.pinAsked": ["Telefonun onay isteyecek.", "Your phone will ask you to confirm."],
  "widgets.leftScreen": [
    "İpucu: Haber Merkezi widget'ını en soldaki ana ekrana koy. Ekranı sola çekince haberler hep orada olur.",
    "Tip: put the News Hub widget on your leftmost home screen. Swipe right-to-left from home and the news is always there.",
  ],
  "widgets.ongoing": ["Bildirim çubuğunda göster", "Show in the notification shade"],
  "widgets.ongoingHint": [
    "Güncel başlıklar bildirim çubuğunda durur. İstediğin zaman kapatabilirsin.",
    "Current headlines stay in the notification shade. Turn it off any time.",
  ],
  "widgets.ongoingDenied": [
    "Bildirim izni kapalı. Telefon ayarlarından açabilirsin.",
    "Notifications are off. You can turn them on in your phone settings.",
  ],
  "widgets.settingsRow": ["Haber Merkezi ve widget'lar", "News Hub and widgets"],
} satisfies Entries;
