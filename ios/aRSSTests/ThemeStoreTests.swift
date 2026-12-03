import Foundation
import SwiftUI
import Testing
@testable import aRSS

@Suite("ThemeStore")
struct ThemeStoreTests {
    private func makeDefaults() -> UserDefaults {
        let suite = "ThemeStoreTests-\(UUID().uuidString)"
        let defaults = UserDefaults(suiteName: suite)!
        defaults.removePersistentDomain(forName: suite)
        return defaults
    }

    @Test func defaultsToSystemAndPersistsUnderTheWebKey() {
        let defaults = makeDefaults()
        let store = ThemeStore(defaults: defaults)
        #expect(store.preference == .system)
        #expect(store.colorScheme == nil)

        store.preference = .dark
        #expect(defaults.string(forKey: "arss-theme") == "dark")
        #expect(ThemeStore(defaults: defaults).preference == .dark)
    }

    @Test func garbageInStorageFallsBackToSystem() {
        let defaults = makeDefaults()
        defaults.set("sepia", forKey: "arss-theme")
        #expect(ThemeStore(defaults: defaults).preference == .system)
    }

    @Test func cycleStepsThroughLightDarkAndSystem() {
        let store = ThemeStore(defaults: makeDefaults())
        store.preference = .light
        #expect(store.nextPreference == .dark)
        store.cycle()
        #expect(store.preference == .dark)
        store.cycle()
        #expect(store.preference == .system)
        store.cycle()
        #expect(store.preference == .light)
    }

    @Test func theSystemGlyphIsOneSizeForSunAndMoon() throws {
        let sun = try #require(ThemeModeGlyph.autoImage(dark: false))
        let moon = try #require(ThemeModeGlyph.autoImage(dark: true))
        #expect(sun.size == ThemeModeGlyph.autoImageSize)
        #expect(moon.size == ThemeModeGlyph.autoImageSize)
        #expect(sun.renderingMode == .alwaysTemplate)
        #expect(sun.pngData() != moon.pngData())
        #expect(ThemeModeGlyph.uiImage(for: .system, dark: true)?.size == ThemeModeGlyph.autoImageSize)
        #expect(ThemeModeGlyph.uiImage(for: .light, dark: true) != nil)
    }

    @Test func toggleFlipsToTheExplicitOppositeOfTheResolvedScheme() {
        let store = ThemeStore(defaults: makeDefaults())
        store.toggle(resolved: .dark)
        #expect(store.preference == .light)
        store.toggle(resolved: .light)
        #expect(store.preference == .dark)
    }
}
