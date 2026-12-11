// Hand-written ICU plurals (the local model returns English for plural forms). Merged into OVERRIDES by overrides.mjs.
// Category order per locale: de/fr/el/fa [one, other]; ru [one, few, many] (other = many); ar [zero, one, two, few, many, other].
const CATS = { de: ["one", "other"], fr: ["one", "other"], el: ["one", "other"], fa: ["one", "other"], ru: ["one", "few", "many", "other"], ar: ["zero", "one", "two", "few", "many", "other"] };
const ORDER = ["de", "fr", "ru", "el", "ar", "fa"];
const icu = (code, name, pre, post, forms, sel) => {
  const f = code === "ru" ? [...forms, forms[2]] : forms;
  const cats = sel ?? CATS[code];
  return `${pre}{${name}, plural, ${cats.map((c, i) => `${c} {${f[i]}}`).join(" ")}}${post}`;
};
/** en -> {pre, post, name, forms:{code: [...]}} */
const defs = [
  ["{count, plural, one {Based on # source} other {Based on # sources}}", "", "", {
    de: ["Basierend auf # Quelle", "Basierend auf # Quellen"], fr: ["D’après # source", "D’après # sources"],
    ru: ["На основе # источника", "На основе # источников", "На основе # источников"], el: ["Βάσει # πηγής", "Βάσει # πηγών"],
    ar: ["استناداً إلى 0 مصدر", "استناداً إلى مصدر واحد", "استناداً إلى مصدرين", "استناداً إلى # مصادر", "استناداً إلى # مصدراً", "استناداً إلى # مصدر"],
    fa: ["بر پایه # منبع", "بر پایه # منبع"] }],
  ["{count, plural, one {# source} other {# sources}}", "", "", {
    de: ["# Quelle", "# Quellen"], fr: ["# source", "# sources"], ru: ["# источник", "# источника", "# источников"], el: ["# πηγή", "# πηγές"],
    ar: ["لا مصادر", "مصدر واحد", "مصدران", "# مصادر", "# مصدراً", "# مصدر"], fa: ["# منبع", "# منبع"] }],
  ["{count, plural, one {# like} other {# likes}}", "", "", {
    de: ["# Like", "# Likes"], fr: ["# j’aime", "# j’aime"], ru: ["# лайк", "# лайка", "# лайков"], el: ["# «μου αρέσει»", "# «μου αρέσει»"],
    ar: ["لا إعجابات", "إعجاب واحد", "إعجابان", "# إعجابات", "# إعجاباً", "# إعجاب"], fa: ["# پسند", "# پسند"] }],
  ["{count, plural, one {# key point} other {# key points}}", "", "", {
    de: ["# Kernaussage", "# Kernaussagen"], fr: ["# point clé", "# points clés"], ru: ["# ключевой пункт", "# ключевых пункта", "# ключевых пунктов"], el: ["# βασικό σημείο", "# βασικά σημεία"],
    ar: ["لا نقاط رئيسية", "نقطة رئيسية واحدة", "نقطتان رئيسيتان", "# نقاط رئيسية", "# نقطة رئيسية", "# نقطة رئيسية"], fa: ["# نکته کلیدی", "# نکته کلیدی"] }],
  ["{count, plural, one {# new story} other {# new stories}}", "", "", {
    de: ["# neue Nachricht", "# neue Nachrichten"], fr: ["# nouvel article", "# nouveaux articles"], ru: ["# новая новость", "# новые новости", "# новых новостей"], el: ["# νέο άρθρο", "# νέα άρθρα"],
    ar: ["لا أخبار جديدة", "خبر جديد واحد", "خبران جديدان", "# أخبار جديدة", "# خبراً جديداً", "# خبر جديد"], fa: ["# خبر تازه", "# خبر تازه"] }],
  ["{count, plural, one {# more update} other {# more updates}}", "", "", {
    de: ["# weitere Aktualisierung", "# weitere Aktualisierungen"], fr: ["# autre mise à jour", "# autres mises à jour"], ru: ["ещё # обновление", "ещё # обновления", "ещё # обновлений"], el: ["# ακόμη ενημέρωση", "# ακόμη ενημερώσεις"],
    ar: ["لا تحديثات أخرى", "تحديث آخر واحد", "تحديثان آخران", "# تحديثات أخرى", "# تحديثاً آخر", "# تحديث آخر"], fa: ["# به‌روزرسانی دیگر", "# به‌روزرسانی دیگر"] }],
  ["{count, plural, one {# story} other {# stories}}", "", "", {
    de: ["# Nachricht", "# Nachrichten"], fr: ["# article", "# articles"], ru: ["# новость", "# новости", "# новостей"], el: ["# άρθρο", "# άρθρα"],
    ar: ["لا أخبار", "خبر واحد", "خبران", "# أخبار", "# خبراً", "# خبر"], fa: ["# خبر", "# خبر"] }],
  ["{count, plural, one {# result} other {# results}}", "", "", {
    de: ["# Ergebnis", "# Ergebnisse"], fr: ["# résultat", "# résultats"], ru: ["# результат", "# результата", "# результатов"], el: ["# αποτέλεσμα", "# αποτελέσματα"],
    ar: ["لا نتائج", "نتيجة واحدة", "نتيجتان", "# نتائج", "# نتيجة", "# نتيجة"], fa: ["# نتیجه", "# نتیجه"] }],
  ["{count, plural, one {in # day} other {in # days}}", "", "", {
    de: ["in # Tag", "in # Tagen"], fr: ["dans # jour", "dans # jours"], ru: ["через # день", "через # дня", "через # дней"], el: ["σε # ημέρα", "σε # ημέρες"],
    ar: ["اليوم", "بعد يوم واحد", "بعد يومين", "بعد # أيام", "بعد # يوماً", "بعد # يوم"], fa: ["# روز دیگر", "# روز دیگر"] }],
  ["{count, plural, one {# saved story on this device} other {# saved stories on this device}}", "", "", {
    de: ["# gespeicherte Nachricht auf diesem Gerät", "# gespeicherte Nachrichten auf diesem Gerät"], fr: ["# article enregistré sur cet appareil", "# articles enregistrés sur cet appareil"],
    ru: ["# сохранённая новость на этом устройстве", "# сохранённые новости на этом устройстве", "# сохранённых новостей на этом устройстве"], el: ["# αποθηκευμένο άρθρο σε αυτή τη συσκευή", "# αποθηκευμένα άρθρα σε αυτή τη συσκευή"],
    ar: ["لا أخبار محفوظة على هذا الجهاز", "خبر محفوظ واحد على هذا الجهاز", "خبران محفوظان على هذا الجهاز", "# أخبار محفوظة على هذا الجهاز", "# خبراً محفوظاً على هذا الجهاز", "# خبر محفوظ على هذا الجهاز"],
    fa: ["# خبر ذخیره‌شده در این دستگاه", "# خبر ذخیره‌شده در این دستگاه"] }],
  ["{count, plural, one {# follower} other {# followers}}", "", "", {
    de: ["# Follower", "# Follower"], fr: ["# abonné", "# abonnés"], ru: ["# подписчик", "# подписчика", "# подписчиков"], el: ["# ακόλουθος", "# ακόλουθοι"],
    ar: ["لا متابعين", "متابع واحد", "متابعان", "# متابعين", "# متابعاً", "# متابع"], fa: ["# دنبال‌کننده", "# دنبال‌کننده"] }],
  ["{count, plural, one {# publisher} other {# publishers}}", "", "", {
    de: ["# Verlag", "# Verlage"], fr: ["# éditeur", "# éditeurs"], ru: ["# издатель", "# издателя", "# издателей"], el: ["# εκδότης", "# εκδότες"],
    ar: ["لا ناشرين", "ناشر واحد", "ناشران", "# ناشرين", "# ناشراً", "# ناشر"], fa: ["# ناشر", "# ناشر"] }],
  ["{count, plural, one {# topic} other {# topics}}", "", "", {
    de: ["# Thema", "# Themen"], fr: ["# sujet", "# sujets"], ru: ["# тема", "# темы", "# тем"], el: ["# θέμα", "# θέματα"],
    ar: ["لا مواضيع", "موضوع واحد", "موضوعان", "# مواضيع", "# موضوعاً", "# موضوع"], fa: ["# موضوع", "# موضوع"] }],
  ["{count, plural, one {# new follow added} other {# new follows added}}", "", "", {
    de: ["# neues Abo hinzugefügt", "# neue Abos hinzugefügt"], fr: ["# nouvel abonnement ajouté", "# nouveaux abonnements ajoutés"], ru: ["Добавлена # новая подписка", "Добавлено # новые подписки", "Добавлено # новых подписок"], el: ["Προστέθηκε # νέα ακολούθηση", "Προστέθηκαν # νέες ακολουθήσεις"],
    ar: ["لم تُضف متابعات جديدة", "أُضيفت متابعة جديدة واحدة", "أُضيفت متابعتان جديدتان", "أُضيفت # متابعات جديدة", "أُضيفت # متابعة جديدة", "أُضيفت # متابعة جديدة"], fa: ["# پیگیری تازه اضافه شد", "# پیگیری تازه اضافه شد"] }],
  ["{count, plural, one {# story downloaded} other {# stories downloaded}}", "", "", {
    de: ["# Nachricht heruntergeladen", "# Nachrichten heruntergeladen"], fr: ["# article téléchargé", "# articles téléchargés"], ru: ["Загружена # новость", "Загружено # новости", "Загружено # новостей"], el: ["Λήφθηκε # άρθρο", "Λήφθηκαν # άρθρα"],
    ar: ["لم تُنزَّل أخبار", "نُزِّل خبر واحد", "نُزِّل خبران", "نُزِّلت # أخبار", "نُزِّل # خبراً", "نُزِّل # خبر"], fa: ["# خبر دانلود شد", "# خبر دانلود شد"] }],
  ["{count, plural, one {You can read # downloaded story.} other {You can read # downloaded stories.}}", "", "", {
    de: ["Sie können # heruntergeladene Nachricht lesen.", "Sie können # heruntergeladene Nachrichten lesen."], fr: ["Vous pouvez lire # article téléchargé.", "Vous pouvez lire # articles téléchargés."],
    ru: ["Вы можете прочитать # загруженную новость.", "Вы можете прочитать # загруженные новости.", "Вы можете прочитать # загруженных новостей."], el: ["Μπορείτε να διαβάσετε # ληφθέν άρθρο.", "Μπορείτε να διαβάσετε # ληφθέντα άρθρα."],
    ar: ["لا توجد أخبار منزَّلة للقراءة.", "يمكنك قراءة خبر منزَّل واحد.", "يمكنك قراءة خبرين منزَّلين.", "يمكنك قراءة # أخبار منزَّلة.", "يمكنك قراءة # خبراً منزَّلاً.", "يمكنك قراءة # خبر منزَّل."],
    fa: ["می‌توانید # خبر دانلودشده را بخوانید.", "می‌توانید # خبر دانلودشده را بخوانید."] }],
];
export const PLURALS = {};
for (const [en, , , forms] of defs) {
  const m = en.match(/^\{(\w+), plural/);
  PLURALS[en] = ORDER.map((code) => icu(code, m[1], "", "", forms[code]));
}
// composites: prefix/suffix around a plural, and the =0/=1 form
const wrap = (en, pre, post, base) => { PLURALS[en] = ORDER.map((code, i) => `${pre[i]}${PLURALS[base][i]}${post[i]}`); };
wrap("{title}. {source}, {time}. {count, plural, one {# source} other {# sources}}", ["{title}. {source}, {time}. ","{title}. {source}, {time}. ","{title}. {source}, {time}. ","{title}. {source}, {time}. ","{title}. {source}, {time}. ","{title}. {source}, {time}. "], ["","","","","",""], "{count, plural, one {# source} other {# sources}}");
wrap("Full story: {count, plural, one {# source} other {# sources}}", ["Vollständige Nachricht: ", "Article complet : ", "Полная новость: ", "Πλήρες άρθρο: ", "الخبر كاملاً: ", "خبر کامل: "], ["","","","","",""], "{count, plural, one {# source} other {# sources}}");
wrap("{count, plural, one {# story} other {# stories}} · about {minutes} min", ["","","","","",""], [" · etwa {minutes} Min.", " · environ {minutes} min", " · около {minutes} мин.", " · περίπου {minutes} λεπτά", " · نحو {minutes} د", " · حدود {minutes} دقیقه"], "{count, plural, one {# story} other {# stories}}");
PLURALS["{count, plural, =0 {today} =1 {tomorrow} other {in # days}}"] = [
  "{count, plural, =0 {heute} =1 {morgen} other {in # Tagen}}",
  "{count, plural, =0 {aujourd’hui} =1 {demain} other {dans # jours}}",
  "{count, plural, =0 {сегодня} =1 {завтра} one {через # день} few {через # дня} many {через # дней} other {через # дня}}",
  "{count, plural, =0 {σήμερα} =1 {αύριο} other {σε # ημέρες}}",
  "{count, plural, =0 {اليوم} =1 {غداً} =2 {بعد غد} few {بعد # أيام} many {بعد # يوماً} other {بعد # يوم}}",
  "{count, plural, =0 {امروز} =1 {فردا} other {# روز دیگر}}",
];
