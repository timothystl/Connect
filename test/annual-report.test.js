import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { initDb } from '../src/db.js';
import { handleChmsApi } from '../src/api-chms.js';
import { annualReportTemplate, applyFigures, saveYearEndMembershipSnapshot } from '../src/api-annual-report.js';
import { captureYearEndMembership, centralCalendarYear, YEAR_END_MEMBERSHIP_CRON } from '../src/annual-membership-snapshots.js';
import { ANNUAL_REPORT_HTML } from '../src/annual-report-page.js';
import worker from '../connect-worker.js';
import { readFileSync } from 'node:fs';

function makeDb() {
  const raw = new DatabaseSync(':memory:');
  const db = {
    raw,
    prepare(sql) {
      let binds = [];
      const api = {
        bind(...a) { binds = a; return api; },
        async all() { return { results: raw.prepare(sql).all(...binds) }; },
        async first() { return raw.prepare(sql).get(...binds) ?? null; },
        async run() { const r = raw.prepare(sql).run(...binds); return { meta: { last_row_id: Number(r.lastInsertRowid), changes: Number(r.changes) } }; },
      };
      return api;
    },
    async batch(stmts) {
      raw.exec('BEGIN');
      try { const out = []; for (const s of stmts) out.push(await s.run()); raw.exec('COMMIT'); return out; }
      catch (e) { raw.exec('ROLLBACK'); throw e; }
    },
  };
  return db;
}

const YEAR = centralCalendarYear();
let db, photos, env;
// initDb runs once per isolate, so one database is built and its rows are reset between tests.
beforeAll(async () => { db = makeDb(); await initDb(db); });
beforeEach(() => {
  photos = new Map();
  env = { DB: db, PHOTOS: { async put(k, v) { photos.set(k, v); }, async delete(k) { photos.delete(k); }, async get(k) { return photos.get(k) || null; } } };
  db.raw.exec(`
    DELETE FROM funds; DELETE FROM worship_services; DELETE FROM church_register; DELETE FROM people;
    DELETE FROM giving_entries; DELETE FROM giving_batches; DELETE FROM annual_reports; DELETE FROM annual_report_sections; DELETE FROM annual_membership_snapshots;
    INSERT INTO people(id,first_name,member_type,household_id,baptized,confirmed,active) VALUES
      (1,'A','member',1,1,1,1),(2,'B','member',1,1,0,1),(3,'C','visitor',2,1,0,1);
    INSERT INTO people(id,first_name,member_type,active,deceased,death_date) VALUES (4,'D','member',0,1,'${YEAR}-03-02');
    INSERT INTO church_register(type,event_date,name) VALUES ('baptism','${YEAR}-01-05','x'),('baptism','${YEAR - 1}-01-05','y'),('baptism','${YEAR}-02-05','z');
    INSERT INTO funds(id,name,category) VALUES (1,'40085 General Fund','general'),(2,'Organ','restricted'),(3,'Pass','passthrough');
    INSERT INTO giving_batches(id,batch_date) VALUES (1,'${YEAR}-01-05');
    INSERT INTO giving_entries(batch_id,person_id,fund_id,amount,contribution_date) VALUES
      (1,1,1,100000,'${YEAR}-01-05'),(1,1,2,50000,'${YEAR}-01-06'),(1,3,3,99900,'${YEAR}-01-06'),(1,1,1,20000,'${YEAR - 1}-06-06');
    INSERT INTO worship_services(service_date,service_time,service_type,attendance) VALUES
      ('${YEAR}-01-04','08:00','sunday',40),('${YEAR}-01-04','10:45','sunday',60),('${YEAR}-01-11','10:45','sunday',120),('${YEAR}-01-07','19:00','midweek',30);
  `);
});

async function call(role, method, path, body, formData) {
  const url = new URL('https://connect.test/admin/api/annual-reports' + path);
  const req = { method, url: url.href, headers: new Headers(), json: async () => body, formData: async () => formData };
  const res = await handleChmsApi(req, env, url, method, 'annual-reports' + path, role);
  return { status: res.status, ...(await res.json()) };
}
const open = async (role = 'admin') => (await call(role, 'GET', '/' + YEAR)).sections;
const cells = (s, k) => s.table.rows.find((r) => r.k === k).cells.map((c) => c.v);

