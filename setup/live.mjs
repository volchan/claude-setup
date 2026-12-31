// The commands that a run starts and what they print, as rows that the person can follow, in the colours of their terminal. Other
// programs write this text: of their escape codes only plain colours stay, secrets are taken out, and only the last lines are kept.
import { alive, bold, cut, ends, hue, wrap } from './stage.mjs';

const LONGEST = 2000, KEPT = 40;
// A name and a password, up to their @. Only from the start of a word: from each letter, a long line takes seconds.
const NAMED = /(?<![^\s/'"])[^\s/'"][^\s/'":]*:[^\s/'"]+/.source, NAMED_AT = new RegExp(`${NAMED}@`, 'g');
// The end of a line that is still open, when it can be the start of an address with a name and a password: only the @ would tell.
const OPEN_ADDRESS = new RegExp(`(?://[^/\\s]*|${NAMED})$`);
// git's configuration and the proxy address may hold a password or a token. isOpen: the text has no end of line, so it can be cut anywhere.
export const withoutSecrets = (text, isOpen) => (isOpen ? text.replace(OPEN_ADDRESS, '') : text).replace(/\/\/[^/\s]*@/g, '//').replace(NAMED_AT, '')
  .replace(/authorization: *(\w+ +)?\S+|\b(gh[a-z]_|github_pat_|glpat-|sk-)[\w-]+|(?<=[?&][^=\s]*=)[^&\s'"]+/gi, '***');

// The numbers of a colour code that the theme of the terminal decides: the 16 colours of a text, bold, and their ends.
// Faint text is hard to read in most themes.
function themed(numbers) {
  const kept = [], all = numbers.split(';');
  for (let i = 0; i < all.length; i++) {
    const n = Number(all[i]);
    // One of 256 colours or of 24 bits, for the text or behind it, takes the next numbers. The first 16 are those of the theme.
    if (n === 38 || n === 48) {
      const colour = all[i + 1] === '5' ? Number(all[i + 2]) : 16;
      if (n === 38 && colour < 16) kept.push(colour < 8 ? 30 + colour : 82 + colour);
      i += all[i + 1] === '5' ? 2 : 4;
    } else if ([0, 1, 22, 39].includes(n) || (n >= 30 && n <= 37) || (n >= 90 && n <= 97)) kept.push(n);
  }
  return kept.map(n => `\x1b[${n}m`).join('');
}
// Only signs that one cell holds, and that the usual fonts have.
const SIGNS = { '✔✅☑': '✓', '✘✗✖❌': '×', '⏺◉⬤': '●', '❯▶▸': '›', '⚠': '!' };
const signed = text => Object.entries(SIGNS).reduce((one, [all, sign]) => one.replace(new RegExp(`[${all}]\ufe0f?`, 'gu'), sign), text);
// Without any code: those of ECMA-48, more than util.stripVTControlCharacters knows.
const plainText = text => text.replace(/(?:\x1b\[|\x9b)[0-?]*[ -/]*[@-~]|\x1b[ -/]*[0-~]/g, '').replace(/\t/g, '  ').replace(/\p{C}/gu, '');
// First go the codes that hold a text, such as a link or the title of the window. The end of a code can still be on its way.
function clean(line, isOpen) {
  const text = line.replace(/\x1b[\]PX^_].*?(?:\x07|\x1b\\|$)/gs, '').replace(/\x1b(?:\[[0-?]*[ -/]*)?$/, '').trim();
  const pieces = text.split(/(\x1b\[[\d;]*m)/).map((piece, i) => (i % 2 ? themed(piece.slice(2, -1)) : signed(plainText(piece))));
  const bare = pieces.filter((_, i) => i % 2 === 0).join(''), safe = withoutSecrets(bare, isOpen);
  // A colour in the middle of a secret would hide it.
  return safe === bare ? pieces.join('') : safe;
}
// After \r, a program writes over the same line. isOpen: its end is still to come.
function lastOf(line, isOpen) {
  for (const [i, part] of line.split('\r').reverse().entries()) { const text = clean(part.slice(0, LONGEST), isOpen && !i); if (plainText(text).trim()) return text; }
  return '';
}
// A text of the log. base: the colour that it has where nothing says another one.
function shade(text, base = '') {
  const themes = text.replace(/\x1b\[(\d+)m/g, (all, n) => (n === '39' ? all + base : n === '0' ? `\x1b[22m\x1b[39m${base}` : n >= 30 ? hue(Number(n)) : all));
  return `${base}${themes.replace(/✓|×/g, one => `${hue(one === '×' ? 31 : 32, one === '×')}${one}\x1b[39m${base}`)}\x1b[39m${text.includes('\x1b[1m') ? '\x1b[22m' : ''}`;
}
// As shells do: the program, the options. A commit as git shows it, or it would hide the command.
function highlighted(command, isOver) {
  const text = command.replace(/\b([\da-f]{7})[\da-f]{33}\b/g, '$1').replace(/^\S+/, m => (hue(32) || !isOver ? `${hue(32)}${m}\x1b[39m` : bold(m))).replace(/(?<=\s)--?[\w-]+/g, m => `${hue(36)}${m}\x1b[39m`);
  return isOver ? text : bold(text);
}
// What tells why a command failed. Next to a hyphen, it is the name of a plugin, such as error-debugging.
export const REASON = /[✘×]|(?<!-)(fail|error|fatal|denied|not found)(?!-)/i;

export function liveLog() {
  const lines = [];
  let open = {}, run = {}, last = 0;
  const add = line => { lines.push(line); lines.splice(0, lines.length - KEPT); return line; };
  return {
    begin(text) { open = {}; last = Date.now(); run = { start: last }; add({ run, command: withoutSecrets(plainText(text)) }); },
    // What stays open is whole then, unless the program was cut.
    end(failed) { if (!failed) for (const from in open) this.print(from, '\n'); run.took = Date.now() - run.start; run.failed = failed; },
    // How long nothing was printed, in ms.
    silence: () => Date.now() - last,
    // from: stdout or stderr. data comes in pieces, cut anywhere: a line is read again from its start until it ends.
    print(from, data) {
      last = Date.now();
      let { raw = '', line } = open[from] ?? {};
      // `claude` leaves "Adding marketplace…" without an end of line, then goes on after it. Dots in an address end nothing.
      const parts = (raw + data).replace(/\r\n/g, '\n').split(/\n|(?<=…|\.\.\.)(?=[^\s.…])(?<!\/\/[^/\s]{0,999}|[^\s/'"]:[^\s/'"]{1,999}|[?&][^=\s]{0,99}=[^&\s'"]{1,999})/);
      for (const [i, part] of parts.entries()) {
        if (i) line = undefined;
        const text = lastOf(part, i === parts.length - 1);
        if (text && !lines.includes(line)) line = add({ run, text });
        else if (text) line.text = text;
      }
      raw = parts.pop();
      open[from] = { raw: raw.slice(raw.lastIndexOf('\r', raw.length - 2) + 1).slice(0, LONGEST), line };
    },
    // The last rows. A sign before each command, its seconds after it. What runs is bold, what is done steps back.
    rows(count, width) {
      return lines.slice(-count).flatMap(({ run: { start, took, failed }, command, text }) => {
        const isOver = took !== undefined, old = isOver ? hue(37) : '', seconds = Math.floor((took ?? Date.now() - start) / 1000), time = seconds ? `${seconds} s` : '';
        if (command) return [ends(`${isOver ? bold(shade(failed ? '×' : '✓')) : alive()} ${cut(highlighted(command, isOver), width - 3 - time.length)}`, isOver ? shade(time, old) : bold(time), width)];
        // Why a command failed must be read: it is bold, and longer.
        const why = plainText(text);
        if (failed && REASON.test(why)) return wrap(why, width - 4).slice(0, 3).map((row, i) => `  ${i ? '  ' : ''}${bold(shade(cut(row, width - 4)))}`);
        return [`  ${cut(shade(text, old), width - 2)}`];
      }).slice(-count);
    },
  };
}
