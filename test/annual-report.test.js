import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { initDb } from '../src/db.js';
import { handleChmsApi } from '../src/api-chms.js';
import { annualReportTemplate, applyFigures } from '../src/api-annual-report.js';
import { ANNUAL_REPORT_HTML } from '../src/annual-report-page.js';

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

const YEAR = new Date().getFullYear();
let db, photos, env;
// initDb runs once per isolate, so one database is built and its rows are reset between tests.
beforeAll(async () => { db = makeDb(); await initDb(db); });
beforeEach(() => {
  photos = new Map();
  env = { DB: db, PHOTOS: { async put(k, v) { photos.set(k, v); }, async delete(k) { photos.delete(k); }, async get(k) { return photos.get(k) || null; } } };
  db.raw.exec(`
    DELETE FROM funds; DELETE FROM worship_services; DELETE FROM church_register; DELETE FROM people;
    DELETE FROM giving_entries; DELETE FROM giving_batches; DELETE FROM annual_reports; DELETE FROM annual_report_sections;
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
