import { split } from "@/features/strings/define";
import { registerDictionary, type TKey, useI18n } from "@/i18n";

/**
 * Plain-language copy for Kolay mod, the shortened onboarding and the retention shelves
 * (tr + en; the other locales fall back to en, logged in docs/DEVIATIONS.md).
 */
export const seniorEntries = {
  "senior.title": ["Kolay mod", "Easy mode"],
  "senior.lead": ["Yazıları büyüt, ekranı sadeleştir", "Bigger text, simpler screen"],
  "senior.hint": [
    "Büyük yazı, koyu ve net renkler, büyük düğmeler ve sadece dört sekme. Hareketli geçişler kapanır.",
    "Big text, strong colours, big buttons and only four tabs. Animations are switched off.",
  ],
  "senior.switch": ["Kolay modu aç", "Turn on easy mode"],
  "senior.scale": ["Yazı boyutu", "Text size"],
  "senior.scale.1.25": ["Büyük", "Large"],
  "senior.scale.1.5": ["Daha büyük", "Larger"],
  "senior.scale.1.75": ["En büyük", "Largest"],
  "senior.scale.sample": [
    "Bu yazı seçtiğiniz boyutta görünür.",
    "This is how text looks at the size you picked.",
  ],
  "senior.contrast": ["Koyu ve net renkler", "Strong, clear colours"],
  "senior.contrastHint": ["Yazılar daha koyu ve okunaklı olur.", "Text becomes darker and easier to read."],
  "senior.readAloud": ["Haberi sesli oku", "Read news aloud"],
  "senior.readAloudHint": [
    "Haberlerde büyük bir “Dinle” düğmesi görünür.",
    "A big “Listen” button appears on news stories.",
  ],
  "senior.tab.index": ["Ana sayfa", "Home"],
  "senior.tab.rehber": ["Rehber", "Guide"],
  "senior.tab.ara": ["Ara", "Search"],
  "senior.tab.ben": ["Ayarlar", "Settings"],
  "senior.more": ["Diğer ayarlar", "More settings"],
  "senior.less": ["Diğer ayarları gizle", "Hide more settings"],
  "senior.back": ["Geri", "Back"],
  // read aloud
  "listen.play": ["Dinle", "Listen"],
  "listen.stop": ["Durdur", "Stop"],
  "listen.hint": ["Haberi sizin için sesli okur.", "Reads this story out loud."],
  "listen.unavailable": [
    "Sesli okuma bu telefonda çalışmıyor. Ses ayarlarınızı kontrol edin.",
    "Reading aloud is not available on this phone. Check your sound settings.",
  ],
  // plain confirm dialogs
  "senior.confirm.cancel": ["Vazgeç", "Never mind"],
  "senior.delete.title": ["Bilgileriniz silinsin mi?", "Delete your information?"],
  "senior.delete.body": [
    "Takip ettikleriniz, kaydettikleriniz ve ayarlarınız silinir. Bunu sonra geri alamazsınız.",
    "What you follow, saved and your settings will be deleted. You cannot undo this later.",
  ],
  "senior.delete.yes": ["Evet, sil", "Yes, delete"],
  // plain errors (what to do next)
  "senior.err.net": [
    "İnternete ulaşılamıyor. Wi-Fi veya mobil veriyi açıp tekrar deneyin.",
    "No internet. Turn on Wi-Fi or mobile data and try again.",
  ],
  // onboarding (short: language + Kolay mod, interests, notifications)
  "ob.welcome": ["Hoş geldiniz", "Welcome"],
  "ob.welcomeBody": ["Önce dilinizi seçin. Üyelik gerekmez.", "Pick your language first. No account needed."],
  "ob.easyTitle": ["Kolay mod", "Easy mode"],
  "ob.easyBody": ["Yazıları büyüt, ekranı sadeleştir", "Bigger text, simpler screen"],
  "ob.easySuggest": [
    "Telefonunuzun yazı boyutu büyük, Kolay modu açmanızı öneririz.",
    "Your phone uses large text, we suggest turning on easy mode.",
  ],
  "ob.interestsTitle": ["Neler ilginizi çeker?", "What are you interested in?"],
  "ob.interestsBody": [
    "3 ile 5 konu seçin. Ana sayfanız buna göre dizilir. Sonra değiştirebilirsiniz.",
    "Pick 3 to 5 topics. Your home page follows them. You can change this later.",
  ],
  "ob.pickedCount": ["{count} konu seçildi (3 ile 5 arası)", "{count} topics chosen (pick 3 to 5)"],
  "senior.topics": ["Konular", "Topics"],
  "ob.notifTitle": ["Önemli haberleri size bildirelim", "Let us tell you about important news"],
  "ob.notifBody": [
    "Sadece önemli olduğunda, günde en fazla {max} kez bildirim gelir: son dakika haberleri ve sabah özeti. Gece sessiz kalır. İstediğiniz an kapatabilirsiniz.",
    "Only when it matters, at most {max} times a day: breaking news and the morning summary. Nights stay quiet. You can turn it off any time.",
  ],
  "ob.notifYes": ["Evet, haber ver", "Yes, notify me"],
  "ob.notifNo": ["Şimdilik hayır", "Not now"],
  "ob.notifDone": ["Tamam, bildirimler açık.", "Done, notifications are on."],
  "ob.notifDenied": [
    "Bildirim izni verilmedi. Telefonunuzun Ayarlar bölümünden sonra açabilirsiniz.",
    "Permission was not given. You can turn it on later in your phone settings.",
  ],
  "ob.notifFailed": [
    "İzin verildi ama bildirim kaydı şimdi yapılamadı. Ayarlar > Bildirimler'den yeniden deneyebilirsiniz.",
    "Permission was given but registration failed for now. Retry in Settings > Notifications.",
  ],
  "ob.start": ["Haberlere geç", "Go to the news"],
  "ob.skip": ["Atla", "Skip"],
  "ob.next": ["Devam", "Continue"],
  // retention (feed shelves)
  "ret.continue": ["Okumaya devam et", "Continue reading"],
  "ret.continueSub": ["Yarım bıraktığınız haberler", "Stories you left half way"],
  "ret.today": ["Bugün", "Today"],
  "ret.todayLeft": ["{count} haber kaldı", "{count} stories left"],
  "ret.todayDone": ["Bugünün özetini bitirdiniz. Teşekkürler.", "You finished today’s brief. Thank you."],
  "ret.todayOpen": ["Özeti aç", "Open the brief"],
  "ret.forYou": ["Seni ilgilendirebilir", "You may like"],
  "ret.forYouSub": ["Takip ettiklerinize göre", "Based on what you follow"],
  "ret.caught": ["Hepsini gördünüz", "You are all caught up"],
  "ret.caughtBody": [
    "Şimdilik yeni haber yok. Bir mola verin ya da aşağıdakilere göz atın.",
    "Nothing new for now. Take a break or try one of these.",
  ],
  "ret.games": ["Günlük oyunlar", "Daily games"],
  "ret.rehber": ["Rehber: hava, nöbetçi eczane, döviz", "Guide: weather, duty pharmacy, rates"],
  "ret.kisa": ["Kısa haberler", "Brief news"],
  "ret.saved": ["Kaydettikleriniz", "Your saved stories"],
  "ret.related": ["Bunlar da ilginizi çekebilir", "You may also like"],
  "ret.remind": ["Sonra oku hatırlatması", "Read-later reminder"],
  "ret.remindBody": [
    "Kaydettiğiniz {count} haber sizi bekliyor.",
    "{count} stories you saved are waiting for you.",
  ],
  "ob.sampleLabel": ["Örnek bildirim", "Sample notification"],
  "ob.sampleTitle": ["Son dakika", "Breaking news"],
  "ob.sampleBody": [
    "Mağusa-Lefkoşa yolunda kaza oldu. Yol şu an trafiğe açık.",
    "A crash on the Famagusta-Nicosia road. The road is open again.",
  ],
  "senior.stale": ["Eski haberleri görüyorsunuz.", "You are seeing older news."],
  "senior.refresh": ["Yenile", "Refresh"],
  "ret.suggest": ["Bunları arayabilirsiniz", "Try searching for"],
} as const satisfies Record<string, readonly [string, string]>;

export type SKey = keyof typeof seniorEntries;
const { tr, en } = split(seniorEntries);
registerDictionary("tr", tr);
registerDictionary("en", en);

type Values = Record<string, string | number | boolean | null | undefined>;
export type ST = (key: SKey | TKey, values?: Values) => string;

/** Translator for the Kolay mod / onboarding / retention keys (en -> tr fallback like the rest of the app). */
export function useST(): ST & ReturnType<typeof useI18n> {
  const i = useI18n();
  const fn = (key: SKey | TKey, values?: Values) => i.t(key as TKey, values as never);
  return Object.assign(fn, i);
}
