// What other programs print, as the rows under the bar: only text, in place, and never more than the last lines.
import assert from 'node:assert/strict';
import { stripVTControlCharacters } from 'node:util';
import { liveLog } from './live.mjs';
import { wide } from './stage.mjs';

const after = (...pieces) => {
  const log = liveLog();
  log.begin('claude plugin install a@b');
  for (const piece of pieces) log.print(...(Array.isArray(piece) ? piece : ['stdout', piece]));
  const rows = log.rows();
  assert.equal(rows.length, 6);
  for (const row of rows) assert(wide(row) <= 76 && !/\p{Cc}/u.test(stripVTControlCharacters(row)), JSON.stringify(row));
  return rows.map(row => stripVTControlCharacters(row).trim()).filter(Boolean);
};
const $ = '$ claude plugin install a@b';

assert.deepEqual(after(), [$]);
assert.deepEqual(after('one\ntw', 'o\n\n'), [$, 'one', 'two']);
assert.deepEqual(after('Adding marketplace…', 'Cloning\n'), [$, 'Adding marketplace…', 'Cloning']);
assert.deepEqual(after('Installing "a@b"...', '✔ Done'), [$, 'Installing "a@b"...', '✔ Done']);
// Progress with \r, also cut before \n.
assert.deepEqual(after('10%\r', '50%\r9', '0%\r100%\r', '\nnext'), [$, '100%', 'next']);
assert.deepEqual(after('out', ['stderr', 'err'], 'side', ['stderr', 'or\n'], '\n'), [$, 'outside', 'error']);
// Codes, whole or in two pieces, a title of the window, signs that turn the text around.
assert.deepEqual(after('\x1b[31mred\x1b[0m \x1b[2J\x1b[Hhome\n'), [$, 'red home']);
assert.deepEqual(after('a\x1b[3', '1mb'), [$, 'ab']);
assert.deepEqual(after('\x1b]0;my title\x07text\x1b]0;half'), [$, 'text']);
assert.deepEqual(after('a\u202eb\u0007\u009dc\td\n'), [$, 'abc  d']);
// Long and endless lines, wide signs, many lines.
assert(after('x'.repeat(200), 'y'.repeat(1e6))[1].endsWith('x…'));
assert.deepEqual(after('x'.repeat(5000), '\rshort'), [$, 'short']);
assert(after('日本'.repeat(100))[1].endsWith('…'));
assert.deepEqual(after('1\n2\n3\n4\n5\n6\n7\n', '8\n9\n'), ['4', '5', '6', '7', '8', '9']);
// Secrets.
assert.deepEqual(after('fatal: https://me:pass@host/x?token=abc ghp_abcdefghij\n'), [$, 'fatal: https://host/x?token=*** ***']);
