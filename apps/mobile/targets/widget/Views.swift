import AppIntents
import SwiftUI
import WidgetKit

// MARK: tokens (asset-catalog colorsets generated from packages/design-tokens by expo-target.config.js)

private let knownCategories: Set<String> = ["gundem", "siyaset", "ekonomi", "spor", "teknoloji", "yasam", "magazin", "dunya"]
private func cat(_ id: String) -> String { knownCategories.contains(id) ? id : "gundem" }

enum T {
  static let bg = Color("AdaBg")
  static let surface = Color("AdaSurface")
  static let text1 = Color("AdaText1")
  static let text2 = Color("AdaText2")
  static let text3 = Color("AdaText3")
  static let brand = Color("AdaBrand")
  static let accent = Color("AdaAccent")
  static let breaking = Color("AdaBreaking")
  static let onBreaking = Color("AdaOnBreaking")
  static let border = Color("AdaBorder")
  static func catSoft(_ id: String) -> Color { Color("AdaCat_\(cat(id))_soft") }
  static func catText(_ id: String) -> Color { Color("AdaCat_\(cat(id))_text") }
  static func catFill(_ id: String) -> Color { Color("AdaCat_\(cat(id))_fill") }
}

/// Widget backdrop: pure white / pure black with one neutral sheen (lit from the top-end on black, a faint shade bottom-start on white). No colour wash.
struct AdaBackground: View {
  @Environment(\.colorScheme) private var scheme
  var body: some View {
    ZStack {
      T.bg
      RadialGradient(colors: [Color.white.opacity(scheme == .dark ? 0.10 : 0), .clear], center: .topTrailing, startRadius: 4, endRadius: 230)
      RadialGradient(colors: [Color.black.opacity(scheme == .dark ? 0 : 0.035), .clear], center: .bottomLeading, startRadius: 4, endRadius: 210)
    }
  }
}

/// Frosted row: translucent surface plus a lit hairline; solid when Reduce Transparency is on.
struct GlassRow: ViewModifier {
  @Environment(\.accessibilityReduceTransparency) private var reduce
  @Environment(\.widgetRenderingMode) private var mode
  var radius: CGFloat = 14
  func body(content: Content) -> some View {
    let shape = RoundedRectangle(cornerRadius: radius, style: .continuous)
    if mode == .fullColor {
      content
        .background(shape.fill(T.surface.opacity(reduce ? 1 : 0.72)))
        .overlay(shape.strokeBorder(T.border.opacity(0.7), lineWidth: 0.5))
    } else {
      content
    }
  }
}
extension View { func glassRow(radius: CGFloat = 14) -> some View { modifier(GlassRow(radius: radius)) } }

// MARK: small pieces

struct Mark: View {
  var size: CGFloat = 14
  var body: some View {
    Image("AdaMark").renderingMode(.template).resizable().scaledToFit()
      .frame(width: size, height: size).foregroundStyle(T.brand).widgetAccentable()
      .accessibilityHidden(true)
  }
}

struct Chip: View {
  let item: WItem
  var body: some View {
    if item.breaking {
      Text(L10n.t("breaking"))
        .font(.caption2.weight(.heavy))
        .padding(.horizontal, 7).padding(.vertical, 2)
        .background(Capsule().fill(T.breaking)).foregroundStyle(T.onBreaking)
    } else {
      Text(item.categoryLabel)
        .font(.caption2.weight(.semibold))
        .padding(.horizontal, 7).padding(.vertical, 2)
        .background(Capsule().fill(T.catSoft(item.category))).foregroundStyle(T.catText(item.category))
        .lineLimit(1)
    }
  }
}

