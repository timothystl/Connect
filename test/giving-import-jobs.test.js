import { describe, it, expect } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { prepareImport, applyImport, matchImportedDonor } from '../src/giving-import-jobs.js';
import { giftsFromCsv, normalizeGift } from '../src/giving-import-format.js';

function database() {
  const sql = new DatabaseSync(':memory:');
  sql.exec(`CREATE TABLE people(id INTEGER PRIMARY KEY,breeze_id TEXT,first_name TEXT,last_name TEXT);
    CREATE TABLE funds(id INTEGER PRIMARY KEY,name TEXT,breeze_id TEXT,active INTEGER,sort_order INTEGER);
    CREATE TABLE giving_batches(id INTEGER PRIMARY KEY,batch_date TEXT,description TEXT,closed INTEGER);
    CREATE TABLE giving_entries(id INTEGER PRIMARY KEY,batch_id INTEGER,person_id INTEGER,fund_id INTEGER,amount INTEGER,method TEXT,check_number TEXT,notes TEXT,breeze_id TEXT,contribution_date TEXT,voided_at TEXT DEFAULT '',refunded_cents INTEGER DEFAULT 0,deposit_id INTEGER,reconcile_status TEXT DEFAULT '',fee_cents INTEGER DEFAULT 0,external_txn_id TEXT DEFAULT '');
    CREATE TABLE giving_deposit_lines(batch_id INTEGER);
    CREATE TABLE giving_entry_changes(entry_id INTEGER,changed_by TEXT,action TEXT,field TEXT,old_value TEXT,new_value TEXT,reason TEXT);`);
  const statement = (query, args = []) => ({
    bind: (...a) => statement(query, a),
    async first() { return sql.prepare(query).get(...args); },
    async all() { return { results: sql.prepare(query).all(...args) }; },
    async run() { const r = sql.prepare(query).run(...args); return { meta: { changes: r.changes, last_row_id: Number(r.lastInsertRowid) } }; },
  });
  return { sql, prepare: q => statement(q), async batch(ss) { sql.exec('BEGIN'); try { const out = []; for (const s of ss) out.push(await s.run()); sql.exec('COMMIT'); return out; } catch (e) { sql.exec('ROLLBACK'); throw e; } } };
}
const csv = (amount = '100', funds = '1 General') => `Payment ID,Date,Amount,Fund(s),Person ID,Note\n101,2026-01-04,${amount},"${funds}",9,"A note, with a comma"`;
const preview = (db, text = csv()) => prepareImport(db, {}, 'admin@example.test', { source: 'csv', csv: text });

