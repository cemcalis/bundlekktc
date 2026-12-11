import Foundation
import SwiftUI
import UIKit

// MARK: wire model (GET /v1/widget/top). Tolerant: unknown fields are ignored, missing ones get defaults.

struct WItem: Codable, Identifiable, Hashable {
  var id: String
  var shortId: String
  var title: String
  var source: String
  var category: String
  var categoryLabel: String
  var at: String
  var breaking: Bool
  var image: String?
  var link: String
  var web: String

  init(from d: Decoder) throws {
    let c = try d.container(keyedBy: Keys.self)
    id = try c.decode(String.self, forKey: .id)
    shortId = (try? c.decode(String.self, forKey: .shortId)) ?? id
    title = (try? c.decode(String.self, forKey: .title)) ?? ""
    source = (try? c.decode(String.self, forKey: .source)) ?? ""
    category = (try? c.decode(String.self, forKey: .category)) ?? "gundem"
    categoryLabel = (try? c.decode(String.self, forKey: .categoryLabel)) ?? ""
    at = (try? c.decode(String.self, forKey: .at)) ?? ""
    breaking = (try? c.decode(Bool.self, forKey: .breaking)) ?? false
    image = try? c.decode(String.self, forKey: .image)
    link = (try? c.decode(String.self, forKey: .link)) ?? "\(AdaGenerated.scheme)://story/\(shortId)"
    web = (try? c.decode(String.self, forKey: .web)) ?? AdaGenerated.site
  }

  init(id: String, title: String, source: String, category: String, label: String, minutesAgo: Int, breaking: Bool = false) {
    self.id = id; shortId = id; self.title = title; self.source = source
    self.category = category; categoryLabel = label
    at = ISO8601DateFormatter().string(from: Date().addingTimeInterval(TimeInterval(-60 * minutesAgo)))
    self.breaking = breaking; image = nil
    link = "\(AdaGenerated.scheme)://story/\(id)"; web = AdaGenerated.site
  }

  enum Keys: String, CodingKey { case id, shortId, title, source, category, categoryLabel, at, breaking, image, link, web }

  var date: Date? {
    let f = ISO8601DateFormatter()
    f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
    if let d = f.date(from: at) { return d }
    return ISO8601DateFormatter().date(from: at)
  }
  var url: URL { URL(string: link) ?? URL(string: "\(AdaGenerated.scheme)://")! }
}

struct WTop: Codable {
  var v: Int
  var generatedAt: String
  var ttl: Int
  var locale: String
  var brand: String
  var hub: String
  var items: [WItem]

  var hubURL: URL { URL(string: hub) ?? URL(string: "\(AdaGenerated.scheme)://haber-merkezi")! }
}

// MARK: App Group storage (written by the app through ExtensionStorage, read here)

struct AppConfig {
  var apiUrl: String
  var lang: String?
  var district: String?
}

enum Store {
  /// `group.<main app bundle id>`: the widget id is `<app id>.widget`.
  static var group: String {
    let id = Bundle.main.bundleIdentifier ?? ""
    let parts = id.split(separator: ".")
    return "group." + parts.dropLast().joined(separator: ".")
  }
  static var defaults: UserDefaults? { UserDefaults(suiteName: group) }

  static func config() -> AppConfig {
    var cfg = AppConfig(apiUrl: AdaGenerated.defaultApiUrl, lang: nil, district: nil)
    if let s = defaults?.string(forKey: "ada.widget.config"),
       let data = s.data(using: .utf8),
       let o = try? JSONSerialization.jsonObject(with: data) as? [String: Any] {
      if let u = o["apiUrl"] as? String, u.hasPrefix("http") { cfg.apiUrl = u.trimmingCharacters(in: CharacterSet(charactersIn: "/")) }
      if let l = o["lang"] as? String, !l.isEmpty { cfg.lang = l }
      if let d = o["district"] as? String, !d.isEmpty { cfg.district = d }
    }
    return cfg
  }

  static var cursor: Int {
    get { defaults?.integer(forKey: "ada.widget.cursor") ?? 0 }
    set { defaults?.set(newValue, forKey: "ada.widget.cursor") }
  }

