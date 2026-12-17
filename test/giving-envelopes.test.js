import { describe, it, expect } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, readdirSync } from 'node:fs';
import { planEnvelopes, buildEnvelopePlan, applyEnvelopePlan, connectOwnsEnvelopeNumbers, parsePlanOptions } from '../src/giving-envelopes.js';

function makeDb() {
  const sqlite = new DatabaseSync(':memory:');
  for (const f of readdirSync(new URL('../migrations/', import.meta.url)).filter((n) => n.endsWith('.sql')).sort()) {
    sqlite.exec(readFileSync(new URL(`../migrations/${f}`, import.meta.url), 'utf8'));
  }
  const stmt = (sql, args = []) => ({
    async run() { const r = sqlite.prepare(sql).run(...args); return { meta: { changes: r.changes } }; },
    async first() { return sqlite.prepare(sql).get(...args); },
    async all() { return { results: sqlite.prepare(sql).all(...args) }; },
  });
  return {
    prepare(sql) { return { bind: (...a) => stmt(sql, a), ...stmt(sql) }; },
    async batch(list) { for (const s of list) await s.run(); return []; },
    _raw: sqlite,
  };
}

// Fictional congregation: a couple who give, a single giver, a household whose only number holder
// gave nothing this year, an inactive former giver, and a duplicate number shared by mistake.
function seed() {
  const db = makeDb();
  const raw = db._raw;
  raw.prepare("INSERT INTO funds (id, name) VALUES (1, 'General')").run();
  raw.prepare("INSERT INTO households (id, name, address1, city, state, zip) VALUES (1,'Adams Household','1 A St','Town','MO','63000'), (2,'Baker Household','',' ','MO',''), (3,'Cole Household','3 C St','Town','MO','63000')").run();
  const person = (id, first, last, hh, role, env, extra = '') => raw.prepare(
    `INSERT INTO people (id, first_name, last_name, household_id, family_role, envelope_number, active, address1, city, state, zip${extra ? ', deceased' : ''}) VALUES (?,?,?,?,?,?,?,?,?,?,?${extra ? ',1' : ''})`
  ).run(id, first, last, hh, role, env, 1, id === 4 ? '4 D St' : '', id === 4 ? 'Town' : '', 'MO', id === 4 ? '63001' : '');
  person(1, 'Ann', 'Adams', 1, 'head', '12');
  person(2, 'Al', 'Adams', 1, 'spouse', '12');
  person(3, 'Kid', 'Adams', 1, 'child', '');
  person(4, 'Dee', 'Doe', null, '', '7');
  person(5, 'Bo', 'Baker', 2, 'head', '7');
  person(6, 'Cy', 'Cole', 3, 'head', '30');
  person(7, 'Old', 'Gone', null, '', '99', 'deceased');
  person(8, 'Eve', 'Evans', null, '', '');
  raw.prepare("INSERT INTO giving_batches (id, batch_date) VALUES (1, '2026-03-01'), (2, '2025-03-01')").run();
  const gift = (pid, cents, batch = 1) => raw.prepare('INSERT INTO giving_entries (batch_id, person_id, fund_id, amount, method) VALUES (?,?,1,?,?)').run(batch, pid, cents, 'check');
  gift(1, 50000); gift(4, 10000); gift(8, 2500); gift(5, 100, 2); gift(7, 100);
  return db;
}
const opts = (o = {}) => ({ year: 2027, unit: 'household', order: 'alpha', start: 1, since: '2026-01-01', ...o });

