import Foundation

/// What a card can show of a summary that is still streaming in: the prompt promises four
/// lines (intro, then three bullets), so the text so far is split on newlines and the last,
/// usually unfinished, line is shown as-is. Mirrors `partialSummary` in the web's
/// lib/summaryStream.ts, including the stray-marker stripping the API's parser does.
nonisolated struct PartialSummary: Sendable, Equatable {
    var intro: String?
    var bullets: [String]

    // A computed regex rather than a stored one: `Regex` isn't Sendable, and four short lines per
    // call make the rebuild free.
    private static var decoration: Regex<Substring> { /^(?:(?:[-•*–—]|\d+[.)])\s+|(?:intro|bullet\s*\d)\s*:\s*)/.ignoresCase() }

    init(intro: String?, bullets: [String]) {
        self.intro = intro
        self.bullets = bullets
    }

    init(text: String) {
        let lines = text.split(separator: "\n", omittingEmptySubsequences: false)
            .map { Self.strip(String($0).trimmingCharacters(in: .whitespaces)) }
            .filter { !$0.isEmpty }
        intro = lines.first
        bullets = Array(lines.dropFirst().prefix(3))
    }

    private static func strip(_ line: String) -> String {
        guard let match = line.firstMatch(of: decoration) else { return line }
        return String(line[match.range.upperBound...]).trimmingCharacters(in: .whitespaces)
    }
}
