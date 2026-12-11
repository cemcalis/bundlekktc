import type { Entries } from "./define";

export const onboardingStrings = {
  "onb.skip": ["Şimdilik geç", "Skip for now"],
  "onb.next": ["Devam", "Continue"],
  "onb.start": ["Başla", "Get started"],
  "onb.step": ["Adım {current} / {total}", "Step {current} of {total}"],
  "onb.lang.title": ["Dilinizi seçin", "Choose your language"],
  "onb.lang.body": [
    "İstediğiniz zaman Ben sekmesinden değiştirebilirsiniz.",
    "You can change it any time from the Me tab.",
  ],
  "onb.region.title": ["Nereden haber istersiniz?", "Which news do you want?"],
  "onb.region.body": [
    "Akışınız seçtiğiniz bölgeye göre başlar.",
    "Your feed starts from the region you pick.",
  ],
  "onb.district.title": ["Hangi ilçedesiniz?", "Which district are you in?"],
  "onb.district.body": [
    "Yerel haber, hava durumu ve nöbetçi eczane için.",
    "For local news, weather and duty pharmacies.",
  ],
  "onb.interests.title": ["İlgi alanlarınız", "Your interests"],
  "onb.interests.body": [
    "Birkaç konu seçin; akışınız buna göre şekillenir.",
    "Pick a few topics to shape your feed.",
  ],
  "onb.notif.title": ["Önemli haberleri kaçırmayın", "Never miss important news"],
  "onb.notif.body": [
    "Günde en fazla {max} bildirim: son dakika gelişmeleri ve günün özeti. Sessiz saatlere uyulur, istediğinizde kapatabilirsiniz.",
    "At most {max} notifications a day: breaking news and the daily briefing. Quiet hours are respected and you can switch off any time.",
  ],
  "onb.notif.enable": ["Bildirimleri aç", "Turn on notifications"],
  "onb.notif.later": ["Daha sonra", "Maybe later"],
  "onb.hero": ["{brand}’ya hoş geldiniz", "Welcome to {brand}"],
} satisfies Entries;
