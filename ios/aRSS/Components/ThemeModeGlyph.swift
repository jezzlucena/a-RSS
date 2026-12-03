import SwiftUI
import UIKit

/// The appearance button's glyph for the *current* preference: a sun for Light, a moon for
/// Dark, and for System whichever of the two the OS resolves to right now, with an "A" (auto)
/// over its corner. Mirrors `ThemeToggle` in the web's components/Layout.tsx.
struct ThemeModeGlyph: View {
    let preference: ThemePreference

    // RootView leaves the window's interface style unspecified for System, so under that
    // preference this is the OS appearance and it changes live.
    @Environment(\.colorScheme) private var colorScheme

    var body: some View {
        switch preference {
        case .light:
            Image(systemName: "sun.max")
        case .dark:
            Image(systemName: "moon")
        case .system:
            if let image = Self.autoImage(dark: colorScheme == .dark) {
                Image(uiImage: image).renderingMode(.template)
            } else {
                Image(systemName: Self.symbolName(dark: colorScheme == .dark))
            }
        }
    }

    static func label(for preference: ThemePreference) -> String {
        switch preference {
        case .light: "Light"
        case .dark: "Dark"
        case .system: "System (auto)"
        }
    }

    private static func symbolName(dark: Bool) -> String {
        dark ? "moon" : "sun.max"
    }
}

extension ThemeModeGlyph {
    /// The canvas of the System glyph. One size for the sun and the moon, so the button
    /// doesn't shift when the OS appearance flips.
    static let autoImageSize = CGSize(width: 26, height: 24)

    /// A template image of the glyph, for UIKit bar buttons (the Mac title-bar toolbar).
    /// `dark` is the OS appearance and only matters for System.
    static func uiImage(for preference: ThemePreference, dark: Bool) -> UIImage? {
        switch preference {
        case .light: UIImage(systemName: "sun.max")
        case .dark: UIImage(systemName: "moon")
        case .system: autoImage(dark: dark)
        }
    }

    /// The System glyph: the sun or moon nudged toward the top leading corner and an "A" in
    /// the bottom trailing one. It is drawn as a bitmap, not composed from SwiftUI views,
    /// because the letter needs a hole cut out of the symbol behind it to stay legible, and
    /// the result must work as a template image (alpha only) in both toolbars.
    static func autoImage(dark: Bool) -> UIImage? {
        let configuration = UIImage.SymbolConfiguration(pointSize: 17, weight: .regular)
        guard let symbol = UIImage(systemName: symbolName(dark: dark), withConfiguration: configuration) else { return nil }

        let size = autoImageSize
        let font = UIFont.systemFont(ofSize: 11, weight: .heavy)
        let letter = NSAttributedString(string: "A", attributes: [.font: font, .foregroundColor: UIColor.black])
        let letterWidth = letter.size().width
        // `draw(at:)` takes the top of the line box; the baseline sits one ascender below it.
        let baseline = size.height - 0.5
        let letterOrigin = CGPoint(x: size.width - letterWidth - 0.5, y: baseline - font.ascender)
        let hole = CGRect(x: letterOrigin.x, y: baseline - font.capHeight, width: letterWidth, height: font.capHeight)
            .insetBy(dx: -1.5, dy: -1.5)
        let symbolOrigin = CGPoint(
            x: max(0, (size.width - symbol.size.width) / 2 - 1),
            y: max(0, (size.height - symbol.size.height) / 2 - 1)
        )

        let image = UIGraphicsImageRenderer(size: size).image { _ in
            symbol.withTintColor(.black, renderingMode: .alwaysOriginal).draw(at: symbolOrigin)
            UIBezierPath(roundedRect: hole, cornerRadius: 2).fill(with: .clear, alpha: 1)
            letter.draw(at: letterOrigin)
        }
        return image.withRenderingMode(.alwaysTemplate)
    }
}
