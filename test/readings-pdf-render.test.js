import { describe, it, expect } from 'vitest';
import vm from 'node:vm';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { SCHEDULER_HTML } from '../src/scheduler-html.js';

// The readings PDF is hand-built — no library — so "it looks like a PDF" is not
// enough: a wrong xref offset or a stray byte produces a file that greps fine
// and opens in nothing. These tests run the real generator out of the shipped
// script and then hand the bytes to an actual PDF parser (pypdf), asserting the
// words come back out and the geometry stays inside the page.
//
// Skipped automatically when pypdf is unavailable, so the suite still runs on a
// machine without it — but it is the check that matters here, so a skip is a
// real loss of coverage rather than a pass.

const SERVED_JS = (SCHEDULER_HTML.match(/<script>([\s\S]*?)<\/script>/) || [])[1] || '';

function pythonWithPypdf() {
  try {
    // pypdf pulls in `cryptography` for encrypted files; that import panics in
    // this image, and we never write an encrypted PDF, so it is stubbed out.
    execFileSync('python3', ['-c', 'import sys; sys.modules["cryptography"]=None; import pypdf'],
      { stdio: 'ignore' });
    return true;
  } catch { return false; }
}
const HAVE_PYPDF = pythonWithPypdf();

function fakeEl(id) {
  const e = {
    id, style: {}, dataset: {}, _attrs: {}, innerHTML: '', textContent: '', value: '',
    checked: false, disabled: false,
    appendChild() {}, removeChild() {}, remove() {},
    setAttribute(k, v) { this._attrs[k] = v; },
    getAttribute(k) { return this._attrs[k] ?? null; },
    removeAttribute() {}, addEventListener() {}, removeEventListener() {},
    focus() {}, blur() {}, scrollIntoView() {}, click() {},
    closest() { return null; }, querySelector() { return null; }, querySelectorAll() { return []; },
    getBoundingClientRect() { return { top: 0, left: 0, width: 100, height: 100 }; },
    classList: { add() {}, remove() {}, contains() { return false; }, toggle() {} },
  };
  e.parentNode = { setAttribute() {}, removeAttribute() {}, appendChild() {}, parentNode: { appendChild() {} } };
  return e;
}

function scheduler() {
  const els = {}, store = {};
  const ctx = {
    document: {
      getElementById: (id) => els[id] || (els[id] = fakeEl(id)),
      querySelector: () => null, querySelectorAll: () => [],
      createElement: () => fakeEl('x'), addEventListener() {},
      body: fakeEl('body'), documentElement: fakeEl('html'), activeElement: null,
    },
    console: { log() {}, warn() {}, error() {} },
    setTimeout, clearTimeout, setInterval: () => 0, clearInterval,
    Math, JSON, Date, RegExp, Boolean, parseFloat, parseInt, isFinite, isNaN,
    Number, String, Object, Array, Promise, Error, Map, Set, Intl,
    encodeURIComponent, decodeURIComponent, URLSearchParams,
    alert() {}, confirm: () => true,
    btoa: (s) => Buffer.from(s, 'binary').toString('base64'),
    atob: (s) => Buffer.from(s, 'base64').toString('binary'),
    unescape: globalThis.unescape,
    crypto: { getRandomValues: (a) => a }, navigator: { userAgent: 'test' },
    localStorage: {
      getItem: (k) => store[k] ?? null,
      setItem: (k, v) => { store[k] = String(v); },
      removeItem: (k) => { delete store[k]; },
    },
    fetch: () => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({}) }),
    URL: { createObjectURL: () => 'blob:', revokeObjectURL() {} }, Blob: class {},
  };
  ctx.window = ctx; ctx.self = ctx; ctx.globalThis = ctx;
  ctx.window.location = { origin: 'https://connect.timothystl.org', href: '', search: '' };
  ctx.window.addEventListener = () => {}; ctx.window.removeEventListener = () => {};
  ctx.window.open = () => null;
  ctx.window.innerWidth = 1200; ctx.window.innerHeight = 900;
  ctx.window.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {} });
  vm.createContext(ctx);
  vm.runInContext(SERVED_JS, ctx, { filename: 'scheduler-served.js' });
  ctx.lectCalendar = {
    '2026-08-16': {
      sundayName: '12th Sunday after Pentecost (prop15)', series: 'A',
      psalm: 'Psalm 122 ( 6 )', ot: 'Isaiah 2:1-5',
      epistle: 'Romans 13:( 8-10 ) 11-14', gospel: 'Matthew 21:1-11',
    },
  };
  return ctx;
}

const LECTOR = [{ date: 'Aug 16, 2026', dateISO: '2026-08-16', svc: '8am', role: 'Lector' }];
const LITURGIST = [{ date: 'Aug 16, 2026', dateISO: '2026-08-16', svc: '8am', role: 'Liturgist' }];

