import SwiftUI
import WidgetKit

// MARK: wire models for ?kind=markets and ?kind=briefing (tolerant decoding, only real values)

struct WRate: Codable, Hashable {
  var code: String
  var label: String
  var value: Double
  var changePct: Double?
}

struct WMarkets: Codable {
  var generatedAt: String
  var ttl: Int
  var briefing: String
  var link: String
  var stale: Bool
  var asOf: String?
  var rates: [WRate]

  init(from d: Decoder) throws {
    let c = try d.container(keyedBy: Keys.self)
    generatedAt = (try? c.decode(String.self, forKey: .generatedAt)) ?? ""
    ttl = (try? c.decode(Int.self, forKey: .ttl)) ?? 900
    briefing = (try? c.decode(String.self, forKey: .briefing)) ?? "\(AdaGenerated.scheme)://ozet"
    link = (try? c.decode(String.self, forKey: .link)) ?? "\(AdaGenerated.scheme)://rehber/fx"
    stale = (try? c.decode(Bool.self, forKey: .stale)) ?? false
    asOf = try? c.decode(String.self, forKey: .asOf)
    rates = (try? c.decode([WRate].self, forKey: .rates)) ?? []
  }

  init(rates: [WRate], stale: Bool = false, asOf: Date? = nil) {
    generatedAt = ""; ttl = 900; self.stale = stale; self.rates = rates
    briefing = "\(AdaGenerated.scheme)://ozet"; link = "\(AdaGenerated.scheme)://rehber/fx"
    self.asOf = asOf.map { ISO8601DateFormatter().string(from: $0) }
  }

  enum Keys: String, CodingKey { case generatedAt, ttl, briefing, link, stale, asOf, rates }

  var asOfDate: Date? {
    guard let asOf else { return nil }
    let f = ISO8601DateFormatter()
    f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
    return f.date(from: asOf) ?? ISO8601DateFormatter().date(from: asOf)
  }
  var url: URL { URL(string: link) ?? URL(string: "\(AdaGenerated.scheme)://")! }
  var briefURL: URL { URL(string: briefing) ?? URL(string: "\(AdaGenerated.scheme)://ozet")! }
}

struct WBriefItem: Codable, Hashable {
  var headline: String
  var link: String
  var url: URL { URL(string: link) ?? URL(string: "\(AdaGenerated.scheme)://ozet")! }
}

struct WBriefing: Codable {
  var edition: String?
  var date: String?
  var title: String?
  var briefing: String
  var items: [WBriefItem]

  init(from d: Decoder) throws {
    let c = try d.container(keyedBy: Keys.self)
    edition = try? c.decode(String.self, forKey: .edition)
    date = try? c.decode(String.self, forKey: .date)
    title = try? c.decode(String.self, forKey: .title)
    briefing = (try? c.decode(String.self, forKey: .briefing)) ?? "\(AdaGenerated.scheme)://ozet"
    items = (try? c.decode([WBriefItem].self, forKey: .items)) ?? []
  }

  init(edition: String?, title: String?, items: [WBriefItem]) {
    self.edition = edition; date = nil; self.title = title; self.items = items
    briefing = "\(AdaGenerated.scheme)://ozet"
  }

  enum Keys: String, CodingKey { case edition, date, title, briefing, items }

  var briefURL: URL { URL(string: briefing) ?? URL(string: "\(AdaGenerated.scheme)://ozet")! }
  var editionLabel: String { edition == "evening" ? L10n.t("brief.evening") : L10n.t("brief.morning") }
  var editionSymbol: String { edition == "evening" ? "moon.stars.fill" : "sun.max.fill" }
}

// MARK: network for the two small kinds (conditional GET, last good copy on disk)

