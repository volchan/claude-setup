// The commands that a run starts and what they print, as a few rows that the person can follow, in the colours of their terminal. Other
// programs write this text: of their escape codes only plain colours stay, secrets are taken out, and only the last lines are kept.
import { cut, ends, tint, WIDE } from './stage.mjs';

const ROWS = 6, LONGEST = 2000;
// git's configuration and the proxy address may hold a password or a token.
export const withoutSecrets = text => text.replace(/\/\/[^/\s]*@/g, '//').replace(/[^\s/'"]+:[^\s/'"]+@/g, '')
  .replace(/authorization: *(\w+ +)?\S+|\b(gh[a-z]_|github_pat_|glpat-|sk-)[\w-]+|(?<=[?&][^=\s]*=)[^&\s'"]+/gi, '***');

// The numbers of a colour code that the theme of the terminal decides: the 16 colours of a text, bold, dim, and their ends.
function themed(numbers) {
  const kept = [], all = numbers.split(';');
  for (let i = 0; i < all.length; i++) {
    const n = Number(all[i]);
    // One of 256 colours or of 24 bits, for the text or behind it, takes the next numbers. The first 16 are those of the theme.
    if (n === 38 || n === 48) {
      const colour = all[i + 1] === '5' ? Number(all[i + 2]) : 16;
      if (n === 38 && colour < 16) kept.push(colour < 8 ? 30 + colour : 82 + colour);
      i += all[i + 1] === '5' ? 2 : 4;
    } else if ([0, 1, 2, 22, 39].includes(n) || (n >= 30 && n <= 37) || (n >= 90 && n <= 97)) kept.push(n);
  }
  return kept.length ? `\x1b[${kept.join(';')}m` : '';
}
// Without any code: those of ECMA-48, more than util.stripVTControlCharacters knows.
const plainText = text => text.replace(/(?:\x1b\[|\x9b)[0-?]*[ -/]*[@-~]|\x1b[ -/]*[0-~]/g, '').replace(/\t/g, '  ').replace(/\p{C}/gu, '');
// First go the codes that hold a text, such as a link or the title of the window. The end of a code can still be on its way.
function clean(line) {
  const text = line.replace(/\x1b[\]PX^_].*?(?:\x07|\x1b\\|$)/gs, '').replace(/\x1b(?:\[[0-?]*[ -/]*)?$/, '').trim();
  const pieces = text.split(/(\x1b\[[\d;]*m)/).map((piece, i) => (i % 2 ? themed(piece.slice(2, -1)) : plainText(piece)));
  const bare = pieces.filter((_, i) => i % 2 === 0).join(''), safe = withoutSecrets(bare), hasColours = pieces.some((piece, i) => i % 2 && piece);
  // A colour in the middle of a secret would hide it.
  if (safe === bare && hasColours) return { bare, text: tint(0, pieces.join('')) };
  return { bare, text: safe.replace(/✔/g, m => tint(32, m)).replace(/✘|\berror\b/gi, m => tint(31, m)).replace(/\bwarning\b/gi, m => tint(33, m)) };
}
// After \r, a program writes over the same line.
function lastOf(line) {
  for (const part of line.split('\r').reverse()) { const { bare, text } = clean(part.slice(0, LONGEST)); if (bare.trim()) return text; }
  return '';
}
// As shells do: the program, the options, what is between quotes.
const highlighted = command => command.replace(/^\S+/, m => tint(32, m)).replace(/("[^"]*"|'[^']*')|(?<=\s)--?[\w-]+/g, (m, quote) => tint(quote ? 33 : 36, m));

export function liveLog() {
  const lines = [];
  let open = {}, command = {};
  const add = line => { lines.push(line); lines.splice(0, lines.length - ROWS); return line; };
  return {
    begin(text) { open = {}; command = add({ text: highlighted(withoutSecrets(plainText(text))), start: Date.now() }); },
    end(failed) { command.took = Date.now() - command.start; command.failed = failed; },
    // from: stdout or stderr. data comes in pieces, cut anywhere: a line is read again from its start until it ends.
    print(from, data) {
      let { raw = '', line } = open[from] ?? {};
      // `claude` leaves "Adding marketplace…" without an end of line, then goes on after it.
      const parts = (raw + data).replace(/\r\n/g, '\n').split(/\n|(?<=…|\.\.\.)(?=[^\s.…])/);
      for (const [i, part] of parts.entries()) {
        if (i) line = undefined;
        const text = lastOf(part);
        if (text && !lines.includes(line)) line = add({ text });
        else if (text) line.text = text;
      }
      raw = parts.pop();
      open[from] = { raw: raw.slice(raw.lastIndexOf('\r', raw.length - 2) + 1).slice(0, LONGEST), line };
    },
    // Always as many, so that nothing under them moves. The seconds of a command say that it is alive.
    rows() {
      return Array.from({ length: ROWS }, (_, i) => {
        const { text = '', start, took, failed } = lines[i] ?? {}, seconds = start ? Math.floor((took ?? Date.now() - start) / 1000) : 0;
        // No colour goes past the end of a row, also when it is cut.
        return ends(tint(0, cut((start ? `${tint(failed ? 31 : 2, '$')} ` : '') + text, WIDE - 8)), seconds ? tint(2, `${seconds} s`) : '');
      });
    },
  };
}