struct Thumb: View {
  let image: UIImage?
  let item: WItem
  var size: CGFloat
  @Environment(\.widgetRenderingMode) private var mode
  var body: some View {
    let shape = RoundedRectangle(cornerRadius: size * 0.24, style: .continuous)
    Group {
      if let image {
        Image(uiImage: image).resizable().accentedDesaturated().scaledToFill()
      } else {
        // no photo: category wash with the brand mark, never an empty hole
        ZStack { T.catFill(item.category).opacity(0.9); Image("AdaMark").renderingMode(.template).resizable().scaledToFit().padding(size * 0.26).foregroundStyle(.white.opacity(0.85)) }
      }
    }
    .frame(width: size, height: size).clipShape(shape)
    .overlay(shape.strokeBorder(T.border.opacity(0.6), lineWidth: 0.5))
    .accessibilityHidden(true)
  }
}

private var briefURL: URL { URL(string: "\(AdaGenerated.scheme)://ozet") ?? URL(string: "\(AdaGenerated.scheme)://")! }

private func metaLine(_ item: WItem, now: Date) -> String {
  let ago = L10n.ago(item.date, now: now)
  return ago.isEmpty ? item.source : "\(item.source) · \(ago)"
}

extension Image {
  /// Tinted (accented) Home Screen mode: show photos desaturated so the system tint reads cleanly (iOS 18+; no-op before).
  @ViewBuilder func accentedDesaturated() -> some View {
    if #available(iOS 18.0, *) { widgetAccentedRenderingMode(.accentedDesaturated) } else { self }
  }
}

private extension Font {
  static func headline(_ style: Font.TextStyle) -> Font { .system(style, design: .serif).weight(.semibold) }
}

// MARK: root

struct AdaWidgetView: View {
  let entry: AdaEntry
  @Environment(\.widgetFamily) private var family

  private var items: [WItem] { entry.top?.items ?? [] }
  private var isAccessory: Bool { [.accessoryInline, .accessoryRectangular, .accessoryCircular].contains(family) }

  var body: some View {
    content
      .dynamicTypeSize(...DynamicTypeSize.accessibility1)
      .redacted(reason: entry.isPlaceholder ? .placeholder : [])
      .containerBackground(for: .widget) {
        if isAccessory { Color.clear } else { AdaBackground() }
      }
      .widgetURL(items.first?.url ?? URL(string: "\(AdaGenerated.scheme)://"))
  }

  @ViewBuilder private var content: some View {
    if items.isEmpty {
      EmptyWidget(family: family)
    } else {
      switch family {
      case .systemSmall: SmallView(entry: entry)
      case .systemMedium: MediumView(entry: entry)
      case .systemLarge, .systemExtraLarge: LargeView(entry: entry)
      case .accessoryInline: InlineView(entry: entry)
      case .accessoryRectangular: RectView(entry: entry)
      case .accessoryCircular: CircularView(entry: entry)
      default: SmallView(entry: entry)
      }
    }
  }
}

struct EmptyWidget: View {
  let family: WidgetFamily
  var body: some View {
    switch family {
    case .accessoryInline:
      Text(L10n.t("empty.title"))
    case .accessoryCircular:
      ZStack { AccessoryWidgetBackground(); Mark(size: 22) }
    case .accessoryRectangular:
      VStack(alignment: .leading, spacing: 2) {
        Text(AdaGenerated.brand).font(.caption.bold()).widgetAccentable()
        Text(L10n.t("empty.sub")).font(.caption2)
      }.multilineTextAlignment(.leading).frame(maxWidth: .infinity, alignment: .leading)
    default:
      VStack(spacing: 8) {
        Mark(size: 26)
        Text(L10n.t("empty.title")).font(.headline(.subheadline)).foregroundStyle(T.text1).multilineTextAlignment(.center)
        Text(L10n.t("empty.sub")).font(.caption).foregroundStyle(T.text2).multilineTextAlignment(.center)
      }
      .padding(16).frame(maxWidth: .infinity, maxHeight: .infinity)
    }
  }
}

// MARK: Home Screen

