// The two languages say the same things: no hole, the same values, one or two forms.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { listed, speak, STAYS, stays, t, TEXT } from './texts.mjs';

const values = text => [...new Set(text.match(/\{\d\}/g))].sort().join();
for (const [key, both] of Object.entries(TEXT)) {
  assert.equal(both.length, 2, key);
  for (const text of both) {
    assert(text?.trim() || text === ': ' || text === ' : ', key);
    assert(text.split('|').length <= 2, key);
    // {0} is the number that chooses the form, so a language can leave it out of one.
    for (const form of text.split('|')) assert(values(both.join()).includes(values(form)) || !values(form), key);
  }
  assert.equal(values(both[0]), values(both[1]), key);
}

// The facts about plannotator, whole in a window of 80 columns.
for (const [key, both] of Object.entries(TEXT)) if (/^(program|notice)\w+Fact$/.test(key)) for (const text of both) assert(text.replace(/\{\d\}/g, ({ programRunsFact: 'v0.29.58', programAddsFact: '~/.bash_profile' })[key] ?? '6').length <= 54, `${text.length}: ${text}`);

speak('en');
assert.deepEqual([0, 1, 2].map(n => t('plugin_', n)), ['0 plugins', '1 plugin', '2 plugins']);
assert.equal(listed(['a', 'b', 'c']), 'a, b and c');
speak('fr');
assert.deepEqual([0, 1, 2].map(n => t('setting_', n)), ['0 réglage', '1 réglage', '2 réglages']);
assert.equal(listed(['a']), 'a');
assert.equal(t('inSettings', 'a : b'), 'dans tes réglages\u00a0: a : b');

// What stays: each line is one that the code prints, and gets its French.
const code = ['install', 'files', 'merge'].map(name => fs.readFileSync(new URL(`${name}.mjs`, import.meta.url), 'utf8')).join('\n');
for (const [english, french] of STAYS) {
  assert.equal(values(english), values(french), english);
  for (const part of english.replace(/^kept: /, '').split(/\{\d\}|, which you changed$|, yours or changed by you$/)) assert(code.includes(part), part);
}
assert.equal(stays('kept: a, b.md, which you changed'), 'gardé\u00a0: a, b.md, que tu as modifié');
assert.equal(stays('kept: b/, which could not be removed (EPERM)'), "gardé\u00a0: b/, qui n'a pas pu être retiré (EPERM)");
assert.equal(stays('kept: something new'), 'kept: something new');
speak('en');
assert.equal(stays('kept: a, which you changed'), 'kept: a, which you changed');
