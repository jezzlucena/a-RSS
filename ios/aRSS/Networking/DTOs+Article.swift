// Mirrors packages/shared/src/article.ts — keep field names and optionality identical.
import Foundation

nonisolated enum ArticleBlockKind: String, TolerantEnum {
    case paragraph, heading, quote, list, image, code, rule, unknown
    init(from decoder: any Decoder) throws { self = try Self.decodeTolerant(from: decoder) }
}

/// A run of text with its formatting. `href` is an absolute http(s) or mailto URL.
nonisolated struct ArticleSpan: Codable, Sendable, Hashable {
    var text: String
    var bold: Bool? = nil
    var italic: Bool? = nil
    var code: Bool? = nil
    var href: String? = nil
}

/// `depth` is 0 for a top-level item; nested lists arrive flattened into deeper items.
nonisolated struct ArticleListItem: Codable, Sendable, Hashable {
    var spans: [ArticleSpan]
    var depth: Int
}

/// One block of the article body. On the wire this is a union keyed by `type`; here it is a
/// single struct with every variant's fields optional, so a block type this build doesn't know
/// decodes as `.unknown` and is skipped instead of failing the whole entry.
nonisolated struct ArticleBlock: Codable, Sendable, Hashable {
    var type: ArticleBlockKind
    /// paragraph, heading, quote
    var spans: [ArticleSpan]? = nil
    /// heading: 2 (section) to 4
    var level: Int? = nil
    /// list
    var ordered: Bool? = nil
    var items: [ArticleListItem]? = nil
    /// image
    var url: String? = nil
    var alt: String? = nil
    var caption: String? = nil
    /// code: whitespace and line breaks are significant
    var text: String? = nil
}
