import type { Entries } from "./define";

export const searchStrings = {
  "search.placeholder": ["Haber, kaynak veya konu ara", "Search stories, sources or topics"],
  "search.recents": ["Son aramalar", "Recent searches"],
  "search.clearRecents": ["Temizle", "Clear"],
  "search.trending": ["Gündemdeki konular", "Trending topics"],
  "search.popular": ["Şu an okunanlar", "Being read now"],
  "search.type.all": ["Tümü", "All"],
  "search.type.stories": ["Haberler", "Stories"],
  "search.type.sources": ["Kaynaklar", "Sources"],
  "search.type.topics": ["Konular", "Topics"],
  "search.type.authors": ["Yazarlar", "Authors"],
  "search.allCategories": ["Tüm kategoriler", "All categories"],
  "search.sectionStories": ["Haberler", "Stories"],
  "search.sectionSources": ["Kaynaklar", "Sources"],
  "search.resultsCount": [
    "{count, plural, one {# sonuç} other {# sonuç}}",
    "{count, plural, one {# result} other {# results}}",
  ],
  "search.noResultsHint": [
    "Yazımı değiştirin ya da daha genel bir kelime deneyin.",
    "Try another spelling or a broader word.",
  ],
  "search.askInstead": ["Haberlere Sor’u dene", "Ask the news instead"],
  "search.suggestion.source": ["Kaynak", "Source"],
  "search.suggestion.topic": ["Konu", "Topic"],
  "search.suggestion.district": ["İlçe", "District"],
  "search.clearField": ["Aramayı temizle", "Clear search"],
} satisfies Entries;
