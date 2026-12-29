// The version of this copy, read in CHANGELOG.md: the archive of a release and a clone both have it.
import fs from 'node:fs';

// The newest version that this text names, with "+unreleased" when changes were written after it. "unreleased" when it names none.
export function versionIn(changelog) {
  const [first = '', ...older] = changelog.replace(/\r/g, '').split(/^## \[/m).slice(1), isNext = first.startsWith('Unreleased]');
  const released = /^\d+\.\d+\.\d+(-[\w.-]+)?(?=\])/.exec(isNext ? older[0] : first)?.[0];
  if (!released) return 'unreleased';
  return isNext && first.split('\n').slice(1).join('').trim() ? `${released}+unreleased` : released;
}

// Whether version a comes before version b. With "+unreleased", a version is newer than without. Two test versions of the same one: no.
export function isOlder(a, b) {
  const [x, y] = [a, b].map(v => /^(\d+)\.(\d+)\.(\d+)(-[\w.-]+)?(\+)?/.exec(v ?? ''));
  if (!x || !y) return false;
  for (const i of [1, 2, 3]) if (x[i] !== y[i]) return Number(x[i]) < Number(y[i]);
  return !x[4] !== !y[4] ? !!x[4] : !x[5] && !!y[5];
}

let text = '';
try { text = fs.readFileSync(new URL('../CHANGELOG.md', import.meta.url), 'utf8'); } catch {}
export const version = versionIn(text);
