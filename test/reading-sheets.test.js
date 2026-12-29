import { describe, it, expect } from 'vitest';
import vm from 'node:vm';
import { SCHEDULER_HTML } from '../src/scheduler-html.js';
import { READING_SHEETS_JS } from '../src/scheduler-reading-sheets.js';
import { READING_PRONUNCIATIONS } from '../src/reading-pronunciations.js';

// The layout rules behind the reading sheets (src/scheduler-reading-sheets.js):
// reading the indented ESV text, setting breath lines, placing pronunciation
// guides, and the announcement a reader says first. Crossway allows no changes
// to the words, so the rule every test here leans on is that the words in equal
// the words out, in order — only line ends and indents are ours.
//
// Fixtures are public-domain (KJV) wording laid out the way
// /esv/passage?layout=lines lays out ESV text.

const SERVED_JS = (SCHEDULER_HTML.match(/<script>([\s\S]*?)<\/script>/) || [])[1] || '';

// The block on its own, plus the few scheduler helpers it leans on, so these
// tests exercise the rules without booting the whole scheduler.
function rules() {
  const ctx = { Math, JSON, Object, Array, String, RegExp, parseInt, parseFloat, btoa: (s) => Buffer.from(s, 'binary').toString('base64') };
  vm.createContext(ctx);
  vm.runInContext(`
    var PDF_WRAP_SAFETY = 0.94;
    function pdfTextWidth(s, size) { return String(s).length * size * 0.5; }
    function pdfEscape(s) { return String(s); }
    function pdfWrap(t, w, size) { return [String(t)]; }
    var ESV_COPYRIGHT_NOTICE = 'notice';
  `, ctx);
  vm.runInContext(READING_SHEETS_JS, ctx);
  return ctx;
}
const words = (s) => String(s).split(/\s+/).filter(Boolean);

describe('the reading sheets are in the served scheduler', () => {
  it('ships the block inside the scheduler script, escapes intact', () => {
    expect(SERVED_JS).toContain('function readingSheetAttachments(');
    expect(SERVED_JS).toContain("var RS_CLOSERS = '\"\\'\\u2019\\u201d)]\\u00bb';");
    expect(SERVED_JS).not.toContain('__RS_PRON__');
  });

  it('carries the pronunciation table', () => {
    const ctx = rules();
    expect(Object.keys(ctx.RS_PRON).length).toBe(Object.keys(READING_PRONUNCIATIONS).length);
    expect(ctx.RS_PRON['Zion']).toBe(READING_PRONUNCIATIONS['Zion']);
  });
});

describe('reading the indented passage text', () => {
  it('tells prose from poetry, and a stanza break from a new line', () => {
    const ctx = rules();
    const blocks = ctx.rsParsePassage([
      '  In the beginning was the Word.',
      '    Lift up your heads, O ye gates;',
      '        and be ye lift up, ye everlasting doors;',
      '',
      '    Who is this King of glory?',
      '      And he said unto them, Go. (ESV)',
    ].join('\n'));
    expect(blocks.map((b) => b.type)).toEqual(['p', 'q1', 'q2', 'q1', 'p']);
    expect(blocks.map((b) => b.gap)).toEqual([true, false, false, true, false]);
    expect(blocks[4].text).toBe('And he said unto them, Go.');     // "(ESV)" comes off the text
  });

  it('marks verses the lectionary leaves out, and set-off lines', () => {
    const ctx = rules();
    const blocks = ctx.rsParsePassage('  First part.\n\n\u2026\n\n  Second part.\n' + ' '.repeat(40) + 'Selah');
    expect(blocks.map((b) => b.type)).toEqual(['p', 'el', 'p', 'qr']);
  });

  it('drops bracketed verse numbers if any arrive', () => {
    const ctx = rules();
    expect(ctx.rsParsePassage('  [1] In the beginning [2] was the Word.')[0].text).toBe('In the beginning was the Word.');
  });
});

