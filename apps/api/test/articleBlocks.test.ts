import { describe, it, expect } from 'vitest';
import { JSDOM } from 'jsdom';
import { articleBlock } from '@a-rss/shared';
import { buildArticleBlocks } from '../src/services/articleBlocks.js';
import { extractArticle } from '../src/services/articleExtractor.js';

const baseUrl = 'https://news.example.com/world/story.html';
const blocksOf = (html: string, options: { skipImageUrl?: string; title?: string } = {}) =>
  buildArticleBlocks(JSDOM.fragment(`<div>${html}</div>`), { baseUrl, ...options });

describe('buildArticleBlocks', () => {
  it('keeps paragraphs, headings, quotes and rules, with inline formatting as marked spans', () => {
    const blocks = blocksOf(`
      <h1>Top</h1>
      <p>Plain <strong>bold <em>both</em></strong> and <code>x = 1</code>
         and a <a href="/about">relative link</a>.</p>
      <h3>Section</h3>
      <blockquote><p>First.</p><p>Second.</p></blockquote>
      <hr>
      <h6>Deep</h6>
    `);
    expect(blocks).toEqual([
      { type: 'heading', level: 2, spans: [{ text: 'Top' }] },
      { type: 'paragraph', spans: [
        { text: 'Plain ' },
        { text: 'bold ', bold: true },
        { text: 'both', bold: true, italic: true },
        { text: ' and ' },
        { text: 'x = 1', code: true },
        { text: ' and a ' },
        { text: 'relative link', href: 'https://news.example.com/about' },
        { text: '.' },
      ] },
      { type: 'heading', level: 3, spans: [{ text: 'Section' }] },
      { type: 'quote', spans: [{ text: 'First.' }] },
      { type: 'quote', spans: [{ text: 'Second.' }] },
      { type: 'rule' },
      { type: 'heading', level: 4, spans: [{ text: 'Deep' }] },
    ]);
    for (const block of blocks) expect(() => articleBlock.parse(block)).not.toThrow();
  });

  it('treats line breaks and bare text in containers as paragraph boundaries', () => {
    expect(blocksOf('One line<br><br>Another <b>line</b><div>Third</div>tail')).toEqual([
      { type: 'paragraph', spans: [{ text: 'One line' }] },
      { type: 'paragraph', spans: [{ text: 'Another ' }, { text: 'line', bold: true }] },
      { type: 'paragraph', spans: [{ text: 'Third' }] },
      { type: 'paragraph', spans: [{ text: 'tail' }] },
    ]);
  });

  it('flattens nested lists into items with a depth', () => {
    expect(blocksOf('<ol><li>One</li><li><p>Two <i>too</i></p><ul><li>Inner</li></ul></li><li> </li></ol>')).toEqual([
      { type: 'list', ordered: true, items: [
        { depth: 0, spans: [{ text: 'One' }] },
        { depth: 0, spans: [{ text: 'Two ' }, { text: 'too', italic: true }] },
        { depth: 1, spans: [{ text: 'Inner' }] },
      ] },
    ]);
    expect(blocksOf('<ul><li>Only</li></ul>')[0]).toMatchObject({ type: 'list', ordered: false });
  });

  it('emits images once, with captions, skipping the hero, trackers and inline data', () => {
    const blocks = blocksOf(`
      <p><img src="https://cdn.example.com/hero.jpg?w=1200"></p>
      <figure><picture><source srcset="/a.webp"><img src="/a.jpg" alt=" A  dog "></picture><figcaption>Photo: <b>AP</b></figcaption></figure>
      <p>Text <img src="/inline.png" alt=""> after</p>
      <img src="/a.jpg?w=300">
      <img src="/pixel.gif" width="1" height="1">
      <img src="data:image/png;base64,AAAA">
      <img data-src="//cdn.example.com/lazy.jpg">
      <img srcset="/set-1x.jpg 1x, /set-2x.jpg 2x">
    `, { skipImageUrl: 'https://cdn.example.com/hero.jpg?w=600' });
    expect(blocks).toEqual([
      { type: 'image', url: 'https://news.example.com/a.jpg', alt: 'A dog', caption: 'Photo: AP' },
      { type: 'paragraph', spans: [{ text: 'Text' }] },
      { type: 'image', url: 'https://news.example.com/inline.png', alt: null, caption: null },
      { type: 'paragraph', spans: [{ text: 'after' }] },
      { type: 'image', url: 'https://cdn.example.com/lazy.jpg', alt: null, caption: null },
      { type: 'image', url: 'https://news.example.com/set-1x.jpg', alt: null, caption: null },
    ]);
  });

  it('keeps preformatted text verbatim and turns table rows into lines', () => {
    expect(blocksOf('<pre><code>\nif (a) {\n  b();\n}\n</code></pre><table><tr><th>Year</th><th>Total</th></tr><tr><td>2026</td><td><b>42</b></td></tr></table>')).toEqual([
      { type: 'code', text: 'if (a) {\n  b();\n}' },
      { type: 'paragraph', spans: [{ text: 'Year · Total' }] },
      { type: 'paragraph', spans: [{ text: '2026 · ' }, { text: '42', bold: true }] },
    ]);
  });

  it('never lets markup, scripts or unsafe URLs through', () => {
    const blocks = blocksOf(`
      <p onclick="steal()" style="position:fixed">Hello <span class="x" onmouseover="x()">there</span>
        <a href="javascript:alert(1)">click</a> <a href="data:text/html,x">data</a> <a href="mailto:a@example.com">mail</a></p>
      <script>alert(1)</script><style>p{}</style><iframe src="https://evil.example"></iframe>
      <form><input value="secret"><button>Go</button></form>
      <p hidden>Invisible</p>
      <img src="javascript:alert(1)">
      <marquee>Unknown <blink>tags</blink> keep their text</marquee>
    `);
    expect(blocks).toEqual([
      { type: 'paragraph', spans: [{ text: 'Hello there click data ' }, { text: 'mail', href: 'mailto:a@example.com' }] },
      { type: 'paragraph', spans: [{ text: 'Unknown tags keep their text' }] },
    ]);
    const serialized = JSON.stringify(blocks);
    for (const forbidden of ['<', 'onclick', 'javascript:', 'steal', 'alert', 'secret', 'Invisible']) expect(serialized).not.toContain(forbidden);
  });

  it('drops a heading that only repeats the entry title', () => {
    expect(blocksOf('<h2> The  Big Story </h2><p>Body.</p>', { title: 'the big story' })).toEqual([
      { type: 'paragraph', spans: [{ text: 'Body.' }] },
    ]);
  });
});

