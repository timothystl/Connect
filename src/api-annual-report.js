// ── Annual report builder ───────────────────────────────────────────────────────────────────────
// The yearly report to the congregation: a cover, letters, ministry stories with photos, and
// tables of figures. One database row per section, saved on its own with a revision check, so staff
// can write different sections at the same time and nobody's words are silently overwritten.
//
// Tables hold a snapshot, not a live view: what was printed must not move afterward. Figures
// Connect knows are written into a table when the report is started and when someone presses
// "Fill in from Connect"; those cells are marked a:1, and a cell a person typed is never replaced.
// The year-end job also saves an independent membership snapshot and fills those three cells.
//
// Sections with `needs` ('giving' or 'finance') carry money totals. A role without that permission
// gets the section's heading only, and cannot change it.
import { json } from './auth.js';
import { validateImageUpload } from './api-people.js';
import { ensureGivingYearRollups } from './giving-rollups.js';
import { resolveFundScope } from './api-giving-analytics-contracts.js';
import { captureYearEndMembership, centralCalendarYear, currentMembershipCounts, MEMBERSHIP_COUNT_KEYS, membershipSnapshotsFor } from './annual-membership-snapshots.js';

const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];
const LIMITS = { title: 200, group: 120, body: 60000, label: 120, cell: 60, caption: 600, rows: 60, photos: 40, sections: 120 };

const row = (k, label) => [k, label];
const MONTH_ROWS = MONTHS.map((m, i) => row('m' + (i + 1), m));

const MINISTRIES = [
  ['Behind the Scenes', 'Staff, communications and changes that helped people serve'],
  ['Worship & Music', 'Choirs, musicians, worship services and concerts'],
  ['Bible Study & Small Groups', 'Classes, small groups and new leaders'],
  ['Seminary Fieldworkers', 'Students, their assignments and what they taught us'],
  ['Word of Life Lutheran School', 'Enrollment, chapel, volunteers and connections with school families'],
  ['Mother’s Day Out', 'Children served, staff, classrooms and relationships with families'],
  ['Lindenwood Area Senior Ministry', 'Neighbors served, visits and shared events'],
  ['Youth & Family Ministry', 'Sunday School, confirmation, youth gatherings and service projects'],
  ['Stephen Ministry', 'Training and hours of care, keeping care receivers anonymous'],
  ['Timothy Urban Beekeepers', 'Harvest, volunteers and neighborhood connections'],
  ['Food Pantry', 'Households served, distribution days and partners'],
  ['Christmas Market', 'Visitors, vendors, volunteers and proceeds put to work'],
  ['Mission Partners', 'CFNA, international partnerships and mission support'],
  ['Property & Facilities', 'Completed repairs, improvements and needs ahead'],
  ['Celebrating Our Volunteers', 'Recognize a team whose work often goes unseen'],
];

