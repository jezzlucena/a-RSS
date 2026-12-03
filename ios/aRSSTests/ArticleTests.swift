import Foundation
import Testing
@testable import aRSS

@Suite("Rich article body")
struct ArticleTests {
    private let decoder = JSONCoding.makeDecoder()

    private static let blocksJSON = """
    [
      { "type": "heading", "level": 2, "spans": [{ "text": "Section" }] },
      { "type": "paragraph", "spans": [{ "text": "Plain " }, { "text": "bold", "bold": true }, { "text": " and " },
                                        { "text": "linked", "italic": true, "href": "https://example.com/a" }] },
      { "type": "quote", "spans": [{ "text": "Said." }] },
      { "type": "list", "ordered": true, "items": [{ "spans": [{ "text": "One" }], "depth": 0 }, { "spans": [{ "text": "Inner" }], "depth": 1 },
                                                   { "spans": [{ "text": "Two" }], "depth": 0 }] },
      { "type": "image", "url": "https://cdn.example.com/a.jpg", "alt": null, "caption": "Photo: AP" },
      { "type": "code", "text": "if (a) {\\n  b();\\n}" },
      { "type": "rule" },
      { "type": "hologram", "frames": 12 }
    ]
    """

    @Test func blocksDecodeAndUnknownTypesAreTolerated() throws {
        let blocks = try decoder.decode([ArticleBlock].self, from: Data(Self.blocksJSON.utf8))
        #expect(blocks.map(\.type) == [.heading, .paragraph, .quote, .list, .image, .code, .rule, .unknown])
        #expect(blocks[0].level == 2)
        #expect(blocks[1].spans?.count == 4)
        #expect(blocks[1].spans?[1] == ArticleSpan(text: "bold", bold: true))
        #expect(blocks[3].ordered == true)
        #expect(blocks[3].items?.map(\.depth) == [0, 1, 0])
        #expect(blocks[4].url == "https://cdn.example.com/a.jpg")
        #expect(blocks[4].alt == nil)
        #expect(blocks[4].caption == "Photo: AP")
        #expect(blocks[5].text == "if (a) {\n  b();\n}")
    }

    @Test func entryDetailCarriesBlocksAndOlderServersOmitThem() throws {
        let plain = try decoder.decode(EntryDetail.self, from: Data(Fixtures.entryDetail.utf8))
        #expect(plain.articleBlocks == nil)
        let rich = Fixtures.entryDetail.replacingOccurrences(of: "\"byline\": \"By Someone\"", with: "\"byline\": \"By Someone\", \"articleBlocks\": \(Self.blocksJSON)")
        let detail = try decoder.decode(EntryDetail.self, from: Data(rich.utf8))
        #expect(detail.articleBlocks?.count == 8)
        #expect(detail.articleText?.contains("Second paragraph") == true)
    }

    @Test func spansBecomeStyledTextWithOnlySafeLinks() throws {
        let text = ArticleText.attributed([
            ArticleSpan(text: "Plain "),
            ArticleSpan(text: "both", bold: true, italic: true),
            ArticleSpan(text: " x = 1", code: true),
            ArticleSpan(text: " site", href: "https://example.com/a"),
            ArticleSpan(text: " mail", href: "mailto:a@example.com"),
            ArticleSpan(text: " bad", href: "javascript:alert(1)"),
            ArticleSpan(text: " file", href: "file:///etc/passwd"),
        ])
        #expect(String(text.characters) == "Plain both x = 1 site mail bad file")
        // The two rejected links carry no attributes, so they merge into one plain run.
        let runs = Array(text.runs)
        try #require(runs.count == 6)
        #expect(runs[0].inlinePresentationIntent == nil)
        #expect(runs[1].inlinePresentationIntent == [.stronglyEmphasized, .emphasized])
        #expect(runs[2].inlinePresentationIntent == .code)
        #expect(runs[3].link == URL(string: "https://example.com/a"))
        #expect(runs[4].link == URL(string: "mailto:a@example.com"))
        #expect(String(text[runs[5].range].characters) == " bad file")
        #expect(runs[5].link == nil)
        #expect(ArticleText.safeURL("mailto:a@example.com", allowMail: false) == nil, "images are http(s) only")
        #expect(ArticleText.safeURL("HTTPS://example.com/a.jpg", allowMail: false) != nil)
    }

    @Test func listMarkersNumberTopLevelOrderedItemsOnly() {
        let items = [ArticleListItem(spans: [], depth: 0), ArticleListItem(spans: [], depth: 1), ArticleListItem(spans: [], depth: 0)]
        #expect(ArticleText.markers(for: items, ordered: true) == ["1.", "—", "2."])
        #expect(ArticleText.markers(for: items, ordered: false) == ["—", "—", "—"])
    }
}
