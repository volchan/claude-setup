// What other programs print, as the rows of the log: only text and plain colours, in place, and never more than the last lines.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { stripVTControlCharacters } from 'node:util';
import { liveLog, withoutSecrets } from './live.mjs';
import { askGround, closeStage, useTerminal, wide } from './stage.mjs';

const LOG = 6, WIDE = 76;
const after = (...pieces) => {
  const log = liveLog();
  log.begin('claude plugin install a@b');
  for (const piece of pieces) log.print(...(Array.isArray(piece) ? piece : ['stdout', piece]));
  const rows = log.rows(LOG, WIDE);
  assert(rows.length <= LOG);
  for (const row of rows) assert(wide(row) <= WIDE && !/\p{Cc}/u.test(stripVTControlCharacters(row)), JSON.stringify(row));
  return rows.map(row => stripVTControlCharacters(row).trim().replace(/^•/, '●'));
};
const $ = '● claude plugin install a@b';

assert.deepEqual(after(), [$]);
assert.deepEqual(after('one\ntw', 'o\n\n'), [$, 'one', 'two']);
assert.deepEqual(after('Adding marketplace…', 'Cloning\n'), [$, 'Adding marketplace…', 'Cloning']);
assert.deepEqual(after('Installing "a@b"...', '✔ Done'), [$, 'Installing "a@b"...', '✓ Done']);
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
// Signs that every font has. A commit as git shows it. Why a command failed, whole.
assert.deepEqual(after('✅ a ✘ b ⚠️ c ❯ d\n'), [$, '✓ a × b ! c › d']);
// Secrets.
assert.deepEqual(after('fatal: https://me:pass@host/x?token=abc ghp_abcdefghij\n'), [$, 'fatal: https://host/x?token=*** ***']);
// With dots in it, which end a line elsewhere.
for (const dots of ['...', '…']) assert.deepEqual(after(`fatal: https://me:pa${dots}word@host/x...then me:pa${dots}word@host\n`), [$, 'fatal: https://host/x...', 'then host']);
for (const dots of ['...', '…']) assert.deepEqual(after(`from https://host/x?a=1&token=first${dots}last\n`), [$, 'from https://host/x?a=***&token=***']);
// A long line takes no time.
const start = Date.now();
withoutSecrets(':'.repeat(2000));
assert(Date.now() - start < 500);
// An address in two pieces, wherever it is cut: what is drawn between them does not show its start.
for (const address of ['https://me:pass@host/x', 'https://me:pa...ss@host/x', 'https://token@host/x', 'me:pass@host']) for (let i = address.search(/me|token/) + (address.startsWith('me') ? 4 : 1); i < address.indexOf('@') + 1; i++) {
  const log = liveLog(), drawn = () => log.rows(LOG, WIDE).map(row => stripVTControlCharacters(row).trim());
  log.begin('git');
  for (const start of ['10%\rfatal: ', '\x1b[31mfatal: ']) {
    log.print('stderr', `${start}${address.slice(0, i)}`);
    assert(!/me|pa|to/.test(drawn().join()) && drawn().pop().startsWith('fatal:'), JSON.stringify([address, i, drawn()]));
    log.print('stderr', `${address.slice(i)} end\n`);
    assert.equal(drawn().pop(), `fatal: ${address.replace(/[^/]*@/, '')} end`);
  }
}
// Any other end of an open line shows at once, and so does all of it when the command ends.
for (const text of ['Adding marketplace…', 'Receiving objects:  45%', 'Password:', 'from https://host/a:b/c', 'at 12:30\r']) assert.deepEqual(after(text), [$, text.trim()]);

// How a run ends: a sign, its seconds, and why it failed over several rows.
const ended = (failed, text) => { const log = liveLog(); log.begin(`claude plugin marketplace add a/b#${'0123456789'.repeat(4)}`); log.print('stderr', text); log.end(failed); return log.rows(LOG, WIDE).map(row => stripVTControlCharacters(row).trimEnd()); };
assert.deepEqual(ended(false, 'fine'), ['✓ claude plugin marketplace add a/b#0123456', '  fine']);
assert.equal(ended(false, 'from https://host')[1], '  from https://host');
// Killed in the middle of an address, it still hides the start of a password.
for (const end of ['https://me:hunter2', 'me:hunter2']) assert(!/hunter|me/.test(ended(true, `fatal: ${end}`)[1]), end);
// Nor the name, when it came alone just before.
const pieces = liveLog();
pieces.begin('x');
for (const piece of ['me', ':hunter2']) pieces.print('stderr', piece);
assert(!/hunter|me/.test(pieces.rows(LOG, WIDE).join()));
assert.deepEqual(ended(true, `✘ fatal: ${'why '.repeat(30)}`).map(row => row.slice(0, 8)), ['× claude', '  × fata', '    why ']);