extension Net {
  /// GET /v1/widget/top?kind=<kind> with If-None-Match. 304 and network failure both fall back to the cached body.
  static func fetchKind(_ kind: String, cfg: AppConfig) async -> (data: Data, fresh: Bool)? {
    guard var comps = URLComponents(string: cfg.apiUrl + "/v1/widget/top") else { return nil }
    comps.queryItems = [URLQueryItem(name: "kind", value: kind), URLQueryItem(name: "lang", value: L10n.lang)]
    guard let url = comps.url else { return nil }
    var req = URLRequest(url: url)
    if let tag = Store.etag(kind) { req.setValue(tag, forHTTPHeaderField: "If-None-Match") }
    do {
      let (data, resp) = try await session.data(for: req)
      guard let http = resp as? HTTPURLResponse else { return Store.loadKind(kind).map { ($0, false) } }
      if http.statusCode == 304, let cached = Store.loadKind(kind) { return (cached, true) }
      guard http.statusCode == 200 else { return Store.loadKind(kind).map { ($0, false) } }
      Store.saveKind(kind, data, etag: http.value(forHTTPHeaderField: "ETag"))
      return (data, true)
    } catch {
      return Store.loadKind(kind).map { ($0, false) }
    }
  }
}

extension Store {
  static func saveKind(_ kind: String, _ data: Data, etag: String?) {
    guard let dir = kindDir else { return }
    try? data.write(to: dir.appendingPathComponent("\(kind).json"))
    if let etag { try? Data(etag.utf8).write(to: dir.appendingPathComponent("\(kind).etag")) }
  }
  static func loadKind(_ kind: String) -> Data? { kindDir.flatMap { try? Data(contentsOf: $0.appendingPathComponent("\(kind).json")) } }
  static func etag(_ kind: String) -> String? {
    kindDir.flatMap { try? String(contentsOf: $0.appendingPathComponent("\(kind).etag"), encoding: .utf8) }
  }
  private static var kindDir: URL? {
    guard let base = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: group) else { return nil }
    let dir = base.appendingPathComponent("Library/Caches/widget", isDirectory: true)
    try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
    return dir
  }
}

// MARK: timelines

struct MarketsEntry: TimelineEntry {
  let date: Date
  let data: WMarkets?
  let stale: Bool
  let isPlaceholder: Bool
}

struct MarketsProvider: TimelineProvider {
  func placeholder(in context: Context) -> MarketsEntry {
    MarketsEntry(date: Date(), data: SampleMarkets.markets, stale: false, isPlaceholder: true)
  }
  func getSnapshot(in context: Context, completion: @escaping (MarketsEntry) -> Void) {
    if context.isPreview { completion(MarketsEntry(date: Date(), data: SampleMarkets.markets, stale: false, isPlaceholder: true)); return }
    Task { completion(await build().entries.first ?? placeholder(in: context)) }
  }
  func getTimeline(in context: Context, completion: @escaping (Timeline<MarketsEntry>) -> Void) {
    Task { completion(await build()) }
  }
  private func build() async -> Timeline<MarketsEntry> {
    let now = Date()
    var data: WMarkets?
    var stale = false
    if let r = await Net.fetchKind("markets", cfg: Store.config()) {
      data = try? JSONDecoder().decode(WMarkets.self, from: r.data)
      stale = !r.fresh || (data?.stale ?? false)
    }
    let e = MarketsEntry(date: now, data: data, stale: stale, isPlaceholder: false)
    let ttl = Double(min(3600, max(900, data?.ttl ?? 900)))
    return Timeline(entries: [e], policy: .after(now.addingTimeInterval(data == nil ? 300 : ttl)))
  }
}

struct BriefingEntry: TimelineEntry {
  let date: Date
  let data: WBriefing?
  let isPlaceholder: Bool
}

