import { describe, it, expect } from 'vitest';
import { SYSTEM_PROMPT, MAX_ARTICLE_CHARS, buildUserMessage, parseSummaryOutput, splitSummaryLines, SummaryParseError } from '../src/services/llm/prompt.js';

describe('buildUserMessage', () => {
  const base = { title: 'Hello', byline: null, publishedAt: new Date('2026-09-06T12:00:00.000Z'), articleText: 'Body text' };

  it('lays out title, published date and body, omitting an absent byline', () => {
    // The blank separator line is filtered out by the existing `filter(Boolean)`; kept as-is so
    // the message every provider receives doesn't change.
    expect(buildUserMessage(base)).toBe('Title: Hello\nPublished: 2026-09-06T12:00:00.000Z\nBody:\nBody text');
  });

  it('includes the byline when present', () => {
    expect(buildUserMessage({ ...base, byline: 'By Ada' })).toContain('Byline: By Ada');
  });

  it('truncates long articles with a marker', () => {
    const message = buildUserMessage({ ...base, articleText: 'x'.repeat(MAX_ARTICLE_CHARS + 10) });
    expect(message).toContain('…[truncated for length]');
    expect(message.length).toBeLessThan(MAX_ARTICLE_CHARS + 200);
  });
});

describe('parseSummaryOutput', () => {
  const good = 'Intro.\na\nb\nc';

  it('parses four bare lines', () => {
    expect(parseSummaryOutput(good)).toEqual({ intro: 'Intro.', bullets: ['a', 'b', 'c'] });
  });

  it('tolerates code fences, blank lines, Windows newlines and stray bullet markers or labels', () => {
    expect(parseSummaryOutput(`\n\`\`\`text\n${good}\n\`\`\`\n`).bullets).toHaveLength(3);
    expect(parseSummaryOutput('Intro.\r\n\r\n- a\r\n• b\r\n3. c\r\n')).toEqual({ intro: 'Intro.', bullets: ['a', 'b', 'c'] });
    expect(parseSummaryOutput('Intro: Intro.\nBullet 1: a\nBullet 2: b\nBullet 3: c').intro).toBe('Intro.');
  });

  it('rejects the wrong number of lines and prose with SummaryParseError', () => {
    expect(() => parseSummaryOutput('x\na\nb')).toThrow(SummaryParseError);
    expect(() => parseSummaryOutput('x\na\nb\nc\nd')).toThrow(SummaryParseError);
    expect(() => parseSummaryOutput('')).toThrow(SummaryParseError);
    expect(() => parseSummaryOutput('Sure! Here is the summary:')).toThrow(SummaryParseError);
  });

  it('exposes the line splitter the clients mirror for partial rendering', () => {
    expect(splitSummaryLines('Intro.\n- partial bul')).toEqual(['Intro.', 'partial bul']);
  });
});

describe('SYSTEM_PROMPT', () => {
  it('demands the four-line contract the parser expects and the examples follow it', () => {
    expect(SYSTEM_PROMPT).toContain('Return exactly four lines of plain text');
    expect(SYSTEM_PROMPT).not.toContain('{"intro"');
    expect(SYSTEM_PROMPT.endsWith('return only the four lines.')).toBe(true);
    const outputs = SYSTEM_PROMPT.split('Output:\n').slice(1).map((block) => block.split('\n\n')[0]);
    expect(outputs).toHaveLength(8);
    for (const output of outputs) expect(parseSummaryOutput(output).bullets).toHaveLength(3);
  });
});
