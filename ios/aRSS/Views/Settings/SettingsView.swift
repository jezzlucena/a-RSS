import SwiftUI

/// Mirrors apps/web/src/pages/Settings.tsx: account, appearance, AI providers, speech,
/// password, diagnostics and account deletion.
struct SettingsView: View {
    @Environment(AuthStore.self) private var auth
    @Environment(ThemeStore.self) private var theme

    var body: some View {
        @Bindable var theme = theme
        Form {
            Section {
                if let me = auth.me {
                    LabeledContent("Email", value: me.email)
                    if let name = me.displayName, !name.isEmpty {
                        LabeledContent("Name", value: name)
                    }
                    LabeledContent("Sign-in", value: me.authMethods.filter { $0 != .unknown }.map(\.rawValue).joined(separator: " · "))
                }
                Button(role: .destructive) {
                    Task { await auth.logout() }
                } label: {
                    Text("Sign out").frame(maxWidth: .infinity)
                }
                .buttonStyle(.glass)
            } header: {
                KickerText("Account")
            }

            Section {
                Picker("Theme", selection: $theme.preference) {
                    ForEach(ThemePreference.allCases) { Text($0.label).tag($0) }
                }
                .pickerStyle(.segmented)
            } header: {
                KickerText("Appearance")
            } footer: {
                Text("Choose how a-RSS looks. “System” follows your device's light or dark setting.")
            }

            AIProviderSection()
            OnDeviceSection()
            SpeechSettingsSection()
            PasswordSection()
            DiagnosticsSection()
            DeleteAccountSection()
        }
        .scrollContentBackground(.hidden)
        .background(Color.paper.ignoresSafeArea())
        .navigationTitle("Settings")
        .task { await auth.reloadMe() }
    }
}

/// Which LLM summarizes for this account and each provider's credentials. Labels, defaults and
/// console links come from `/me` so nothing about vendors is hardcoded here.
struct AIProviderSection: View {
    @Environment(AuthStore.self) private var auth

    @State private var apiKey = ""
    @State private var model = ""
    @State private var baseUrl = ""
    @State private var saving = false
    @State private var status: String?
    @State private var error: String?

    private var active: LLMProviderState? { auth.activeProvider }

    var body: some View {
        Section {
            if let llm = auth.llm, let provider = active {
                Picker("Provider", selection: Binding(
                    get: { llm.provider },
                    set: { id in Task { await select(id) } }
                )) {
                    ForEach(llm.providers.filter { $0.id != .unknown }) { p in
                        // A filled check marks providers that already have credentials; the menu's
                        // own plain checkmark still marks the selected one.
                        (p.configured
                            ? Text("\(p.label) \(Image(systemName: "checkmark.circle.fill"))")
                            : Text(p.label))
                            .tag(p.id)
                    }
                }
                .disabled(saving)

                if provider.isManaged {
                    // The server-run default: its key and model belong to the server, so there
                    // is nothing to enter. It only shows as unavailable when it is still the
                    // saved selection on a server that no longer offers it.
                    LabeledContent("Status", value: provider.configured ? "Ready" : "Unavailable")
                    LabeledContent("Model") {
                        Text(provider.defaultModel ?? "Not set")
                            .font(.body.monospaced()).textSelection(.enabled)
                    }
                    if !provider.configured {
                        ErrorBanner(message: "The default provider isn't available on this server. Choose another provider to summarize articles.")
                    }
                    if let error {
                        ErrorBanner(message: error)
                    }
                } else {
                    LabeledContent("Status", value: provider.configured ? "Configured" : "Not set")
                    LabeledContent("Current model") {
                        Text((provider.model ?? provider.defaultModel ?? "Not set") + (provider.model == nil && provider.defaultModel != nil ? " (default)" : ""))
                            .font(.body.monospaced()).textSelection(.enabled)
                    }
                    LabeledContent("Saved API key") {
                        Text(provider.apiKeyMasked ?? (provider.configured && provider.requiresKey ? "Saved (hidden)" : "Not set"))
                            .font(.body.monospaced())
                    }
                    if let endpoint = provider.baseUrl ?? provider.defaultBaseUrl {
                        LabeledContent("Endpoint") {
                            Text(endpoint).font(.body.monospaced()).textSelection(.enabled)
                        }
                    }

                    SecureField(keyLabel(for: provider), text: $apiKey, prompt: Text(provider.keyPlaceholder ?? "API key"))
                        .textContentType(.password)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()

                    TextField("Model", text: $model, prompt: Text(provider.defaultModel ?? "Model name"))
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()

                    if provider.id == .custom {
                        TextField("Base URL", text: $baseUrl, prompt: Text("http://localhost:11434/v1"))
                            .keyboardType(.URL)
                            .textContentType(.URL)
                            .textInputAutocapitalization(.never)
                            .autocorrectionDisabled()
                    }

                    if let status {
                        StatusText(message: status)
                    }
                    if let error {
                        ErrorBanner(message: error)
                    }

                    // Real buttons (like "Add feed" in Sources), side by side: Clear (only when a key
                    // is stored) on the left, the primary Save on the right.
                    HStack(spacing: 12) {
                        if provider.configured {
                            Button(role: .destructive) {
                                Task { await remove(provider) }
                            } label: {
                                Text("Clear").frame(maxWidth: .infinity)
                            }
                            .buttonStyle(.glass)
                            .disabled(saving)
                        }
                        Button {
                            Task { await save(provider) }
                        } label: {
                            Text(saving ? "Saving…" : "Save").frame(maxWidth: .infinity)
                        }
                        .buttonStyle(.glassProminent)
                        .disabled(!canSave(provider))
                    }
                }
            }
        } header: {
            KickerText("AI provider")
        } footer: {
            Text(footer)
        }
        .onChange(of: active, initial: true) { previous, current in
            if previous?.id != current?.id { seed() }
            else { syncSavedValues() }
        }
    }