export function annualReportTemplate(year) {
  const cols = [String(year - 1), String(year)];
  const table = (rows, c = cols) => ({ cols: c, rows: rows.map(([k, label]) => ({ k, label, cells: c.map(() => ({ v: '' })) })) });
  const out = [];
  const add = (key, group, title, hint, extra = {}) => out.push({ key, group, title, hint, body: '', needs: '', table: null, ...extra });
  add('cover', 'Timothy Lutheran Church', `${year} Annual Report`, 'Theme or verse', { body: year === 2026 ? '100 Years of Grace · 1926–2026' : '' });
  add('mission', 'Our mission', 'From Our Neighborhood to the Nations', 'Mission statement', { body: '“And behold, I am with you always, to the end of the age.”\nMatthew 28:20\n\nTimothy Lutheran Church is a culturally diverse St. Louis City church serving as a bold witness to the saving grace of God through Jesus Christ.' });
  add('letter', 'Pastor’s letter', 'Reflecting & Celebrating', 'Begin with a moment from this year at Timothy. Where did you see Christ at work among us? Close with a word to the congregation and your signature.');
  if (year === 2026) add('centennial', '1926–2026', 'Our Centennial', 'Pair an early photograph with one from this year. Whose story connects the two? Include dates and names in the captions.');
  add('values', 'Congregational life', 'Welcome · Receive · Grow · Go', '', { body: 'Welcome — Welcoming all people\n\nReceive — Gathering around God’s gifts\n\nGrow — Growing together in Christ\n\nGo — Sharing Jesus with neighbors and nations' });
  MINISTRIES.forEach(([title, hint], i) => add('ministry-' + (i + 1), 'Ministry reports', title, hint + '. Add a story, a number that shows the scope of the work, and a thank-you.'));
  add('goals', 'Strategic plan', `Review of ${year} Goals`, 'Describe what changed in leadership, fellowship, community outreach and the Word of Life partnership.', {
    table: table([row('leaders', 'Members in leadership'), row('groupleaders', 'Small group leaders'), row('fellowship', 'Members in fellowship (%)'), row('served', 'Community members served'), row('wol', 'Members connected to Word of Life')], ['Goal', 'Actual']) });
  add('next', 'Looking ahead', `Goals for ${year + 1}`, 'For each goal, name the first step, who will lead it and how we’ll know it happened.');
  const stats = (key, title, rows, hint, needs = '') => add(key, 'By the numbers', title, hint, { needs, table: table(rows) });
  stats('membership', 'Membership', [row('baptized', 'Baptized members'), row('confirmed', 'Confirmed members'), row('households', 'Households'), row('new', 'New members'), row('baptisms', 'Baptisms'), row('confirmations', 'Confirmations'), row('deaths', 'Deaths')], 'Include any significant changes in the congregation.');
  stats('giving', 'Giving & Stewardship', [row('households', 'Giving households'), row('first', 'First-time givers'), row('total', 'Total offerings ($)')], 'How did gifts support ministry this year?', 'giving');
  stats('assets', 'Assets', [row('cash', 'Cash'), row('endowments', 'Endowments'), row('investments', 'Investments'), row('designated', 'Designated funds'), row('property', 'Commercial property')], 'Include the reporting date and explain any overlapping categories. Enter dollar amounts.', 'finance');
  stats('income', 'Income & Expenses', [row('i-donor', 'Donor income'), row('i-earned', 'Earned income'), row('i-passive', 'Passive income'), row('i-fundraising', 'Fundraising'), row('i-other', 'Other income'), row('income-total', 'Total income'), row('e-salary', 'Salary & benefits'), row('e-mdo', 'MDO expenses'), row('e-property', 'Property & operations'), row('e-education', 'Lutheran education'), row('e-programs', 'Programs'), row('e-other', 'Other expenses'), row('expense-total', 'Total expenses'), row('net', 'Surplus or deficit')], 'Enter dollar amounts. Explain any one-time items or major changes.', 'finance');
  stats('monthly-giving', 'Monthly Donor Income', [...MONTH_ROWS, row('total', 'Year total')], 'Monthly gifts in dollars and the annual total.', 'giving');
  stats('attendance', 'Worship Attendance', [...MONTH_ROWS, row('average', 'Annual average')], 'Average Sunday attendance for each month and the full year.');
  return out;
}

// ── Figures from Connect ────────────────────────────────────────────────────────────────────────
const whole = (n) => Math.round(Number(n) || 0).toLocaleString('en-US');
const n = (r) => Number(r?.n) || 0;