// In colour, in a terminal that says it is dark or light, or that says nothing: only its own colours and ours go out, only where they can
// be read, and none lasts after its row.
const GROUNDS = { dark: ['1e1e/1e1e/2e2e', 'cdcd/d6d6/f4f4', 'f3f3/8b8b/a8a8'], light: ['eff/ff1/ff5', '4c4c/4f4f/6969', '8080/0000/0000'], unknown: undefined }, ground = process.argv[2];
if (!ground) {
  for (const one in GROUNDS) assert.equal(spawnSync(process.execPath, [fileURLToPath(import.meta.url), one], { stdio: 'inherit' }).status, 0, one);
  process.exit();
}
for (const k of ['CI', 'NO_COLOR', 'TERM']) delete process.env[k];
Object.assign(process.stdin, { isTTY: true, setRawMode() {} });
const { write } = process.stdout, [back, front, darkRed] = GROUNDS[ground] ?? [];
Object.assign(process.stdout, { isTTY: true, columns: 100, rows: 50, getColorDepth: () => 24, write: text => {
  if (text.endsWith('\x1b[c')) process.nextTick(() => process.stdin.emit('data', `${back ? `\x1b]11;rgb:${back}\x07\x1b]10;rgb:${front}\x07\x1b]4;1;rgb:${darkRed}\x1b\\` : ''}\x1b[?62;c`));
} });
useTerminal({ both: true });
await askGround();
closeStage();
Object.assign(process.stdout, { write });
const inColour = (...pieces) => {
  const log = liveLog();
  log.begin("claude plugin install a@b --scope 'my dir'");
  for (const piece of pieces) log.print('stdout', piece);
  log.end(false);
  const rows = log.rows(LOG, WIDE);
  for (const row of rows) {
    assert(wide(row) <= WIDE);
    const codes = row.replace(/\x1b\[(?:1|22|39|3[0-7]|9[0-7])m/g, '').replace(/\x1b\[38;2;\d+;\d+;\d+m/g, ground === 'light' ? '' : '$&');
    assert(!/[^\x20-\x7e…✓×日]/u.test(codes), JSON.stringify(row));
    // What is open at the end of the text is closed there.
    const last = [...row.matchAll(/\x1b\[([\d;]+)m/g)].map(([, code]) => code);
    assert(last.findLast(code => !['1', '22'].includes(code)) === '39' && last.findLast(code => ['1', '22'].includes(code)) !== '1', JSON.stringify(row));
  }
  return rows.map(row => row.trimEnd());
};
const bare = row => stripVTControlCharacters(row).trim(), says = (text, code, word) => assert(inColour(`${text}\n`)[1].includes(`${code}${word}`), JSON.stringify(inColour(`${text}\n`)[1]));
const silent = text => assert(!/\x1b\[(?!1m|22m|39m|37m)/.test(inColour(`${text}\n`)[1]), JSON.stringify(inColour(`${text}\n`)[1]));

// The colour that a program gives. On a light background only one that is dark enough, else ours. On one that is not known, none.
const [red, ...later] = { dark: ['\x1b[31m', '\x1b[93m', '\x1b[36m'], light: ['\x1b[31m', '\x1b[38;2;130;58;0m', '\x1b[38;2;1;86;106m'], unknown: ['', '', ''] }[ground];
says('\x1b[31mred', red, 'red');
says('\x1b[93mbright', later[0], 'bright');
says('\x1b[38;5;6mof 256', later[1], 'of 256');
says('✘ no', ground === 'light' ? red : '\x1b[31m', '×');
if (ground === 'unknown') silent('\x1b[31mred \x1b[32m✔ green');
// Black and white cannot be read everywhere. No word gets a colour of ours, whatever it says: these are names of plugins.
silent('\x1b[30mblack \x1b[90mgrey \x1b[2mfaint');
silent('Installing plugin "error-debugging@claude-code-workflows": Error, warning');
// 256 colours and 24 bits, behind the text, underlined, blinking.
silent('a\x1b[38;5;200mb\x1b[38;2;1;2;3mc\x1b[48;5;1md\x1b[4;5me\x1b[38:2::1:2:3mf');
// One left open, in a line that is cut too.
assert(!inColour('\x1b[31mopen\n', 'next\n')[2].includes('\x1b[31m'));
assert(bare(inColour(`\x1b[31m${'x'.repeat(200)}\nnext\n`)[1]).endsWith('x…'));
// Moves, clears, a title, a link, the clipboard.
assert.equal(bare(inColour('\x1b[2J\x1b[3;4Ha\x9b1Ab\x1b[?25lc\x1b7d\x1b]0;title\x07e\x1b]8;;https://x.y\x1b\\link\x1b]8;;\x1b\\\x1b]52;c;aGk=\x07f\n')[1]), 'abcdelinkf');
// A code in two pieces, wherever it is cut.
for (const code of ['\x1b[31m', '\x1b[2J', '\x1b]52;c;aGk=\x07', '\x1b[38;5;200m']) for (let i = 1; i < code.length; i++) assert.equal(bare(inColour(`a${code.slice(0, i)}`, `${code.slice(i)}b\n`)[1]), 'ab', JSON.stringify([code, i]));
// A colour in the middle of a secret does not hide it.
assert.equal(bare(inColour('ghp_abc\x1b[31mdefghij\n')[1]), '***');