    private var footer: LocalizedStringKey {
        guard let provider = active else { return "" }
        if provider.isManaged {
            return "Summaries use the model this server provides. There is no key to add and nothing to set up. Every other provider uses your own account there."
        }
        var text = "Summaries are generated by the provider you choose. Every provider except the built-in default uses your own account there. Keys are encrypted at rest. Saved keys are shown masked, with only the last four characters visible."
        if provider.id == .custom {
            text += " Any OpenAI-compatible endpoint works (Ollama, LM Studio, OpenRouter…); leave the key blank if your server doesn't need one."
        } else if let console = provider.consoleUrl, let host = URL(string: console)?.host {
            text += " Get a key at [\(host)](\(console))."
        }
        if provider.id != .custom {
            text += " Leave the model blank for the default."
        }
        return LocalizedStringKey(text)
    }

    private func keyLabel(for provider: LLMProviderState) -> String {
        if provider.apiKeyMasked != nil || (provider.requiresKey && provider.configured) { return "Replace key (leave blank to keep)" }
        return provider.requiresKey ? "API key" : "API key (optional)"
    }

    private func canSave(_ provider: LLMProviderState) -> Bool {
        let key = apiKey.trimmingCharacters(in: .whitespacesAndNewlines)
        let keyValid = key.isEmpty || key.count >= 8
        let hasKey = !key.isEmpty || provider.configured || !provider.requiresKey
        let customComplete = provider.id != .custom
            || (!baseUrl.trimmingCharacters(in: .whitespaces).isEmpty && !model.trimmingCharacters(in: .whitespaces).isEmpty)
        return !saving && keyValid && hasKey && customComplete
    }

    /// Local fields follow saved settings even when the selected provider stays the same.
    private func syncSavedValues() {
        model = active?.model ?? ""
        baseUrl = active?.baseUrl ?? ""
    }

    private func seed() {
        apiKey = ""
        syncSavedValues()
        status = nil
        error = nil
    }

    private func select(_ id: LLMProviderID) async {
        saving = true
        error = nil
        defer { saving = false }
        do {
            try await auth.selectLlmProvider(id)
        } catch {
            self.error = error.userMessage(fallback: "Could not change provider")
        }
    }

