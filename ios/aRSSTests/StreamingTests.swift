import Foundation
import Testing
@testable import aRSS

@Suite("Streaming summaries")
struct StreamingTests {
    private static func frames(_ events: [(String, String)]) -> String {
        events.map { "event: \($0.0)\ndata: \($0.1)\n\n" }.joined()
    }
    private static let summaryJSON = #"{"summary":{"intro":"I","bullets":["a","b","c"],"model":"m","generatedAt":"2026-09-06T00:00:00.000Z"},"processingState":"summarized"}"#

    @Test func sseParserDispatchesOnBlankLinesAndJoinsMultiLineData() {
        var parser = SSEParser()
        let lines = [": keep-alive", "event: delta", "data: {\"text\":\"Hel", "data: lo\"}", "", "data: plain\r", "", "event: summary", "data: {\"a\":1}"]
        var events: [ServerSentEvent] = []
        for line in lines { if let event = parser.feed(line: line) { events.append(event) } }
        if let event = parser.finish() { events.append(event) }
        #expect(events == [
            ServerSentEvent(event: "delta", data: "{\"text\":\"Hel\nlo\"}"),
            ServerSentEvent(event: "message", data: "plain"),
            ServerSentEvent(event: "summary", data: "{\"a\":1}"),
        ])
        #expect(parser.finish() == nil, "nothing left after a flush")
    }

    @Test func partialSummarySplitsLinesLikeTheWeb() {
        #expect(PartialSummary(text: "") == PartialSummary(text: "\n\n"))
        #expect(PartialSummary(text: "").intro == nil)
        #expect(PartialSummary(text: "The intro so fa").intro == "The intro so fa")
        let mid = PartialSummary(text: "Intro.\n- First bullet\n2. Second bul")
        #expect(mid.intro == "Intro.")
        #expect(mid.bullets == ["First bullet", "Second bul"])
        #expect(PartialSummary(text: "Intro: I.\nBullet 1: a\nb\nc\nd").bullets == ["a", "b", "c"])
    }

    @Test func streamEventsMapToTheSharedContract() throws {
        #expect(try SummarizeStreamEvent(ServerSentEvent(event: "delta", data: #"{"text":"Hi\n"}"#)) == .delta("Hi\n"))
        #expect(try SummarizeStreamEvent(ServerSentEvent(event: "reset", data: "{}")) == .reset)
        let summary = try #require(try SummarizeStreamEvent(ServerSentEvent(event: "summary", data: Self.summaryJSON)))
        guard case .summary(let response) = summary else { Issue.record("expected a summary"); return }
        #expect(response.summary.bullets == ["a", "b", "c"])
        #expect(response.processingState == .summarized)
        #expect(try SummarizeStreamEvent(ServerSentEvent(event: "heartbeat", data: "{}")) == nil, "unknown events are skipped")
        #expect(throws: APIError.http(status: 503, code: "model_overloaded", message: "Busy", retryable: true)) {
            _ = try SummarizeStreamEvent(ServerSentEvent(event: "error", data: #"{"error":"model_overloaded","message":"Busy","retryable":true}"#))
        }
        #expect(throws: APIError.http(status: 422, code: "bad_request", message: "No", retryable: false)) {
            _ = try SummarizeStreamEvent(ServerSentEvent(event: "error", data: #"{"error":"bad_request","message":"No","retryable":false}"#))
        }
    }

    @Test func serviceStreamsPartialTextThenReturnsTheStoredSummary() async throws {
        let api = FakeARSSAPI()
        api.restoreSessionResult = true
        let auth = AuthStore(api: api)
        await auth.hydrate()
        let service = Make.summarizer(api: api, auth: auth)
        api.summarizeStreamEvents["e1"] = [
            .success(.delta("Intro.")), .success(.delta("\na\nb")), .success(.reset),
            .success(.delta("Intro.\na\nb\nc")), .success(.summary(SummarizeResponse(summary: Make.summary, processingState: .summarized))),
        ]
        var partials: [String] = []
        let response = try await service.summarize(id: "e1") { partials.append($0) }
        #expect(partials == ["Intro.", "Intro.\na\nb", "", "Intro.\na\nb\nc"])
        #expect(response.summary == Make.summary)
        #expect(api.summarizeStreamCalls == ["e1"])
        #expect(api.summarizeCalls.isEmpty, "the plain endpoint is only used without a listener")

        api.summarizeResults["e2"] = .success(SummarizeResponse(summary: Make.summary, processingState: .summarized))
        _ = try await service.summarize(id: "e2")
        #expect(api.summarizeCalls == ["e2"])
        #expect(api.summarizeStreamCalls == ["e1"])
    }

    @Test func feedStoreClearsPartialsAndRecordsStreamFailures() async {
        let api = FakeARSSAPI()
        let auth = AuthStore(api: api)
        let sources = SourcesStore(api: api, auth: auth)
        let store = FeedStore(api: api, auth: auth, sources: sources, toasts: ToastCenter(), summarizer: Make.summarizer(api: api, auth: auth), sleep: { _ in })
        api.feedPages = [Make.page([Make.entry("todo")])]
        await store.loadInitial()

        api.summarizeStreamEvents["todo"] = [.success(.delta("Half")), .failure(.http(status: 503, code: "model_overloaded", message: "Busy", retryable: true))]
        await store.summarize("todo")
        #expect(store.partialSummaries.isEmpty)
        #expect(store.summaryFailures["todo"] == .init(message: "Busy", retryable: true, code: "model_overloaded"))
        #expect(store.entries[0].summary == nil)

        api.summarizeStreamEvents["todo"] = [.success(.delta("Intro.\na\nb\nc")), .success(.summary(SummarizeResponse(summary: Make.summary, processingState: .summarized)))]
        await store.summarize("todo")
        #expect(store.partialSummaries.isEmpty)
        #expect(store.entries[0].summary == Make.summary)
        #expect(store.entries[0].processingState == .summarized)
        #expect(store.summaryFailures["todo"] == nil)
        #expect(api.summarizeStreamCalls == ["todo", "todo"])
    }
}

@Suite("APIClient streaming", .serialized)
struct APIClientStreamingTests {
    private static let base = URL(string: "http://test.local/api/v1")!

    private func makeClient(token: String? = "old", _ router: @escaping StubURLProtocol.Router) async -> APIClient {
        StubURLProtocol.install(router)
        let client = APIClient(baseURL: Self.base, session: APIClient.makeSession(protocolClasses: [StubURLProtocol.self]), persistsRefreshCookie: false)
        await client.setAccessToken(token)
        return client
    }

    private nonisolated static let body = "event: delta\ndata: {\"text\":\"Intro.\"}\n\n: ping\n\nevent: summary\ndata: {\"ok\":true}\n\n"

    @Test func readsEventsAfterRefreshingAnExpiredToken() async throws {
        let client = await makeClient { request in
            switch request.path {
            case "/api/v1/auth/refresh": return .init(status: 200, json: Fixtures.tokens)
            case "/api/v1/entries/e1/summarize":
                guard request.authorization == "Bearer new-token" else { return .init(status: 401, json: Fixtures.invalidToken) }
                #expect(request.headers["Accept"] == "text/event-stream")
                return .init(status: 200, json: Self.body, headers: ["Content-Type": "text/event-stream; charset=utf-8"])
            default: return .init(status: 404, json: "{\"error\":\"not_found\",\"message\":\"Not found\",\"retryable\":false}")
            }
        }
        guard case .events(let events) = try await client.stream(Endpoints.summarizeStream(id: "e1")) else { Issue.record("expected events"); return }
        var seen: [ServerSentEvent] = []
        for try await event in events { seen.append(event) }
        #expect(seen == [ServerSentEvent(event: "delta", data: "{\"text\":\"Intro.\"}"), ServerSentEvent(event: "summary", data: "{\"ok\":true}")])
        #expect(StubURLProtocol.recorded.map(\.path) == ["/api/v1/entries/e1/summarize", "/api/v1/auth/refresh", "/api/v1/entries/e1/summarize"])
    }

    @Test func plainJsonAndHttpErrorsKeepTheirUsualShapes() async throws {
        let client = await makeClient { request in
            request.path.hasSuffix("/e2/summarize")
                ? .init(status: 409, json: "{\"error\":\"not_ready\",\"message\":\"Not yet\",\"retryable\":true}")
                : .init(status: 200, json: "{\"legacy\":true}")
        }
        guard case .body(let data) = try await client.stream(Endpoints.summarizeStream(id: "e1")) else { Issue.record("expected a body"); return }
        #expect(String(decoding: data, as: UTF8.self) == "{\"legacy\":true}")
        await #expect(throws: APIError.http(status: 409, code: "not_ready", message: "Not yet", retryable: true)) {
            _ = try await client.stream(Endpoints.summarizeStream(id: "e2"))
        }
    }
}

