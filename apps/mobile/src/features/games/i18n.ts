import overlays from "@/i18n/locales/games.json"; // generated per-locale overlays (packages/shared/src/i18n/tools/build.mjs)
/** UI strings of the daily games (TR + EN), same copy as apps/web/src/features/games/i18n.ts. Other locales use English. */
export type GamesLang = "tr" | "en";
export const gamesLang = (locale: string): GamesLang => (locale === "tr" ? "tr" : "en");

const TR = {
  hubTitle: "Günün Oyunları",
  hubIntro:
    "Her gün üç yeni bulmaca: kelime, eşleştirme ve haber bilgisi. Hesap yok, seri cihazında saklanır.",
  hubMeta:
    "Günlük Türkçe kelime oyunu, eşleştirme bulmacası ve haber bilmecesi. Her gün yeni, ücretsiz, hesapsız.",
  today: "Bugün",
  puzzle: "Bulmaca",
  next: "Sonraki bulmaca",
  streak: "Seri",
  play: "Oyna",
  resume: "Devam et",
  done: "Tamamlandı",
  unavailable: "Bugün hazır değil",
  notEnoughNews: "Bugün için yeterli haber yok, birazdan tekrar bak.",
  back: "Oyunlar",
  help: "Nasıl oynanır",
  stats: "İstatistik",
  close: "Kapat",
  share: "Paylaş",
  copied: "Kopyalandı",
  shareFailed: "Paylaşılamadı",
  played: "Oynanan",
  winRate: "Kazanma %",
  maxStreak: "En uzun seri",
  distribution: "Dağılım",
  loadError: "Oyun şu an yüklenemedi.",
  retry: "Tekrar dene",
  offline: "Doğrulama için bağlantı gerekir.",
  g: {
    kelime: { name: "Kelime", tag: "5 harfli günün kelimesi" },
    esle: { name: "Eşle", tag: "Çiftleri bul, ilişkiyi çöz" },
    bilmece: { name: "Haber Bilmecesi", tag: "Dünün haberlerinden 5 soru" },
  },
  kelime: {
    help1: "Gizli 5 harfli Türkçe kelimeyi 6 denemede bul.",
    help2: "Her denemeden sonra harfler renk ve işaretle yanıt verir:",
    hit: "Doğru yerde",
    near: "Kelimede var, yeri yanlış",
    miss: "Kelimede yok",
    help3: "Türkçe harfler ayrıdır: I ve İ, i ve ı farklı harflerdir. Gerçek bir kelime olmalı.",
    notInList: "Listede yok",
    tooShort: "5 harf gerekli",
    win: ["Harika!", "Muhteşem!", "Çok iyi!", "Güzel!", "Zar zor!", "Son anda!"],
    lose: "Bugünün kelimesi",
    keyboard: "Klavye",
    enter: "Gir",
    del: "Sil",
    cell: "{n}. harf",
    row: "{n}. deneme",
    empty: "boş",
    hitL: "doğru yerde",
    nearL: "yanlış yerde",
    missL: "yok",
    ann: "{n}. deneme: {w}",
  },
  esle: {
    help1:
      "12 kartın içinde 6 gizli çift var. İki kart seç; çiftse kilitlenir ve aralarındaki ilişki açılır.",
    help2: "5 yanlış hakkın var. Üç farklı ilişki tek tahtada karışık.",
    mistakes: "Hata",
    solved: "Çözüldü",
    lost: "Hakların bitti, çiftler aşağıda.",
    wrong: "Eşleşmedi",
    pairOf: "çift",
    pairs: "Bulunan çiftler",
    hint: "Seçili kart",
    selected: "seçili",
  },
  bilmece: {
    help1: "Dünün gerçek başlıklarından 5 soru. Her cevaptan sonra doğrusu ve haberi görünür.",
    help2: "Yalnızca başlıklar ve yayın bilgileri kullanılır; metinler kopyalanmaz.",
    q: {
      category: "Bu haber hangi kategoride?",
      source: "Bu haberi ilk hangi kaynak yayımladı?",
      coverage: "Bu haber kaç kaynakta yer aldı?",
      order: "Hangi haber daha önce yayımlandı?",
      compare: "Hangisine daha çok kaynak yer verdi?",
    },
    correct: "Doğru",
    wrong: "Yanlış",
    readStory: "Haberi oku",
    nextQ: "Sonraki soru",
    seeResult: "Sonucu gör",
    score: "Puan",
    question: "Soru",
    scoreLine: "{n} / {t} doğru",
  },
};

