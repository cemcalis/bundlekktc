import SwiftUI
import WidgetKit

@main
struct AdaWidgetBundle: WidgetBundle {
  var body: some Widget {
    AdaTopNewsWidget()
    AdaMarketsWidget()
    AdaBriefingWidget()
  }
}

/// One configurable widget for every family: small (one headline, tap = next), medium (3), large (5 with thumbnails),
/// Lock Screen inline / rectangular / circular. The user picks the scope (top, a category, "my district").
struct AdaTopNewsWidget: Widget {
  static let kind = "AdaTopNews"

  var body: some WidgetConfiguration {
    AppIntentConfiguration(kind: Self.kind, intent: ScopeIntent.self, provider: AdaProvider()) { entry in
      AdaWidgetView(entry: entry)
    }
    .configurationDisplayName(L10n.t("gallery.name"))
    .description(L10n.t("gallery.desc"))
    .supportedFamilies([
      .systemSmall, .systemMedium, .systemLarge,
      .accessoryInline, .accessoryRectangular, .accessoryCircular,
    ])
    .contentMarginsDisabled()
  }
}
