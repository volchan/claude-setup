// The panel of an install, image by image: a bar shows the number next to it, it never goes back, and the frame is whole in any window.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { stripVTControlCharacters } from 'node:util';
import { liveLog } from './live.mjs';
import { follow } from './report.mjs';
import { useTerminal, wide, wrap } from './stage.mjs';
import { speak } from './texts.mjs';

// A command stays whole, as install.mjs gives it: one of its lines alone could be about another account.
for (const command of ["CLAUDE_CONFIG_DIR='/a b' ./install.sh --uninstall", "\x1b[36m$env:CLAUDE_CONFIG_DIR='C:/a b'; .\\install.ps1 --undo\x1b[39m", "curl -fsSL https://x | CLAUDE_CONFIG_DIR='/a b' sh -s -- --undo"].map(all => all.replaceAll(' ', '\u00a0'))) {
  assert.deepEqual(wrap(`all of it: ${command}`, 16), ['all of it:', command]);
}

// Those of this setup, whatever this machine adds.
const { marketplaces: sources, plugins } = JSON.parse(fs.readFileSync(new URL('settings.json', import.meta.url)));
for (const k of ['CI', 'NO_COLOR', 'TERM']) delete process.env[k];
Object.assign(process.stdin, { isTTY: true });
let image = '', tick;
const { write } = process.stdout, columns = to => Object.assign(process.stdout, { columns: to });
Object.assign(process.stdout, { isTTY: true, columns: 130, rows: 40, getColorDepth: () => 1 });
useTerminal({ both: true });
globalThis.setInterval = put => { tick = put; };
const drawn = make => { process.stdout.write = text => { image = stripVTControlCharacters(text); }; try { make(); tick(); } finally { process.stdout.write = write; } };

// steps: [what, name]: begin, again, end or fail. Gives the images.
function play(wanted, steps, removes) {
  const live = liveLog(), images = [], done = {};
  let run;
  const look = make => {
    drawn(make);
    const rows = image.replace(/\r/g, '').split('\n').filter(Boolean).map(row => row.slice(2)), size = process.stdout.columns - 4;
    for (const row of rows) assert(wide(row) === size && /[╮│┤╯]$/.test(row), `${size}: ${row}`);
    for (const [i, row] of rows.entries()) for (const [bar] of row.matchAll(/[█▄▁×]{12,}/g)) {
      const [, n, all] = /(\d+) \/ (\d+)/.exec(row) ?? /(\d+) \/ (\d+)/.exec(rows[i - 1]), full = [...bar].filter(c => c === '█').length;
      assert(Math.abs(full / bar.length - n / all) < 2 / bar.length, `${n} / ${all}: ${bar}`);
      assert(Number(n) >= (done[all] ?? 0), `${done[all]}, then ${n} / ${all}`);
      done[all] = Number(n);
    }
    images.push(rows.join('\n'));
  };
  look(() => { run = follow(wanted, false, live, removes); });
  for (const [what, name] of steps) look(() => {
    if (what === 'begin' || what === 'again') { live.begin(`claude plugin install ${name}`); run.begin(name, what === 'again'); } else { live.end(what === 'fail'); run[what](name); }
  });
  drawn(() => run.close());
  return images;
}
const says = (text, ...all) => all.forEach(one => assert(one instanceof RegExp ? one.test(text) : text.includes(one), `no ${one}\n${text}`));
const both = name => [['begin', name], ['end', name]];
const count = Object.keys(sources).length, allSources = `${count} / ${count}`;
const lost = 'claude-code-workflows', isLost = name => name.endsWith(`@${lost}`), few = 'error-debugging@claude-code-workflows';

for (const [lang, size, words] of [['en', 130, ['Sources downloaded', 'Plugins installed', 'Trying again']], ['fr', 80, ['sources téléchargées', 'plugins installés', 'Nouvel essai']]]) {
  speak(lang); columns(size);
  // All goes well. Before the first command, the files are what is done.
  const all = play({ sources, todo: plugins, updates: [] }, [...Object.keys(sources), ...plugins].flatMap(both));
  says(all[0], ...words.slice(0, 2)); says(all.at(-1), allSources, `${plugins.length} / ${plugins.length}`);
  // A source that fails takes its plugins with it, at once, until it is tried again. One of them fails twice.
  const names = Object.keys(sources).flatMap(name => (name === lost ? [['begin', name], ['fail', name]] : both(name)));
  const failed = play({ sources, todo: plugins, updates: [] }, [...names, ...plugins.filter(name => !isLost(name)).flatMap(both), ['again', lost], ['end', lost], ...plugins.filter(isLost).flatMap(name => (name === few ? [['again', name], ['fail', name]] : [['again', name], ['end', name]]))]);
  const without = plugins.filter(isLost).length, at = Object.keys(sources).indexOf(lost) * 2 + 2;
  says(failed[at], new RegExp(`× ${without} (plugins (missing|manquants) )?`), '×'.repeat(12)); says(failed.at(-1), allSources, `${plugins.length - 1} / ${plugins.length}`); says(failed[names.length + plugins.length * 2 - without * 2 + 1], words[2]);
  // An update without a new source has no bar for them.
  const update = play({ sources: {}, todo: [], updates: [few] }, [['begin', few]])[1];
  says(update, '0 / 1'); assert(!update.includes(words[0]));
}
// In a wide window the table names the sources, and an uninstall has the same panel.
speak('en'); columns(130);
const [, first] = play({ sources, todo: plugins, updates: [] }, [['begin', 'caveman']]);
says(first, /[●•] caveman +downloading/, /· ponytail +to come/, 'plugins come after');
says(play({ sources: {}, todo: plugins, updates: [] }, both(few), true)[2], 'Plugins removed', `1 / ${plugins.length}`, /claude-code-workflows +1 \/ \d+/);
