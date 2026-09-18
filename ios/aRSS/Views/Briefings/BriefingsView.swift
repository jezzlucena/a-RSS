import SwiftUI

struct BriefingsView: View {
    @Environment(BriefingsStore.self) private var store
    @Environment(\.openURL) private var openURL
    var body: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: 20) {
                header
                Picker("Section", selection: Binding(get: { store.section }, set: { value in Task { await store.select(value) } })) {
                    ForEach(BriefingsSection.allCases) { Text($0.label).tag($0) }
                }.pickerStyle(.segmented)
                if store.section == .briefings {
                    Toggle("Unread only (\(store.unreadCount))", isOn: Binding(get: { store.unreadOnly }, set: { value in Task { await store.select(.briefings, unreadOnly: value) } }))
                    ForEach(store.items) { briefing in BriefingCardView(briefing: briefing) }
                } else {
                    ForEach(store.articles) { article in
                        VStack(alignment: .leading, spacing: 8) {
                            KickerText(article.sourceTitle)
                            if let url = article.publisherURL { Link(article.title, destination: url).font(.headlineSerif) }
                            if let received = article.receivedAt { Text("Received \(received.formatted(date: .abbreviated, time: .shortened))").font(.chip).foregroundStyle(Color.muted) }
                            Rectangle().fill(Color.rule).frame(height: 1)
                        }
                    }
                }
                if !store.loading && (store.section == .briefings ? store.items.isEmpty : store.articles.isEmpty) {
                    Text(store.section == .briefings ? "No briefings here yet. Matching coverage from at least two feeds will appear after generation." : "No \(store.section.rawValue) articles classified yet.").foregroundStyle(Color.muted).padding(.vertical)
                }
                if store.loading { ProgressView("Loading…") }
                if store.cursor != nil { Button("Load more") { Task { await store.load(more: true) } }.disabled(store.loading) }
            }.padding(24).frame(maxWidth: .infinity, alignment: .leading)
        }
        .background(Color.paper.ignoresSafeArea())
        .navigationTitle("Briefings")
        .refreshable { await store.load(); await store.refreshStatus() }
        .task { await store.load(); await store.refreshStatus() }
        .toolbar {
            ToolbarItem { Button("Refresh", systemImage: "arrow.clockwise") { Task { await store.load(); await store.refreshStatus() } }.keyboardShortcut("r", modifiers: .command) }
        }
    }
    private var header: some View {
        VStack(alignment: .leading, spacing: 12) {
            KickerText("Across your sources")
            Text("Briefings").font(.display)
            HStack {
                Button(store.isActive || store.submitting ? "Working…" : "Generate now") { Task { await store.generate() } }
                    .buttonStyle(.glassProminent).disabled(!store.canGenerate)
                if store.isActive { ProgressView().controlSize(.small) }
            }
            if let status = store.status {
                if let run = status.run {
                    if run.isActive { Text("Working on \(run.phase)…").font(.chip) }
                    else if let date = run.finishedAt { Text("Last run \(date.formatted()): \(run.counts.created) briefings, \(run.counts.deferred) groups deferred, \(run.counts.failed) failed.").font(.chip) }
                }
                if let next = status.nextRunAt { Text("Next scheduled run: \(next.formatted())").font(.chip) }
                if !status.settings.active { Text(status.settings.enabled ? "A verified server-side AI connection is required. Check Settings." : "Generation is off. Your saved history is still available.").font(.subheadline) }
                if let error = status.run?.error { ErrorBanner(message: error.message) }
            }
            Text("AI generation runs every six hours and may incur provider charges. Generate now also uses your provider.").font(.footnote).foregroundStyle(Color.muted)
            if let error = store.error { ErrorBanner(message: error) }
        }
    }
}

private struct BriefingCardView: View {
    @Environment(BriefingsStore.self) private var store
    let briefing: Briefing
    private var expanded: Bool { store.expandedIDs.contains(briefing.id) }
    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            HStack {
                KickerText("\(briefing.sourceCount) sources · \(briefing.generatedAt.formatted(date: .abbreviated, time: .shortened))")
                Spacer()
                Button(briefing.isRead ? "Read ✓" : "Unread ○") { Task { await store.setRead(briefing.id, isRead: !briefing.isRead) } }
                    .font(.chip).accessibilityLabel(briefing.isRead ? "Mark briefing unread" : "Mark briefing read")
            }
            Button { Task { await store.toggleExpanded(briefing.id) } } label: {
                Text(briefing.title).font(.titleSerif).foregroundStyle(briefing.isRead ? Color.muted : Color.ink).frame(maxWidth: .infinity, alignment: .leading)
            }.buttonStyle(.plain).accessibilityValue(expanded ? "Expanded" : "Collapsed")
            if expanded {
                Text(briefing.paragraph).font(.introSerif)
                ForEach(Array(briefing.bullets.enumerated()), id: \.offset) { _, bullet in
                    VStack(alignment: .leading, spacing: 6) {
                        Text("• \(bullet.text)").font(.bodySerif)
                        if let source = briefing.source(for: bullet), let url = source.publisherURL {
                            Link(destination: url) {
                                Text("\(source.sourceTitle) ↗").font(.chip).padding(.horizontal, 9).padding(.vertical, 4)
                                    .overlay(Capsule().stroke(Color.rule, lineWidth: 1))
                            }.accessibilityLabel("Source: \(source.sourceTitle) — \(source.title)")
                        }
                    }
                }
                DisclosureGroup("All \(briefing.articles.count) articles") {
                    ForEach(briefing.articles) { article in
                        if let url = article.publisherURL { Link("\(article.title) · \(article.sourceTitle)", destination: url).font(.subheadline).frame(maxWidth: .infinity, alignment: .leading).padding(.vertical, 3) }
                    }
                }.font(.chip)
            }
            Rectangle().fill(Color.rule).frame(height: 2)
        }.padding(.vertical, 8)
    }
}