// Public-domain (KJV) wording in the indented layout /esv/passage?layout=lines
// returns: poetry at 4 and 8 spaces, prose at 2, a blank line between stanzas.
// Curly quotes, an em dash and the "(ESV)" the short copyright appends are
// added so the punctuation paths are exercised too.
const OT = [
  '    The word that Isaiah the son of Amoz saw concerning Judah and Jerusalem.',
  '    And it shall come to pass in the last days,',
  '        that the mountain of the LORD’s house shall be established in the top of the mountains,',
  '    and shall be exalted above the hills;',
  '        and all nations shall flow unto it.',
  '',
  '    And many people shall go and say, “Come ye,',
  '        and let us go up to the mountain of the LORD”—to the house of the God of Jacob. (ESV)',
].join('\n');
const EPISTLE = '  And that, knowing the time, that now it is high time to awake out of sleep: for now is our '
  + 'salvation nearer than when we believed. The night is far spent, the day is at hand: let us therefore cast '
  + 'off the works of darkness, and let us put on the armour of light. (ESV)';
const GOSPEL = '  And when they drew nigh unto Jerusalem, and were come to Bethphage, unto the mount of Olives, '
  + 'then sent Jesus two disciples, saying unto them, Go into the village over against you. (ESV)';
const TEXT = { 'Isaiah 2:1-5': OT, 'Romans 13:11-14': EPISTLE, 'Matthew 21:1-11': GOSPEL };

function sheetPdf(ctx, assignments, mode) {
  const att = ctx.readingSheetAttachments({ name: 'L' }, assignments, TEXT, mode)[0];
  return Buffer.from(att.content, 'base64').toString('binary');
}

function renderText(pdfBinary) {
  const file = path.join(os.tmpdir(), 'readings-test-' + process.pid + '.pdf');
  fs.writeFileSync(file, Buffer.from(pdfBinary, 'binary'));
  try {
    const out = execFileSync('python3', ['-c', `
import sys, json
sys.modules["cryptography"] = None
from pypdf import PdfReader
r = PdfReader(${JSON.stringify(file)})
print(json.dumps({
  "pages": len(r.pages),
  "each": [(p.extract_text() or "") for p in r.pages],
  "boxes": [[float(p.mediabox.width), float(p.mediabox.height)] for p in r.pages],
}))
`], { encoding: 'utf8' });
    const r = JSON.parse(out);
    r.text = r.each.join('\n');
    r.flat = r.text.replace(/\s+/g, ' ');
    return r;
  } finally { fs.rmSync(file, { force: true }); }
}

const MODES = ['pdf-sheet', 'pdf-lect'];

// These need no PDF library — they read the bytes we just wrote — so they run
// everywhere, including CI. They are the checks that catch a file which greps
// fine but opens in nothing, or text drawn off the page.
describe('reading sheet PDF structure (no parser needed)', () => {
  it('keeps every drawn line on the page, inside the margins', () => {
    // Measured from the content streams, not trusted from the wrap function —
    // a wrong font width would push text under the margin and only show up here.
    const ctx = scheduler();
    MODES.forEach((mode) => {
      const pdf = sheetPdf(ctx, LITURGIST, mode);
      let checked = 0;
      const re = /\/(FR|FB) (\d+(?:\.\d+)?) Tf (\d+(?:\.\d+)?) (\d+(?:\.\d+)?) Td \((.*?)\) Tj/g;
      let m;
      while ((m = re.exec(pdf))) {
        const size = parseFloat(m[2]), x = parseFloat(m[3]), y = parseFloat(m[4]);
        const bs = String.fromCharCode(92);
        const text = m[5].split(bs + '(').join('(').split(bs + ')').join(')').split(bs + bs).join(bs);
        expect(x).toBeGreaterThanOrEqual(36);
        expect(x + ctx.pdfTextWidth(text, size)).toBeLessThanOrEqual(612 - 36);
        expect(y).toBeGreaterThanOrEqual(24);
        expect(y).toBeLessThanOrEqual(792 - 24);
        checked++;
      }
      expect(checked).toBeGreaterThan(10);
    });
  });

  it('has an xref table whose offsets really point at their objects', () => {
    // pypdf silently REBUILDS a broken xref, so parsing successfully does not
    // prove the table is right — and a reader that does not rebuild would fail
    // to open the file. Check the offsets by hand.
    const ctx = scheduler();
    MODES.forEach((mode) => {
      const pdf = sheetPdf(ctx, LITURGIST, mode);
      const startxref = parseInt(pdf.slice(pdf.lastIndexOf('startxref') + 9).trim(), 10);
      expect(pdf.slice(startxref, startxref + 4)).toBe('xref');
      const header = /xref\n0 (\d+)\n/.exec(pdf.slice(startxref));
      const size = parseInt(header[1], 10);
      expect(pdf).toContain('/Size ' + size);
      const entries = pdf.slice(startxref + header.index + header[0].length).split('\n').slice(0, size);
      expect(entries[0]).toContain('65535 f');
      for (let id = 1; id < size; id++) {
        const off = parseInt(entries[id].slice(0, 10), 10);
        expect(pdf.slice(off, off + String(id).length + 6)).toBe(id + ' 0 obj');
      }
      // ...and each content stream is exactly as long as it says.
      const streams = [...pdf.matchAll(/<< \/Length (\d+) >>\nstream\n/g)];
      expect(streams.length).toBeGreaterThan(0);
      streams.forEach((st) => {
        const from = st.index + st[0].length;
        expect(pdf.slice(from + parseInt(st[1], 10), from + parseInt(st[1], 10) + 9)).toBe('endstream');
      });
    });
  });

  it('stays a small attachment', () => {
    const ctx = scheduler();
    ctx.readingSheetAttachments({ name: 'L' }, LITURGIST, TEXT, 'pdf').forEach((att) => {
      const bytes = Buffer.from(att.content, 'base64').length;
      expect(bytes).toBeLessThan(40 * 1024);       // no embedded font, so a few KB
      expect(bytes).toBeGreaterThan(500);
    });
  });
});

