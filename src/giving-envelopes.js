// Next year's envelope numbers (Giving › Settings › Envelope numbers).
//
// Builds a proposed numbering — one number per household (head and spouse share it) or per
// person — for everyone active who gave since a chosen date or already holds a number, either
// alphabetically or keeping each giver's current number. Staff can edit any number, download the
// list for the envelope printer, and apply it when the old year's envelopes are all counted.
// Applying archives each prior number in envelope_history (so an old envelope still finds its
// giver) and marks Connect as the owner of envelope numbers, which stops the Breeze people sync
// from writing its own numbers back over them.
import { archiveEnvelope } from './api-utils.js';

const CHUNK = 90; // D1 caps bound parameters near 100 per statement.
const MAX_ASSIGNMENTS = 3000;
const MAX_NUMBER_LEN = 20;
export const ENVELOPE_SOURCE_KEY = 'envelope_numbers_source';
export const ENVELOPE_APPLIED_KEY = 'envelope_plan_applied';

const isDay = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || ''));
const clean = (v) => String(v == null ? '' : v).trim();
const fullName = (p) => `${clean(p.first_name)} ${clean(p.last_name)}`.trim();
const sortName = (p) => `${clean(p.last_name)}, ${clean(p.first_name)}`.toLowerCase();

function chunks(arr) {
  const out = [];
  for (let i = 0; i < arr.length; i += CHUNK) out.push(arr.slice(i, i + CHUNK));
  return out;
}

function addressLines(row) {
  if (!row || !clean(row.address1)) return [];
  const cityLine = [clean(row.city), [clean(row.state), clean(row.zip)].filter(Boolean).join(' ')].filter(Boolean).join(', ');
  return [clean(row.address1), clean(row.address2), cityLine].filter(Boolean);
}

// Numeric numbers compare as numbers ("9" before "10"); anything else after them, as text.
function numberValue(n) {
  return /^\d{1,9}$/.test(n) ? Number(n) : null;
}

export function parsePlanOptions(get, today = new Date().toISOString().slice(0, 10)) {
  const thisYear = Number(today.slice(0, 4));
  const y = Number.parseInt(get('year') || '', 10);
  const start = Number.parseInt(get('start') || '', 10);
  return {
    year: Number.isInteger(y) && y >= 2000 && y <= thisYear + 2 ? y : thisYear + 1,
    unit: get('unit') === 'person' ? 'person' : 'household',
    order: get('order') === 'keep' ? 'keep' : 'alpha',
    start: Number.isInteger(start) && start >= 1 && start <= 99999 ? start : 1,
    since: isDay(get('since')) ? get('since') : `${thisYear}-01-01`,
  };
}