struct BriefingProvider: TimelineProvider {
  func placeholder(in context: Context) -> BriefingEntry { BriefingEntry(date: Date(), data: SampleMarkets.briefing, isPlaceholder: true) }
  func getSnapshot(in context: Context, completion: @escaping (BriefingEntry) -> Void) {
    if context.isPreview { completion(placeholder(in: context)); return }
    Task { completion(await build().entries.first ?? placeholder(in: context)) }
  }
  func getTimeline(in context: Context, completion: @escaping (Timeline<BriefingEntry>) -> Void) {
    Task { completion(await build()) }
  }
  private func build() async -> Timeline<BriefingEntry> {
    let now = Date()
    var data: WBriefing?
    if let r = await Net.fetchKind("briefing", cfg: Store.config()) { data = try? JSONDecoder().decode(WBriefing.self, from: r.data) }
    return Timeline(entries: [BriefingEntry(date: now, data: data, isPlaceholder: false)], policy: .after(now.addingTimeInterval(data == nil ? 300 : 1800)))
  }
}

/// Placeholder content only (shown redacted in the gallery); it never reaches a real Home Screen.
enum SampleMarkets {
  static var markets: WMarkets {
    WMarkets(rates: [
      WRate(code: "USD", label: L10n.t("usd"), value: 42.10, changePct: 0.3),
      WRate(code: "EUR", label: L10n.t("eur"), value: 49.10, changePct: -0.2),
      WRate(code: "XAU", label: L10n.t("xau"), value: 5400, changePct: 0.1),
    ], asOf: Date())
  }
  static var briefing: WBriefing {
    WBriefing(edition: "morning", title: L10n.t("brief.morning"), items: [
      WBriefItem(headline: L10n.lang == "tr" ? "Girne Limanı'nda yeni sezon seferleri başlıyor" : "New season ferry services start at Kyrenia harbour", link: "\(AdaGenerated.scheme)://ozet"),
      WBriefItem(headline: L10n.lang == "tr" ? "Dolar ve sterlin güne yükselişle başladı" : "Dollar and sterling open the day higher", link: "\(AdaGenerated.scheme)://ozet"),
      WBriefItem(headline: L10n.lang == "tr" ? "Lefkoşa'da hafta sonu bazı yollar kapalı olacak" : "Some Nicosia roads close this weekend", link: "\(AdaGenerated.scheme)://ozet"),
    ])
  }
}

// MARK: formatting

enum Fmt {
  static func value(_ v: Double) -> String {
    let f = NumberFormatter()
    f.locale = Locale(identifier: L10n.lang == "tr" ? "tr_TR" : "en_US")
    f.numberStyle = .decimal
    let digits = v >= 1000 ? 0 : 2
    f.minimumFractionDigits = digits
    f.maximumFractionDigits = digits
    return f.string(from: NSNumber(value: v)) ?? String(v)
  }
  /// "▲ %0,3" (tr) / "▲ 0.3%" (en); empty when the server sent no change. A flat reading shows a dot.
  static func change(_ pct: Double?) -> String {
    guard let pct, pct.isFinite else { return "" }
    let f = NumberFormatter()
    f.locale = Locale(identifier: L10n.lang == "tr" ? "tr_TR" : "en_US")
    f.minimumFractionDigits = 1
    f.maximumFractionDigits = 1
    let n = f.string(from: NSNumber(value: abs(pct))) ?? "0"
    let num = L10n.lang == "tr" ? "%\(n)" : "\(n)%"
    if abs(pct) < 0.05 { return "● \(num)" }
    return (pct > 0 ? "▲ " : "▼ ") + num
  }
  static func clock(_ d: Date?) -> String {
    guard let d else { return "" }
    let f = DateFormatter()
    f.dateFormat = "HH:mm"
    return f.string(from: d)
  }
  static func spoken(_ r: WRate) -> String {
    var s = "\(r.label) \(value(r.value))"
    if let p = r.changePct, abs(p) >= 0.05 {
      let n = String(format: "%.1f", abs(p)).replacingOccurrences(of: ".", with: L10n.lang == "tr" ? "," : ".")
      s += L10n.lang == "tr" ? ", yüzde \(n) \(p > 0 ? "yükseldi" : "düştü")" : ", \(p > 0 ? "up" : "down") \(n) percent"
    }
    return s
  }
}

// MARK: shared pieces

