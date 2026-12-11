import ImageIO
import SwiftUI
import UIKit
import WidgetKit

struct AdaEntry: TimelineEntry, @unchecked Sendable {
  let date: Date
  let top: WTop?
  let thumbs: [String: UIImage]
  let scope: ScopeOption
  let cursor: Int
  let stale: Bool
  let isPlaceholder: Bool
  let configuration: ScopeIntent
}

struct AdaProvider: AppIntentTimelineProvider {
  typealias Entry = AdaEntry
  typealias Intent = ScopeIntent

  func placeholder(in context: Context) -> AdaEntry {
    AdaEntry(date: Date(), top: Sample.top, thumbs: [:], scope: .top, cursor: 0, stale: false, isPlaceholder: true, configuration: ScopeIntent())
  }

  func snapshot(for configuration: ScopeIntent, in context: Context) async -> AdaEntry {
    if context.isPreview {
      return AdaEntry(date: Date(), top: Sample.top, thumbs: [:], scope: configuration.scope, cursor: 0, stale: false, isPlaceholder: false, configuration: configuration)
    }
    return await build(configuration, context).entries.first ?? placeholder(in: context)
  }

  func timeline(for configuration: ScopeIntent, in context: Context) async -> Timeline<AdaEntry> {
    await build(configuration, context)
  }

  // MARK: -

  private func count(_ family: WidgetFamily) -> Int {
    switch family {
    case .systemLarge, .systemExtraLarge: return 5
    case .systemMedium: return 3
    case .systemSmall: return 4
    default: return 1
    }
  }

  private func build(_ configuration: ScopeIntent, _ context: Context) async -> Timeline<AdaEntry> {
    let family = context.family
    let cfg = Store.config()
    let scope = configuration.scope
    let n = count(family)
    let wantImages = family == .systemMedium || family == .systemLarge || family == .systemExtraLarge
    let key = "\(scope.rawValue)-\(n)-\(wantImages ? 1 : 0)"
    let now = Date()

    var top: WTop?
    var stale = false
    if let (fresh, raw) = await Net.fetchTop(scope: scope, n: n, images: wantImages, cfg: cfg) {
      top = fresh
      Store.saveTop(raw, key: key)
    } else {
      top = Store.loadTop(key: key) ?? Store.appSnapshot().map { snap in
        var s = snap
        s.items = Array(s.items.prefix(n))
        return s
      }
      stale = top != nil
    }

    var thumbs: [String: UIImage] = [:]
    if wantImages, let items = top?.items {
      thumbs = await Net.thumbs(for: items.compactMap(\.image))
      Store.pruneThumbs()
    }

    // Same data at +0, +5, +10 min so the relative time labels keep ticking; the system reloads at +15 min.
    let cursor = Store.cursor
    let entries = [0, 5, 10].map { m in
      AdaEntry(date: now.addingTimeInterval(Double(m) * 60), top: top, thumbs: thumbs, scope: scope, cursor: cursor, stale: stale, isPlaceholder: false, configuration: configuration)
    }
    let ttl = Double(min(3600, max(600, top?.ttl ?? 900)))
    let next = now.addingTimeInterval(top == nil ? 300 : ttl)
    return Timeline(entries: entries, policy: .after(next))
  }
}

enum Net {
  static let session: URLSession = {
    let c = URLSessionConfiguration.ephemeral
    c.timeoutIntervalForRequest = 8
    c.timeoutIntervalForResource = 12
    c.waitsForConnectivity = false
    return URLSession(configuration: c)
  }()

  static func fetchTop(scope: ScopeOption, n: Int, images: Bool, cfg: AppConfig) async -> (WTop, Data)? {
    guard var comps = URLComponents(string: cfg.apiUrl + "/v1/widget/top") else { return nil }
    var q = [
      URLQueryItem(name: "n", value: String(n)),
      URLQueryItem(name: "lang", value: L10n.lang),
      URLQueryItem(name: "img", value: images ? "1" : "0"),
    ]
    switch scope {
    case .top: break
    case .district: if let d = cfg.district { q.append(URLQueryItem(name: "district", value: d)) }
    default: q.append(URLQueryItem(name: "category", value: scope.rawValue))
    }
    comps.queryItems = q
    guard let url = comps.url else { return nil }
    do {
      let (data, resp) = try await session.data(from: url)
      guard (resp as? HTTPURLResponse)?.statusCode == 200 else { return nil }
      let top = try JSONDecoder().decode(WTop.self, from: data)
      return top.items.isEmpty ? nil : (top, data)
    } catch {
      return nil
    }
  }

  /// Downloads (or reads from the shared cache) small thumbnails, downsampled so five of them stay far below the widget memory limit.
  static func thumbs(for urls: [String]) async -> [String: UIImage] {
    await withTaskGroup(of: (String, UIImage?).self) { group in
      for u in urls {
        group.addTask { (u, await thumb(u)) }
      }
      var out: [String: UIImage] = [:]
      for await (u, img) in group { if let img { out[u] = img } }
      return out
    }
  }

  private static func thumb(_ urlString: String) async -> UIImage? {
    let file = Store.thumbFile(urlString)
    if let f = file, let d = try? Data(contentsOf: f), let img = UIImage(data: d) { return img }
    guard let url = URL(string: urlString) else { return nil }
    guard let (data, resp) = try? await session.data(from: url), (resp as? HTTPURLResponse)?.statusCode == 200 else { return nil }
    guard let src = CGImageSourceCreateWithData(data as CFData, nil) else { return nil }
    let opts: [CFString: Any] = [
      kCGImageSourceCreateThumbnailFromImageAlways: true,
      kCGImageSourceCreateThumbnailWithTransform: true,
      kCGImageSourceThumbnailMaxPixelSize: 240,
    ]
    guard let cg = CGImageSourceCreateThumbnailAtIndex(src, 0, opts as CFDictionary) else { return nil }
    let img = UIImage(cgImage: cg)
    if let f = file, let jpg = img.jpegData(compressionQuality: 0.78) { try? jpg.write(to: f) }
    return img
  }
}