    private func save(_ provider: LLMProviderState) async {
        let key = apiKey.trimmingCharacters(in: .whitespacesAndNewlines)
        status = nil
        error = nil
        if !key.isEmpty, key.count < 8 {
            error = "That doesn't look like a valid API key"
            return
        }
        let hadKey = provider.configured
        saving = true
        defer { saving = false }
        do {
            try await auth.saveLlmCredential(
                provider.id,
                apiKey: key.isEmpty ? nil : key,
                model: model.trimmingCharacters(in: .whitespaces),
                baseUrl: provider.id == .custom ? baseUrl.trimmingCharacters(in: .whitespaces) : nil
            )
            apiKey = ""
            syncSavedValues()
            status = key.isEmpty ? "Settings saved" : (hadKey ? "API key replaced" : "API key saved")
        } catch {
            self.error = error.userMessage(fallback: "Could not save settings")
        }
    }

    private func remove(_ provider: LLMProviderState) async {
        status = nil
        error = nil
        saving = true
        defer { saving = false }
        do {
            try await auth.removeLlmCredential(provider.id)
            apiKey = ""
            model = ""
            baseUrl = ""
            status = "API key removed"
        } catch {
            self.error = error.userMessage(fallback: "Could not remove API key")
        }
    }
}

/// The per-device switch for Apple Foundation Models. Disabled, with the reason, when the
/// device can't run them; summaries made here are uploaded so every client sees them.
struct OnDeviceSection: View {
    @Environment(SummarizationPreferences.self) private var preferences
    @Environment(SummarizationService.self) private var summarizer

    var body: some View {
        @Bindable var preferences = preferences
        Section {
            Toggle(isOn: $preferences.onDevice) {
                VStack(alignment: .leading, spacing: 6) {
                    Text("Summarize with Apple Intelligence")
                    ExperimentalBadge()
                }
            }
            .disabled(summarizer.onDeviceAvailability != .available)
        } header: {
            KickerText("On this device")
        } footer: {
            Text(footer)
        }
    }

    private var footer: String {
        var text = "Experimental: the on-device model has a small context window and stricter content rules, so some articles may fail or be refused; when that happens the feed offers to turn this off. Summaries made here are uploaded to your account so they also appear on the web and your other devices. Your cloud provider is still used from the web."
        if case .unavailable(let reason) = summarizer.onDeviceAvailability {
            text = reason + " " + text
        }
        return text
    }
}

/// Small vermilion capsule marking a setting as experimental.
struct ExperimentalBadge: View {
    var body: some View {
        Text("Experimental")
            .font(.kicker)
            .kerning(0.8)
            .textCase(.uppercase)
            .padding(.horizontal, 6)
            .padding(.vertical, 2)
            .background(Color.vermilion.opacity(0.14), in: Capsule())
            .foregroundStyle(Color.vermilionDeep)
            .accessibilityLabel("Experimental")
    }
}

struct PasswordSection: View {
    @Environment(AuthStore.self) private var auth

    @State private var currentPassword = ""
    @State private var newPassword = ""
    @State private var confirmPassword = ""
    @State private var saving = false
    @State private var status: String?
    @State private var error: String?

    private var hasPassword: Bool { auth.hasPassword }

    var body: some View {
        Section {
            if hasPassword {
                SecureField("Current password", text: $currentPassword)
                    .textContentType(.password)
            }
            SecureField("New password", text: $newPassword)
                .textContentType(.newPassword)
            SecureField("Confirm new password", text: $confirmPassword)
                .textContentType(.newPassword)
            if let status {
                StatusText(message: status)
            }
            if let error {
                ErrorBanner(message: error)
            }
            Button {
                Task { await submit() }
            } label: {
                Text(saving ? "Saving…" : (hasPassword ? "Update password" : "Set password"))
                    .frame(maxWidth: .infinity)
            }
            .buttonStyle(.glassProminent)
            .disabled(saving || newPassword.isEmpty || confirmPassword.isEmpty || (hasPassword && currentPassword.isEmpty))
        } header: {
            KickerText(hasPassword ? "Change password" : "Set a password")
        } footer: {
            Text(hasPassword
                 ? "Update the password used to sign in with email. Other sessions will be signed out. At least 8 characters."
                 : "Add a password so you can sign in with email, alongside your current method. At least 8 characters.")
        }
    }