/// "Günün Özeti" deep link (ada://ozet). Pill with a label, or icon-only where the widget is narrow.
struct BriefButton: View {
  let url: URL
  var compact = false
  var iconOnly = false
  var body: some View {
    Link(destination: url) {
      HStack(spacing: 4) {
        Image(systemName: "newspaper.fill").font(.system(size: compact ? 11 : 12, weight: .bold))
        if !iconOnly { Text(L10n.t("brief")).font(.caption.weight(.semibold)).lineLimit(1) }
      }
      .foregroundStyle(T.brand).widgetAccentable()
      .padding(.horizontal, iconOnly ? 0 : 10).padding(.vertical, iconOnly ? 0 : 5)
      .frame(width: iconOnly ? 28 : nil, height: iconOnly ? 28 : nil)
      .background(Capsule().fill(T.surface.opacity(0.9)))
      .overlay(Capsule().strokeBorder(T.border.opacity(0.8), lineWidth: 0.5))
    }
    .accessibilityLabel(L10n.t("brief"))
  }
}

struct WidgetTitle: View {
  let text: String
  var body: some View {
    HStack(spacing: 5) {
      Mark(size: 14)
      Text(AdaGenerated.brand).font(.system(.caption, design: .serif).weight(.bold)).foregroundStyle(T.text1)
      Text(text).font(.caption.weight(.semibold)).foregroundStyle(T.text2).lineLimit(1)
      Spacer(minLength: 0)
    }
  }
}

// MARK: Markets views

struct MarketsView: View {
  let entry: MarketsEntry
  @Environment(\.widgetFamily) private var family
  @Environment(\.showsWidgetContainerBackground) private var showsBackground

  private var rates: [WRate] { entry.data?.rates ?? [] }
  private var isAccessory: Bool { [.accessoryInline, .accessoryRectangular, .accessoryCircular].contains(family) }

  var body: some View {
    content
      .dynamicTypeSize(...DynamicTypeSize.accessibility1)
      .redacted(reason: entry.isPlaceholder ? .placeholder : [])
      .containerBackground(for: .widget) { if isAccessory { Color.clear } else { AdaBackground() } }
      .widgetURL(entry.data?.url ?? URL(string: "\(AdaGenerated.scheme)://rehber/fx"))
  }

  @ViewBuilder private var content: some View {
    if rates.isEmpty {
      MarketsEmpty(family: family)
    } else {
      switch family {
      case .systemSmall: MarketsSmall(rates: rates, stale: entry.stale, standBy: !showsBackground)
      case .systemMedium: MarketsMedium(data: entry.data!, stale: entry.stale)
      case .accessoryInline: MarketsInline(rates: rates)
      case .accessoryRectangular: MarketsRect(rates: rates)
      case .accessoryCircular: MarketsCircular(rate: rates[0])
      default: MarketsSmall(rates: rates, stale: entry.stale, standBy: !showsBackground)
      }
    }
  }
}

struct MarketsEmpty: View {
  let family: WidgetFamily
  var body: some View {
    switch family {
    case .accessoryInline: Text(L10n.t("markets.empty"))
    case .accessoryCircular: ZStack { AccessoryWidgetBackground(); Image(systemName: "chart.line.uptrend.xyaxis") }
    case .accessoryRectangular:
      VStack(alignment: .leading, spacing: 2) {
        Text(L10n.t("markets.name")).font(.caption.bold()).widgetAccentable()
        Text(L10n.t("markets.empty.sub")).font(.caption2)
      }.frame(maxWidth: .infinity, alignment: .leading)
    default:
      VStack(spacing: 6) {
        Mark(size: 24)
        Text(L10n.t("markets.empty")).font(.system(.subheadline, design: .serif).weight(.semibold)).foregroundStyle(T.text1)
        Text(L10n.t("markets.empty.sub")).font(.caption).foregroundStyle(T.text2).multilineTextAlignment(.center)
      }.padding(14).frame(maxWidth: .infinity, maxHeight: .infinity)
    }
  }
}

