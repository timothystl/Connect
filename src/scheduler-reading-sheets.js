// ── Reading sheets for the Lector and Liturgist ─────────────────────────────
// Two printable PDFs the assignment and reminder emails can attach, built in the
// browser from the ESV text the Worker's /esv/passage proxy returns (layout=lines,
// so paragraph and poetry indentation survive):
//
//   • The readings sheet — one sheet, two-sided: the Old Testament (or First)
//     Reading on the front in two columns, the Epistle (and, for the Liturgist,
//     the Gospel) on the back. Type is fitted from 14 pt down so each side fits.
//   • Lectionary-style pages — one reading per page, set in breath ("sense")
//     lines the way the lectern lectionary sets them, with the spoken
//     announcement above each reading and pronunciation guides in the margin the
//     first time a hard name appears. A reading that runs long goes onto a
//     second page; one that would just miss fitting is single-spaced instead.
//
// Rule-based only. Crossway does not allow the ESV text to be processed by an AI
// system, and it allows no changes to the words: this code only decides where a
// line ends and how far it is indented, never what it says. The breath-line rules
// are our own (punctuation, conjunctions, phrase length) — not a copy of any
// publisher's arrangement — and match the Lector Readings desktop tool.
//
// Interpolated into the scheduler's <script> (src/scheduler-html.js), so it runs
// in the same scope as pdfEscape / pdfTextWidth / pdfWrap / esvTextFor /
// readingsForRole / getReadingsForDate / cleanReading / tidyReadingRef /
// roleLabel / ESV_COPYRIGHT_NOTICE / lectCalendar. Written as String.raw so the
// regexes and \u escapes below reach the browser exactly as written: no
// backticks and no dollar-brace sequences anywhere in it.
import { READING_PRONUNCIATIONS } from './reading-pronunciations.js';