// Pure: group qualifying people into giving units and number them.
// people: [{id, first_name, last_name, household_id, family_role, envelope_number, gave_cents,
//           qualifies, address1..zip}] — every active member of an involved household, with
//           `qualifies` set on those who gave since the date or hold a number.
// households: {id: {id, name, address1..zip}}
export function planEnvelopes(people, households, { unit = 'household', order = 'alpha', start = 1 } = {}) {
  const byHousehold = new Map();
  for (const p of people) {
    if (!p.household_id) continue;
    if (!byHousehold.has(p.household_id)) byHousehold.set(p.household_id, []);
    byHousehold.get(p.household_id).push(p);
  }
  const units = [];
  const personUnit = (p) => ({
    key: `p${p.id}`, kind: 'person', name: fullName(p) || '(no name)', sort: sortName(p),
    members: [p], gave_cents: p.gave_cents || 0,
    mailing: { name: fullName(p), lines: addressLines(p).length ? addressLines(p) : addressLines(households[p.household_id]) },
  });
  if (unit === 'person') {
    for (const p of people) if (p.qualifies) units.push(personUnit(p));
  } else {
    const seen = new Set();
    for (const p of people) {
      if (!p.qualifies || seen.has(p.id)) continue;
      if (!p.household_id || !households[p.household_id]) { seen.add(p.id); units.push(personUnit(p)); continue; }
      const all = byHousehold.get(p.household_id) || [p];
      // The head and spouse share the number, with anyone else in the home who gave or holds one.
      const members = all.filter((m) => m.qualifies || m.family_role === 'head' || m.family_role === 'spouse');
      members.forEach((m) => seen.add(m.id));
      members.sort((a, b) => (a.family_role === 'head' ? -1 : b.family_role === 'head' ? 1 : (a.family_role === 'spouse' ? -1 : b.family_role === 'spouse' ? 1 : a.id - b.id)));
      const head = members[0];
      const h = households[p.household_id];
      units.push({
        key: `h${h.id}`, kind: 'household', name: clean(h.name) || fullName(head), sort: sortName(head),
        members, gave_cents: members.reduce((s, m) => s + (m.gave_cents || 0), 0),
        mailing: { name: clean(h.name) || fullName(head), lines: addressLines(h).length ? addressLines(h) : addressLines(members.find((m) => addressLines(m).length)) },
      });
    }
  }
  // Each unit's current number: the head's (or first member's) if set, else any member's.
  for (const u of units) {
    const nums = u.members.map((m) => clean(m.envelope_number)).filter(Boolean);
    u.current = nums[0] || '';
    u.current_mixed = new Set(nums).size > 1;
  }
  units.sort((a, b) => a.sort.localeCompare(b.sort) || a.key.localeCompare(b.key));

  // Numbers held by more than one unit today: none of those is kept.
  const holders = new Map();
  for (const u of units) for (const n of new Set(u.members.map((m) => clean(m.envelope_number)).filter(Boolean))) {
    if (!holders.has(n)) holders.set(n, []);
    holders.get(n).push(u.key);
  }
  const shared = new Set([...holders].filter(([, keys]) => keys.length > 1).map(([n]) => n));

  if (order === 'keep') {
    const used = new Set();
    for (const u of units) {
      if (u.current && !shared.has(u.current)) { u.proposed = u.current; used.add(u.current); }
    }
    const top = Math.max(start - 1, ...[...used].map(numberValue).filter((v) => v != null));
    let next = top + 1;
    for (const u of units) {
      if (u.proposed) continue;
      while (used.has(String(next))) next++;
      u.proposed = String(next);
      used.add(u.proposed);
      next++;
    }
  } else {
    units.forEach((u, i) => { u.proposed = String(start + i); });
  }

  const duplicates = [...holders].filter(([n]) => shared.has(n)).map(([number, keys]) => ({ number, names: keys.map((k) => units.find((u) => u.key === k).name) }));
  return { units, duplicates };
}