    private func submit() async {
        status = nil
        error = nil
        guard newPassword.count >= 8 else {
            error = "New password must be at least 8 characters"
            return
        }
        guard newPassword == confirmPassword else {
            error = "New passwords do not match"
            return
        }
        let had = hasPassword
        saving = true
        defer { saving = false }
        do {
            try await auth.changePassword(newPassword: newPassword, currentPassword: had ? currentPassword : nil)
            currentPassword = ""
            newPassword = ""
            confirmPassword = ""
            status = had ? "Password updated" : "Password set"
        } catch {
            self.error = error.userMessage(fallback: "Could not update password")
        }
    }
}

/// Mirrors `DeleteAccountSection` in the web's Settings.tsx. Deleting is immediate and
/// permanent, so it takes two deliberate steps: reveal the form, then type the account's own
/// email (the server checks it too). The App Store requires apps that create accounts to offer
/// this in the app itself. On success the auth store goes anonymous and RootView shows sign-in.
struct DeleteAccountSection: View {
    @Environment(AuthStore.self) private var auth
    @Environment(AppEnvironment.self) private var environment

    @State private var confirming = false
    @State private var confirmation = ""
    @State private var deleting = false
    @State private var error: String?

    private var typed: String { confirmation.trimmingCharacters(in: .whitespacesAndNewlines).lowercased() }
    private var matches: Bool { auth.me.map { typed == $0.email } ?? false }

    var body: some View {
        Section {
            if confirming {
                // No email content type on purpose: autofill would complete the confirmation.
                TextField("Type your email to confirm", text: $confirmation)
                    .keyboardType(.emailAddress)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                if let error {
                    ErrorBanner(message: error)
                }
                Button(role: .destructive) {
                    Task { await submit() }
                } label: {
                    Text(deleting ? "Deleting…" : "Delete my account permanently").frame(maxWidth: .infinity)
                }
                .buttonStyle(.glass)
                .disabled(!matches || deleting)
                Button {
                    confirming = false
                    confirmation = ""
                    error = nil
                } label: {
                    Text("Cancel").frame(maxWidth: .infinity)
                }
                .disabled(deleting)
            } else {
                Button(role: .destructive) {
                    confirming = true
                } label: {
                    Text("Delete account…").frame(maxWidth: .infinity)
                }
                .buttonStyle(.glass)
            }
        } header: {
            KickerText("Delete account")
        } footer: {
            Text("Permanently deletes your account and everything stored for it: your feeds and categories, the articles and summaries collected for you, your reading history, and any provider keys you saved. This takes effect immediately and cannot be undone."
                 + (confirming ? " Enter \(auth.me?.email ?? "your email") exactly." : ""))
        }
    }

    private func submit() async {
        guard matches, !deleting else { return }
        deleting = true
        error = nil
        do {
            try await auth.deleteAccount(email: typed)
            environment.toasts.info("Your account has been deleted")
        } catch {
            self.error = error.userMessage(fallback: "Could not delete the account")
            deleting = false
        }
    }
}

struct DiagnosticsSection: View {
    @Environment(AppEnvironment.self) private var environment

    @State private var expanded = false
    @State private var failures: [FailedEntry]?
    @State private var nextCursor: String?
    @State private var loading = false
    @State private var retrying: String?
    @State private var dismissing: String?
    @State private var error: String?

