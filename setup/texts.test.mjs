// The two languages say the same things: no hole, the same values, one or two forms.
import assert from 'node:assert/strict';
import { listed, speak, t, TEXT } from './texts.mjs';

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

speak('en');
assert.deepEqual([0, 1, 2].map(n => t('plugin_', n)), ['0 plugins', '1 plugin', '2 plugins']);
assert.equal(listed(['a', 'b', 'c']), 'a, b and c');
speak('fr');
assert.deepEqual([0, 1, 2].map(n => t('setting_', n)), ['0 réglage', '1 réglage', '2 réglages']);
assert.equal(listed(['a']), 'a');
assert.equal(t('inSettings', 'a : b'), 'dans tes réglages\u00a0: a : b');
