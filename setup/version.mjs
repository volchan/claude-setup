// The version of this copy, read in CHANGELOG.md: the archive of a release and a clone both have it.
import fs from 'node:fs';

// The newest version that this text names, with "+unreleased" when changes were written after it. "unreleased" when it names none.
export function versionIn(changelog) {
  const [first = '', ...older] = changelog.replace(/\r/g, '').split(/^## \[/m).slice(1), isNext = first.startsWith('Unreleased]');
  const released = /^\d+\.\d+\.\d+(-[\w.-]+)?(?=\])/.exec(isNext ? older[0] : first)?.[0];
  if (!released) return 'unreleased';
  return isNext && first.split('\n').slice(1).join('').trim() ? `${released}+unreleased` : released;
}

let text = '';
try { text = fs.readFileSync(new URL('../CHANGELOG.md', import.meta.url), 'utf8'); } catch {}
export const version = versionIn(text);