@Suite("Typewriter")
struct TypewriterTests {
    @Test func paceTypesAtTheBaseRateAndSpeedsUpToClearABacklog() {
        #expect(TypewriterPace.charactersToReveal(backlog: 0, elapsed: 0.125) == 0)
        #expect(TypewriterPace.charactersToReveal(backlog: 10, elapsed: 0) == 0)
        #expect(TypewriterPace.charactersToReveal(backlog: 10, elapsed: 0.125) == 7.5)
        #expect(TypewriterPace.charactersToReveal(backlog: 600, elapsed: 0.125) == 125)
        #expect(TypewriterPace.charactersToReveal(backlog: 3, elapsed: 1) == 3)
    }

    @Test func revealSpendsCharactersOnTheIntroThenEachBullet() {
        let full = PartialSummary(intro: "Hi.", bullets: ["ab", "cd", "ef"])
        #expect(full.length == 9)
        #expect(full.revealed(0) == PartialSummary(intro: nil, bullets: []))
        #expect(full.revealed(2) == PartialSummary(intro: "Hi", bullets: []))
        #expect(full.revealed(3) == PartialSummary(intro: "Hi.", bullets: []))
        #expect(full.revealed(4) == PartialSummary(intro: "Hi.", bullets: ["a"]))
        #expect(full.revealed(6) == PartialSummary(intro: "Hi.", bullets: ["ab", "c"]))
        #expect(full.revealed(99) == full)
        #expect(PartialSummary(intro: nil, bullets: ["ab"]).revealed(1) == PartialSummary(intro: nil, bullets: ["a"]))
    }

