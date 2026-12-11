import AppIntents
import WidgetKit

/// What the widget shows. "district" uses the district the user follows in the app (written to the App Group).
enum ScopeOption: String, AppEnum {
  case top, gundem, ekonomi, spor, teknoloji, yasam, dunya, district

  static let typeDisplayRepresentation = TypeDisplayRepresentation(name: "Haberler")
  static let caseDisplayRepresentations: [ScopeOption: DisplayRepresentation] = [
    .top: "Öne çıkanlar",
    .gundem: "Gündem",
    .ekonomi: "Ekonomi",
    .spor: "Spor",
    .teknoloji: "Teknoloji",
    .yasam: "Yaşam",
    .dunya: "Dünya",
    .district: "İlçem",
  ]

  var label: String {
    switch self {
    case .top: return L10n.t("scope.top")
    case .district: return L10n.t("scope.district")
    default: return L10n.t("scope.\(rawValue)")
    }
  }
}

struct ScopeIntent: WidgetConfigurationIntent {
  static let title: LocalizedStringResource = "Haberler"
  static let description = IntentDescription("Widget'ta hangi haberlerin gösterileceğini seç.")

  @Parameter(title: "Kapsam", default: .top)
  var scope: ScopeOption

  init() {}
  init(scope: ScopeOption) { self.scope = scope }
}

/// Small widget: tap the chevron to move to the next headline without opening the app (iOS 17 interactive widgets).
struct NextStoryIntent: AppIntent {
  static let title: LocalizedStringResource = "Sonraki haber"
  static let isDiscoverable = false

  func perform() async throws -> some IntentResult {
    Store.cursor += 1
    return .result()
  }
}