struct RateRow: View {
  let rate: WRate
  var big = false
  /// The small widget is narrow: currency codes and a short gold name keep the value from being squeezed.
  private var label: String { rate.code == "XAU" ? L10n.t("xau.short") : rate.code }
  var body: some View {
    HStack(alignment: .firstTextBaseline, spacing: 6) {
      Text(label).font(big ? .subheadline.weight(.semibold) : .caption.weight(.semibold)).foregroundStyle(T.text2).lineLimit(1)
      Spacer(minLength: 4)
      Text(Fmt.value(rate.value)).font(.system(big ? .title2 : .headline, design: .serif).weight(.bold)).foregroundStyle(T.text1)
        .lineLimit(1).minimumScaleFactor(0.7)
      Text(Fmt.change(rate.changePct)).font(.caption2.weight(.semibold)).foregroundStyle(T.text2).lineLimit(1)
        .frame(minWidth: 44, alignment: .trailing)
    }
    .accessibilityElement(children: .ignore).accessibilityLabel(Fmt.spoken(rate))
  }
}

/// systemSmall; also the StandBy layout. StandBy hides the container background, so type grows and the glass is dropped.
struct MarketsSmall: View {
  let rates: [WRate]
  let stale: Bool
  let standBy: Bool
  var body: some View {
    VStack(alignment: .leading, spacing: standBy ? 8 : 6) {
      HStack(spacing: 5) {
        Mark(size: 14)
        Text(L10n.t("markets.name")).font(.system(.caption, design: .serif).weight(.bold)).foregroundStyle(T.text1)
        Spacer(minLength: 0)
        if stale { Image(systemName: "clock.badge.exclamationmark").font(.caption2).foregroundStyle(T.text3).accessibilityLabel(L10n.t("markets.stale")) }
      }
      Spacer(minLength: 0)
      ForEach(rates, id: \.code) { r in
        if !standBy && r.code != rates.first?.code { Rectangle().fill(T.border.opacity(0.8)).frame(height: 0.5) }
        RateRow(rate: r, big: false)
      }
      Spacer(minLength: 0)
    }
    .padding(14)
  }
}

struct MarketsMedium: View {
  let data: WMarkets
  let stale: Bool
  var body: some View {
    VStack(alignment: .leading, spacing: 8) {
      WidgetTitle(text: L10n.t("markets.name"))
      HStack(spacing: 0) {
        ForEach(Array(data.rates.enumerated()), id: \.element.code) { i, r in
          if i > 0 { Rectangle().fill(T.border.opacity(0.8)).frame(width: 0.5).padding(.vertical, 8) }
          VStack(spacing: 3) {
            Text(r.label).font(.caption.weight(.semibold)).foregroundStyle(T.text2).lineLimit(1)
            Text(Fmt.value(r.value)).font(.system(.title2, design: .serif).weight(.bold)).foregroundStyle(T.text1).lineLimit(1).minimumScaleFactor(0.7)
            Text(Fmt.change(r.changePct)).font(.caption.weight(.semibold)).foregroundStyle(T.text2).lineLimit(1)
          }
          .frame(maxWidth: .infinity)
          .accessibilityElement(children: .ignore).accessibilityLabel(Fmt.spoken(r))
        }
      }
      .padding(.vertical, 8).glassRow(radius: 16).frame(maxHeight: .infinity)
      HStack(spacing: 8) {
        Text(stale ? L10n.t("markets.stale") : (data.asOfDate.map { "\(L10n.t("asOf")) \(Fmt.clock($0))" } ?? ""))
          .font(.caption2).foregroundStyle(T.text3).lineLimit(1)
        Spacer(minLength: 0)
        BriefButton(url: data.briefURL, compact: true)
      }
    }
    .padding(14)
  }
}

struct MarketsInline: View {
  let rates: [WRate]
  var body: some View {
    Text(rates.prefix(2).map { "\($0.code == "XAU" ? "Au" : $0.code) \(Fmt.value($0.value))" }.joined(separator: " · "))
  }
}