// Reads the people and households a plan needs, then plans.
export async function buildEnvelopePlan(db, opts) {
  const effDate = `COALESCE(NULLIF(ge.contribution_date,''), gb.batch_date)`;
  const qualifying = (await db.prepare(
    `SELECT p.id, p.household_id, COALESCE(g.cents, 0) AS gave_cents
       FROM people p
       LEFT JOIN (SELECT ge.person_id, SUM(ge.amount) AS cents
                    FROM giving_entries ge JOIN giving_batches gb ON ge.batch_id=gb.id
                   WHERE ge.person_id IS NOT NULL AND ${effDate} >= ?
                   GROUP BY ge.person_id) g ON g.person_id=p.id
      WHERE p.active=1 AND COALESCE(p.deceased,0)=0 AND COALESCE(p.status,'active') NOT IN ('deceased','archived')
        AND (COALESCE(g.cents,0) > 0 OR TRIM(COALESCE(p.envelope_number,'')) != '')`
  ).bind(opts.since).all()).results || [];
  const qualifies = new Map(qualifying.map((r) => [r.id, r.gave_cents]));
  const hhIds = [...new Set(qualifying.map((r) => r.household_id).filter(Boolean))];
  const soloIds = qualifying.filter((r) => !r.household_id).map((r) => r.id);
  const cols = `id, first_name, last_name, household_id, family_role, envelope_number, address1, address2, city, state, zip`;
  const people = [];
  const households = {};
  for (const ids of chunks(hhIds)) {
    const ph = ids.map(() => '?').join(',');
    people.push(...((await db.prepare(
      `SELECT ${cols} FROM people WHERE household_id IN (${ph}) AND active=1 AND COALESCE(deceased,0)=0
         AND COALESCE(status,'active') NOT IN ('deceased','archived')`
    ).bind(...ids).all()).results || []));
    for (const h of (await db.prepare(`SELECT id, name, address1, address2, city, state, zip FROM households WHERE id IN (${ph})`).bind(...ids).all()).results || []) households[h.id] = h;
  }
  for (const ids of chunks(soloIds)) {
    people.push(...((await db.prepare(`SELECT ${cols} FROM people WHERE id IN (${ids.map(() => '?').join(',')})`).bind(...ids).all()).results || []));
  }
  for (const p of people) {
    p.qualifies = qualifies.has(p.id);
    p.gave_cents = qualifies.get(p.id) || 0;
  }
  people.sort((a, b) => a.id - b.id);
  const { units, duplicates } = planEnvelopes(people, households, opts);

  // A proposed number someone else holds today (or held before) is where a late envelope from the
  // old year could be credited to the wrong giver, so the screen asks for those to be counted first.
  const holderOf = new Map();
  for (const u of units) for (const m of u.members) if (clean(m.envelope_number)) holderOf.set(clean(m.envelope_number), u.key);
  const outsiders = (await db.prepare(
    `SELECT id, envelope_number FROM people WHERE TRIM(COALESCE(envelope_number,'')) != ''`
  ).all()).results || [];
  const inPlan = new Set(units.flatMap((u) => u.members.map((m) => m.id)));
  const outsideHolders = new Map();
  for (const r of outsiders) if (!inPlan.has(r.id)) outsideHolders.set(clean(r.envelope_number), r.id);

  let keeping = 0; let changing = 0; let added = 0; let reused = 0;
  const rows = units.map((u) => {
    if (!u.current) added++;
    else if (u.current === u.proposed && !u.current_mixed) keeping++;
    else changing++;
    const prevHolder = holderOf.get(u.proposed);
    const reusedFrom = (prevHolder && prevHolder !== u.key) || outsideHolders.has(u.proposed);
    if (reusedFrom) reused++;
    return {
      key: u.key, kind: u.kind, name: u.name, current: u.current, current_mixed: u.current_mixed, proposed: u.proposed,
      reused: !!reusedFrom, gave_cents: u.gave_cents,
      members: u.members.map((m) => ({ id: m.id, name: fullName(m), current: clean(m.envelope_number) })),
      mailing: u.mailing,
    };
  });
  const applied = await db.prepare('SELECT value FROM giving_settings WHERE key=?').bind(ENVELOPE_APPLIED_KEY).first().catch(() => null);
  let lastApplied = null;
  try { lastApplied = applied?.value ? JSON.parse(applied.value) : null; } catch { lastApplied = null; }
  return {
    ...opts, units: rows, duplicates,
    holders_outside_plan: outsideHolders.size,
    summary: { units: rows.length, people: inPlan.size, keeping, changing, added, reused },
    last_applied: lastApplied,
  };
}