describe.skipIf(!HAVE_PYPDF)('reading sheets, parsed by a real PDF reader', () => {
  it('puts the Old Testament on the front and the other lessons on the back', () => {
    const ctx = scheduler();
    const lector = renderText(sheetPdf(ctx, LECTOR, 'pdf-sheet'));
    expect(lector.pages).toBe(2);
    lector.boxes.forEach((b) => expect(b).toEqual([612, 792]));      // US Letter
    expect(lector.each[0]).toContain('Old Testament Reading');
    expect(lector.each[1]).toContain('Epistle');
    expect(lector.text).not.toContain('Holy Gospel');               // the Lector does not read it
    const lit = renderText(sheetPdf(ctx, LITURGIST, 'pdf-sheet'));
    expect(lit.pages).toBe(2);
    expect(lit.each[1]).toContain('Epistle');
    expect(lit.each[1]).toContain('Holy Gospel');
  });

  it('starts each reading on its own page in the lectionary style, with its announcement', () => {
    const ctx = scheduler();
    const r = renderText(sheetPdf(ctx, LITURGIST, 'pdf-lect'));
    expect(r.pages).toBe(3);
    expect(r.each[0]).toContain('Old Testament Reading');
    expect(r.each[0]).toContain('The Old Testament Reading is from Isaiah, chapter two.');
    expect(r.each[1]).toContain('The Epistle is from Romans, chapter thirteen.');
    expect(r.each[2]).toContain('The Holy Gospel according to St. Matthew, the twenty-first chapter.');
  });

  it('keeps every word of the reading, in order', () => {
    const ctx = scheduler();
    const words = (s) => s.replace(/\(ESV\)/g, ' ').replace(/[^A-Za-z’']+/g, ' ').trim().split(' ');
    MODES.forEach((mode) => {
      const r = renderText(sheetPdf(ctx, LITURGIST, mode));
      const got = words(r.flat);
      [OT, EPISTLE, GOSPEL].forEach((reading) => {
        let at = 0;
        words(reading).forEach((w) => {
          const i = got.indexOf(w, at);
          expect(i, mode + ': lost or reordered "' + w + '"').toBeGreaterThanOrEqual(at);
          at = i + 1;
        });
      });
    });
  });

  it('tags each reference with "(ESV)" instead of trailing the read-aloud text', () => {
    // Crossway requires the letters ESV with each quotation; that rides the
    // reference rather than ending the passage the reader stops on.
    const ctx = scheduler();
    MODES.forEach((mode) => {
      const r = renderText(sheetPdf(ctx, LITURGIST, mode));
      expect(r.flat).toContain('Isaiah 2:1-5 (ESV)');
      expect(r.flat).not.toContain('God of Jacob. (ESV)');
      expect((r.flat.match(/\(ESV\)/g) || []).length).toBe(3);
    });
  });

  it('preserves the curly quotes and em dash rather than mangling them', () => {
    const ctx = scheduler();
    MODES.forEach((mode) => {
      const r = renderText(sheetPdf(ctx, LECTOR, mode));
      expect(r.flat).toContain('“Come ye');
      expect(r.flat).toContain('LORD”—to');
      expect(r.flat).toContain('LORD’s house');
    });
  });

  it('carries the Crossway notice, with its ® and © intact, on every page', () => {
    const ctx = scheduler();
    MODES.forEach((mode) => {
      const r = renderText(sheetPdf(ctx, LITURGIST, mode));
      r.each.forEach((page) => {
        const flat = page.replace(/\s+/g, ' ');
        expect(flat).toContain('ESV® Bible');
        expect(flat).toContain('© 2001 by Crossway');
        expect(flat).toContain('All rights reserved');
      });
    });
  });

  it('gives a hard name its pronunciation once, in the lectionary style only', () => {
    const ctx = scheduler();
    const lect = renderText(sheetPdf(ctx, LITURGIST, 'pdf-lect'));
    const guide = ctx.RS_PRON['Bethphage'];
    expect(guide).toBeTruthy();
    expect(lect.flat.split(guide).length - 1).toBe(1);
    expect(renderText(sheetPdf(ctx, LITURGIST, 'pdf-sheet')).flat).not.toContain(guide);
  });
});