struct MarketsRect: View {
  let rates: [WRate]
  var body: some View {
    VStack(alignment: .leading, spacing: 1) {
      ForEach(rates, id: \.code) { r in
        HStack(spacing: 4) {
          Text(r.code == "XAU" ? "Au" : r.code).font(.caption2.weight(.bold)).widgetAccentable().frame(width: 26, alignment: .leading)
          Text(Fmt.value(r.value)).font(.system(.footnote, design: .serif).weight(.semibold))
          Spacer(minLength: 0)
          Text(Fmt.change(r.changePct)).font(.caption2)
        }
        .accessibilityElement(children: .ignore).accessibilityLabel(Fmt.spoken(r))
      }
    }.frame(maxWidth: .infinity, alignment: .leading)
  }
}

struct MarketsCircular: View {
  let rate: WRate
  var body: some View {
    ZStack {
      AccessoryWidgetBackground()
      VStack(spacing: 0) {
        Text(rate.code == "XAU" ? "Au" : rate.code).font(.system(size: 11, weight: .bold)).widgetAccentable()
        Text(Fmt.value(rate.value)).font(.system(size: 15, weight: .bold, design: .serif)).minimumScaleFactor(0.6).lineLimit(1)
      }
    }
    .accessibilityElement(children: .ignore).accessibilityLabel(Fmt.spoken(rate))
  }
}

// MARK: Briefing ("Günün Özeti") views

struct BriefingView: View {
  let entry: BriefingEntry
  @Environment(\.widgetFamily) private var family
  @Environment(\.showsWidgetContainerBackground) private var showsBackground

  private var isAccessory: Bool { [.accessoryInline, .accessoryRectangular, .accessoryCircular].contains(family) }
  private var data: WBriefing { entry.data ?? WBriefing(edition: nil, title: nil, items: []) }

  var body: some View {
    content
      .dynamicTypeSize(...DynamicTypeSize.accessibility1)
      .redacted(reason: entry.isPlaceholder ? .placeholder : [])
      .containerBackground(for: .widget) { if isAccessory { Color.clear } else { AdaBackground() } }
      .widgetURL(data.briefURL)
  }

  @ViewBuilder private var content: some View {
    switch family {
    case .systemMedium: BriefingMedium(data: data)
    case .accessoryInline: Text(data.items.first.map { "\(L10n.t("brief")): \($0.headline)" } ?? L10n.t("brief"))
    case .accessoryRectangular: BriefingRect(data: data)
    case .accessoryCircular: BriefingCircular(data: data)
    default: BriefingSmall(data: data, standBy: !showsBackground)
    }
  }
}

struct BriefingSmall: View {
  let data: WBriefing
  let standBy: Bool
  var body: some View {
    VStack(alignment: .leading, spacing: 6) {
      HStack(spacing: 5) {
        Image(systemName: data.editionSymbol).font(.caption.weight(.bold)).foregroundStyle(T.brand).widgetAccentable().accessibilityHidden(true)
        Text(data.edition == nil ? L10n.t("brief") : data.editionLabel).font(.system(.caption, design: .serif).weight(.bold)).foregroundStyle(T.text1).lineLimit(1)
        Spacer(minLength: 0)
      }
      if let first = data.items.first {
        Text(first.headline).font(.system(standBy ? .headline : .subheadline, design: .serif).weight(.semibold)).foregroundStyle(T.text1)
          .lineLimit(standBy ? 5 : 4).minimumScaleFactor(0.85).multilineTextAlignment(.leading).frame(maxWidth: .infinity, alignment: .leading)
      } else {
        Text(L10n.t("brief.none")).font(.footnote).foregroundStyle(T.text2).frame(maxWidth: .infinity, alignment: .leading)
      }
      Spacer(minLength: 0)
      BriefButton(url: data.briefURL, compact: true)
    }
    .padding(14)
  }
}