describe('breath lines', () => {
  const PROSE = '  And when the days of her purification according to the law of Moses were accomplished, '
    + 'they brought him to Jerusalem, to present him to the Lord; and, behold, there was a man in Jerusalem, '
    + 'whose name was Simeon; and the same man was just and devout, waiting for the consolation of Israel.';

  it('never changes, drops or reorders a word', () => {
    const ctx = rules();
    const lines = ctx.rsSenseLines(ctx.rsParsePassage(PROSE), 52);
    expect(words(lines.map((l) => l.text).join(' '))).toEqual(words(PROSE));
  });

  it('starts each sentence and clause at the margin and steps in after a comma', () => {
    const ctx = rules();
    const lines = ctx.rsSenseLines(ctx.rsParsePassage(PROSE), 52);
    expect(lines[0].lv).toBe(0);
    const afterSemi = lines.find((l) => l.text.startsWith('and, behold,'));
    expect(afterSemi.lv).toBe(0);
    const afterComma = lines.find((l) => l.text.startsWith('to present him'));
    expect(afterComma.lv).toBeGreaterThan(0);
  });

  it('splits an over-long phrase near its middle and marks the run-on with an arrow', () => {
    const ctx = rules();
    const lines = ctx.rsSenseLines(ctx.rsParsePassage(PROSE), 52);
    lines.forEach((l) => expect(l.text.length).toBeLessThanOrEqual(60));
    const runOn = lines.filter((l) => l.arrow);
    expect(runOn.length).toBeGreaterThan(0);
    runOn.forEach((l) => expect(l.text).not.toMatch(/[,;:.?!]$/));   // only where there is no pause
  });

  it('keeps a lone word with its phrase', () => {
    const ctx = rules();
    const lines = ctx.rsSenseLines(ctx.rsParsePassage('  Crying, Abba, Father.'), 52);
    expect(lines.map((l) => l.text)).toEqual(['Crying, Abba, Father.']);
  });

  it('keeps the poet’s own lines and levels', () => {
    const ctx = rules();
    const lines = ctx.rsSenseLines(ctx.rsParsePassage('    The LORD is my shepherd;\n        I shall not want.'), 52);
    expect(lines.map((l) => [l.lv, l.text])).toEqual([[0, 'The LORD is my shepherd;'], [1, 'I shall not want.']]);
  });

  it('is safe with words that are also object property names', () => {
    const ctx = rules();
    const t = '  The constructor and the toString of the prototype, hasOwnProperty, valueOf.';
    expect(words(ctx.rsSenseLines(ctx.rsParsePassage(t), 52).map((l) => l.text).join(' '))).toEqual(words(t));
  });
});

describe('pronunciation guides', () => {
  it('marks only the first appearance of a name, possessives included', () => {
    const ctx = rules();
    const lines = [
      { type: 'line', text: 'For Zion’s sake will I not hold my peace,' },
      { type: 'line', text: 'and Zion shall be called Sought out,' },
    ];
    expect(ctx.rsAddGuides(lines, { Zion: 'ZIGH-uhn' })).toEqual(['Zion']);
    expect(lines[0].prons).toEqual(['ZIGH-uhn']);
    expect(lines[1].prons).toBeUndefined();
  });

  it('puts at most two guides on one line', () => {
    const ctx = rules();
    const lines = [{ type: 'line', text: 'Gibeon and Ajalon and Gilgal' }];
    ctx.rsAddGuides(lines, { Gibeon: 'a', Ajalon: 'b', Gilgal: 'c' });
    expect(lines[0].prons).toEqual(['a', 'b']);
  });

  it('matches a name by case, and a hard ordinary word in any case', () => {
    const ctx = rules();
    const lines = [{ type: 'line', text: 'the mark of the Mark, and the ephod' }];
    ctx.rsAddGuides(lines, { Mark: 'X', ephod: 'EE-fahd' });
    expect(lines[0].prons).toEqual(['X', 'EE-fahd']);
  });
});

describe('the announcement', () => {
  it('names the book and chapter the way a reader says them', () => {
    const ctx = rules();
    expect(ctx.rsAnnouncement('ot', 'Old Testament Reading', '1 Kings 3:4-15'))
      .toBe('The Old Testament Reading is from First Kings, chapter three.');
    expect(ctx.rsAnnouncement('ep', 'Epistle', '2 Peter 3:8-14')).toBe('The Epistle is from Second Peter, chapter three.');
    expect(ctx.rsAnnouncement('ot', 'Old Testament Reading', 'Isaiah 61:10-62:3'))
      .toBe('The Old Testament Reading is from Isaiah, chapters 61 and 62.');
    expect(ctx.rsAnnouncement('gs', 'Holy Gospel', 'Luke 2:22-40'))
      .toBe('The Holy Gospel according to St. Luke, the second chapter.');
    expect(ctx.rsAnnouncement('gs', 'Holy Gospel', 'Matthew 21:1-11'))
      .toBe('The Holy Gospel according to St. Matthew, the twenty-first chapter.');
    expect(ctx.rsAnnouncement('ot', 'Old Testament Reading', 'Psalm 23')).toBe('The Old Testament Reading is from Psalm twenty-three.');
    expect(ctx.rsAnnouncement('ot', 'Old Testament Reading', '')).toBe('');
  });
});

describe('the two-sided sheet', () => {
  it('never breaks the two columns inside a line that wrapped', () => {
    const ctx = rules();
    const stanza = '    I will greatly rejoice in the LORD, my soul shall be joyful in my God;\n'
      + '        for he hath clothed me with the garments of salvation,\n';
    const text = Array.from({ length: 20 }, () => stanza).join('\n');
    const pages = ctx.rsFront({ meta: 'm' }, { key: 'ot', label: 'Old Testament Reading', shown: 'Isaiah 61:10', text });
    expect(pages).toHaveLength(1);
    // Two columns, and the second one starts with a line's beginning, not its continuation.
    const draws = [...pages[0].matchAll(/Tf (\d+(?:\.\d+)?) (\d+(?:\.\d+)?) Td \((.*?)\) Tj/g)]
      .map((m) => ({ x: parseFloat(m[1]), y: parseFloat(m[2]), t: m[3] }));
    const col2 = draws.filter((d) => d.x > 306 && d.y < 740 && d.y > 60).sort((a, b) => b.y - a.y);
    expect(col2.length).toBeGreaterThan(3);
    expect(col2[0].t).toMatch(/^(I will|for he)/);
  });
});