  /// Snapshot written by the app after a feed refresh: fallback when the widget cannot reach the API.
  static func appSnapshot() -> WTop? {
    guard let s = defaults?.string(forKey: "ada.widget.snapshot"), let d = s.data(using: .utf8) else { return nil }
    return try? JSONDecoder().decode(WTop.self, from: d)
  }

  private static var cacheDir: URL? {
    guard let base = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: group) else { return nil }
    let dir = base.appendingPathComponent("Library/Caches/widget", isDirectory: true)
    try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
    return dir
  }
  static func saveTop(_ data: Data, key: String) { try? cacheDir.map { try data.write(to: $0.appendingPathComponent("top-\(key).json")) } }
  static func loadTop(key: String) -> WTop? {
    guard let f = cacheDir?.appendingPathComponent("top-\(key).json"), let d = try? Data(contentsOf: f) else { return nil }
    return try? JSONDecoder().decode(WTop.self, from: d)
  }
  static func thumbFile(_ url: String) -> URL? {
    var h: UInt64 = 1469598103934665603
    for b in url.utf8 { h = (h ^ UInt64(b)) &* 1099511628211 }
    return cacheDir?.appendingPathComponent("img-\(String(h, radix: 16)).jpg")
  }
  /// Keep the cache small: drop thumbnails older than 3 days.
  static func pruneThumbs() {
    guard let dir = cacheDir, let files = try? FileManager.default.contentsOfDirectory(at: dir, includingPropertiesForKeys: [.contentModificationDateKey]) else { return }
    let cutoff = Date().addingTimeInterval(-3 * 86400)
    for f in files where f.lastPathComponent.hasPrefix("img-") {
      if let m = try? f.resourceValues(forKeys: [.contentModificationDateKey]).contentModificationDate, m < cutoff { try? FileManager.default.removeItem(at: f) }
    }
  }
}

// MARK: language + copy (tr default, en complete; other app languages fall back to en)

enum L10n {
  static var lang: String {
    let raw = Store.config().lang ?? Locale.preferredLanguages.first ?? "tr"
    let base = String(raw.prefix(2)).lowercased()
    return base == "tr" ? "tr" : (base == "en" ? "en" : (Locale.preferredLanguages.first?.hasPrefix("tr") == true && Store.config().lang == nil ? "tr" : "en"))
  }
  static let table: [String: [String: String]] = [
    "tr": [
      "gallery.name": "Gündem", "gallery.desc": "Öne çıkan haberler, ana ekranında ve kilit ekranında.",
      "scope.title": "Haberler", "scope.top": "Öne çıkanlar", "scope.gundem": "Gündem", "scope.ekonomi": "Ekonomi",
      "scope.spor": "Spor", "scope.teknoloji": "Teknoloji", "scope.yasam": "Yaşam", "scope.dunya": "Dünya", "scope.district": "İlçem",
      "breaking": "SON DAKİKA", "next": "Sonraki haber", "open": "Aç", "now": "şimdi",
      "empty.title": "Haberler yüklenemedi", "empty.sub": "Uygulamayı açmak için dokun", "stale": "Güncel olmayabilir",
      "hub": "Haber Merkezi", "min": "dk", "hour": "sa", "day": "g", "updated": "Güncellendi",
      "brief": "Günün Özeti", "brief.short": "Özet", "brief.read": "Özeti oku", "brief.morning": "Sabah özeti", "brief.evening": "Akşam özeti",
      "brief.desc": "Günün özeti: en önemli haberler tek bakışta.", "brief.none": "Günün özeti hazır olunca burada görünür",
      "markets.name": "Piyasalar", "markets.desc": "Dolar, euro ve gram altın, Türk lirası karşılığıyla.",
      "markets.empty": "Piyasa verisi yok", "markets.empty.sub": "Rehber'i açmak için dokun", "asOf": "Veri saati",
      "markets.stale": "Veri güncel değil", "usd": "Dolar", "eur": "Euro", "xau": "Gram altın", "xau.short": "Altın",
    ],
    "en": [
      "gallery.name": "Top news", "gallery.desc": "Top stories on your Home Screen and Lock Screen.",
      "scope.title": "News", "scope.top": "Top stories", "scope.gundem": "Headlines", "scope.ekonomi": "Economy",
      "scope.spor": "Sports", "scope.teknoloji": "Technology", "scope.yasam": "Life", "scope.dunya": "World", "scope.district": "My district",
      "breaking": "BREAKING", "next": "Next story", "open": "Open", "now": "now",
      "empty.title": "Could not load news", "empty.sub": "Tap to open the app", "stale": "May be out of date",
      "hub": "News Hub", "min": "m", "hour": "h", "day": "d", "updated": "Updated",
      "brief": "Daily brief", "brief.short": "Brief", "brief.read": "Read the brief", "brief.morning": "Morning brief", "brief.evening": "Evening brief",
      "brief.desc": "The daily brief: the most important stories at a glance.", "brief.none": "The brief shows up here once it is ready",
      "markets.name": "Markets", "markets.desc": "Dollar, euro and gram gold in Turkish lira.",
      "markets.empty": "No market data", "markets.empty.sub": "Tap to open the guide", "asOf": "As of",
      "markets.stale": "Data is out of date", "usd": "US dollar", "eur": "Euro", "xau": "Gold, gram", "xau.short": "Gold",
    ],
  ]
  static func t(_ key: String) -> String { table[lang]?[key] ?? table["tr"]?[key] ?? key }

