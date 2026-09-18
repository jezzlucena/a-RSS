import Foundation

/// Destinations pushed onto the regular-width detail stack (the web's /sources, /categories,
/// /settings pages). On compact width these are tabs instead.
enum Route: Hashable {
    case briefings
    case sources
    case categories
    case settings
}

enum CompactTab: Hashable {
    case feed, briefings, sources, categories, settings
}

/// Navigation state shared between the scaffold, the sidebar and the feed toolbar, so a row in
/// the Sources tab can switch to the Feed tab, and the sidebar can push manager screens.
@Observable
final class AppNavigation {
    var tab: CompactTab = .feed
    var detailPath: [Route] = []

    func open(_ route: Route, compact: Bool) {
        if compact {
            tab = switch route {
            case .briefings: .briefings
            case .sources: .sources
            case .categories: .categories
            case .settings: .settings
            }
        } else {
            detailPath = [route]
        }
    }

    func showFeed(compact: Bool) {
        if compact { tab = .feed } else { detailPath = [] }
    }

    /// The wordmark: back to the All Sources feed, closing Settings or an open article.
    func goHome(feed: FeedStore, compact: Bool) {
        showFeed(compact: compact)
        feed.select(.all)
    }

    /// The gear button and ⌘, work as a toggle: open Settings, or close it if it's showing.
    func toggleSettings(compact: Bool) {
        if compact {
            tab = tab == .settings ? .feed : .settings
        } else if detailPath.last == .settings {
            detailPath.removeLast()
        } else {
            detailPath = [.settings]
        }
    }
}