const EN: typeof TR = {
  hubTitle: "Daily Games",
  hubIntro:
    "Three new puzzles every day: a word game, a pairing puzzle and a news quiz. No account, streaks stay on your device.",
  hubMeta: "A daily Turkish word game, a pairing puzzle and a news quiz. New every day, free, no account.",
  today: "Today",
  puzzle: "Puzzle",
  next: "Next puzzle",
  streak: "Streak",
  play: "Play",
  resume: "Resume",
  done: "Done",
  unavailable: "Not ready today",
  notEnoughNews: "Not enough news for today yet, check back soon.",
  back: "Games",
  help: "How to play",
  stats: "Statistics",
  close: "Close",
  share: "Share",
  copied: "Copied",
  shareFailed: "Could not share",
  played: "Played",
  winRate: "Win %",
  maxStreak: "Best streak",
  distribution: "Distribution",
  loadError: "The game could not load right now.",
  retry: "Try again",
  offline: "A connection is needed to check answers.",
  g: {
    kelime: { name: "Kelime", tag: "The 5-letter word of the day" },
    esle: { name: "Eşle", tag: "Find the pairs, solve the link" },
    bilmece: { name: "Haber Bilmecesi", tag: "5 questions from yesterday's news" },
  },
  kelime: {
    help1: "Find the hidden 5-letter Turkish word in 6 tries.",
    help2: "After each try the tiles answer with colour and a mark:",
    hit: "Right place",
    near: "In the word, wrong place",
    miss: "Not in the word",
    help3: "Turkish letters are distinct: I and İ, i and ı are different letters. It has to be a real word.",
    notInList: "Not in word list",
    tooShort: "Need 5 letters",
    win: ["Brilliant!", "Superb!", "Very good!", "Nice!", "Close one!", "Just in time!"],
    lose: "Today's word",
    keyboard: "Keyboard",
    enter: "Enter",
    del: "Delete",
    cell: "letter {n}",
    row: "try {n}",
    empty: "empty",
    hitL: "right place",
    nearL: "wrong place",
    missL: "not in word",
    ann: "Try {n}: {w}",
  },
  esle: {
    help1: "12 cards hide 6 pairs. Pick two cards; a match locks and reveals how they are linked.",
    help2: "You have 5 mistakes. Three different links are mixed on one board.",
    mistakes: "Mistakes",
    solved: "Solved",
    lost: "Out of tries, the pairs are shown below.",
    wrong: "Not a pair",
    pairOf: "pair",
    pairs: "Pairs found",
    hint: "Selected card",
    selected: "selected",
  },
  bilmece: {
    help1:
      "5 questions from yesterday's real headlines. After each answer you see the right one and the story.",
    help2: "Only headlines and publishing facts are used; no article text is copied.",
    q: {
      category: "Which category is this story in?",
      source: "Which outlet published this first?",
      coverage: "How many outlets covered this?",
      order: "Which story was published first?",
      compare: "Which one had more outlets covering it?",
    },
    correct: "Correct",
    wrong: "Wrong",
    readStory: "Read the story",
    nextQ: "Next question",
    seeResult: "See result",
    score: "Score",
    question: "Question",
    scoreLine: "{n} of {t} right",
  },
};

export type GamesStrings = typeof TR;
/** English plus the generated translation of `locale` (flat keys, "a.b" reaches one level down); tr/en are authored. */
function overlay(locale: string): GamesStrings {
  const out = structuredClone(EN) as Record<string, unknown>;
  const flat = (overlays as Record<string, Record<string, string> | undefined>)[locale] ?? {};
  for (const [k, v] of Object.entries(flat)) {
    const [a, b] = k.split(".") as [string, string | undefined];
    if (b === undefined) out[a] = v;
    else if (typeof out[a] === "object" && out[a]) (out[a] as Record<string, string>)[b] = v;
  }
  return out as GamesStrings;
}
const overlayCache = new Map<string, GamesStrings>();
export const gamesStrings = (lang: GamesLang, locale: string = lang): GamesStrings => {
  if (lang === "tr") return TR;
  if (locale === "en" || locale === "tr") return EN;
  let o = overlayCache.get(locale);
  if (!o) overlayCache.set(locale, (o = overlay(locale)));
  return o;
};
export const fmt = (s: string, vars: Record<string, string | number>) =>
  s.replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k] ?? ""));