describe('extractArticle with blocks', () => {
  const paragraph = (n: number) => `<p>Paragraph ${n} of the story, with <a href="/more/${n}">a link</a> and enough words to look like an article body to the extractor, which wants real prose rather than navigation chrome.</p>`;
  const page = `<!doctype html><html><head><title>Story</title><meta property="og:image" content="https://cdn.example.com/hero.jpg"></head>
    <body><nav><a href="/">Home</a><a href="/world">World</a></nav>
    <article><h1>Story</h1><img src="https://cdn.example.com/hero.jpg?w=800">${[1, 2, 3, 4, 5, 6].map(paragraph).join('')}
    <h2>What happens next</h2><ul><li>First thing</li><li>Second thing</li></ul></article>
    <footer>Copyright</footer></body></html>`;

  it('builds blocks from the same extraction as the plain text, only when asked', () => {
    expect(extractArticle(page, baseUrl).blocks).toBeNull();
    const article = extractArticle(page, baseUrl, { withBlocks: true, title: 'Story' });
    const blocks = article.blocks!;
    expect(article.textContent).toContain('Paragraph 6 of the story');
    expect(blocks.filter((b) => b.type === 'paragraph')).toHaveLength(6);
    expect(blocks.find((b) => b.type === 'paragraph')).toMatchObject({ spans: [
      { text: 'Paragraph 1 of the story, with ' }, { text: 'a link', href: 'https://news.example.com/more/1' }, { text: expect.stringContaining('navigation chrome.') },
    ] });
    expect(blocks).toContainEqual({ type: 'heading', level: 2, spans: [{ text: 'What happens next' }] });
    expect(blocks).toContainEqual({ type: 'list', ordered: false, items: [{ depth: 0, spans: [{ text: 'First thing' }] }, { depth: 0, spans: [{ text: 'Second thing' }] }] });
    // The hero is already shown above the article and the title above that.
    expect(blocks.some((b) => b.type === 'image')).toBe(false);
    expect(blocks.some((b) => b.type === 'heading' && b.spans[0].text === 'Story')).toBe(false);
    expect(JSON.stringify(blocks)).not.toContain('Copyright');
  });
});
