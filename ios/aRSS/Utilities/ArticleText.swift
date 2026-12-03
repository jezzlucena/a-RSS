import Foundation

/// Turns the API's article spans into styled text. The blocks arrive as structure, never as
/// HTML (see packages/shared/src/article.ts), so this is formatting only: no parsing, and the
/// only thing taken from a publisher besides words is a link target that passes `safeURL`.
nonisolated enum ArticleText {
    static func attributed(_ spans: [ArticleSpan]) -> AttributedString {
        var out = AttributedString()
        for span in spans {
            var piece = AttributedString(span.text)
            var intent: InlinePresentationIntent = []
            if span.bold == true { intent.insert(.stronglyEmphasized) }
            if span.italic == true { intent.insert(.emphasized) }
            if span.code == true { intent.insert(.code) }
            if !intent.isEmpty { piece.inlinePresentationIntent = intent }
            if let href = span.href, let url = safeURL(href) { piece.link = url }
            out.append(piece)
        }
        return out
    }

    /// The API only sends http(s) and mailto links and http(s) images; checked again here
    /// because a tap hands the URL to the system.
    static func safeURL(_ raw: String, allowMail: Bool = true) -> URL? {
        guard let url = URL(string: raw), let scheme = url.scheme?.lowercased() else { return nil }
        if scheme == "http" || scheme == "https" { return url }
        return allowMail && scheme == "mailto" ? url : nil
    }

    /// Markers for a flattened list, matching the web: top-level items of an ordered list are
    /// numbered, everything else gets the page's dash.
    static func markers(for items: [ArticleListItem], ordered: Bool) -> [String] {
        var number = 0
        return items.map { item in
            guard ordered, item.depth == 0 else { return "—" }
            number += 1
            return "\(number)."
        }
    }
}