  /// Compact relative time, computed against the entry date so a pre-built timeline keeps the label ticking.
  static func ago(_ date: Date?, now: Date) -> String {
    guard let date else { return "" }
    let s = max(0, now.timeIntervalSince(date))
    if s < 90 { return t("now") }
    let m = Int(s / 60)
    if m < 60 { return "\(m) \(t("min"))" }
    let h = m / 60
    if h < 24 { return "\(h) \(t("hour"))" }
    return "\(h / 24) \(t("day"))"
  }
}

// MARK: sample content for the gallery / previews

enum Sample {
  static var top: WTop {
    let tr = L10n.lang == "tr"
    let items: [WItem] = tr
      ? [
        WItem(id: "s1", title: "Girne Limanı'nda yeni sezon seferleri başlıyor", source: "Kıbrıs Postası +2", category: "gundem", label: "Gündem", minutesAgo: 8, breaking: true),
        WItem(id: "s2", title: "Dolar ve sterlin güne yükselişle başladı", source: "Havadis +1", category: "ekonomi", label: "Ekonomi", minutesAgo: 24),
        WItem(id: "s3", title: "Lefkoşa'da hafta sonu yollar bazı saatlerde trafiğe kapalı olacak", source: "Yenidüzen", category: "yasam", label: "Yaşam", minutesAgo: 51),
        WItem(id: "s4", title: "Süper Lig'de derbi heyecanı: ilk 11'ler belli oldu", source: "Kıbrıs Genç TV", category: "spor", label: "Spor", minutesAgo: 90),
        WItem(id: "s5", title: "Yeni nesil yapay zekâ asistanları yerel haberlerde", source: "Teknoloji Masası", category: "teknoloji", label: "Teknoloji", minutesAgo: 140),
      ]
      : [
        WItem(id: "s1", title: "New season ferry services start at Kyrenia harbour", source: "Cyprus Post +2", category: "gundem", label: "Headlines", minutesAgo: 8, breaking: true),
        WItem(id: "s2", title: "Dollar and sterling open the day higher", source: "Havadis +1", category: "ekonomi", label: "Economy", minutesAgo: 24),
        WItem(id: "s3", title: "Some Nicosia roads will close to traffic this weekend", source: "New Order", category: "yasam", label: "Life", minutesAgo: 51),
        WItem(id: "s4", title: "Derby day: starting line-ups announced", source: "Sports Desk", category: "spor", label: "Sports", minutesAgo: 90),
        WItem(id: "s5", title: "Next-gen AI assistants arrive in local news", source: "Tech Desk", category: "teknoloji", label: "Technology", minutesAgo: 140),
      ]
    return WTop(v: 1, generatedAt: ISO8601DateFormatter().string(from: Date()), ttl: 900, locale: L10n.lang, brand: AdaGenerated.brand,
                hub: "\(AdaGenerated.scheme)://haber-merkezi", items: items)
  }
}
