import Foundation
import Testing
@testable import aRSS

@Suite("Briefings")
struct BriefingsTests {
    private func makeStore(_ api: FakeARSSAPI) -> BriefingsStore { BriefingsStore(api: api, auth: AuthStore(api: api)) }
    private func sample(_ id: String = "briefing-1") -> Briefing {
        Briefing(id: id, subject: "Mission launch", title: "Mission launches", paragraph: "Two outlets report the launch.",
                 bullets: [.init(text: "Launch timing.", entryId: "a"), .init(text: "Mission goals.", entryId: "b"), .init(text: "Next steps.", entryId: "a")],
                 articles: [.init(entryId: "a", sourceId: "one", sourceTitle: "One", title: "Launch", url: "https://one.example/launch"),
                            .init(entryId: "b", sourceId: "two", sourceTitle: "Two", title: "Goals", url: "https://two.example/goals")],
                 provider: "custom", model: "test", generatedAt: Date(timeIntervalSince1970: 1_800_000_000), isRead: false)
    }
    @Test func loadsSavedBriefingsWithoutGenerating() async {
        let api = FakeARSSAPI(); api.briefingPageResult = .success(.init(items: [sample()], nextCursor: "next"))
        let store = makeStore(api)
        await store.load(); await store.refreshStatus()
        #expect(store.items.count == 1)
        #expect(store.cursor == "next")
        #expect(api.briefingGenerateCalls == 0)
        #expect(api.summarizeCalls.isEmpty)
    }
    @Test func bucketsLoadArticleRowsWithoutSummarizing() async {
        let api = FakeARSSAPI(); let store = makeStore(api)
        await store.select(.vague)
        #expect(api.briefingBucketCalls.first?.0 == .vague)
        await store.select(.promotional)
        #expect(api.briefingBucketCalls.last?.0 == .promotional)
        #expect(api.briefingGenerateCalls == 0)
        #expect(api.summarizeCalls.isEmpty)
    }
    @Test func paginationAndReadFilterUseBriefingsEndpoints() async {
        let api = FakeARSSAPI(); api.briefingPageResult = .success(.init(items: [sample()], nextCursor: "next"))
        let store = makeStore(api)
        await store.select(.briefings, unreadOnly: true); await store.load(more: true)
        #expect(api.briefingCalls.first?.0 == true)
        #expect(api.briefingCalls.last?.1 == "next")
        #expect(api.feedCalls.isEmpty)
    }
    @Test func collapseMarksOnlyTheBriefingRead() async {
        let api = FakeARSSAPI(); api.briefingPageResult = .success(.init(items: [sample()], nextCursor: nil))
        let store = makeStore(api); await store.load()
        await store.toggleExpanded("briefing-1"); await store.toggleExpanded("briefing-1")
        #expect(api.briefingReadCalls.count == 1)
        #expect(api.briefingReadCalls.first?.1 == true)
        #expect(api.readCalls.isEmpty)
    }
    @Test func explicitUnreadSurvivesCollapse() async {
        let api = FakeARSSAPI(); api.briefingPageResult = .success(.init(items: [sample()], nextCursor: nil))
        let store = makeStore(api); await store.load()
        await store.toggleExpanded("briefing-1")
        await store.setRead("briefing-1", isRead: false)
        await store.toggleExpanded("briefing-1")
        #expect(api.briefingReadCalls.count == 1)
        #expect(store.items.first?.isRead == false)
    }
    @Test func explicitActionsDoNotUseTheFeedPipeline() async {
        let api = FakeARSSAPI(); let store = makeStore(api)
        await store.generate(); await store.testConnection(); await store.setEnabled(false)
        #expect(api.briefingGenerateCalls == 1)
        #expect(api.briefingTestCalls == 1)
        #expect(api.briefingEnabledCalls == [false])
        #expect(api.refreshSourcesCalls.isEmpty)
    }
    @Test func activeRunsSuppressAdditionalGeneration() async throws {
        let api = FakeARSSAPI()
        var status = try api.briefingStatusResult.get()
        status.run = BriefingRun(id: "run", status: "running", phase: "generation", counts: .init(candidates: 2, created: 0, vague: 0, promotional: 0, deferred: 0, failed: 0))
        api.briefingStatusResult = .success(status)
        let store = makeStore(api); await store.refreshStatus(); await store.generate()
        #expect(store.isActive)
        #expect(!store.canGenerate)
        #expect(api.briefingGenerateCalls == 0)
    }
    @Test func sourcePillsResolveTheExactPublisherArticle() {
        let item = sample()
        #expect(item.sourceCount == 2)
        #expect(item.source(for: item.bullets[1])?.publisherURL?.absoluteString == "https://two.example/goals")
        var unsafe = item.articles[0]; unsafe.url = "javascript:alert(1)"
        #expect(unsafe.publisherURL == nil)
    }
    @Test func oldMePayloadsAndNewBriefingsDecode() throws {
        let decoder = JSONCoding.makeDecoder()
        let me = try decoder.decode(MeResponse.self, from: Data(Fixtures.me.utf8))
        #expect(me.briefings == nil)
        let item = sample()
        let roundTrip = try decoder.decode(Briefing.self, from: JSONCoding.makeEncoder().encode(item))
        #expect(roundTrip == item)
        #expect(roundTrip.bullets.count == 3)
    }
    @Test func navigationSupportsCompactAndRegularBriefings() {
        let navigation = AppNavigation()
        navigation.open(.briefings, compact: true)
        #expect(navigation.tab == .briefings)
        navigation.open(.briefings, compact: false)
        #expect(navigation.detailPath == [.briefings])
    }
    @Test func requestsKeepRefreshAndPaidGenerationSeparate() throws {
        #expect(Endpoints.briefingStatus.method == .get)
        #expect(Endpoints.generateBriefings.method == .post)
        #expect(Endpoints.testBriefingConnection.path == "/me/llm/test")
        let request = Endpoints.briefingArticles(bucket: .vague, cursor: "a/b+c")
        #expect(request.query.first { $0.name == "cursor" }?.value == "a/b+c")
        let body = try JSONSerialization.jsonObject(with: Endpoints.setBriefingRead(id: "b", isRead: true).body!) as? [String: Bool]
        #expect(body?["isRead"] == true)
    }
    @Test func resetClearsAccountSpecificHistory() async {
        let api = FakeARSSAPI(); api.briefingPageResult = .success(.init(items: [sample()], nextCursor: nil))
        let store = makeStore(api); await store.load(); await store.refreshStatus(); store.reset()
        #expect(store.items.isEmpty)
        #expect(store.status == nil)
        #expect(store.expandedIDs.isEmpty)
    }
}