struct SmallView: View {
  let entry: AdaEntry
  var body: some View {
    let items = entry.top?.items ?? []
    let idx = items.isEmpty ? 0 : ((entry.cursor % items.count) + items.count) % items.count
    let item = items[idx]
    VStack(alignment: .leading, spacing: 6) {
      HStack(spacing: 5) {
        Mark(size: 14)
        Text(AdaGenerated.brand).font(.system(.caption, design: .serif).weight(.bold)).foregroundStyle(T.text1)
        Spacer(minLength: 0)
        BriefButton(url: briefURL, compact: true, iconOnly: true)
        if items.count > 1 {
          Button(intent: NextStoryIntent()) {
            Image(systemName: "chevron.forward.circle.fill").font(.title3).foregroundStyle(T.brand).widgetAccentable()
          }
          .buttonStyle(.plain)
          .accessibilityLabel(L10n.t("next"))
        }
      }
      Chip(item: item)
      Text(item.title)
        .font(.headline(.subheadline)).foregroundStyle(T.text1)
        .lineLimit(5).minimumScaleFactor(0.85).multilineTextAlignment(.leading).frame(maxWidth: .infinity, alignment: .leading)
      Spacer(minLength: 0)
      HStack(spacing: 4) {
        Text(metaLine(item, now: entry.date)).font(.caption2).foregroundStyle(T.text3).lineLimit(1)
        Spacer(minLength: 0)
        if items.count > 1 {
          HStack(spacing: 3) {
            ForEach(0..<min(items.count, 4), id: \.self) { i in
              Circle().fill(i == idx ? T.brand : T.text3.opacity(0.4)).frame(width: 4, height: 4)
            }
          }.accessibilityHidden(true)
        }
      }
    }
    .padding(14)
    .widgetURL(item.url)
  }
}

struct MediumView: View {
  let entry: AdaEntry
  var body: some View {
    let items = entry.top?.items ?? []
    let lead = items[0]
    HStack(alignment: .top, spacing: 12) {
      Link(destination: lead.url) {
        VStack(alignment: .leading, spacing: 6) {
          HStack(spacing: 5) {
            Mark(size: 14)
            Text(AdaGenerated.brand).font(.system(.caption, design: .serif).weight(.bold)).foregroundStyle(T.text1)
            Spacer(minLength: 0)
            BriefButton(url: briefURL, compact: true, iconOnly: true)
          }
          Chip(item: lead)
          Text(lead.title).font(.headline(.subheadline)).foregroundStyle(T.text1)
            .lineLimit(4).minimumScaleFactor(0.85).multilineTextAlignment(.leading).frame(maxWidth: .infinity, alignment: .leading)
          Spacer(minLength: 0)
          Text(metaLine(lead, now: entry.date)).font(.caption2).foregroundStyle(T.text3).lineLimit(1)
        }
      }
      .multilineTextAlignment(.leading).frame(maxWidth: .infinity, alignment: .leading)

      VStack(spacing: 0) {
        ForEach(Array(items.dropFirst().prefix(2).enumerated()), id: \.element.id) { i, it in
          if i > 0 { Rectangle().fill(T.border.opacity(0.8)).frame(height: 0.5) }
          Link(destination: it.url) {
            HStack(alignment: .center, spacing: 8) {
              VStack(alignment: .leading, spacing: 3) {
                Text(it.breaking ? L10n.t("breaking") : "\(it.categoryLabel) · \(L10n.ago(it.date, now: entry.date))")
                  .font(.caption2.weight(.bold)).foregroundStyle(it.breaking ? T.breaking : T.catText(it.category)).lineLimit(1)
                Text(it.title).font(.system(.footnote, design: .serif).weight(.semibold)).foregroundStyle(T.text1)
                  .lineLimit(3).minimumScaleFactor(0.85).multilineTextAlignment(.leading).frame(maxWidth: .infinity, alignment: .leading)
              }
            }
            .padding(.vertical, 5)
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
          }
        }
      }
      .padding(.horizontal, 10).padding(.vertical, 6).glassRow(radius: 16)
      .frame(maxWidth: .infinity)
    }
    .padding(14)
  }
}

