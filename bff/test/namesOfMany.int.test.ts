// namesOfMany reads a series' own names and its language editions' names. The two are separate queries so the
// planner can use lib_series_work_idx; these assertions pin the names and their order the split must preserve.
// Skipped unless TEST_DATABASE_URL is set.
import test from 'node:test';
import assert from 'node:assert/strict';

const DSN = process.env.TEST_DATABASE_URL;
if (DSN) {
  process.env.DATABASE_URL = DSN;
  process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-at-least-16-chars';
  process.env.CONFIG_DIR = process.env.CONFIG_DIR || '/tmp/uchiyomi-test-config';
}
const skip = DSN ? false : 'set TEST_DATABASE_URL to run';

const A = 's_nm_many_a';
const B = 's_nm_many_b';
const WORK = '11111111-1111-1111-1111-111111111111';

test('namesOfMany keeps own names before an edition’s, and never crosses a privacy domain', { skip }, async () => {
  const { migrate } = await import('../src/lib/migrate');
  const { q } = await import('../src/lib/db');
  const { namesOfMany } = await import('../src/lib/altTitles');
  await migrate();
  await q(`DELETE FROM lib_series WHERE id = ANY($1)`, [[A, B]]);
  await q(`DELETE FROM users WHERE username = 'nm-owner'`);
  const [owner] = await q<{ id: string }>(
    `INSERT INTO users (username, display_name, password_hash, role, auth_kind) VALUES ('nm-owner','nm-owner','x','admin','password') RETURNING id`,
  );
  await q(`INSERT INTO lib_series (id, source, title, folder, work_id)
           VALUES ($1,'test','Own A','nm/a',$2), ($3,'test','Shared B','nm/b',$2)`, [A, WORK, B]);
  await q(`INSERT INTO series_overrides (series_id, title) VALUES ($1,'Display B')`, [B]);
  await q(`INSERT INTO series_alt_titles (series_id, norm, title, origin) VALUES ($1,'aliasb','Alias B','admin')`, [B]);

  assert.deepEqual(await namesOfMany([A]).then((m) => m.get(A)), ['Own A', 'Alias B', 'Display B', 'Shared B']);
  assert.deepEqual(await namesOfMany([B]).then((m) => m.get(B)), ['Shared B', 'Display B', 'Alias B', 'Own A']);

  // A private edition is not a name of the public series (samePrivacyDomainSql).
  await q(`UPDATE lib_series SET is_private = true, owner_user_id = $2 WHERE id = $1`, [B, owner.id]);
  assert.deepEqual(await namesOfMany([A]).then((m) => m.get(A)), ['Own A']);
  await q(`DELETE FROM lib_series WHERE id = ANY($1)`, [[A, B]]);
  await q(`DELETE FROM users WHERE id = $1`, [owner.id]);
});