const CODE = String.raw`
// ===== READING SHEETS (see src/scheduler-reading-sheets.js) =====
function rsSet(words) {
  var o = Object.create(null);
  words.split(' ').forEach(function(w) { if (w) o[w] = 1; });
  return o;
}
var RS_CLOSERS = '"\'\u2019\u201d)]\u00bb';
var RS_OPENERS = '"\'\u201c\u2018([\u00ab';
var RS_TRAIL = RS_CLOSERS + ',;:.?!\u2014\u2013';
var RS_COORD = rsSet('and but or nor yet so for then now');
var RS_SUBJ = rsSet('i you he she it we they there this these those the a an his her their our my your its all no one many some each every god jesus christ');
var RS_SPLIT_BEFORE = rsSet('and but or that who whom which whose to for from with by in into on upon through because so as when where while before after until at among against without according concerning than nor yet if since saying');
var RS_BIND = rsSet('according the a an his her my your our their its this these those of to in into on upon with by for from at and or but nor not o every all no son sons');

function rsBare(w) {
  var i = 0, j = w.length;
  while (i < j && RS_OPENERS.indexOf(w.charAt(i)) >= 0) i++;
  while (j > i && RS_TRAIL.indexOf(w.charAt(j - 1)) >= 0) j--;
  return w.slice(i, j);
}
function rsLow(w) { return rsBare(w).toLowerCase(); }
function rsIsUpper(ch) { return !!ch && ch !== ch.toLowerCase() && ch === ch.toUpperCase(); }
function rsEndKind(w) {
  var j = w.length;
  while (j > 0 && RS_CLOSERS.indexOf(w.charAt(j - 1)) >= 0) j--;
  if (!j) return null;
  var c = w.charAt(j - 1);
  if ('.?!'.indexOf(c) >= 0) return 'sentence';
  if (';:'.indexOf(c) >= 0) return 'clause';
  if (c === ',' || c === '\u2014') return 'comma';
  return null;
}

// ESV plain text as /esv/passage?layout=lines returns it (indent-paragraphs=2,
// indent-poetry-lines=4): prose paragraphs start at 2 spaces (6 when one follows
// poetry), poetry lines at multiples of 4, set-off lines at 20 or more, a blank
// line between stanzas. A line holding only an ellipsis marks verses the
// lectionary leaves out (esvFetchPassages puts it between passages).
// Returns blocks: { type: 'p' | 'q1' | 'q2' | 'qr' | 'el', text, gap }.
function rsParsePassage(text) {
  var lines = String(text || '').replace(/\r/g, '').split('\n');
  function ind(l) { var n = 0; while (n < l.length && l.charAt(n) === ' ') n++; return n; }
  function isProse(n) { return n < 3 || n % 4 === 2; }
  var poetry = [];
  lines.forEach(function(l) {
    if (!l.trim()) return;
    var n = ind(l);
    if (!isProse(n) && n < 20 && poetry.indexOf(n) < 0) poetry.push(n);
  });
  poetry.sort(function(a, b) { return a - b; });
  var base = poetry.length ? poetry[0] : 0;
  var blocks = [], gap = true, curP = null;
  lines.forEach(function(l) {
    var t = l.trim();
    if (!t) { gap = true; curP = null; return; }
    if (t === '\u2026') { blocks.push({ type: 'el', text: '', gap: true }); gap = true; curP = null; return; }
    var n = ind(l);
    var content = t.replace(/\[\d+\]\s*/g, '').replace(/\s+/g, ' ').replace(/\s*\(ESV\)\s*$/, '').trim();
    if (!content) return;
    var type;
    if (n >= 20) type = 'qr';
    else if (!isProse(n)) type = n <= base ? 'q1' : 'q2';
    else {
      if (n === 0 && curP && !gap) { curP.text += ' ' + content; return; }   // wrapped prose
      type = 'p';
    }
    var b = { type: type, text: content, gap: gap };
    blocks.push(b);
    curP = type === 'p' ? b : null;
    gap = false;
  });
  return blocks;
}

// ── Breath lines ──
// A phrase ends at punctuation. A one-word phrase ("Behold,") joins the phrase
// after it; a lone last word ("Father.") stays with the one before. Each new
// sentence or clause starts at the margin; what follows a comma steps in one
// level (at most two), except a coordinating conjunction that starts a fresh
// statement ("and he said"), which goes back to the margin.
function rsChunks(words) {
  var out = [], cur = [];
  words.forEach(function(w) {
    cur.push(w);
    var k = rsEndKind(w);
    if (k) { out.push({ w: cur, k: k }); cur = []; }
  });
  if (cur.length) out.push({ w: cur, k: null });
  var merged = [], i = 0;
  while (i < out.length) {
    var c = out[i];
    if (c.w.length === 1 && c.k === 'comma' && i + 1 < out.length) {
      out[i + 1] = { w: c.w.concat(out[i + 1].w), k: out[i + 1].k };
      i++; continue;
    }
    if (c.w.length === 1 && c.k !== 'comma' && merged.length && merged[merged.length - 1].k === 'comma') {
      var p = merged[merged.length - 1];
      merged[merged.length - 1] = { w: p.w.concat(c.w), k: c.k };
      i++; continue;
    }
    merged.push(c); i++;
  }
  return merged;
}

function rsLen(ws) {
  var n = 0;
  for (var i = 0; i < ws.length; i++) n += ws[i].length;
  return n + Math.max(0, ws.length - 1);
}

// Breaks a phrase that is too long before a joining word near its middle. The
// first part gets an arrow when the break is not at punctuation: the reader
// carries on without a pause.
function rsSplit(ws, maxc) {
  if (rsLen(ws) <= maxc || ws.length < 4) return [[ws, false]];
  var pos = 0, starts = [];
  ws.forEach(function(w) { starts.push(pos); pos += w.length + 1; });
  var total = pos - 1, aim = Math.min(total / 2, maxc * 0.66), best = null;
  for (var i = 2; i < ws.length - 1; i++) {
    var left = starts[i] - 1, right = total - starts[i];
    if (left < 14 || right < 10) continue;
    var sc = Math.abs(left - aim);
    if (RS_SPLIT_BEFORE[rsLow(ws[i])]) sc -= 18;
    if (rsEndKind(ws[i - 1])) sc -= 25;
    if (left > maxc) sc += 100;
    if (RS_BIND[rsLow(ws[i - 1])] && !rsEndKind(ws[i - 1])) sc += 60;
    if (rsLow(ws[i]) === 'of') sc += 30;
    if (best === null || sc < best[0]) best = [sc, i];
  }
  if (best === null) return [[ws, false]];
  var k = best[1], a = rsSplit(ws.slice(0, k), maxc), b = rsSplit(ws.slice(k), maxc);
  a[a.length - 1] = [a[a.length - 1][0], !rsEndKind(ws[k - 1])];
  return a.concat(b);
}
function rsSplitLong(ws, lv, maxc) {
  return rsSplit(ws, maxc).map(function(p, j) {
    return { w: p[0], lv: j === 0 ? lv : Math.min(lv + 1, 3), arrow: p[1] };
  });
}

function rsProse(ws, maxc) {
  var lines = [], prevEnd = 'start', prevLv = 0, prevFirst = null;
  rsChunks(ws).forEach(function(ch) {
    var c = ch.w, fw = rsLow(c[0]);
    var sw = c.length > 1 ? rsLow(c[1]) : '';
    var cap2 = c.length > 1 && rsIsUpper(rsBare(c[1]).charAt(0));
    var lv;
    if (prevEnd === 'start' || prevEnd === 'sentence' || prevEnd === 'clause') lv = 0;
    else if (RS_COORD[fw] && (RS_SUBJ[sw] || cap2)) lv = 0;
    else if (fw === prevFirst && !RS_COORD[fw]) lv = prevLv;
    else if (c[0].charAt(0) === '\u201c' || c[0].charAt(0) === '"') lv = Math.min(prevLv + 1, 2);
    else if (RS_COORD[fw]) lv = Math.max(prevLv, 1);
    else lv = Math.min(prevLv + 1, 2);
    lines = lines.concat(rsSplitLong(c, lv, maxc));
    prevEnd = ch.k || 'comma'; prevLv = lv; prevFirst = fw;
  });
  return lines;
}

// Blocks -> breath lines: { type: 'line', lv, text, arrow, gap } or { type: 'el' }.
// Poetry keeps the publisher's own lines and levels; only an over-long one is split.
function rsSenseLines(blocks, maxc) {
  maxc = maxc || 52;
  var out = [];
  (blocks || []).forEach(function(b) {
    if (b.type === 'el') { out.push({ type: 'el', gap: true }); return; }
    var ws = String(b.text || '').split(' ').filter(function(w) { return w; });
    if (!ws.length) return;
    var parts = b.type === 'p' ? rsProse(ws, maxc)
      : rsSplitLong(ws, b.type === 'q2' ? 1 : (b.type === 'qr' ? 2 : 0), maxc + 6);
    parts.forEach(function(p, j) {
      out.push({ type: 'line', lv: p.lv, text: p.w.join(' '), arrow: p.arrow, gap: !!b.gap && j === 0 });
    });
  });
  if (out.length) out[0].gap = false;
  return out;
}

// ── Pronunciation guides ──
// The first line where a hard name appears gets its guide (at most two per line).
var RS_PRON = __RS_PRON__;
var RS_WORD = /[A-Za-z][A-Za-z\u2019'\-]*[A-Za-z]|[A-Za-z]/;
function rsAddGuides(lines, table) {
  table = table || RS_PRON;
  var names = Object.create(null), hard = Object.create(null);
  Object.keys(table).forEach(function(k) {
    if (rsIsUpper(k.charAt(0))) names[k] = table[k]; else hard[k.toLowerCase()] = table[k];
  });
  var seen = Object.create(null), guided = [];
  (lines || []).forEach(function(ln) {
    if (ln.type !== 'line') return;
    var found = [];
    ln.text.split(' ').forEach(function(raw) {
      var m = RS_WORD.exec(raw);
      if (!m) return;
      var w = m[0], base = w.replace(/(\u2019s|'s|\u2019|')$/, '');
      var key = (base in names) ? base : ((w in names) ? w : null);
      var guide = key ? names[key] : null;
      if (guide == null && !rsIsUpper(base.charAt(0)) && (base.toLowerCase() in hard)) {
        key = base.toLowerCase(); guide = hard[key];
      }
      if (guide != null && !seen[key]) { seen[key] = 1; found.push(guide); guided.push(key); }
    });
    if (found.length) ln.prons = found.slice(0, 2);
  });
  return guided;
}

// ── The spoken announcement before each reading ──
var RS_ONES = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven',
  'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
var RS_TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
var RS_ORD_ONES = ['', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth',
  'tenth', 'eleventh', 'twelfth', 'thirteenth', 'fourteenth', 'fifteenth', 'sixteenth', 'seventeenth',
  'eighteenth', 'nineteenth'];
var RS_ORD_TENS = ['', '', 'twentieth', 'thirtieth', 'fortieth', 'fiftieth', 'sixtieth', 'seventieth',
  'eightieth', 'ninetieth'];
var RS_LEAD = { '1': 'First', '2': 'Second', '3': 'Third' };
var RS_EVANGELIST = { Matthew: 'St. Matthew', Mark: 'St. Mark', Luke: 'St. Luke', John: 'St. John' };
function rsWords(n) {
  if (n < 20) return RS_ONES[n];
  if (n < 100) return RS_TENS[Math.floor(n / 10)] + (n % 10 ? '-' + RS_ONES[n % 10] : '');
  return 'one hundred' + (n > 100 ? ' ' + rsWords(n - 100) : '');
}
function rsOrdinal(n) {
  if (n < 20) return RS_ORD_ONES[n];
  if (n < 100) return n % 10 === 0 ? RS_ORD_TENS[n / 10] : RS_TENS[Math.floor(n / 10)] + '-' + RS_ORD_ONES[n % 10];
  return n > 100 ? 'one hundred ' + rsOrdinal(n - 100) : 'one hundredth';
}
function rsBookAndChapters(ref) {
  var m = /^\s*([1-3])?\s*([A-Za-z][A-Za-z .]*?)\s+(\d+)(.*)$/.exec(String(ref || ''));
  if (!m) return null;
  var chapters = [parseInt(m[3], 10)], rest = m[4], r;
  [/[-\u2013\u2014]\s*(\d+)\s*:/g, /[;,]\s*(\d+)\s*:/g].forEach(function(re) {
    while ((r = re.exec(rest))) {
      var c = parseInt(r[1], 10);
      if (chapters.indexOf(c) < 0) chapters.push(c);
    }
  });
  var name = m[2].trim().replace(/^Psalms?$/, 'Psalm');
  return { spoken: (m[1] ? RS_LEAD[m[1]] + ' ' : '') + name, chapters: chapters };
}
function rsAnnouncement(key, label, ref) {
  var bc = rsBookAndChapters(ref);
  if (!bc) return '';
  var spoken = bc.spoken, chs = bc.chapters, lastCh = chs[chs.length - 1];
  if (key === 'gs') {
    var ev = RS_EVANGELIST[spoken] || spoken;
    return chs.length === 1
      ? 'The Holy Gospel according to ' + ev + ', the ' + rsOrdinal(chs[0]) + ' chapter.'
      : 'The Holy Gospel according to ' + ev + ', chapters ' + chs[0] + ' and ' + lastCh + '.';
  }
  var where = chs.length === 1 ? 'chapter ' + rsWords(chs[0]) : 'chapters ' + chs[0] + ' and ' + lastCh;
  if (spoken === 'Psalm') { spoken = 'Psalm ' + rsWords(chs[0]); where = ''; }
  return 'The ' + label + ' is from ' + spoken + (where ? ', ' + where : '') + '.';
}

// ── Who gets which sheet ──
// One sheet per Sunday and role, from that person's assignments. Two services on
// the same Sunday share a sheet. A reading whose text did not come back is left
// off (the email still names and links it); with none left there is no sheet.
function rsKeyFor(label) { return label === 'OT' ? 'ot' : (label === 'Epistle' ? 'ep' : 'gs'); }
function rsSheetsFor(assignments, textMap) {
  var byKey = Object.create(null), sheets = [];
  (assignments || []).forEach(function(a) {
    var rd = a.dateISO ? getReadingsForDate(a.dateISO) : null;
    var items = readingsForRole(a.role, rd);
    if (!items.length) return;
    var k = (a.dateISO || a.date) + '|' + String(a.role || '').toLowerCase();
    if (byKey[k]) { if (a.svc && byKey[k].svcs.indexOf(a.svc) < 0) byKey[k].svcs.push(a.svc); return; }
    var readings = [];
    items.forEach(function(it) {
      var text = esvTextFor(textMap, it.ref);
      if (!text || !String(text).trim()) return;
      var key = rsKeyFor(it.label), ref = cleanReading(it.ref);
      var label = key === 'ot' ? (/^\s*Acts\b/i.test(ref) ? 'First Reading' : 'Old Testament Reading')
                : key === 'ep' ? 'Epistle' : 'Holy Gospel';
      readings.push({ key: key, label: label, ref: ref, shown: tidyReadingRef(it.ref), text: text });
    });
    if (!readings.length) return;
    var sh = { date: a.date || '', dateISO: a.dateISO || '', role: a.role, svcs: a.svc ? [a.svc] : [], readings: readings };
    byKey[k] = sh;
    sheets.push(sh);
  });
  sheets.forEach(function(sh) { sh.meta = rsMeta(sh); });
  return sheets;
}
function rsMeta(sh) {
  var cal = (typeof lectCalendar !== 'undefined' && lectCalendar && lectCalendar[sh.dateISO]) || null;
  var day = cal && cal.sundayName ? String(cal.sundayName).replace(/\s*\(.*?\)\s*/g, ' ').replace(/\s+/g, ' ').trim() : '';
  var svc = sh.svcs.indexOf('both services') >= 0 ? 'Both Services' : sh.svcs.join(' & ');
  return [sh.date, day, svc, roleLabel(sh.role)].filter(function(x) { return x; }).join('  \u00b7  ');
}

// ── Drawing ──
var RS_PW = 612, RS_PH = 792;
function rsNum(n) { return (Math.round(n * 100) / 100).toString(); }
function rsText(x, y, size, bold, gray, text) {
  if (!text) return '';
  var t = 'BT /' + (bold ? 'FB' : 'FR') + ' ' + rsNum(size) + ' Tf ' + rsNum(x) + ' ' + rsNum(y)
    + ' Td (' + pdfEscape(text) + ') Tj ET';
  return (gray ? 'q ' + gray + ' g ' + t + ' Q' : t) + '\n';
}
function rsTextRight(xr, y, size, bold, gray, text) {
  return rsText(xr - pdfTextWidth(text, size), y, size, bold, gray, text);
}
// A small arrow after a line that runs on without a pause.
function rsArrow(x, y) {
  return 'q 0.35 g 0.35 G 0.9 w ' + rsNum(x) + ' ' + rsNum(y) + ' m ' + rsNum(x + 7) + ' ' + rsNum(y) + ' l S '
    + rsNum(x + 6.5) + ' ' + rsNum(y + 2.8) + ' m ' + rsNum(x + 10.5) + ' ' + rsNum(y) + ' l '
    + rsNum(x + 6.5) + ' ' + rsNum(y - 2.8) + ' l f Q\n';
}
// A small square at the end of a reading.
function rsEndMark(x, y) {
  return 'q 0.25 g ' + rsNum(x) + ' ' + rsNum(y + 1) + ' 5.5 5.5 re f Q\n';
}
// Greedy wrap where lines after the first are narrower (a hanging indent).
function rsWrapHang(text, w1, w2, size) {
  var out = [], line = '';
  String(text || '').split(' ').forEach(function(word) {
    if (!word) return;
    var lim = (out.length ? w2 : w1) * PDF_WRAP_SAFETY;
    var next = line ? line + ' ' + word : word;
    if (!line || pdfTextWidth(next, size) <= lim) { line = next; return; }
    out.push(line); line = word;
  });
  if (line) out.push(line);
  return out;
}
function rsFooter(ml, width) {
  var s = '', lines = pdfWrap(ESV_COPYRIGHT_NOTICE, width, 7), y = 30 + (lines.length - 1) * 8.5;
  lines.forEach(function(t) { s += rsText(ml, y, 7, false, 0.35, t); y -= 8.5; });
  return s;
}
function rsHeader(ml, mr, meta) {
  return rsText(ml, RS_PH - 34, 9, true, 0, 'Timothy Lutheran Church')
       + rsTextRight(RS_PW - mr, RS_PH - 34, 9, false, 0.35, meta);
}

// Page content streams -> a PDF as a binary string (one char per byte, so btoa
// takes it directly and each xref offset is simply a string length).
function rsPdf(streams) {
  if (!streams.length) streams = [''];
  var objs = [], kids = [], first = 5;
  streams.forEach(function(_, i) { kids.push((first + i * 2) + ' 0 R'); });
  objs[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  objs[2] = '<< /Type /Pages /Count ' + streams.length + ' /Kids [' + kids.join(' ') + '] >>';
  objs[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
  objs[4] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>';
  streams.forEach(function(st, i) {
    var pid = first + i * 2, cid = pid + 1;
    objs[pid] = '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + RS_PW + ' ' + RS_PH + ']'
      + ' /Resources << /Font << /FR 3 0 R /FB 4 0 R >> >> /Contents ' + cid + ' 0 R >>';
    objs[cid] = '<< /Length ' + st.length + ' >>\nstream\n' + st + 'endstream';
  });
  var out = '%PDF-1.4\n', offsets = [];
  for (var id = 1; id < objs.length; id++) {
    offsets[id] = out.length;
    out += id + ' 0 obj\n' + objs[id] + '\nendobj\n';
  }
  var xrefAt = out.length;
  out += 'xref\n0 ' + objs.length + '\n0000000000 65535 f \n';
  for (var j = 1; j < objs.length; j++) out += ('0000000000' + offsets[j]).slice(-10) + ' 00000 n \n';
  out += 'trailer\n<< /Size ' + objs.length + ' /Root 1 0 R >>\nstartxref\n' + xrefAt + '\n%%EOF\n';
  return out;
}

// ── Lectionary-style pages: one reading per page, in breath lines ──
var RS_L = { ml: 64, mr: 54, room: 104, top: RS_PH - 64, bottom: 64, size: 14 };
function rsLectPagesFor(sheet, rd, tight) {
  var size = RS_L.size, lead = tight ? 16.8 : 19.6, gapSp = tight ? 5 : 9;
  var textRight = RS_PW - RS_L.mr - RS_L.room, fullW = RS_PW - RS_L.ml - RS_L.mr;
  var lines = rsSenseLines(rsParsePassage(rd.text), 52);
  rsAddGuides(lines);
  var ann = rsAnnouncement(rd.key, rd.label, rd.ref);
  var pages = [], s = '', y = 0;
  function newPage(cont) {
    if (s) { s += rsFooter(RS_L.ml, fullW); pages.push(s); }
    s = rsHeader(RS_L.ml, RS_L.mr, sheet.meta);
    y = RS_L.top;
    if (cont) { s += rsText(RS_L.ml, y, 11, true, 0.35, rd.label + ' (continued)'); y -= 24; }
  }
  newPage(false);
  s += rsText(RS_L.ml, y, 18, true, 0, rd.label); y -= 22;
  s += rsText(RS_L.ml, y, 12, false, 0, rd.shown + ' (ESV)'); y -= 20;
  if (ann) {
    pdfWrap(ann, fullW, 12).forEach(function(t) { s += rsText(RS_L.ml, y, 12, false, 0.35, t); y -= 16; });
    y -= 8;
  }
  y -= 6;
  lines.forEach(function(ln, idx) {
    var last = idx === lines.length - 1;
    if (ln.type === 'el') {
      if (y - gapSp - lead < RS_L.bottom) newPage(true); else y -= gapSp;
      s += rsText(RS_L.ml, y, size, false, 0, '\u2026');
      y -= lead;
      return;
    }
    var x0 = RS_L.ml + ln.lv * 18;
    var vis = rsWrapHang(ln.text, textRight - x0, textRight - x0 - 30, size);
    var need = (ln.gap ? gapSp : 0) + vis.length * lead;
    if (y - need < RS_L.bottom) newPage(true);       // a breath line never splits across pages
    else if (ln.gap) y -= gapSp;
    vis.forEach(function(t, j) {
      var x = j === 0 ? x0 : x0 + 30;
      s += rsText(x, y, size, false, 0, t);
      if (j === 0 && ln.prons) {
        ln.prons.forEach(function(g, gi) {
          var gs = 10;
          while (gs > 7 && pdfTextWidth(g, gs) > RS_L.room - 8) gs -= 0.5;
          s += rsTextRight(RS_PW - RS_L.mr, y - gi * 11, gs, false, 0.3, g);
        });
      }
      if (j === vis.length - 1) {
        var ex = x + pdfTextWidth(t, size) + 5;
        if (ln.arrow) s += rsArrow(ex, y + size * 0.32);
        if (last) s += rsEndMark(ex, y);
      }
      y -= lead;
    });
  });
  s += rsFooter(RS_L.ml, fullW);
  pages.push(s);
  return pages;
}
function rsLectPages(sheet) {
  var pages = [];
  sheet.readings.forEach(function(rd) {
    var p = rsLectPagesFor(sheet, rd, false);
    if (p.length > 1) {
      var t = rsLectPagesFor(sheet, rd, true);     // single-spaced, if that keeps it to one page
      if (t.length === 1) p = t;
    }
    pages = pages.concat(p);
  });
  return pages;
}

// ── The readings sheet: front and back ──
var RS_S = { ml: 48, mr: 48, top: RS_PH - 62, bottom: 62, gutter: 22 };
var RS_SIZES = [14, 13.5, 13, 12.5, 12, 11.5, 11, 10.5];
// Blocks -> visual lines { x, text, sp } at a width; poetry keeps its lines and a
// hanging indent, prose flows, and a paragraph or stanza break adds space.
function rsFlow(blocks, width, size, lead) {
  var out = [];
  blocks.forEach(function(b, i) {
    var sp = i > 0 && (b.gap || b.type === 'p') ? lead * 0.45 : 0;
    if (b.type === 'el') { out.push({ x: 0, text: '\u2026', sp: lead * 0.45 }); return; }
    var ind = b.type === 'q2' ? 14 : (b.type === 'qr' ? 28 : 0), hang = b.type === 'p' ? 0 : 18;
    rsWrapHang(b.text, width - ind, width - ind - hang, size).forEach(function(t, j) {
      out.push({ x: j === 0 ? ind : ind + hang, text: t, sp: j === 0 ? sp : 0, cont: j > 0 });
    });
  });
  return out;
}
function rsHeight(vis, lead) {
  var h = 0;
  vis.forEach(function(v, i) { h += (i ? v.sp : 0) + lead; });
  return h;
}
function rsHeadLines(rd, width, size) {
  return pdfWrap(rd.label + ' \u2014 ' + rd.shown + ' (ESV)', width, size);
}
// Front: the first reading. A short one goes full width at a large size; a longer
// one in two balanced columns, broken at a paragraph or stanza where possible
// and never in the middle of a line that wrapped.
function rsFront(sheet, rd) {
  var W = RS_PW - RS_S.ml - RS_S.mr, colW = (W - RS_S.gutter) / 2;
  var blocks = rsParsePassage(rd.text), pick = null;
  function fit(size) {
    var hs = size + 1, head = rsHeadLines(rd, W, hs);
    return { hs: hs, head: head, avail: RS_S.top - RS_S.bottom - head.length * (hs * 1.3) - 10 };
  }
  [14, 13.5].forEach(function(size) {
    if (pick) return;
    var f = fit(size), lead = size * 1.3, vis = rsFlow(blocks, W, size, lead);
    if (rsHeight(vis, lead) <= f.avail) pick = { size: size, lead: lead, hs: f.hs, head: f.head, cols: [vis], colX: [0] };
  });
  for (var si = 0; si < RS_SIZES.length && !pick; si++) {
    var size = RS_SIZES[si], lead = size * 1.3, f = fit(size);
    var vis = rsFlow(blocks, colW, size, lead);
    var best = null, acc = 0, total = rsHeight(vis, lead);
    for (var k = 1; k < vis.length; k++) {
      acc += (k > 1 ? vis[k - 1].sp : 0) + lead;
      if (vis[k].cont) continue;
      var h1 = acc, h2 = total - acc - vis[k].sp;
      if (h1 > f.avail || h2 > f.avail || h2 > h1 + lead) continue;
      var sc = Math.abs(h1 - h2) + (vis[k].sp ? 0 : lead * 2);   // prefer a paragraph or stanza break
      if (!best || sc < best.sc) best = { sc: sc, k: k };
    }
    if (best) pick = { size: size, lead: lead, hs: f.hs, head: f.head,
                       cols: [vis.slice(0, best.k), vis.slice(best.k)], colX: [0, colW + RS_S.gutter] };
  }
  if (!pick) return rsSideOverflow(sheet, [rd]);
  var s = rsHeader(RS_S.ml, RS_S.mr, sheet.meta), y = RS_S.top;
  pick.head.forEach(function(t) { s += rsText(RS_S.ml, y, pick.hs, true, 0, t); y -= pick.hs * 1.3; });
  y -= 10;
  pick.cols.forEach(function(col, ci) {
    var x0 = RS_S.ml + pick.colX[ci], yy = y;
    col.forEach(function(v, i) {
      if (i) yy -= v.sp;
      s += rsText(x0 + v.x, yy, pick.size, false, 0, v.text);
      yy -= pick.lead;
    });
  });
  return [s + rsFooter(RS_S.ml, W)];
}
// Back: the other readings, full width, one after the other.
function rsBack(sheet, list) {
  var W = RS_PW - RS_S.ml - RS_S.mr, pick = null;
  for (var si = 0; si < RS_SIZES.length && !pick; si++) {
    var size = RS_SIZES[si], lead = size * 1.3, hs = size + 1, h = 0, parts = [];
    list.forEach(function(rd, ri) {
      var head = rsHeadLines(rd, W, hs), vis = rsFlow(rsParsePassage(rd.text), W, size, lead);
      h += (ri ? 20 : 0) + head.length * hs * 1.3 + 8 + rsHeight(vis, lead);
      parts.push({ head: head, vis: vis });
    });
    if (h <= RS_S.top - RS_S.bottom) pick = { size: size, lead: lead, hs: hs, parts: parts };
  }
  if (!pick) return rsSideOverflow(sheet, list);
  var s = rsHeader(RS_S.ml, RS_S.mr, sheet.meta), y = RS_S.top;
  pick.parts.forEach(function(p, ri) {
    if (ri) y -= 20;
    p.head.forEach(function(t) { s += rsText(RS_S.ml, y, pick.hs, true, 0, t); y -= pick.hs * 1.3; });
    y -= 8;
    p.vis.forEach(function(v, i) {
      if (i) y -= v.sp;
      s += rsText(RS_S.ml + v.x, y, pick.size, false, 0, v.text);
      y -= pick.lead;
    });
  });
  return [s + rsFooter(RS_S.ml, W)];
}
// A reading too long for its side even at the smallest size flows on, full width,
// rather than being cut short.
function rsSideOverflow(sheet, list) {
  var W = RS_PW - RS_S.ml - RS_S.mr, size = RS_SIZES[RS_SIZES.length - 1], lead = size * 1.3, hs = size + 1;
  var pages = [], s = '', y = 0;
  function newPage() {
    if (s) pages.push(s + rsFooter(RS_S.ml, W));
    s = rsHeader(RS_S.ml, RS_S.mr, sheet.meta); y = RS_S.top;
  }
  newPage();
  list.forEach(function(rd, ri) {
    if (ri) y -= 20;
    rsHeadLines(rd, W, hs).forEach(function(t) {
      if (y - hs * 1.3 < RS_S.bottom) newPage();
      s += rsText(RS_S.ml, y, hs, true, 0, t); y -= hs * 1.3;
    });
    y -= 8;
    rsFlow(rsParsePassage(rd.text), W, size, lead).forEach(function(v, i) {
      if (y - v.sp - lead < RS_S.bottom) newPage(); else if (i) y -= v.sp;
      s += rsText(RS_S.ml + v.x, y, size, false, 0, v.text);
      y -= lead;
    });
  });
  pages.push(s + rsFooter(RS_S.ml, W));
  return pages;
}
function rsSheetPages(sheet) {
  var first = sheet.readings[0], rest = sheet.readings.slice(1);
  if (first.key !== 'ot') return rsBack(sheet, sheet.readings);
  return rsFront(sheet, first).concat(rest.length ? rsBack(sheet, rest) : []);
}

// ── The attachments ──
// 'pdf' attaches both, 'pdf-sheet' the readings sheet, 'pdf-lect' the
// lectionary-style pages. An empty list when no reading text came back, so the
// email goes out with its links and nothing empty attached.
function readingSheetAttachments(person, assignments, textMap, mode) {
  var sheets = rsSheetsFor(assignments, textMap);
  if (!sheets.length) return [];
  var when = (assignments && assignments[0] && assignments[0].date) || '';
  function name(prefix) { return (prefix + ' ' + when).replace(/[^A-Za-z0-9 .,-]/g, '').trim() + '.pdf'; }
  var out = [];
  if (mode !== 'pdf-lect') {
    var sp = [];
    sheets.forEach(function(sh) { sp = sp.concat(rsSheetPages(sh)); });
    out.push({ filename: name('Readings'), content: btoa(rsPdf(sp)) });
  }
  if (mode !== 'pdf-sheet') {
    var lp = [];
    sheets.forEach(function(sh) { lp = lp.concat(rsLectPages(sh)); });
    out.push({ filename: name('Lectionary readings'), content: btoa(rsPdf(lp)) });
  }
  return out;
}
// ===== END READING SHEETS =====
`;

// A function replacement, so nothing in the table is read as a $-pattern.
export const READING_SHEETS_JS = CODE.replace('__RS_PRON__', () => JSON.stringify(READING_PRONUNCIATIONS));