struct LargeView: View {
  let entry: AdaEntry
  var body: some View {
    let items = Array((entry.top?.items ?? []).prefix(5))
    VStack(alignment: .leading, spacing: 6) {
      HStack(spacing: 5) {
        Mark(size: 15)
        Text(AdaGenerated.brand).font(.system(.subheadline, design: .serif).weight(.bold)).foregroundStyle(T.text1)
        Text(entry.scope.label).font(.caption.weight(.semibold)).foregroundStyle(T.text3).lineLimit(1)
        Spacer(minLength: 0)
        if entry.stale { Image(systemName: "wifi.slash").font(.caption2).foregroundStyle(T.text3).accessibilityLabel(L10n.t("stale")) }
        if let hub = entry.top?.hubURL {
          Link(destination: hub) {
            Image(systemName: "rectangle.stack.fill").font(.system(size: 12, weight: .bold)).foregroundStyle(T.brand).widgetAccentable()
              .frame(width: 28, height: 28)
          }
          .accessibilityLabel(L10n.t("hub"))
        }
        BriefButton(url: briefURL, compact: true)
      }
      VStack(spacing: 0) {
        ForEach(Array(items.enumerated()), id: \.element.id) { i, it in
          if i > 0 { Rectangle().fill(T.border.opacity(0.8)).frame(height: 0.5) }
          Link(destination: it.url) {
            HStack(alignment: .center, spacing: 10) {
              VStack(alignment: .leading, spacing: 3) {
                HStack(spacing: 6) {
                  Chip(item: it)
                  Text(metaLine(it, now: entry.date)).font(.caption2).foregroundStyle(T.text3).lineLimit(1)
                }
                Text(it.title).font(.headline(.subheadline)).foregroundStyle(T.text1)
                  .lineLimit(2).minimumScaleFactor(0.85).multilineTextAlignment(.leading).frame(maxWidth: .infinity, alignment: .leading)
              }
              Thumb(image: it.image.flatMap { entry.thumbs[$0] }, item: it, size: 44)
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
          }
        }
      }
      .padding(.horizontal, 12).padding(.vertical, 5).glassRow(radius: 18)
      .frame(maxHeight: .infinity)
    }
    .padding(.horizontal, 14).padding(.vertical, 12)
  }
}

// MARK: Lock Screen

struct InlineView: View {
  let entry: AdaEntry
  var body: some View {
    let it = entry.top!.items[0]
    Text("\(it.breaking ? "\(L10n.t("breaking")) · " : "")\(it.title)")
  }
}

struct RectView: View {
  let entry: AdaEntry
  var body: some View {
    let it = entry.top!.items[0]
    VStack(alignment: .leading, spacing: 1) {
      HStack(spacing: 4) {
        Mark(size: 11)
        Text(it.breaking ? L10n.t("breaking") : AdaGenerated.brand).font(.caption2.weight(.bold)).widgetAccentable()
        Spacer(minLength: 0)
        Text(L10n.ago(it.date, now: entry.date)).font(.caption2)
      }
      Text(it.title).font(.system(.footnote, design: .serif).weight(.semibold)).lineLimit(3).minimumScaleFactor(0.9)
    }
    .multilineTextAlignment(.leading).frame(maxWidth: .infinity, alignment: .leading)
  }
}

struct CircularView: View {
  let entry: AdaEntry
  var body: some View {
    let it = entry.top!.items[0]
    ZStack {
      AccessoryWidgetBackground()
      VStack(spacing: 0) {
        Mark(size: 17)
        Text(L10n.ago(it.date, now: entry.date)).font(.system(size: 11, weight: .bold)).minimumScaleFactor(0.6).lineLimit(1)
      }
    }
  }
}
