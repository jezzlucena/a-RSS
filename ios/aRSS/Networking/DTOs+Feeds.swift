// Mirrors packages/shared/src/feeds.ts (plus the unread-counts shape from
// apps/api/src/controllers/feeds.ts) — keep field names and optionality identical.
import Foundation

nonisolated enum FeedOrder: String, Codable, Sendable, CaseIterable {
    case asc, desc
}

nonisolated struct FeedResponse: Decodable, Sendable {
    var entries: [Entry]
    var nextCursor: String?
    /// Unread total for the whole view, independent of pagination and of the unread filter.
    var unreadCount: Int
}

/// `GET /feeds/unread-counts`. Zero counts are omitted from the maps — treat a missing key as 0.
nonisolated struct UnreadCounts: Decodable, Sendable, Hashable {
    var all: Int
    var categories: [String: Int]
    var sources: [String: Int]

    static let empty = UnreadCounts(all: 0, categories: [:], sources: [:])

    init(all: Int, categories: [String: Int], sources: [String: Int]) {
        self.all = all
        self.categories = categories
        self.sources = sources
    }

    init(from decoder: any Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        all = try container.decodeIfPresent(Int.self, forKey: .all) ?? 0
        categories = try container.decodeIfPresent([String: Int].self, forKey: .categories) ?? [:]
        sources = try container.decodeIfPresent([String: Int].self, forKey: .sources) ?? [:]
    }

    private enum CodingKeys: String, CodingKey { case all, categories, sources }
}

nonisolated enum BulkMarkReadScope: String, Codable, Sendable, CaseIterable {
    case all, olderThan1d, olderThan7d
}

nonisolated struct BulkMarkReadRequest: Encodable, Sendable {
    var view: String
    var scope: BulkMarkReadScope
}

nonisolated struct BulkMarkReadResponse: Decodable, Sendable {
    var marked: Int
}

nonisolated struct SetEntryReadRequest: Encodable, Sendable {
    var read: Bool
}

nonisolated struct SetEntryReadResponse: Decodable, Sendable {
    var isRead: Bool
}

nonisolated struct SummarizeResponse: Decodable, Sendable, Equatable {
    var summary: EntrySummary
    var processingState: ProcessingState
}

/// `summarizeStreamEvent` in packages/shared/src/entries.ts: what `POST /entries/:id/summarize`
/// sends with `Accept: text/event-stream`. The `error` event is not a case: it is thrown as the
/// `APIError` the JSON mode would have produced, so stores handle both modes the same way.
nonisolated enum SummarizeStreamEvent: Sendable, Equatable {
    /// Model text, in order. The text so far is four lines (intro, then bullets), possibly mid-line.
    case delta(String)
    /// The attempt was abandoned and a retry starts from nothing: drop any text shown.
    case reset
    /// The stored summary; the stream ends after it.
    case summary(SummarizeResponse)

    private struct Delta: Decodable { var text: String }

    /// nil for event names this build doesn't know, so newer servers stay compatible.
    init?(_ event: ServerSentEvent) throws {
        let decoder = JSONCoding.makeDecoder()
        let data = Data(event.data.utf8)
        do {
            switch event.event {
            case "delta": self = .delta(try decoder.decode(Delta.self, from: data).text)
            case "reset": self = .reset
            case "summary": self = .summary(try decoder.decode(SummarizeResponse.self, from: data))
            case "error":
                let body = try decoder.decode(APIErrorBody.self, from: data)
                let retryable = body.retryable ?? true
                // Same status split the JSON mode uses: 503 when retrying may help, 422 when it won't.
                throw APIError.http(status: retryable ? 503 : 422, code: body.error, message: body.message ?? body.error, retryable: retryable)
            default: return nil
            }
        } catch let error as DecodingError {
            throw APIError.decoding("stream event \(event.event): \(error.localizedDescription)")
        }
    }
}

/// A summary produced on this device (Apple Foundation Models), stored via PUT /entries/:id/summary.
nonisolated struct ClientSummaryRequest: Encodable, Sendable, Hashable {
    var intro: String?
    var bullets: [String]
    var model: String
}

nonisolated struct RefreshSourcesRequest: Encodable, Sendable {
    var view: String
}