// { sectionKey: { rowKey: [last year, this year] } }. null means Connect does not know.
async function figuresFor(db, year, key) {
  const years = [year - 1, year];
  if (key === 'membership') {
    // A saved snapshot wins for both columns; for older years without one, use
    // last year's saved report for comparison. Never use today's directory to
    // fill an already-ended year's counts. New members remains a manual input.
    const thisYear = centralCalendarYear();
    const snapshots = await membershipSnapshotsFor(db, year);
    const [live, prior, register, deaths] = await Promise.all([
      years.includes(thisYear) && !snapshots.has(thisYear) ? currentMembershipCounts(db) : null,
      db.prepare("SELECT table_json FROM annual_report_sections WHERE year=? AND key='membership'").bind(year - 1).first(),
      db.prepare(`SELECT type, substr(event_date,1,4) AS y, COUNT(*) AS n FROM church_register
                   WHERE type IN ('baptism','confirmation') AND event_date >= ? AND event_date < ? GROUP BY type, y`)
        .bind(String(year - 1), String(year + 1)).all(),
      db.prepare(`SELECT substr(death_date,1,4) AS y, COUNT(*) AS n FROM people
                   WHERE death_date >= ? AND death_date < ? AND LOWER(member_type)='member' GROUP BY y`)
        .bind(String(year - 1), String(year + 1)).all(),
    ]);
    const saved = parseTable(prior?.table_json);
    const before = (k) => saved?.rows.find((r) => r.k === k)?.cells.at(-1)?.v || null;
    const membershipCount = (k, y) => {
      const snapshot = snapshots.get(y);
      if (snapshot) return whole(snapshot[k]);
      if (y === thisYear && live) return whole(live[k]);
      return y === year - 1 ? before(k) : null;
    };
    const reg = (type) => years.map((y) => whole(n((register.results || []).find((r) => r.type === type && r.y === String(y)))));
    return {
      ...Object.fromEntries(MEMBERSHIP_COUNT_KEYS.map(k => [k, years.map(y => membershipCount(k, y))])),
      new: [before('new'), null],
      baptisms: reg('baptism'), confirmations: reg('confirmation'),
      deaths: years.map((y) => whole(n((deaths.results || []).find((r) => r.y === String(y))))),
    };
  }
  if (key === 'giving' || key === 'monthly-giving') {
    // Donor giving: the General Fund plus restricted gifts. Money passed through to another
    // organization, rentals, interest and tuition are not offerings.
    const funds = (await db.prepare('SELECT id, name, category FROM funds').all()).results || [];
    const ids = resolveFundScope('donor', funds).ids.map(Number).filter(Number.isSafeInteger);
    const months = ids.length ? (await db.prepare(
      `SELECT month, SUM(total_cents) AS cents FROM giving_monthly_fund_totals
        WHERE month BETWEEN ? AND ? AND fund_id IN (${ids.join(',')}) GROUP BY month`
    ).bind(`${year - 1}-01`, `${year}-12`).all()).results || [] : [];
    const dollars = (test) => { const hit = months.filter(test); return hit.length ? whole(hit.reduce((s, r) => s + r.cents, 0) / 100) : null; };
    const total = years.map((y) => dollars((r) => r.month.startsWith(y + '-')));
    if (key === 'monthly-giving') {
      const out = { total };
      MONTHS.forEach((_, i) => { out['m' + (i + 1)] = years.map((y) => dollars((r) => r.month === `${y}-${String(i + 1).padStart(2, '0')}`)); });
      return out;
    }
    const stats = [];
    for (const y of years) stats.push(await ensureGivingYearRollups(db, y));
    const first = (await db.prepare(
      `SELECT substr(f.first_day,1,4) AS y, COUNT(*) AS n FROM (
         SELECT person_id, MIN(contribution_date) AS first_day FROM giving_entries
          WHERE person_id IS NOT NULL AND contribution_date != '' GROUP BY person_id
       ) f JOIN people p ON p.id=f.person_id
        WHERE f.first_day BETWEEN ? AND ? AND LOWER(COALESCE(p.member_type,'')) != 'organization' GROUP BY y`
    ).bind(`${year - 1}-01-01`, `${year}-12-31`).all()).results || [];
    return {
      total,
      households: stats.map((s) => (s?.giving_households ? whole(s.giving_households) : null)),
      first: years.map((y, i) => (total[i] === null ? null : whole(n(first.find((r) => r.y === String(y)))))),
    };
  }
  if (key === 'attendance') {
    // Same rule as the Attendance Summary report: everyone at a Sunday's services, averaged.
    const rows = (await db.prepare(
      `SELECT substr(service_date,1,7) AS month, SUM(attendance) AS total, COUNT(DISTINCT service_date) AS sundays
         FROM worship_services WHERE service_type='sunday' AND attendance > 0 AND service_date BETWEEN ? AND ?
        GROUP BY month`
    ).bind(`${year - 1}-01-01`, `${year}-12-31`).all()).results || [];
    const avg = (test) => {
      const hit = rows.filter(test);
      const sundays = hit.reduce((s, r) => s + r.sundays, 0);
      return sundays ? whole(hit.reduce((s, r) => s + r.total, 0) / sundays) : null;
    };
    const out = { average: years.map((y) => avg((r) => r.month.startsWith(y + '-'))) };
    MONTHS.forEach((_, i) => { out['m' + (i + 1)] = years.map((y) => avg((r) => r.month === `${y}-${String(i + 1).padStart(2, '0')}`)); });
    return out;
  }
  return null;
}
export const FILLABLE = new Set(['membership', 'giving', 'monthly-giving', 'attendance']);

