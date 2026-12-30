// The picture of a first install stays what was approved: a checksum of all its images, for each kind of background.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { stripVTControlCharacters } from 'node:util';
import { END, look, LOOP } from './intro.mjs';

const counts = { skills: 3, commands: 3, plugins: 34 };
const APPROVED = {
  dark: [{ ground: [30, 30, 46] }, '67513ff21b6e7e11'],
  light: [{ ground: [253, 246, 227] }, 'ccadacb3ed9b4a97'],
  unknown: [{ ground: undefined }, 'ccadacb3ed9b4a97'],
  'dark, 256 colours': [{ ground: [30, 30, 46], few: true }, '8dfb91af0ead7034'],
  'unknown, 256 colours': [{ few: true }, '8dfb91af0ead7034'],
};
for (const [name, [terminal, sum]] of Object.entries(APPROVED)) {
  const paint = look({ ...terminal, counts }), all = createHash('sha256');
  for (let f = 0; f <= END; f++) all.update(paint(f, 0).join('\n'));
  for (let k = 0; k < LOOP; k++) all.update(paint(END, k).join('\n'));
  assert.equal(all.digest('hex').slice(0, 16), sum, name);
}

// A part of which there are 0 has no row, and the others end as they did: on the last row, with their bars full.
const rows = own => look({ ground: [30, 30, 46], counts: { ...counts, ...own } })(END, 0).map(stripVTControlCharacters), before = rows({}), now = rows({ commands: 0 });
assert.deepEqual(now.filter(row => /commands|\b0\b/.test(row)), []);
const parts = all => all.flatMap(row => /(status line|[a-z]+)( \d+)? +━{8}/.exec(row)?.[0] ?? []);
assert.deepEqual(parts(now), parts(before).filter(row => !row.startsWith('commands')));
assert.equal(now.findLastIndex(row => row.includes('plugins')), before.findLastIndex(row => row.includes('plugins')));
