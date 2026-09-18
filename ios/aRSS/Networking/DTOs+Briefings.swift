import Foundation

nonisolated struct BriefingIssue: Codable, Sendable, Hashable {
    var code: String
    var message: String
    var retryable: Bool
}
nonisolated struct BriefingSettings: Codable, Sendable, Hashable {
    var enabled: Bool
    var active: Bool
    var configured: Bool
    var validation: String
    var validatedAt: Date?
    var error: BriefingIssue?
}
nonisolated struct BriefingArticle: Codable, Sendable, Hashable, Identifiable {
    var entryId: String
    var sourceId: String
    var sourceTitle: String
    var title: String
    var url: String
    var receivedAt: Date? = nil
    var briefedAt: Date? = nil
    var id: String { entryId }
    var publisherURL: URL? { URL(string: url).flatMap { ["https", "http"].contains($0.scheme ?? "") ? $0 : nil } }
}
nonisolated struct BriefingBullet: Codable, Sendable, Hashable {
    var text: String
    var entryId: String
}
nonisolated struct Briefing: Codable, Sendable, Hashable, Identifiable {
    var id: String
    var subject: String
    var title: String
    var paragraph: String
    var bullets: [BriefingBullet]
    var articles: [BriefingArticle]
    var provider: String
    var model: String
    var generatedAt: Date
    var isRead: Bool
    var sourceCount: Int { Set(articles.map(\.sourceId)).count }
    func source(for bullet: BriefingBullet) -> BriefingArticle? { articles.first { $0.entryId == bullet.entryId } }
}
nonisolated struct BriefingPage: Codable, Sendable, Hashable { var items: [Briefing]; var nextCursor: String? }
nonisolated struct BriefingArticlePage: Codable, Sendable, Hashable { var items: [BriefingArticle]; var nextCursor: String? }
nonisolated struct BriefingCounts: Codable, Sendable, Hashable {
    var candidates: Int; var created: Int; var vague: Int; var promotional: Int; var deferred: Int; var failed: Int
}
nonisolated struct BriefingRun: Codable, Sendable, Hashable {
    var id: String; var status: String; var phase: String; var counts: BriefingCounts
    var startedAt: Date?; var finishedAt: Date?; var error: BriefingIssue?
    var isActive: Bool { status == "queued" || status == "running" }
}
nonisolated struct BriefingStatus: Codable, Sendable, Hashable {
    var settings: BriefingSettings; var run: BriefingRun?; var unreadCount: Int
    var vagueCount: Int; var promotionalCount: Int; var nextRunAt: Date?
}
nonisolated struct BriefingGenerateResponse: Codable, Sendable, Hashable { var runId: String }
nonisolated struct UpdateBriefingSettingsRequest: Encodable, Sendable { var enabled: Bool }
nonisolated struct BriefingReadRequest: Encodable, Sendable { var isRead: Bool }
nonisolated enum BriefingsSection: String, CaseIterable, Identifiable, Sendable {
    case briefings, vague, promotional
    var id: String { rawValue }
    var label: String { rawValue.capitalized }
}