describe('next year’s envelope numbers', () => {
  it('reads sensible defaults', () => {
    expect(parsePlanOptions(() => '', '2026-12-17')).toEqual({ year: 2027, unit: 'household', order: 'alpha', start: 1, since: '2026-01-01' });
    expect(parsePlanOptions((k) => ({ year: '1999', start: '-4', since: 'x', unit: 'person', order: 'keep' })[k], '2026-12-17')).toMatchObject({ year: 2027, start: 1, unit: 'person', order: 'keep' });
  });

  it('numbers households alphabetically, couples sharing, from givers and number holders', async () => {
    const plan = await buildEnvelopePlan(seed(), opts());
    expect(plan.units.map((u) => [u.name, u.proposed])).toEqual([
      ['Adams Household', '1'], ['Baker Household', '2'], ['Cole Household', '3'], ['Dee Doe', '4'], ['Eve Evans', '5'],
    ]);
    const adams = plan.units[0];
    expect(adams.members.map((m) => m.id)).toEqual([1, 2]);
    expect(adams.mailing).toEqual({ name: 'Adams Household', lines: ['1 A St', 'Town, MO 63000'] });
    expect(plan.units[3].mailing.lines).toEqual(['4 D St', 'Town, MO 63001']);
    expect(plan.units.find((u) => u.name === 'Baker Household').mailing.lines).toEqual([]);
    expect(plan.duplicates).toEqual([{ number: '7', names: ['Baker Household', 'Dee Doe'] }]);
    expect(plan.summary).toMatchObject({ units: 5, added: 1 });
    expect(plan.holders_outside_plan).toBe(1); // the deceased giver's old 99
  });

  it('keeps current numbers, except shared ones, and adds new givers after the highest', async () => {
    const plan = await buildEnvelopePlan(seed(), opts({ order: 'keep' }));
    const by = Object.fromEntries(plan.units.map((u) => [u.name, u.proposed]));
    expect(by).toEqual({ 'Adams Household': '12', 'Cole Household': '30', 'Baker Household': '31', 'Dee Doe': '32', 'Eve Evans': '33' });
    expect(plan.summary).toMatchObject({ keeping: 2, changing: 2, added: 1 });
  });

  it('gives each person their own number when asked', () => {
    const people = [
      { id: 1, first_name: 'Ann', last_name: 'Adams', household_id: 1, family_role: 'head', envelope_number: '', qualifies: true },
      { id: 2, first_name: 'Al', last_name: 'Adams', household_id: 1, family_role: 'spouse', envelope_number: '', qualifies: true },
    ];
    const { units } = planEnvelopes(people, { 1: { id: 1, name: 'Adams' } }, { unit: 'person', start: 100 });
    expect(units.map((u) => [u.key, u.proposed])).toEqual([['p2', '100'], ['p1', '101']]);
  });

  it('applies a list, keeping old numbers in history, and stops Breeze overwriting them', async () => {
    const db = seed();
    const plan = await buildEnvelopePlan(db, opts());
    const assignments = plan.units.map((u) => ({ number: u.proposed, person_ids: u.members.map((m) => m.id) }));
    const blocked = await applyEnvelopePlan(db, { year: 2027, assignments: assignments.map((a) => (a.number === '1' ? { ...a, number: '99' } : a)) });
    expect(blocked.error).toMatch(/99 still belongs to Old Gone/);
    expect(await connectOwnsEnvelopeNumbers(db)).toBe(false);
    const res = await applyEnvelopePlan(db, { year: 2027, assignments }, 'sarah');
    expect(res).toMatchObject({ ok: true, units: 5, changed: 6, cleared: 0 });
    const rows = db._raw.prepare('SELECT id, envelope_number, envelope_history FROM people ORDER BY id').all();
    expect(rows.find((r) => r.id === 1)).toMatchObject({ envelope_number: '1', envelope_history: '["12"]' });
    expect(rows.find((r) => r.id === 3).envelope_number).toBe('');
    expect(rows.find((r) => r.id === 7).envelope_number).toBe('99');
    expect(await connectOwnsEnvelopeNumbers(db)).toBe(true);
    const again = await buildEnvelopePlan(db, opts());
    expect(again.last_applied).toMatchObject({ year: 2027, by: 'sarah' });
    expect(db._raw.prepare("SELECT action FROM audit_log WHERE action='envelope_reassign'").all()).toHaveLength(1);
  });

  it('can clear numbers from people left off the list', async () => {
    const db = seed();
    const res = await applyEnvelopePlan(db, { year: 2027, clear_unlisted: true, assignments: [{ number: '99', person_ids: [1, 2] }] });
    expect(res).toMatchObject({ ok: true, changed: 2 });
    const old = db._raw.prepare('SELECT envelope_number, envelope_history FROM people WHERE id=7').get();
    expect(old).toEqual({ envelope_number: '', envelope_history: '["99"]' });
  });

  it('refuses duplicate numbers, blank numbers and a person listed twice', async () => {
    const db = seed();
    expect((await applyEnvelopePlan(db, { year: 2027, assignments: [{ number: '1', person_ids: [1] }, { number: '1', person_ids: [4] }] })).error).toMatch(/given out twice/);
    expect((await applyEnvelopePlan(db, { year: 2027, assignments: [{ number: ' ', person_ids: [1] }] })).error).toMatch(/no number/);
    expect((await applyEnvelopePlan(db, { year: 2027, assignments: [{ number: '1', person_ids: [1] }, { number: '2', person_ids: [1] }] })).error).toMatch(/twice/);
    expect((await applyEnvelopePlan(db, { year: 2027, assignments: [{ number: '1', person_ids: [12345] }] })).error).toMatch(/no longer in Connect/);
    expect((await applyEnvelopePlan(db, { year: 'x', assignments: [] })).error).toMatch(/year/);
  });
});
