import type { Entries } from "./define";

export const feedStrings = {
  "feed.sortLatest": ["En yeni", "Newest"],
  "feed.sortPopular": ["En çok okunan", "Most read"],
  "feed.sortLabel": ["Haber sırası", "Order"],
  "feed.toList": ["Liste görünümüne geç", "Switch to list view"],
  "feed.toCard": ["Büyük kartlara geç", "Switch to large cards"],
  "feed.regionTitle": ["Bölge", "Region"],
  "feed.regionHint": [
    "Haber akışınız seçtiğiniz bölgeye göre şekillenir.",
    "Your feed follows the region you pick.",
  ],
  "feed.region.kktc": ["Kıbrıs", "Cyprus"],
  "feed.region.tr": ["Türkiye", "Türkiye"],
  "feed.region.world": ["Dünya", "World"],
  "feed.districtAll": ["Tüm KKTC", "All of Northern Cyprus"],
  "feed.districtTitle": ["İlçe", "District"],
  "feed.breakingTag": ["SON DAKİKA", "BREAKING"],
  "feed.breakingMore": [
    "{count, plural, one {# gelişme daha} other {# gelişme daha}}",
    "{count, plural, one {# more update} other {# more updates}}",
  ],
  "feed.highlights": ["Öne Çıkanlar", "Highlights"],
  "feed.highlightsPage": ["{index} / {total}", "{index} of {total}"],
  "feed.digestTitle": ["Günün Özeti", "Daily briefing"],
  "feed.digestSubtitle": [
    "{count, plural, one {# haber} other {# haber}} · yaklaşık {minutes} dk",
    "{count, plural, one {# story} other {# stories}} · about {minutes} min",
  ],
  "feed.digestListen": ["Dinle", "Listen"],
  "feed.newStories": [
    "{count, plural, one {# yeni haber} other {# yeni haber}}",
    "{count, plural, one {# new story} other {# new stories}}",
  ],
  "feed.widgets.fx": ["Döviz ve altın", "FX and gold"],
  "feed.widgets.weather": ["Hava", "Weather"],
  "feed.widgets.all": ["Rehber", "Guide"],
  "feed.gram": ["Gram altın", "Gold gram"],
  "feed.sponsored": ["Sponsorlu", "Sponsored"],
  "feed.emptyCategory": ["Bu kategoride henüz haber yok.", "No stories in this category yet."],
  "feed.loadMore": ["Daha eski haberler", "Older stories"],
  "feed.scrollTop": ["Başa dön", "Back to top"],
} satisfies Entries;
