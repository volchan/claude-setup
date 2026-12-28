// The commands that a run starts and what they print, as a few rows that the person can follow. Other programs write this text: escape
// codes, control characters and secrets are taken out, and only the last lines are kept.
import { stripVTControlCharacters } from 'node:util';
import { cut, ends, ink, WIDE } from './stage.mjs';

const ROWS = 6, LONGEST = 2000;
// git's configuration and the proxy address may hold a password or a token.
export const withoutSecrets = text => text.replace(/\/\/[^/\s]*@/g, '//').replace(/[^\s/'"]+:[^\s/'"]+@/g, '')
  .replace(/authorization: *(\w+ +)?\S+|\b(gh[a-z]_|github_pat_|glpat-|sk-)[\w-]+|(?<=[?&][^=\s]*=)[^&\s'"]+/gi, '***');
// First the codes that hold a text, such as the title of the window. The end of a code can still be on its way.
const clean = text => withoutSecrets(stripVTControlCharacters(text.replace(/\x1b[\]PX^_].*?(?:\x07|\x1b\\|$)/gs, '')).replace(/\x1b\[?[\d;?]*$/, '').replace(/\t/g, '  ').replace(/\p{C}/gu, '')).trim();
// After \r, a program writes over the same line.
const lastOf = line => clean((line.split('\r').filter(l => l.trim()).pop() ?? '').slice(0, LONGEST));

export function liveLog() {
  const lines = [];
  let open = {}, command = {};
  const add = line => { lines.push(line); lines.splice(0, lines.length - ROWS); return line; };
  return {
    begin(text) { open = {}; command = add({ text: `$ ${clean(text)}`, start: Date.now() }); },
    end() { command.took = Date.now() - command.start; },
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
        const { text = '', start, took } = lines[i] ?? {}, seconds = start ? Math.floor((took ?? Date.now() - start) / 1000) : 0;
        return ink.quiet(ends(cut(text, WIDE - 8), seconds ? `${seconds} s` : ''));
      });
    },
  };
}
