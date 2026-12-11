/** AsyncStorage keys owned by the screens package (the foundation owns `KEYS` in lib/storage). */
export const FKEYS = {
  askConsent: "ada.f.ask.consent",
  recents: "ada.f.search.recents",
  onboarded: "ada.f.onboarded",
  pushAsked: "ada.f.push.asked",
  pushToken: "ada.f.push.token",
  digestSpeed: "ada.f.digest.speed",
  digestPos: "ada.f.digest.pos",
  notif: "ada.f.notif.local",
  dataSaver: "ada.f.datasaver",
  offline: "ada.f.offline.downloads",
  shortMode: "ada.f.short.seen",
} as const;
