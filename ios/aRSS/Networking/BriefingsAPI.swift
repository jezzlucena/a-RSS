import Foundation

extension Endpoints {
    static func briefings(unreadOnly: Bool, cursor: String?) -> APIRequest {
        var query = [URLQueryItem(name: "limit", value: String(pageLimit))]
        if unreadOnly { query.append(.init(name: "unread", value: "1")) }
        if let cursor { query.append(.init(name: "cursor", value: cursor)) }
        return .get("/briefings", query: query)
    }
    static func briefingArticles(bucket: BriefingsSection, cursor: String?) -> APIRequest {
        var query = [URLQueryItem(name: "bucket", value: bucket.rawValue), .init(name: "limit", value: String(pageLimit))]
        if let cursor { query.append(.init(name: "cursor", value: cursor)) }
        return .get("/briefings/articles", query: query)
    }
    static func briefing(id: String) -> APIRequest { .get("/briefings/\(id)") }
    static var briefingStatus: APIRequest { .get("/briefings/status") }
    static var generateBriefings: APIRequest { .post("/briefings/generate") }
    static var testBriefingConnection: APIRequest { .post("/me/llm/test") }
    static func setBriefingRead(id: String, isRead: Bool) throws -> APIRequest { try .put("/briefings/\(id)/read", body: BriefingReadRequest(isRead: isRead)) }
    static func updateBriefingSettings(enabled: Bool) throws -> APIRequest { try .put("/me/briefings", body: UpdateBriefingSettingsRequest(enabled: enabled)) }
}
extension LiveARSSAPI {
    func briefings(unreadOnly: Bool, cursor: String?) async throws -> BriefingPage { try await client.send(Endpoints.briefings(unreadOnly: unreadOnly, cursor: cursor)) }
    func briefingArticles(bucket: BriefingsSection, cursor: String?) async throws -> BriefingArticlePage { try await client.send(Endpoints.briefingArticles(bucket: bucket, cursor: cursor)) }
    func briefing(id: String) async throws -> Briefing { try await client.send(Endpoints.briefing(id: id)) }
    func briefingStatus() async throws -> BriefingStatus { try await client.send(Endpoints.briefingStatus) }
    func generateBriefings() async throws -> BriefingGenerateResponse { try await client.send(Endpoints.generateBriefings) }
    func testBriefingConnection() async throws -> BriefingGenerateResponse { try await client.send(Endpoints.testBriefingConnection) }
    func setBriefingRead(id: String, isRead: Bool) async throws -> Bool {
        let result: SetEntryReadResponse = try await client.send(Endpoints.setBriefingRead(id: id, isRead: isRead))
        return result.isRead
    }
    func updateBriefingSettings(enabled: Bool) async throws -> BriefingSettings { try await client.send(Endpoints.updateBriefingSettings(enabled: enabled)) }
}