describe('annual report', () => {
  it('starts a report with the template and figures Connect knows', async () => {
    expect((await call('admin', 'POST', '', { year: YEAR })).status).toBe(200);
    const by = Object.fromEntries((await open()).map((s) => [s.key, s]));
    expect(Object.keys(by)).toHaveLength(annualReportTemplate(YEAR).length);
    expect(cells(by.membership, 'baptized')).toEqual(['', '2']);
    expect(cells(by.membership, 'confirmed')).toEqual(['', '1']);
    expect(cells(by.membership, 'households')).toEqual(['', '1']);
    expect(cells(by.membership, 'baptisms')).toEqual(['1', '2']);
    expect(cells(by.membership, 'deaths')).toEqual(['0', '1']);
    // Pass-through money is not an offering.
    expect(cells(by.giving, 'total')).toEqual(['200', '1,500']);
    expect(cells(by.giving, 'first')).toEqual(['1', '1']);
    expect(cells(by['monthly-giving'], 'm1')).toEqual(['', '1,500']);
    // Two services on one Sunday are one Sunday; midweek is left out.
    expect(cells(by.attendance, 'm1')).toEqual(['', '110']);
    expect(cells(by.attendance, 'average')).toEqual(['', '110']);
    expect(cells(by.assets, 'cash')).toEqual(['', '']);
    expect((await call('admin', 'POST', '', { year: YEAR })).status).toBe(409);
  });

  it('withholds giving and finance figures from a role without those permissions', async () => {
    await call('admin', 'POST', '', { year: YEAR });
    const staff = await open('staff');
    for (const key of ['giving', 'monthly-giving', 'assets', 'income']) {
      const s = staff.find((x) => x.key === key);
      expect(s.locked).toBeTruthy();
      expect(s.table).toBeUndefined();
      expect((await call('staff', 'PUT', `/${YEAR}/sections/${s.id}`, { rev: s.rev })).status).toBe(403);
      expect((await call('staff', 'POST', `/${YEAR}/sections/${s.id}/fill`)).status).toBe(403);
    }
    const letter = staff.find((x) => x.key === 'letter');
    expect((await call('staff', 'PUT', `/${YEAR}/sections/${letter.id}`, { ...letter, body: 'Hi' })).status).toBe(200);
    // Council reads giving totals but not finance, and changes nothing.
    const council = await open('council');
    expect(council.find((x) => x.key === 'giving').table).toBeTruthy();
    expect(council.find((x) => x.key === 'income').locked).toBe('finance');
    expect((await call('council', 'PUT', `/${YEAR}/sections/${letter.id}`, letter)).status).toBe(403);
    for (const role of ['member', 'volunteer', 'compensation']) expect((await call(role, 'GET', '/' + YEAR)).status).toBe(403);
  });

  it('leaves figures blank when the person starting the report may not see them', async () => {
    await call('staff', 'POST', '', { year: YEAR });
    const giving = (await open()).find((s) => s.key === 'giving');
    expect(cells(giving, 'total')).toEqual(['', '']);
    const filled = await call('finance', 'POST', `/${YEAR}/sections/${giving.id}/fill`);
    expect(cells(filled.section, 'total')).toEqual(['200', '1,500']);
  });

  it('never replaces a typed figure and refuses a save over someone else’s', async () => {
    await call('admin', 'POST', '', { year: YEAR });
    const s = (await open()).find((x) => x.key === 'attendance');
    s.table.rows[0].cells[1] = { v: '99' };
    expect((await call('admin', 'PUT', `/${YEAR}/sections/${s.id}`, s)).rev).toBe(s.rev + 1);
    const again = await call('admin', 'POST', `/${YEAR}/sections/${s.id}/fill`);
    expect(cells(again.section, 'm1')[1]).toBe('99');
    const late = await call('staff', 'PUT', `/${YEAR}/sections/${s.id}`, { ...s, body: 'late' });
    expect(late.status).toBe(409);
    expect(late.section.rev).toBe(s.rev + 1);
  });

  it('carries last year’s saved membership counts into this year’s comparison column', async () => {
    await call('admin', 'POST', '', { year: YEAR - 1 });
    const prev = (await call('admin', 'GET', '/' + (YEAR - 1))).sections.find((x) => x.key === 'membership');
    prev.table.rows[0].cells[1] = { v: '451' };
    await call('admin', 'PUT', `/${YEAR - 1}/sections/${prev.id}`, prev);
    await call('admin', 'POST', '', { year: YEAR });
    expect(cells((await open()).find((x) => x.key === 'membership'), 'baptized')).toEqual(['451', '2']);
  });

  it('saves a year-end snapshot even when no report exists and uses it for either year column', async () => {
    const cutoff = Date.UTC(YEAR, 0, 1, 6);
    db.raw.exec(`INSERT INTO people(id,first_name,member_type,household_id,baptized,confirmed,active) VALUES
      (5,'E','MEMBER',3,1,1,1),(6,'F','member',NULL,0,1,1),(7,'G','member','',1,0,1),
      (8,'H','member',4,1,1,0),(9,'I','visitor',5,1,1,1)`);
    expect(await saveYearEndMembershipSnapshot(db, cutoff, cutoff)).toMatchObject({ year: YEAR - 1, updated_reports: 0 });
    const snapshot = db.raw.prepare('SELECT * FROM annual_membership_snapshots').get();
    expect(snapshot).toMatchObject({ year: YEAR - 1, baptized: 4, confirmed: 3, households: 2, scheduled_at: new Date(cutoff).toISOString() });
    expect(snapshot.captured_at).toBeTruthy();
    // Directory changes later cannot affect the saved previous year.
    db.raw.exec('UPDATE people SET active=0');
    await call('admin', 'POST', '', { year: YEAR - 1 });
    const past = await call('admin', 'GET', '/' + (YEAR - 1));
    const old = past.sections.find(s => s.key === 'membership');
    expect(cells(old, 'baptized')).toEqual(['', '4']);
    expect(cells(old, 'confirmed')).toEqual(['', '3']);
    expect(cells(old, 'households')).toEqual(['', '2']);
    expect(cells(old, 'new')).toEqual(['', '']);
    expect(past.membership_sources[1]).toMatchObject({ year: YEAR - 1, source: 'year-end', captured_at: snapshot.captured_at });
    await call('admin', 'POST', '', { year: YEAR });
    const report = (await open()).find(s => s.key === 'membership');
    expect(cells(report, 'baptized')).toEqual(['4', '0']);
    expect(cells(report, 'confirmed')).toEqual(['3', '0']);
    expect(cells(report, 'households')).toEqual(['2', '0']);
    const refresh = await call('admin', 'POST', `/${YEAR - 1}/sections/${old.id}/fill`);
    expect(cells(refresh.section, 'baptized')).toEqual(['', '4']);
    expect(refresh.membership_sources[1].source).toBe('year-end');
  });

  it('updates existing reports, preserves typed cells and other rows, and never recaptures on retries', async () => {
    await call('admin', 'POST', '', { year: YEAR });
    await call('admin', 'POST', '', { year: YEAR + 1 });
    const before = (await open()).find(s => s.key === 'membership');
    before.table.rows.find(r => r.k === 'confirmed').cells[1] = { v: '17' };
    before.table.rows.find(r => r.k === 'new').cells[1] = { v: '12' };
    await call('admin', 'PUT', `/${YEAR}/sections/${before.id}`, before);
    db.raw.exec("INSERT INTO people(id,first_name,member_type,household_id,baptized,confirmed,active) VALUES(5,'E','member',3,1,1,1)");
    const cutoff = Date.UTC(YEAR + 1, 0, 1, 6);
    expect(await saveYearEndMembershipSnapshot(db, cutoff, cutoff)).toMatchObject({ year: YEAR, updated_reports: 2 });
    const closed = (await open()).find(s => s.key === 'membership');
    expect(cells(closed, 'baptized')).toEqual(['', '3']);
    expect(cells(closed, 'confirmed')).toEqual(['', '17']);
    expect(cells(closed, 'households')).toEqual(['', '2']);
    expect(cells(closed, 'new')).toEqual(['', '12']);
    expect(cells(closed, 'baptisms')).toEqual(['1', '2']);
    const next = (await call('admin', 'GET', '/' + (YEAR + 1))).sections.find(s => s.key === 'membership');
    expect(cells(next, 'baptized')).toEqual(['3', '']);
    expect(cells(next, 'confirmed')).toEqual(['2', '']);
    expect(cells(next, 'households')).toEqual(['2', '']);
    db.raw.exec('UPDATE people SET active=0');
    expect(await saveYearEndMembershipSnapshot(db, cutoff + 5 * 60_000, cutoff + 5 * 60_000)).toMatchObject({ updated_reports: 0 });
    expect(db.raw.prepare('SELECT * FROM annual_membership_snapshots').get()).toMatchObject({ baptized: 3, confirmed: 2, households: 2, scheduled_at: new Date(cutoff).toISOString() });
    expect((await open()).find(s => s.key === 'membership').rev).toBe(closed.rev);
    expect(cells((await call('admin', 'POST', `/${YEAR}/sections/${closed.id}/fill`)).section, 'baptized')).toEqual(['', '3']);
    // A browser kept open across the capture could choose "Keep my version".
    // Saving its stale automatic values must not undo the captured counts.
    const stale = { ...before, rev: closed.rev, body: 'My draft' };
    const put = await call('admin', 'PUT', `/${YEAR}/sections/${closed.id}`, stale);
    expect(put.status).toBe(200);
    const after = (await open()).find(s => s.key === 'membership');
    expect(cells(after, 'baptized')).toEqual(['', '3']);
    expect(cells(after, 'confirmed')).toEqual(['', '17']);
    expect(after.body).toBe('My draft');
  });

  it('never fills ended years from live counts when the snapshot was missed', async () => {
    await call('admin', 'POST', '', { year: YEAR - 1 });
    const report = await call('admin', 'GET', '/' + (YEAR - 1));
    const membership = report.sections.find(s => s.key === 'membership');
    for (const key of ['baptized', 'confirmed', 'households']) expect(cells(membership, key)).toEqual(['', '']);
    expect(report.membership_sources[1]).toEqual({ year: YEAR - 1, source: 'legacy' });
    const cutoff = Date.UTC(YEAR, 0, 1, 6);
    await expect(captureYearEndMembership(db, cutoff, cutoff + 60 * 60_000)).rejects.toThrow('capture window missed');
    await expect(captureYearEndMembership(db, cutoff - 60_000, cutoff)).rejects.toThrow('year-end boundary');
    expect(db.raw.prepare('SELECT COUNT(*) AS n FROM annual_membership_snapshots').get().n).toBe(0);
  });

  it('records a genuine all-zero snapshot at the scheduled Central boundary without running the daily jobs', async () => {
    const config = readFileSync(new URL('../wrangler.toml', import.meta.url), 'utf8');
    expect(config).toContain('"' + YEAR_END_MEMBERSHIP_CRON + '"');
    expect(config).toContain('"0 14 * * *"');
    const cutoff = Date.UTC(YEAR, 0, 1, 6);
    db.raw.exec('UPDATE people SET active=0');
    const clock = vi.spyOn(Date, 'now').mockReturnValue(cutoff);
    try {
      const waits = [];
      await worker.scheduled({ cron: YEAR_END_MEMBERSHIP_CRON, scheduledTime: cutoff }, env, { waitUntil: p => waits.push(p) });
      expect(waits).toHaveLength(1);
      await Promise.all(waits);
    } finally { clock.mockRestore(); }
    expect(db.raw.prepare('SELECT * FROM annual_membership_snapshots').get()).toMatchObject({ year: YEAR - 1, baptized: 0, confirmed: 0, households: 0 });
    await call('admin', 'POST', '', { year: YEAR - 1 });
    const saved = (await call('admin', 'GET', '/' + (YEAR - 1))).sections.find(s => s.key === 'membership');
    expect(cells(saved, 'households')).toEqual(['', '0']);
  });

  it('stores photos for the report, removes dropped ones, and ignores keys outside it', async () => {
    await call('admin', 'POST', '', { year: YEAR });
    const jpeg = new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0])]);
    const up = await call('admin', 'POST', `/${YEAR}/photos`, null, { get: () => jpeg });
    const s = (await open()).find((x) => x.key === 'letter');
    const put = await call('admin', 'PUT', `/${YEAR}/sections/${s.id}`, { ...s, photos: [{ key: up.key, caption: 'Us' }, { key: 'backups/dump.sql' }] });
    const saved = (await open()).find((x) => x.key === 'letter');
    expect(saved.photos).toEqual([{ key: up.key, caption: 'Us', wide: 0 }]);
    await call('admin', 'PUT', `/${YEAR}/sections/${s.id}`, { ...s, rev: put.rev, photos: [] });
    expect(photos.size).toBe(0);
  });

  it('adds, reorders and deletes added sections, but only hides template ones', async () => {
    await call('admin', 'POST', '', { year: YEAR });
    const { section } = await call('admin', 'POST', `/${YEAR}/sections`);
    const ids = (await open()).map((s) => s.id);
    ids.unshift(ids.pop());
    expect((await call('admin', 'PUT', `/${YEAR}/order`, { ids })).status).toBe(200);
    expect((await open())[0].id).toBe(section.id);
    expect((await call('admin', 'PUT', `/${YEAR}/order`, { ids: ids.slice(1) })).status).toBe(409);
    expect((await call('admin', 'DELETE', `/${YEAR}/sections/${ids[1]}`)).status).toBe(400);
    expect((await call('admin', 'DELETE', `/${YEAR}/sections/${section.id}`)).status).toBe(200);
  });

  it('applyFigures skips what Connect does not know', () => {
    const table = { cols: ['a', 'b'], rows: [{ k: 'x', label: 'X', cells: [{ v: '' }, { v: '5', a: 1 }] }] };
    expect(applyFigures(table, { x: [null, '6'] })).toBe(1);
    expect(table.rows[0].cells).toEqual([{ v: '' }, { v: '6', a: 1 }]);
  });

  it('has a page script that parses', () => {
    const script = ANNUAL_REPORT_HTML.match(/<script>([\s\S]*?)<\/script>/)[1];
    expect(() => new Function(script)).not.toThrow();
  });
});
