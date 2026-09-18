import SwiftUI

struct BriefingsSettingsSection: View {
    @Environment(BriefingsStore.self) private var store
    @Environment(AuthStore.self) private var auth
    var body: some View {
        Section {
            Toggle("Generate Briefings automatically", isOn: Binding(
                get: { store.status?.settings.enabled ?? false },
                set: { enabled in Task { await store.setEnabled(enabled) } }
            )).disabled(store.status == nil || store.submitting)
            if let settings = store.status?.settings {
                LabeledContent("Connection", value: settings.validation.capitalized)
                if !settings.configured { Text("Set up an AI provider above to use Briefings.") }
                if let error = settings.error { ErrorBanner(message: error.message) }
                if store.isActive { ProgressView("Working on \(store.status?.run?.phase ?? "validation")…") }
                Button("Test connection") { Task { await store.testConnection() } }
                    .disabled(!settings.configured || store.submitting || store.isActive)
            }
            if let error = store.error { ErrorBanner(message: error) }
        } header: { KickerText("Briefings") } footer: {
            Text("Groups coverage from different feeds into a paragraph and three sourced bullet points. Uses your selected server-side AI every six hours. Connection tests and generation may incur provider charges. On-device AI is not used. Turning this off keeps your saved history.")
        }
        .task(id: auth.llm) { await store.refreshStatus() }
    }
}
