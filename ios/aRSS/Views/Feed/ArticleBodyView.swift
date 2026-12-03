import SwiftUI

/// The article as the API's block model: mirrors `ArticleBody` in
/// apps/web/src/pages/EntryDetail.tsx. Each block becomes native text or an image, so
/// publisher markup is never rendered as HTML. Links open in the browser; images load straight
/// from the publisher.
struct ArticleBodyView: View {
    let blocks: [ArticleBlock]

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            ForEach(Array(blocks.enumerated()), id: \.offset) { _, block in
                blockView(block)
            }
        }
        .foregroundStyle(Color.ink)
        .tint(.vermilion)
    }

    @ViewBuilder
    private func blockView(_ block: ArticleBlock) -> some View {
        switch block.type {
        case .paragraph:
            Text(ArticleText.attributed(block.spans ?? []))
                .font(.bodySerif)
                .textSelection(.enabled)
        case .heading:
            Text(ArticleText.attributed(block.spans ?? []))
                .font(headingFont(block.level ?? 2))
                .fixedSize(horizontal: false, vertical: true)
                .padding(.top, 8)
                .textSelection(.enabled)
                .accessibilityAddTraits(.isHeader)
        case .quote:
            Text(ArticleText.attributed(block.spans ?? []))
                .font(.bodySerif.italic())
                .foregroundStyle(Color.ink.opacity(0.85))
                .textSelection(.enabled)
                .padding(.leading, 16)
                .overlay(alignment: .leading) {
                    Rectangle().fill(Color.vermilion).frame(width: 2)
                }
        case .list:
            list(block.items ?? [], ordered: block.ordered ?? false)
        case .image:
            if let url = block.url.flatMap({ ArticleText.safeURL($0, allowMail: false) }) {
                ArticleImageView(url: url, alt: block.alt, caption: block.caption)
            }
        case .code:
            ScrollView(.horizontal) {
                Text(block.text ?? "")
                    .font(.system(.footnote, design: .monospaced))
                    .textSelection(.enabled)
                    .padding(12)
            }
            .background(Color.paperDeep)
            .overlay(Rectangle().stroke(Color.rule, lineWidth: 1))
        case .rule:
            Rectangle().fill(Color.rule).frame(height: 1)
        case .unknown:
            // A block type from a newer API: skipped rather than breaking the page.
            EmptyView()
        }
    }

    private func list(_ items: [ArticleListItem], ordered: Bool) -> some View {
        let markers = ArticleText.markers(for: items, ordered: ordered)
        return VStack(alignment: .leading, spacing: 8) {
            ForEach(Array(items.enumerated()), id: \.offset) { index, item in
                HStack(alignment: .firstTextBaseline, spacing: 10) {
                    Text(markers[index])
                        .font(.chip)
                        .foregroundStyle(Color.vermilion)
                        .accessibilityHidden(!ordered || item.depth > 0)
                    Text(ArticleText.attributed(item.spans))
                        .font(.bodySerif)
                        .textSelection(.enabled)
                }
                .padding(.leading, CGFloat(min(item.depth, 4)) * 20)
            }
        }
    }

    private func headingFont(_ level: Int) -> Font {
        switch level {
        case ...2: .titleSerif
        case 3: .headlineSerif
        default: .system(.headline, design: .serif)
        }
    }
}

/// An illustration from the article, at its own proportions. One that fails to load is
/// removed, caption and all.
private struct ArticleImageView: View {
    let url: URL
    let alt: String?
    let caption: String?

    var body: some View {
        AsyncImage(url: url) { phase in
            switch phase {
            case .success(let image):
                VStack(alignment: .leading, spacing: 6) {
                    image
                        .resizable()
                        .scaledToFit()
                        .overlay(Rectangle().stroke(Color.rule, lineWidth: 1))
                        .accessibilityLabel(alt ?? "")
                        .accessibilityHidden(alt == nil)
                    if let caption {
                        Text(caption).font(.chip).foregroundStyle(Color.muted)
                    }
                }
            case .empty:
                Color.paperDeep.aspectRatio(16 / 9, contentMode: .fit).accessibilityHidden(true)
            case .failure:
                EmptyView()
            @unknown default:
                EmptyView()
            }
        }
    }
}