// Applies a reviewed list. Every number must be unique, each person in at most one unit, and no
// number may still belong to someone left off the list (unless clear_unlisted retires theirs).
export async function applyEnvelopePlan(db, body, username = '') {
  const b = body && typeof body === 'object' ? body : {};
  const year = Number.parseInt(b.year, 10);
  if (!Number.isInteger(year) || year < 2000 || year > 2100) return { error: 'Choose the year these numbers are for.' };
  const list = Array.isArray(b.assignments) ? b.assignments : [];
  if (!list.length) return { error: 'There are no numbers to apply.' };
  if (list.length > MAX_ASSIGNMENTS) return { error: 'That list is too long.' };
  const target = new Map(); // person id -> number
  const numbers = new Map(); // number -> first index
  for (const [i, a] of list.entries()) {
    const number = clean(a?.number);
    if (!number) return { error: `Row ${i + 1} has no number.` };
    if (number.length > MAX_NUMBER_LEN || /[\u0000-\u001f]/.test(number)) return { error: `“${number.slice(0, 20)}” is not a usable envelope number.` };
    if (numbers.has(number)) return { error: `Envelope ${number} is given out twice. Each number can go to one household or person.` };
    numbers.set(number, i);
    const ids = Array.isArray(a?.person_ids) ? a.person_ids.map((x) => Number.parseInt(x, 10)).filter((x) => Number.isInteger(x) && x > 0) : [];
    if (!ids.length) return { error: `Row ${i + 1} names nobody.` };
    for (const id of ids) {
      if (target.has(id)) return { error: 'Someone appears on the list twice.' };
      target.set(id, number);
    }
  }
  const ids = [...target.keys()];
  const current = new Map();
  for (const part of chunks(ids)) {
    for (const r of (await db.prepare(
      `SELECT id, active, envelope_number, envelope_history FROM people WHERE id IN (${part.map(() => '?').join(',')})`
    ).bind(...part).all()).results || []) current.set(r.id, r);
  }
  if (current.size !== ids.length) return { error: 'Someone on the list is no longer in Connect. Build the list again.' };
  const unlisted = ((await db.prepare(
    `SELECT id, first_name, last_name, envelope_number, envelope_history FROM people WHERE TRIM(COALESCE(envelope_number,'')) != ''`
  ).all()).results || []).filter((r) => !target.has(r.id));
  const clearUnlisted = !!b.clear_unlisted;
  if (!clearUnlisted) {
    const clash = unlisted.find((r) => numbers.has(clean(r.envelope_number)));
    if (clash) {
      return { error: `Envelope ${clean(clash.envelope_number)} still belongs to ${fullName(clash)}, who is not on this list. Change that number, or check “Clear numbers from people not on this list”.` };
    }
  }
  const stmts = [];
  let changed = 0;
  for (const [id, number] of target) {
    const row = current.get(id);
    const old = clean(row.envelope_number);
    if (old === number) continue;
    stmts.push(db.prepare('UPDATE people SET envelope_number=?, envelope_history=? WHERE id=?').bind(number, archiveEnvelope(row.envelope_history, old), id));
    changed++;
  }
  let cleared = 0;
  if (clearUnlisted) {
    for (const r of unlisted) {
      stmts.push(db.prepare("UPDATE people SET envelope_number='', envelope_history=? WHERE id=?").bind(archiveEnvelope(r.envelope_history, clean(r.envelope_number)), r.id));
      cleared++;
    }
  }
  const summary = { year, applied_at: new Date().toISOString(), by: username, units: list.length, changed, cleared };
  const setting = (key, value) => db.prepare('INSERT INTO giving_settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').bind(key, value);
  stmts.push(setting(ENVELOPE_SOURCE_KEY, 'connect'));
  stmts.push(setting(ENVELOPE_APPLIED_KEY, JSON.stringify(summary)));
  stmts.push(db.prepare(
    'INSERT INTO audit_log(action,entity_type,entity_id,person_name,field,old_value,new_value) VALUES(?,?,?,?,?,?,?)'
  ).bind('envelope_reassign', 'giving', year, username, 'envelope_number', '', `${year}: ${list.length} numbers, ${changed} changed, ${cleared} cleared`));
  for (let i = 0; i < stmts.length; i += 50) await db.batch(stmts.slice(i, i + 50));
  return { ok: true, ...summary };
}

// The Breeze people sync asks this before writing Breeze's envelope numbers over Connect's.
export async function connectOwnsEnvelopeNumbers(db) {
  const row = await db.prepare('SELECT value FROM giving_settings WHERE key=?').bind(ENVELOPE_SOURCE_KEY).first().catch(() => null);
  return row?.value === 'connect';
}
