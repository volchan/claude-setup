// What other programs print, as the rows under the bar: only text and plain colours, in place, and never more than the last lines.
import assert from 'node:assert/strict';
import { stripVTControlCharacters } from 'node:util';
import { liveLog } from './live.mjs';
import { LOG, useTerminal, wide, WIDE } from './stage.mjs';

const after = (...pieces) => {
  const log = liveLog();
  log.begin('claude plugin install a@b');
  for (const piece of pieces) log.print(...(Array.isArray(piece) ? piece : ['stdout', piece]));
  const rows = log.rows();
  assert.equal(rows.length, LOG);
  for (const row of rows) assert(wide(row) <= WIDE && !/\p{Cc}/u.test(stripVTControlCharacters(row)), JSON.stringify(row));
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
assert.deepEqual(after('1\n2\n3\n4\n5\n6\n7\n', '8\n9\n'), ['1', '2', '3', '4', '5', '6', '7', '8', '9'].slice(-LOG));
// Secrets.
assert.deepEqual(after('fatal: https://me:pass@host/x?token=abc ghp_abcdefghij\n'), [$, 'fatal: https://host/x?token=*** ***']);

// In colour, with the ones of the terminal only: no other code goes out, and none lasts after its row.
for (const k of ['CI', 'NO_COLOR', 'TERM']) delete process.env[k];
Object.assign(process.stdin, { isTTY: true });
Object.assign(process.stdout, { isTTY: true, columns: 100, rows: 50, getColorDepth: () => 4 });
useTerminal({ both: true });
const inColour = (...pieces) => {
  const log = liveLog();
  log.begin("claude plugin install a@b --scope 'my dir'");
  for (const piece of pieces) log.print('stdout', piece);
  log.end(pieces.includes('failed\n'));
  const rows = log.rows();
  for (const row of rows) {
    assert(wide(row) <= WIDE);
    assert(!/[^\x20-\x7e…✔✘日]/u.test(row.replace(/\x1b\[(?:0|1|2|22|39|3[0-7]|9[0-7])(?:;(?:0|1|2|22|39|3[0-7]|9[0-7]))*m/g, '')), JSON.stringify(row));
    // What is open at the end of the text is closed there.
    assert(!/\x1b\[(?!0m)[\d;]*m[^\x1b]*$/.test(row) || /\x1b\[(?:22|39)m[^\x1b]*$/.test(row), JSON.stringify(row));
  }
  return rows.map(row => row.trimEnd()).filter(row => row !== '\x1b[0m');
};
const [red, green, yellow, cyan, end] = ['\x1b[31m', '\x1b[32m', '\x1b[33m', '\x1b[36m', '\x1b[39m'];

assert.equal(inColour()[0], `\x1b[2m$\x1b[22m ${green}claude${end} plugin install a@b ${cyan}--scope${end} ${yellow}'my dir'${end}\x1b[0m`);
assert(inColour('failed\n')[0].startsWith(`${red}$${end} `));
assert.equal(inColour('✔ Done\n')[1], `${green}✔${end} Done\x1b[0m`);
assert.equal(inColour('fatal Error, warning\n')[1], `fatal ${red}Error${end}, ${yellow}warning${end}\x1b[0m`);
// Its own colours win. One left open, in a line that is cut too.
assert.equal(inColour(`${red}✘ error\n`)[1], `${red}✘ error\x1b[0m\x1b[0m`);
assert(inColour(`${red}${'x'.repeat(200)}\nnext\n`)[1].includes('…\x1b[0m'));
assert.equal(inColour(`${red}open\n`, 'next\n')[2], 'next\x1b[0m');
// 256 colours and 24 bits, behind the text, underlined, blinking; the first 16 of 256 are those of the terminal.
assert.equal(inColour('a\x1b[38;5;200mb\x1b[38;2;1;2;3mc\x1b[48;5;1md\x1b[4;5me\x1b[38:2::1:2:3mf\n')[1], 'abcdef\x1b[0m');
assert.equal(inColour('\x1b[1;38;5;9;4mbright\x1b[0m\n')[1], '\x1b[1;91mbright\x1b[0m\x1b[0m\x1b[0m');
// Moves, clears, a title, a link, the clipboard.
assert.equal(inColour('\x1b[2J\x1b[3;4Ha\x9b1Ab\x1b[?25lc\x1b7d\x1b]0;title\x07e\x1b]8;;https://x.y\x1b\\link\x1b]8;;\x1b\\\x1b]52;c;aGk=\x07f\n')[1], 'abcdelinkf\x1b[0m');
// A code in two pieces, wherever it is cut.
for (const code of [red, '\x1b[2J', '\x1b]52;c;aGk=\x07', '\x1b[38;5;200m']) for (let i = 1; i < code.length; i++) {
  const [, row] = inColour(`a${code.slice(0, i)}`, `${code.slice(i)}b\n`);
  assert.equal(stripVTControlCharacters(row), 'ab', JSON.stringify([code, i]));
}
// A colour in the middle of a secret does not hide it.
assert.equal(inColour('ghp_abc\x1b[31mdefghij\n')[1], '***\x1b[0m');
