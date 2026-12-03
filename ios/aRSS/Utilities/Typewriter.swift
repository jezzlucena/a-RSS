import Foundation
import Observation

/// The pacing rule shared with the web (`charsToReveal` in lib/typewriter.ts): model text arrives
/// in bursts of whole words, and this turns them into an even flow of letters.
nonisolated enum TypewriterPace {
    /// The steady pace when the display is keeping up with the model.
    static let baseCharactersPerSecond = 60.0
    /// A backlog is cleared in about this long, so the display never trails the model by much more.
    static let catchUpSeconds = 0.6
    /// A stalled run loop must not dump a paragraph at once.
    static let maxTickSeconds = 0.1

    /// How many characters (fractional) to reveal after `elapsed` seconds.
    static func charactersToReveal(backlog: Double, elapsed: TimeInterval) -> Double {
        guard backlog > 0, elapsed > 0 else { return 0 }
        let rate = max(baseCharactersPerSecond, backlog / catchUpSeconds)
        return min(backlog, rate * elapsed)
    }
}

extension PartialSummary {
    /// Characters in the summary, counted the way `revealed(_:)` spends them (no separators).
    var length: Int { (intro?.count ?? 0) + bullets.reduce(0) { $0 + $1.count } }

    /// The first `count` characters, spent on the intro and then on each bullet in turn. A bullet
    /// appears only once it has a character to show, so its dash never leads the text.
    func revealed(_ count: Int) -> PartialSummary {
        var left = max(0, count)
        func take(_ text: String) -> String {
            let part = String(text.prefix(left))
            left -= part.count
            return part
        }
        let shownIntro = intro.map(take).flatMap { $0.isEmpty ? nil : $0 }
        var shownBullets: [String] = []
        for bullet in bullets {
            guard left > 0 else { break }
            shownBullets.append(take(bullet))
        }
        return PartialSummary(intro: shownIntro, bullets: shownBullets)
    }
}

/// How much of a summary is on screen while it is being typed out (the web's `useTypewriter`).
/// Typing starts when text is streaming in and keeps going after the stream ends until the
/// display has caught up, so the stored summary finishes being typed instead of snapping into
/// place. Content that was never streamed is shown whole, as is everything under Reduce Motion.
@Observable
final class SummaryTypewriter {
    /// Characters revealed so far; nil when nothing is being typed and the whole summary shows.
    private(set) var revealed: Int?

    private var position = 0.0
    private var total = 0
    private var streaming = false
    private var ticker: Task<Void, Never>?
    /// Off in unit tests, which drive `advance(by:)` themselves.
    private let ticks: Bool

    init(ticks: Bool = true) {
        self.ticks = ticks
    }

    /// Called whenever the summary's length or the streaming state changes. A total that shrinks
    /// (the server reset the attempt, or the request failed) pulls the display back.
    func update(total: Int, streaming: Bool, reduceMotion: Bool) {
        self.total = total
        self.streaming = streaming
        if reduceMotion {
            stop()
        } else if revealed == nil {
            guard streaming, total > 0 else { return }
            position = 0
            revealed = 0
            start()
        } else if position > Double(total) {
            position = Double(total)
            revealed = total
        }
    }

    /// One step of typing. Ends the run once caught up with nothing more coming.
    func advance(by elapsed: TimeInterval) {
        guard revealed != nil else { return }
        let backlog = Double(total) - position
        if backlog <= 0, !streaming {
            stop()
            return
        }
        position += TypewriterPace.charactersToReveal(backlog: backlog, elapsed: elapsed)
        revealed = Int(position)
    }

    /// What to draw: `full` cut to the revealed length. Before the first `update` of a streaming
    /// run reaches this object the answer is nothing, so the first chunk never flashes in whole.
    func shown(_ full: PartialSummary, streaming: Bool, reduceMotion: Bool) -> PartialSummary {
        guard let count = revealed ?? (streaming && !reduceMotion ? 0 : nil) else { return full }
        return full.revealed(count)
    }

    var isTyping: Bool { revealed != nil }

    private func start() {
        guard ticks, ticker == nil else { return }
        ticker = Task { [weak self] in
            let clock = ContinuousClock()
            var last = clock.now
            while true {
                try? await Task.sleep(for: .milliseconds(16))
                if Task.isCancelled { return }
                let now = clock.now
                let step = now - last
                last = now
                let seconds = Double(step.components.seconds) + Double(step.components.attoseconds) / 1e18
                guard let self, self.revealed != nil else { return }
                self.advance(by: min(seconds, TypewriterPace.maxTickSeconds))
            }
        }
    }

    private func stop() {
        revealed = nil
        position = 0
        ticker?.cancel()
        ticker = nil
    }
}
