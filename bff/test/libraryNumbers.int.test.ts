// haveNumbersMany is the batch form of haveNumbers: Health reads every series at once, and the two must agree
// number for number, overrides and hidden numbers included. Skipped unless TEST_DATABASE_URL is set.
import test from 'node:test';
import assert from 'node:assert/strict';

const DSN = process.env.TEST_DATABASE_URL;
if (DSN) {
  process.env.DATABASE_URL = DSN;
  process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-at-least-16-chars';
  process.env.CONFIG_DIR = process.env.CONFIG_DIR || '/tmp/uchiyomi-test-config';
}
const skip = DSN ? false : 'set TEST_DATABASE_URL to run';

const A = 's_hn_many_a';
const B = 's_hn_many_b';
const H = 's_hn_many_hidden';

test('haveNumbersMany agrees with haveNumbers for every series', { skip }, async () => {
  const { migrate } = await import('../src/lib/migrate');
  const { q } = await import('../src/lib/db');
  const { haveNumbers, haveNumbersMany } = await import('../src/lib/libraryNumbers');
  const { setHiddenNumbersActive } = await import('../src/lib/noticeChapters');
  await migrate();
  await q(`DELETE FROM lib_series WHERE id = ANY($1)`, [[A, B, H]]);
  setHiddenNumbersActive(true);

  const series = (id: string, hidden: number[] | null = null) =>
    q(`INSERT INTO lib_series (id, source, title, folder, hidden_numbers)
       VALUES ($1,'test',$1,$1,$2)`, [id, hidden]);
  const book = (sid: string, n: number) =>
    q(`INSERT INTO lib_books (id, series_id, source, file, title, number, pages)
       VALUES ($1,$2,'test',$3,$4,$5,10)`,
      [`b_${sid}_${n}`, sid, `/test/${sid}/${n}.cbz`, `Chapter ${n}`, n]);

  await series(A);
  for (const n of [1, 2, 3]) await book(A, n);
  await series(B);
  for (const n of [1, 2, 5]) await book(B, n);
  await series(H, [2, 3, 9]);
  for (const n of [1, 5]) await book(H, n);

  const ids = [A, B, H];
  const many = await haveNumbersMany(ids);
  for (const id of ids) {
    assert.deepEqual(
      [...(many.get(id) ?? [])].sort((x, y) => x - y),
      [...(await haveNumbers(id))].sort((x, y) => x - y),
      `${id}: batch and single read disagree`,
    );
  }
  assert.deepEqual([...(many.get(H) ?? [])].sort((x, y) => x - y), [1, 2, 3, 5], 'hidden numbers inside the held range are filled');
  assert.equal(many.has('s_hn_many_missing'), false, 'a series with no rows has no entry');
  assert.equal((await haveNumbersMany([])).size, 0, 'no ids, no query, no entries');
});