struct BriefingMedium: View {
  let data: WBriefing
  var body: some View {
    VStack(alignment: .leading, spacing: 8) {
      HStack(spacing: 5) {
        Mark(size: 14)
        Text(AdaGenerated.brand).font(.system(.caption, design: .serif).weight(.bold)).foregroundStyle(T.text1)
        Text(data.edition == nil ? L10n.t("brief") : data.editionLabel).font(.caption.weight(.semibold)).foregroundStyle(T.text2).lineLimit(1)
        Spacer(minLength: 0)
        BriefButton(url: data.briefURL, compact: true)
      }
      VStack(spacing: 0) {
        if data.items.isEmpty {
          Text(L10n.t("brief.none")).font(.footnote).foregroundStyle(T.text2).frame(maxWidth: .infinity, maxHeight: .infinity)
        } else {
          ForEach(Array(data.items.enumerated()), id: \.offset) { i, it in
            if i > 0 { Rectangle().fill(T.border.opacity(0.8)).frame(height: 0.5) }
            Link(destination: it.url) {
              HStack(alignment: .center, spacing: 8) {
                Text("\(i + 1)").font(.system(.title3, design: .serif).weight(.bold)).foregroundStyle(T.brand).widgetAccentable().frame(width: 18)
                Text(it.headline).font(.system(.footnote, design: .serif).weight(.semibold)).foregroundStyle(T.text1)
                  .lineLimit(2).minimumScaleFactor(0.85).multilineTextAlignment(.leading).frame(maxWidth: .infinity, alignment: .leading)
              }
              .frame(maxWidth: .infinity, maxHeight: .infinity)
            }
          }
        }
      }
      .padding(.horizontal, 10).padding(.vertical, 3).glassRow(radius: 16).frame(maxHeight: .infinity)
    }
    .padding(14)
  }
}

struct BriefingRect: View {
  let data: WBriefing
  var body: some View {
    VStack(alignment: .leading, spacing: 1) {
      HStack(spacing: 4) {
        Image(systemName: "newspaper.fill").font(.caption2).widgetAccentable().accessibilityHidden(true)
        Text(L10n.t("brief")).font(.caption2.weight(.bold)).widgetAccentable()
      }
      if data.items.isEmpty {
        Text(L10n.t("brief.none")).font(.caption2).lineLimit(2)
      } else {
        // heading plus one headline: the Lock Screen rectangle fits about four lines
        ForEach(Array(data.items.prefix(1).enumerated()), id: \.offset) { _, it in
          Text(it.headline).font(.system(.caption, design: .serif).weight(.semibold)).lineLimit(3).minimumScaleFactor(0.9)
        }
      }
    }.frame(maxWidth: .infinity, alignment: .leading)
  }
}

struct BriefingCircular: View {
  let data: WBriefing
  var body: some View {
    ZStack {
      AccessoryWidgetBackground()
      VStack(spacing: 1) {
        Image(systemName: data.editionSymbol).font(.system(size: 17, weight: .bold)).widgetAccentable()
        Text(L10n.t("brief.short")).font(.system(size: 10, weight: .bold)).minimumScaleFactor(0.6).lineLimit(1)
      }
    }
    .accessibilityLabel(L10n.t("brief"))
  }
}

// MARK: widgets

struct AdaMarketsWidget: Widget {
  static let kind = "AdaMarkets"
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: Self.kind, provider: MarketsProvider()) { entry in MarketsView(entry: entry) }
      .configurationDisplayName(L10n.t("markets.name"))
      .description(L10n.t("markets.desc"))
      .supportedFamilies([.systemSmall, .systemMedium, .accessoryRectangular, .accessoryInline, .accessoryCircular])
      .contentMarginsDisabled()
  }
}

struct AdaBriefingWidget: Widget {
  static let kind = "AdaBriefing"
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: Self.kind, provider: BriefingProvider()) { entry in BriefingView(entry: entry) }
      .configurationDisplayName(L10n.t("brief"))
      .description(L10n.t("brief.desc"))
      .supportedFamilies([.systemSmall, .systemMedium, .accessoryRectangular, .accessoryInline, .accessoryCircular])
      .contentMarginsDisabled()
  }
}