// Writes figures into blank cells and cells Connect filled before. Returns how many changed.
export function applyFigures(table, figures) {
  let changed = 0;
  for (const r of table?.rows || []) {
    const values = figures?.[r.k];
    if (!values) continue;
    r.cells.forEach((c, i) => {
      if (values[i] == null || (c.v !== '' && !c.a) || c.v === values[i]) return;
      r.cells[i] = { v: values[i], a: 1 };
      changed += 1;
    });
  }
  return changed;
}

// Preserve the immutable capture separately from report drafts, then update just
// these three report rows (including a next-year report already started). Use the
// same revision guard as the editor; a concurrent edit is re-read, never clobbered.
export async function saveYearEndMembershipSnapshot(db, scheduledTime, now = Date.now()) {
  const snapshot = await captureYearEndMembership(db, scheduledTime, now);
  const year = Number(snapshot.year);
  const rows = (await db.prepare(
    "SELECT id, year, table_json, rev FROM annual_report_sections WHERE key='membership' AND year IN (?, ?)"
  ).bind(year, year + 1).all()).results || [];
  let updated = 0;
  for (let section of rows) {
    const priorColumn = Number(section.year) === year + 1;
    const figures = Object.fromEntries(MEMBERSHIP_COUNT_KEYS.map(k => [k,
      priorColumn ? [whole(snapshot[k]), null] : [null, whole(snapshot[k])]]));
    for (let attempt = 0; section && attempt < 3; attempt++) {
      const table = parseTable(section.table_json);
      if (!applyFigures(table, figures)) break;
      const result = await db.prepare(`UPDATE annual_report_sections SET table_json=?, rev=rev+1,
        updated_by='year-end membership snapshot', updated_at=datetime('now') WHERE id=? AND rev=?`)
        .bind(JSON.stringify(table), section.id, section.rev).run();
      if (result.meta?.changes) { updated++; break; }
      section = await db.prepare('SELECT id, year, table_json, rev FROM annual_report_sections WHERE id=?').bind(section.id).first();
      if (section && attempt === 2) throw new Error('Year-end snapshot saved; membership report changed concurrently, retry the report update');
    }
  }
  return { year, captured_at: snapshot.captured_at, updated_reports: updated };
}

async function membershipSources(db, year) {
  const snapshots = await membershipSnapshotsFor(db, year);
  const currentYear = centralCalendarYear();
  return [year - 1, year].map(y => {
    const snapshot = snapshots.get(y);
    return snapshot ? { year: y, source: 'year-end', captured_at: snapshot.captured_at }
      : { year: y, source: y === currentYear ? 'live' : y < currentYear ? 'legacy' : 'future' };
  });
}

// ── Cleaning what the browser sends ─────────────────────────────────────────────────────────────
const text = (v, max) => String(v ?? '').replace(/\r\n?/g, '\n').slice(0, max);
function parseTable(raw) { try { return raw ? JSON.parse(raw) : null; } catch { return null; } }

function cleanTable(input, stored) {
  if (!stored) return null; // a section either has a table from the start or never does
  if (!input || !Array.isArray(input.rows)) return stored;
  return {
    cols: stored.cols,
    rows: input.rows.slice(0, LIMITS.rows).map((r) => ({
      k: /^[a-z0-9-]{1,30}$/.test(r?.k || '') ? r.k : '',
      label: text(r?.label, LIMITS.label),
      cells: stored.cols.map((_, i) => {
        const c = r?.cells?.[i];
        const v = text(c?.v, LIMITS.cell).trim();
        return c?.a && v ? { v, a: 1 } : { v };
      }),
    })),
  };
}

function cleanPhotos(input, year) {
  const own = new RegExp(`^annual-report/${year}/[a-f0-9-]{36}\\.(jpg|png|gif|webp)$`);
  return (Array.isArray(input) ? input : []).filter((p) => own.test(p?.key || '')).slice(0, LIMITS.photos)
    .map((p) => ({ key: p.key, caption: text(p.caption, LIMITS.caption), wide: p.wide ? 1 : 0 }));
}

function present(s, access) {
  const base = { id: s.id, key: s.key, group: s.group_label, title: s.title, hidden: !!s.hidden, rev: s.rev };
  if (s.needs && !access[s.needs]) return { ...base, locked: s.needs };
  return {
    ...base, hint: s.hint, body: s.body, table: parseTable(s.table_json), photos: JSON.parse(s.photos_json || '[]'),
    fillable: FILLABLE.has(s.key), updated_by: s.updated_by, updated_at: s.updated_at,
  };
}