    var body: some View {
        Section {
            // Collapsed by default; the first page loads when the user opens it.
            DisclosureGroup(isExpanded: $expanded) {
                if loading, failures == nil {
                    ProgressView().tint(.vermilion)
                }
                if let failures {
                    if failures.isEmpty {
                        Text("All clear — nothing failed recently.")
                            .font(.bodySerif.italic())
                            .foregroundStyle(Color.muted)
                    }
                    ForEach(failures) { failure in
                        row(failure)
                    }
                    if nextCursor != nil {
                        Button {
                            Task { await loadMore() }
                        } label: {
                            Text(loading ? "Loading…" : "Load more").frame(maxWidth: .infinity)
                        }
                        .buttonStyle(.glass)
                        .disabled(loading)
                    }
                }
                if let error {
                    ErrorBanner(message: error) { Task { await load(reset: failures == nil) } }
                }
            } label: {
                HStack {
                    Text("Recent processing failures")
                    Spacer()
                    if expanded {
                        Button(loading ? "Loading…" : "Refresh") { Task { await load(reset: true) } }
                            .font(.chip)
                            .buttonStyle(.plain)
                            .foregroundStyle(Color.vermilion)
                            .disabled(loading)
                    }
                }
            }
            .onChange(of: expanded) { _, isOpen in
                if isOpen, failures == nil, !loading { Task { await load(reset: true) } }
            }
        } header: {
            KickerText("Diagnostics")
        } footer: {
            Text("Entries the summarizer couldn't fetch or summarize. Common causes: pages that need a sign-in, unavailable archives, transient network errors. Retry re-fetches; Dismiss hides the article for good.")
        }
    }

    private func row(_ failure: FailedEntry) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack(alignment: .firstTextBaseline) {
                Text(failure.title).font(.headlineSerif).foregroundStyle(Color.ink)
                Spacer()
                Text(failure.sourceTitle).font(.chip).foregroundStyle(Color.muted)
            }
            if let url = URL(string: failure.url) {
                Link(failure.url, destination: url)
                    .font(.chip)
                    .lineLimit(1)
                    .truncationMode(.middle)
            }
            if let message = failure.error {
                Text(message)
                    .font(.chip)
                    .foregroundStyle(Color.vermilionDeep)
                    .lineLimit(3)
            }
            HStack(spacing: 12) {
                Button(retrying == failure.id ? "Retrying…" : "Retry") { Task { await retry(failure.id) } }
                    .buttonStyle(.glassProminent)
                    .disabled(retrying != nil || dismissing != nil)
                Button(dismissing == failure.id ? "Dismissing…" : "Dismiss", role: .destructive) { Task { await dismiss(failure.id) } }
                    .buttonStyle(.glass)
                    .disabled(retrying != nil || dismissing != nil)
            }
            .controlSize(.small)
            .font(.chip)
            .padding(.top, 2)
        }
        .padding(.vertical, 4)
        .swipeActions(edge: .trailing) {
            Button("Dismiss", systemImage: "xmark", role: .destructive) { Task { await dismiss(failure.id) } }
            Button("Retry", systemImage: "arrow.clockwise") { Task { await retry(failure.id) } }.tint(.ink)
        }
    }

    /// First page (or a refresh): replaces the list.
    private func load(reset: Bool) async {
        loading = true
        error = nil
        defer { loading = false }
        do {
            let page = try await environment.api.failures(cursor: nil)
            failures = page.items
            nextCursor = page.nextCursor
        } catch {
            environment.auth.noteError(error)
            if reset { failures = nil }
            self.error = error.userMessage(fallback: "Could not load failures")
        }
    }

    private func loadMore() async {
        guard let cursor = nextCursor, !loading else { return }
        loading = true
        error = nil
        defer { loading = false }
        do {
            let page = try await environment.api.failures(cursor: cursor)
            failures = (failures ?? []) + page.items
            nextCursor = page.nextCursor
        } catch {
            environment.auth.noteError(error)
            self.error = error.userMessage(fallback: "Could not load more failures")
        }
    }

    private func retry(_ id: String) async {
        retrying = id
        error = nil
        defer { retrying = nil }
        do {
            try await environment.api.retryEntry(id: id)
            failures?.removeAll { $0.id == id }
        } catch {
            self.error = error.userMessage(fallback: "Retry failed")
        }
    }

    private func dismiss(_ id: String) async {
        dismissing = id
        error = nil
        defer { dismissing = nil }
        do {
            try await environment.api.dismissEntry(id: id)
            failures?.removeAll { $0.id == id }
            // The dismissed article also leaves the feed and the counts.
            await environment.feed.reload()
            await environment.sources.refreshUnreadCounts()
        } catch {
            self.error = error.userMessage(fallback: "Could not dismiss the article")
        }
    }
}