    @Test func followsTheStreamAndFinishesTypingAfterTheSummaryLands() {
        let typewriter = SummaryTypewriter(ticks: false)
        let full = PartialSummary(intro: String(repeating: "x", count: 40), bullets: [])

        typewriter.update(total: 40, streaming: false, reduceMotion: false)
        #expect(typewriter.revealed == nil, "a stored summary is shown whole")
        #expect(typewriter.shown(full, streaming: false, reduceMotion: false) == full)
        #expect(typewriter.shown(full, streaming: true, reduceMotion: false).intro == nil, "nothing flashes before the first update")

        typewriter.update(total: 20, streaming: true, reduceMotion: false)
        #expect(typewriter.revealed == 0)
        typewriter.advance(by: 0.25)
        #expect(typewriter.revealed == 15)
        typewriter.update(total: 40, streaming: true, reduceMotion: false)
        typewriter.advance(by: 0.25)
        #expect(typewriter.revealed == 30)

        // The stored summary lands: same length, no longer streaming. Typing carries on.
        typewriter.update(total: 40, streaming: false, reduceMotion: false)
        typewriter.advance(by: 0.125)
        #expect(typewriter.revealed == 37)
        #expect(typewriter.isTyping)
        #expect(typewriter.shown(full, streaming: false, reduceMotion: false).intro?.count == 37)
        typewriter.advance(by: 0.5)
        #expect(typewriter.revealed == 40)
        typewriter.advance(by: 0.125)
        #expect(typewriter.revealed == nil, "caught up with nothing more coming")
    }

    @Test func caughtUpWhileStillStreamingKeepsWaiting() {
        let typewriter = SummaryTypewriter(ticks: false)
        typewriter.update(total: 6, streaming: true, reduceMotion: false)
        typewriter.advance(by: 0.5)
        typewriter.advance(by: 0.5)
        #expect(typewriter.revealed == 6, "more text may still arrive")
    }

    @Test func resetsPullTheDisplayBackAndReduceMotionSkipsTyping() {
        let typewriter = SummaryTypewriter(ticks: false)
        typewriter.update(total: 20, streaming: true, reduceMotion: false)
        typewriter.advance(by: 0.25)
        #expect(typewriter.revealed == 15)
        typewriter.update(total: 0, streaming: false, reduceMotion: false)
        #expect(typewriter.revealed == 0, "a reset or a failure clears what was typed")
        typewriter.advance(by: 0.125)
        #expect(typewriter.revealed == nil)

        typewriter.update(total: 5, streaming: true, reduceMotion: false)
        #expect(typewriter.revealed == 0, "the retry types from the start")
        typewriter.update(total: 5, streaming: true, reduceMotion: true)
        #expect(typewriter.revealed == nil)
        let full = PartialSummary(intro: "Hello", bullets: [])
        #expect(typewriter.shown(full, streaming: true, reduceMotion: true) == full)
    }
}