describe('official giving imports', () => {
  it('parses quoted CSV, rejects malformed amounts and inconsistent splits before writing', () => {
    expect(giftsFromCsv(csv())[0]).toMatchObject({ cents: 10000, note: 'A note, with a comma' });
    expect(() => giftsFromCsv(csv('12oops'))).toThrow(/amount/);
    expect(() => giftsFromCsv(csv('100', '1 General (60.00), 2 Music (30.00)'))).toThrow(/sum exactly/);
    expect(() => normalizeGift({ id: 1, date: '2026-02-30', amount: 1, funds: [{ id: 1 }] })).toThrow(/date/);
  });
  it('previews without changing gifts, resumes idempotently, and replaces exact same-total fund splits', async () => {
    const db = database();
    const job = await preview(db);
    expect(db.sql.prepare('SELECT COUNT(*) AS n FROM giving_entries').get().n).toBe(0);
    await applyImport(db, job.id, 'admin@example.test', 0);
    await applyImport(db, job.id, 'admin@example.test', 0);
    expect(db.sql.prepare('SELECT SUM(amount) AS n FROM giving_entries').get().n).toBe(10000);
    const next = await preview(db, csv('100', '1 General (60.00), 2 Music (40.00)'));
    await applyImport(db, next.id, 'admin@example.test', 0);
    expect(db.sql.prepare('SELECT amount FROM giving_entries ORDER BY fund_id').all().map(r => r.amount)).toEqual([6000, 4000]);
    expect(db.sql.prepare('SELECT COUNT(*) AS n FROM giving_import_history').get().n).toBe(2);
  });
  it('rolls back gifts, funds, audit and progress if a later split fails', async () => {
    const db = database();
    const job = await preview(db, csv('100', '1 General (60.00), 2 Music (40.00)'));
    db.sql.exec("CREATE TRIGGER reject_split BEFORE INSERT ON giving_entries WHEN NEW.amount=4000 BEGIN SELECT RAISE(ABORT,'injected failure'); END");
    await expect(applyImport(db, job.id, 'admin@example.test', 0)).rejects.toThrow();
    for (const table of ['giving_entries', 'funds', 'giving_batches', 'giving_import_history']) expect(db.sql.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n).toBe(0);
    expect(db.sql.prepare('SELECT cursor FROM giving_import_jobs WHERE id=?').get(job.id).cursor).toBe(0);
  });
  it('rejects a malformed Breeze response before changing existing gifts', async () => {
    const db = database(); const original = await preview(db); await applyImport(db, original.id, 'admin@example.test', 0);
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async () => Response.json([{ id: 101, date: '2026-01-04', amount: '100', funds: [{ id: 1, amount: '90' }] }]);
    try {
      await expect(prepareImport(db, { BREEZE_SUBDOMAIN: 'example', BREEZE_API_KEY: 'test-only' }, 'admin@example.test', { source: 'breeze', start: '2026-01-01', end: '2026-01-31' })).rejects.toThrow(/sum exactly/);
      expect(db.sql.prepare('SELECT SUM(amount) AS n FROM giving_entries').get().n).toBe(10000);
    } finally { globalThis.fetch = originalFetch; }
  });

  it('rejects a concurrent correction and rolls back the whole chunk and its cursor', async () => {
    const db = database(); const initial = await preview(db); await applyImport(db, initial.id, 'admin@example.test', 0);
    const next = await preview(db, csv('120'));
    db.sql.exec('UPDATE giving_entries SET amount=9900');
    await expect(applyImport(db, next.id, 'admin@example.test', 0)).rejects.toThrow();
    expect(db.sql.prepare('SELECT amount FROM giving_entries').get().amount).toBe(9900);
    expect(db.sql.prepare('SELECT cursor FROM giving_import_jobs WHERE id=?').get(next.id).cursor).toBe(0);
  });
  it('keeps deposited gifts unchanged and backfills only unattributed gifts after a person is linked', async () => {
    const db = database(); const initial = await preview(db); await applyImport(db, initial.id, 'admin@example.test', 0);
    db.sql.exec("INSERT INTO people VALUES(3,'9','Test','Donor')");
    expect(await matchImportedDonor(db, '9', 3, 'admin@example.test')).toEqual({ matched: 1 });
    expect(db.sql.prepare('SELECT person_id FROM giving_entries').get().person_id).toBe(3);
    db.sql.exec('INSERT INTO giving_deposit_lines SELECT batch_id FROM giving_entries');
    const next = await preview(db, csv('120'));
    expect(next.protected).toBe(1);
    await applyImport(db, next.id, 'admin@example.test', 0);
    expect(db.sql.prepare('SELECT amount FROM giving_entries').get().amount).toBe(10000);
    await expect(applyImport(db, next.id, 'someone@example.test', 0)).rejects.toThrow(/Only the person/);
  });
  it('rejects repeated CSV fund rows rather than double-counting', () => {
    const text = csv();
    expect(() => giftsFromCsv(text + '\n' + text.split('\n')[1])).toThrow(/repeated/);
  });
  it('never credits a gift with no Breeze donor number to a Connect-only person', async () => {
    const db = database();
    db.sql.exec("INSERT INTO people VALUES(1,'','Added','In Connect')");
    const job = await preview(db, 'Payment ID,Date,Amount,Fund(s)\n101,2026-01-04,50,1 General');
    await applyImport(db, job.id, 'admin@example.test', 0);
    expect(db.sql.prepare('SELECT person_id FROM giving_entries').get().person_id).toBeNull();
    const again = await preview(db, 'Payment ID,Date,Amount,Fund(s),Person ID\n101,2026-01-04,50,1 General,');
    await applyImport(db, again.id, 'admin@example.test', 0);
    expect(db.sql.prepare('SELECT person_id FROM giving_entries').get().person_id).toBeNull();
  });
  it('sets refunds and other negative amounts aside instead of failing the whole import', async () => {
    const db = database();
    const job = await preview(db, `${csv()}\n102,2026-01-05,-25.00,"1 General",9,`);
    expect(job.total).toBe(1);
    expect(job.skipped).toEqual([{ paymentId: '102', date: '2026-01-05', cents: -2500, personRef: '9' }]);
    await applyImport(db, job.id, 'admin@example.test', 0);
    expect(db.sql.prepare('SELECT SUM(amount) AS n FROM giving_entries').get().n).toBe(10000);
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async () => Response.json([{ id: 103, paid_on: '2026-01-06', amount: '-10.00', person_id: '9', funds: [{ fund_id: 1, amount: '-10.00' }] }, { id: 104, paid_on: '2026-01-06', amount: '20', person_id: '9', funds: [{ fund_id: 1, name: 'General', amount: '20' }] }]);
    try {
      const breeze = await prepareImport(db, { BREEZE_SUBDOMAIN: 'example', BREEZE_API_KEY: 'test-only' }, 'admin@example.test', { source: 'breeze', start: '2026-01-01', end: '2026-01-31' });
      expect(breeze.total).toBe(1);
      expect(breeze.skipped.map(x => x.paymentId)).toEqual(['103']);
    } finally { globalThis.fetch = originalFetch; }
  });
  it('recognizes gifts already imported unchanged and writes nothing for them', async () => {
    const db = database();
    db.sql.exec("INSERT INTO people VALUES(3,'9','Test','Donor')");
    const first = await preview(db);
    expect(first).toMatchObject({ added: 1, updated: 0, unchanged: 0 });
    await applyImport(db, first.id, 'admin@example.test', 0);
    const again = await preview(db);
    expect(again).toMatchObject({ added: 0, updated: 0, unchanged: 1 });
    expect(again.gifts[0].action).toBe('Already imported');
    await applyImport(db, again.id, 'admin@example.test', 0);
    expect(db.sql.prepare('SELECT COUNT(*) AS n FROM giving_import_history').get().n).toBe(1);
    const changed = await preview(db, csv('120'));
    expect(changed).toMatchObject({ added: 0, updated: 1, unchanged: 0 });
  });
  it('keeps a recorded check number and note when Breeze sends none', async () => {
    const db = database();
    db.sql.exec("INSERT INTO people VALUES(3,'9','Test','Donor')");
    const first = await preview(db, 'Payment ID,Date,Amount,Fund(s),Person ID,Check Number,Note\n101,2026-01-04,100,1 General,9,4321,Memo');
    await applyImport(db, first.id, 'admin@example.test', 0);
    const same = await preview(db, 'Payment ID,Date,Amount,Fund(s),Person ID\n101,2026-01-04,100,1 General,9');
    expect(same).toMatchObject({ unchanged: 1, updated: 0 });
    const changed = await preview(db, 'Payment ID,Date,Amount,Fund(s),Person ID\n101,2026-01-04,120,1 General,9');
    await applyImport(db, changed.id, 'admin@example.test', 0);
    expect(db.sql.prepare('SELECT amount, check_number, notes FROM giving_entries').get()).toMatchObject({ amount: 12000, check_number: '4321', notes: 'Memo' });
  });
  it('fills check numbers from Breeze’s activity log, and backfills gifts imported without one', async () => {
    const db = database();
    const env = { BREEZE_SUBDOMAIN: 'example', BREEZE_API_KEY: 'test-only' };
    const gifts = [{ id: 201, paid_on: '2026-02-01', amount: '50', person_id: '', funds: [{ fund_id: 1, name: 'General', amount: '50' }] },
      { id: 202, paid_on: '2026-02-02', amount: '25', person_id: '', funds: [{ fund_id: 1, name: 'General', amount: '25' }] }];
    let log = { contribution_added: [{ object_json: '201', details: JSON.stringify({ check_number: '1111' }) }, { object_json: '202', details: { check_number: '2222' } }],
      bulk_import_contributions: [], contribution_updated: [{ object_json: '201', details: JSON.stringify({ check_number: '1112' }) }] };
    const originalFetch = globalThis.fetch;
    const calls = [];
    globalThis.fetch = async (url) => {
      const u = new URL(url); calls.push(u);
      if (u.pathname.endsWith('/giving/list')) return Response.json(gifts);
      if (u.pathname.endsWith('/account/list_log')) return log ? Response.json(log[u.searchParams.get('action')] || []) : new Response('no', { status: 500 });
      return new Response('{}', { status: 404 });
    };
    const run = () => prepareImport(db, env, 'admin@example.test', { source: 'breeze', start: '2026-02-01', end: '2026-02-28' });
    try {
      log = null;
      const without = await run();
      expect(without.notices).toHaveLength(1);
      await applyImport(db, without.id, 'admin@example.test', 0);
      expect(db.sql.prepare("SELECT GROUP_CONCAT(check_number,'|') AS c FROM giving_entries").get().c).toBe('|');
      log = { contribution_added: [{ object_json: '201', details: JSON.stringify({ check_number: '1111' }) }, { object_json: '202', details: { check_number: '2222' } }],
        bulk_import_contributions: [], contribution_updated: [{ object_json: '201', details: JSON.stringify({ check_number: '1112' }) }] };
      const withLog = await run();
      expect(withLog).toMatchObject({ notices: [], updated: 2, unchanged: 0 });
      await applyImport(db, withLog.id, 'admin@example.test', 0);
      expect(db.sql.prepare('SELECT breeze_id, check_number FROM giving_entries ORDER BY breeze_id').all().map(r => [r.breeze_id, r.check_number])).toEqual([['201', '1112'], ['202', '2222']]);
      expect((await run())).toMatchObject({ unchanged: 2, updated: 0 });
      const logCall = calls.find(u => u.pathname.endsWith('/account/list_log'));
      expect(logCall.searchParams.get('start')).toBe('2026-02-01');
    } finally { globalThis.fetch = originalFetch; }
  });
});