// ── Routes (access already checked in handleChmsApi) ────────────────────────────────────────────
export async function handleAnnualReportApi(req, env, method, seg, db, access) {
  const body = async () => { try { return (await req.json()) || {}; } catch { return {}; } };

  if (seg === 'annual-reports' && method === 'GET') {
    const rows = (await db.prepare(
      `SELECT r.year, r.created_at, (SELECT MAX(updated_at) FROM annual_report_sections s WHERE s.year=r.year) AS updated_at
         FROM annual_reports r ORDER BY r.year DESC`
    ).all()).results || [];
    return json({ reports: rows, can_edit: access.canEdit });
  }

  if (seg === 'annual-reports' && method === 'POST') {
    const year = Number((await body()).year);
    if (!Number.isInteger(year) || year < 2020 || year > new Date().getFullYear() + 1) return json({ error: 'Choose a year from 2020 through next year.' }, 400);
    if (await db.prepare('SELECT year FROM annual_reports WHERE year=?').bind(year).first()) return json({ error: `The ${year} report has already been started.` }, 409);
    const sections = annualReportTemplate(year);
    // Only figures this person may see are filled; someone with giving access can fill the rest.
    for (const s of sections) {
      if (FILLABLE.has(s.key) && (!s.needs || access[s.needs])) applyFigures(s.table, await figuresFor(db, year, s.key));
    }
    try {
      // One batch: if two people start the same year, the second fails whole on the year's key.
      await db.batch([
        db.prepare('INSERT INTO annual_reports(year, created_by) VALUES(?,?)').bind(year, access.actor),
        ...sections.map((s, i) => db.prepare(
          `INSERT INTO annual_report_sections(year,sort_order,key,needs,group_label,title,hint,body,table_json,updated_by)
           VALUES(?,?,?,?,?,?,?,?,?,?)`
        ).bind(year, i, s.key, s.needs, s.group, s.title, s.hint, s.body, s.table ? JSON.stringify(s.table) : '', access.actor)),
      ]);
    } catch (e) {
      if (/unique|constraint/i.test(e?.message || '')) return json({ error: `The ${year} report has already been started.` }, 409);
      throw e;
    }
    return json({ ok: true, year });
  }

  const m = seg.match(/^annual-reports\/(\d{4})(?:\/(order|photos|sections)(?:\/(\d+)(\/fill)?)?)?$/);
  if (!m) return json({ error: 'Not found' }, 404);
  const year = Number(m[1]), what = m[2], id = Number(m[3]) || 0, fill = !!m[4];
  if (!await db.prepare('SELECT year FROM annual_reports WHERE year=?').bind(year).first()) return json({ error: 'That report has not been started.' }, 404);

  if (!what && method === 'GET') {
    const rows = (await db.prepare('SELECT * FROM annual_report_sections WHERE year=? ORDER BY sort_order, id').bind(year).all()).results || [];
    return json({ year, can_edit: access.canEdit, sections: rows.map((s) => present(s, access)), membership_sources: await membershipSources(db, year) });
  }

  if (what === 'order' && !id && method === 'PUT') {
    const ids = (await body()).ids;
    const have = new Set(((await db.prepare('SELECT id FROM annual_report_sections WHERE year=?').bind(year).all()).results || []).map((r) => r.id));
    const wanted = [...new Set(Array.isArray(ids) ? ids.map(Number) : [])];
    if (wanted.length !== have.size || wanted.some((x) => !have.has(x))) return json({ error: 'The sections have changed since you opened this page. Reload to see them.' }, 409);
    await db.batch(wanted.map((x, i) => db.prepare('UPDATE annual_report_sections SET sort_order=? WHERE id=? AND year=?').bind(i, x, year)));
    return json({ ok: true });
  }

  if (what === 'photos' && !id && method === 'POST') {
    if (!env.PHOTOS) return json({ error: 'Photo storage is not set up.' }, 503);
    let file; try { file = (await req.formData()).get('photo'); } catch { return json({ error: 'Invalid photo upload' }, 400); }
    const v = await validateImageUpload(file);
    if (!v.ok) return json({ error: v.error }, v.status);
    const key = `annual-report/${year}/${crypto.randomUUID()}.${v.ext}`;
    await env.PHOTOS.put(key, v.buf, { httpMetadata: { contentType: v.ct } });
    return json({ ok: true, key });
  }

  if (what === 'sections' && !id && method === 'POST') {
    const stats = await db.prepare('SELECT COUNT(*) AS n, MAX(sort_order) AS last FROM annual_report_sections WHERE year=?').bind(year).first();
    if (n(stats) >= LIMITS.sections) return json({ error: 'This report has as many sections as it can hold.' }, 400);
    const made = await db.prepare(
      `INSERT INTO annual_report_sections(year,sort_order,group_label,title,hint,updated_by) VALUES(?,?,'Ministry reports','','Add a story, notes or photos here.',?) RETURNING *`
    ).bind(year, (stats?.last ?? -1) + 1, access.actor).first();
    return json({ ok: true, section: present(made, access) });
  }

  if (what === 'sections' && id) {
    const s = await db.prepare('SELECT * FROM annual_report_sections WHERE id=? AND year=?').bind(id, year).first();
    if (!s) return json({ error: 'That section has been deleted.' }, 404);
    if (s.needs && !access[s.needs]) return json({ error: `This section needs ${s.needs} access.` }, 403);
    const conflict = (now) => json({ error: 'Someone else changed this section while you were working on it.', section: now ? present(now, access) : null }, 409);
    const dropPhotos = async (keys) => { for (const k of keys) await env.PHOTOS?.delete(k).catch(() => {}); };

    if (fill && method === 'POST') {
      const table = parseTable(s.table_json);
      if (!FILLABLE.has(s.key) || !table) return json({ error: 'Connect has no figures for this section.' }, 400);
      const changed = applyFigures(table, await figuresFor(db, year, s.key));
      const saved = changed ? await db.prepare(
        "UPDATE annual_report_sections SET table_json=?, rev=rev+1, updated_by=?, updated_at=datetime('now') WHERE id=? AND rev=? RETURNING *"
      ).bind(JSON.stringify(table), access.actor, id, s.rev).first() : s;
      if (!saved) return conflict(await db.prepare('SELECT * FROM annual_report_sections WHERE id=?').bind(id).first());
      return json({ ok: true, changed, section: present(saved, access),
        ...(s.key === 'membership' ? { membership_sources: await membershipSources(db, year) } : {}) });
    }

    if (!fill && method === 'PUT') {
      const b = await body();
      const table = cleanTable(b.table, parseTable(s.table_json));
      // A browser left open across midnight may still have pre-capture automatic
      // counts. Even if the editor keeps its version after a revision conflict,
      // keep the snapshot's values for automatic cells; honor typed overrides.
      let refreshedMembership = false;
      if (s.key === 'membership' && table) {
        const snapshots = await membershipSnapshotsFor(db, year);
        refreshedMembership = !!applyFigures(table, Object.fromEntries(MEMBERSHIP_COUNT_KEYS.map(k => [k,
          [year - 1, year].map(y => snapshots.has(y) ? whole(snapshots.get(y)[k]) : null)])));
      }
      const photos = cleanPhotos(b.photos, year);
      const saved = await db.prepare(
        `UPDATE annual_report_sections SET group_label=?, title=?, body=?, table_json=?, photos_json=?, hidden=?,
                rev=rev+1, updated_by=?, updated_at=datetime('now') WHERE id=? AND rev=? RETURNING rev`
      ).bind(text(b.group, LIMITS.group), text(b.title, LIMITS.title), text(b.body, LIMITS.body),
        table ? JSON.stringify(table) : '', JSON.stringify(photos), b.hidden ? 1 : 0, access.actor, id, Number(b.rev) || 0).first();
      if (!saved) return conflict(await db.prepare('SELECT * FROM annual_report_sections WHERE id=?').bind(id).first());
      const kept = new Set(photos.map((p) => p.key));
      await dropPhotos(JSON.parse(s.photos_json || '[]').map((p) => p.key).filter((k) => !kept.has(k)));
      return json({ ok: true, rev: saved.rev, ...(refreshedMembership ? { table, membership_sources: await membershipSources(db, year) } : {}) });
    }

    if (!fill && method === 'DELETE') {
      // Sections from the template are hidden, not deleted, so they can always come back.
      if (s.key) return json({ error: 'Hide this section instead.' }, 400);
      await db.prepare('DELETE FROM annual_report_sections WHERE id=?').bind(id).run();
      await dropPhotos(JSON.parse(s.photos_json || '[]').map((p) => p.key));
      return json({ ok: true });
    }
  }
  return json({ error: 'Not found' }, 404);
}
