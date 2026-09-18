import Foundation

@Observable
final class BriefingsStore {
    private(set) var section: BriefingsSection = .briefings
    private(set) var unreadOnly = false
    private(set) var items: [Briefing] = []
    private(set) var articles: [BriefingArticle] = []
    private(set) var cursor: String?
    private(set) var status: BriefingStatus?
    private(set) var loading = false
    private(set) var submitting = false
    private(set) var error: String?
    private(set) var expandedIDs: Set<String> = []
    private var manuallyUnreadIDs: Set<String> = []
    private var generation = 0
    private var statusRequest = 0
    private var session = 0
    private let api: any ARSSAPI
    private let auth: AuthStore

    init(api: any ARSSAPI, auth: AuthStore) { self.api = api; self.auth = auth }
    var isActive: Bool { status?.run?.isActive == true }
    var unreadCount: Int { status?.unreadCount ?? 0 }
    var canGenerate: Bool {
        guard let settings = status?.settings else { return false }
        return settings.enabled && settings.configured && !(settings.validation == "invalid" && settings.error?.retryable != true) && !submitting && !isActive
    }
    func reset() {
        session += 1; generation += 1; statusRequest += 1
        section = .briefings; unreadOnly = false; items = []; articles = []; cursor = nil
        status = nil; loading = false; submitting = false; error = nil; expandedIDs = []; manuallyUnreadIDs = []
    }
    func select(_ section: BriefingsSection, unreadOnly: Bool? = nil) async {
        let unread = unreadOnly ?? self.unreadOnly
        guard section != self.section || unread != self.unreadOnly else { return }
        generation += 1; self.section = section; self.unreadOnly = unread
        items = []; articles = []; cursor = nil; expandedIDs = []; manuallyUnreadIDs = []; loading = false
        await load()
    }
    func load(more: Bool = false) async {
        guard !loading, !more || cursor != nil else { return }
        let own = generation
        loading = true; error = nil
        do {
            if section == .briefings {
                let page = try await api.briefings(unreadOnly: unreadOnly, cursor: more ? cursor : nil)
                guard own == generation else { return }
                items = more ? items + page.items : page.items; cursor = page.nextCursor
            } else {
                let page = try await api.briefingArticles(bucket: section, cursor: more ? cursor : nil)
                guard own == generation else { return }
                articles = more ? articles + page.items : page.items; cursor = page.nextCursor
            }
        } catch {
            guard own == generation else { return }
            report(error)
        }
        if own == generation { loading = false }
    }
    func refreshStatus() async {
        statusRequest += 1
        let own = statusRequest
        do {
            let fresh = try await api.briefingStatus()
            guard own == statusRequest else { return }
            let finished = fresh.run?.finishedAt != nil && fresh.run?.finishedAt != status?.run?.finishedAt
            status = fresh
            if finished { await load() }
        } catch {
            guard own == statusRequest else { return }
            report(error)
        }
    }
    /// The scaffold owns cancellation. No generation is triggered by refresh or polling.
    func monitor() async {
        await refreshStatus()
        var nextIdlePoll = Date.now.addingTimeInterval(60)
        while !Task.isCancelled {
            do { try await Task.sleep(for: .seconds(3)) } catch { return }
            if isActive || Date.now >= nextIdlePoll {
                await refreshStatus(); nextIdlePoll = .now.addingTimeInterval(60)
            }
        }
    }
    func generate() async { await submit(test: false) }
    func testConnection() async { await submit(test: true) }
    private func submit(test: Bool) async {
        guard !submitting, !isActive else { return }
        let own = session
        submitting = true; error = nil
        do {
            if test { _ = try await api.testBriefingConnection() } else { _ = try await api.generateBriefings() }
            guard own == session else { return }
            await refreshStatus()
        } catch { if own == session { report(error) } }
        if own == session { submitting = false }
    }
    func setEnabled(_ enabled: Bool) async {
        let own = session
        submitting = true; error = nil
        do {
            _ = try await api.updateBriefingSettings(enabled: enabled)
            guard own == session else { return }
            await refreshStatus()
        } catch { if own == session { report(error) } }
        if own == session { submitting = false }
    }
    func setRead(_ id: String, isRead: Bool, explicit: Bool = true) async {
        let own = session
        do {
            let read = try await api.setBriefingRead(id: id, isRead: isRead)
            guard own == session else { return }
            if let index = items.firstIndex(where: { $0.id == id }) { items[index].isRead = read }
            if explicit && !read { manuallyUnreadIDs.insert(id) } else { manuallyUnreadIDs.remove(id) }
            await refreshStatus()
        } catch { if own == session { report(error) } }
    }
    func toggleExpanded(_ id: String) async {
        if expandedIDs.remove(id) != nil {
            if let item = items.first(where: { $0.id == id }), !item.isRead, !manuallyUnreadIDs.contains(id) {
                await setRead(id, isRead: true, explicit: false)
            }
        } else { expandedIDs.insert(id); manuallyUnreadIDs.remove(id) }
    }
    /// Catalyst's menu is explicitly scoped to currently loaded briefings.
    func markLoadedRead() async {
        for id in items.filter({ !$0.isRead }).map(\.id) { await setRead(id, isRead: true) }
    }
    private func report(_ error: any Error) {
        auth.noteError(error)
        self.error = error.userMessage(fallback: "Briefings could not finish. Try again.")
    }
}
