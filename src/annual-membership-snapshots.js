// January 1 is Central Standard Time (UTC-6): midnight closes the previous
// calendar year. Retry at 5, 10 and 15 minutes past midnight if a run fails.
// This job is separate from the daily communications cron.
export const YEAR_END_MEMBERSHIP_CRON = '0,5,10,15 6 1 1 *';
const MINUTE = 60_000;
export const MEMBERSHIP_COUNT_KEYS = ['baptized', 'confirmed', 'households'];

// Same definitions for the live report and the year-end snapshot. In particular,
// households are distinct non-empty household IDs of active members, not all
// households in the directory. A genuine zero is a valid historical count.
const COUNTS_SQL = `SELECT COUNT(CASE WHEN baptized=1 THEN 1 END) AS baptized,
  COUNT(CASE WHEN confirmed=1 THEN 1 END) AS confirmed,
  COUNT(DISTINCT CASE WHEN household_id IS NOT NULL AND household_id != '' THEN household_id END) AS households
  FROM people WHERE active=1 AND LOWER(member_type)='member'`;

export async function currentMembershipCounts(db) {
  return db.prepare(COUNTS_SQL).first();
}

export async function membershipSnapshotsFor(db, year) {
  const rows = (await db.prepare(
    'SELECT * FROM annual_membership_snapshots WHERE year BETWEEN ? AND ?'
  ).bind(year - 1, year).all()).results || [];
  return new Map(rows.map(row => [Number(row.year), row]));
}

export function centralCalendarYear(now = new Date()) {
  return Number(new Intl.DateTimeFormat('en-US', { year: 'numeric', timeZone: 'America/Chicago' }).format(now));
}

export async function captureYearEndMembership(db, scheduledTime, now = Date.now()) {
  if (!Number.isFinite(scheduledTime) || !Number.isFinite(now)) throw new Error('Invalid membership snapshot time');
  const newYear = new Date(scheduledTime).getUTCFullYear();
  const cutoff = Date.UTC(newYear, 0, 1, 6);
  if (scheduledTime < cutoff || scheduledTime > cutoff + 15 * MINUTE || (scheduledTime - cutoff) % (5 * MINUTE) !== 0) {
    throw new Error('Membership snapshot must be scheduled at the Central year-end boundary');
  }
  const year = newYear - 1;
  const read = () => db.prepare('SELECT * FROM annual_membership_snapshots WHERE year=?').bind(year).first();
  const existing = await read();
  if (existing) return existing;

  // These counts cannot be reconstructed from today's directory. Fail visibly
  // rather than silently creating a supposedly historical snapshot hours/days late.
  // A brief delivery/retry window is allowed and captured_at records the actual time.
  if (now < cutoff || now >= cutoff + 30 * MINUTE) throw new Error('Year-end membership capture window missed; no historical snapshot created');

  // One statement reads all three counts from one database state and saves them.
  // Concurrent jobs/retries never replace the first successful capture.
  await db.prepare(`INSERT INTO annual_membership_snapshots (year, baptized, confirmed, households, scheduled_at)
    SELECT ?, baptized, confirmed, households, ? FROM (${COUNTS_SQL}) WHERE 1
    ON CONFLICT(year) DO NOTHING`).bind(year, new Date(scheduledTime).toISOString()).run();
  const snapshot = await read();
  if (!snapshot) throw new Error('Year-end membership snapshot was not saved');
  return snapshot;
}
