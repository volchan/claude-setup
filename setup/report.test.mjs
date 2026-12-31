// The panel of an install, image by image: a bar shows the number next to it, it never goes back, and the frame is whole in any window.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { stripVTControlCharacters } from 'node:util';
import { liveLog } from './live.mjs';
import { reading, table } from './menu.mjs';
import { follow, previewed } from './report.mjs';
import { closeStage, openStage, useTerminal, wide, wrap } from './stage.mjs';
import { speak, stays } from './texts.mjs';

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

// The notes of a last screen keep to the column of its summary, wrapped between words. A command stays whole, a line of code too.
const run = command => `CLAUDE_CONFIG_DIR='/a b' ${command}`.replaceAll(' ', '\u00a0');
const code = `  export PATH="$HOME/.local/bin:$PATH" ${'# '.repeat(60)}end`;
const commands = [`${run('claude plugin uninstall')} <name>`, `${run('./install.sh')} --account work --uninstall`].map(one => one.replaceAll('\u00a0', ' '));
const notes = [`note: this setup no longer brings these plugins, and leaves those you have: ${plugins.slice(0, 4).join(', ')}. To remove one, run ${commands[0]}`,
  `note: its plugins and marketplaces are still there: ${plugins.slice(0, 2).join(', ')}. Run ${commands[1]} without --skip-plugins to remove them`];
// A window, and where its summary ends.
for (const lang of ['en', 'fr']) for (const [size, edge] of [[190, 104], [100, 98], [80, 78], [60, 58]]) {
  speak(lang); columns(size);
  let text = '';
  process.stdout.write = more => { text += stripVTControlCharacters(more); };
  try { previewed({ facts: [['Undo', 'word '.repeat(80).trim()]], notes: [...notes.map(stays), `${stays(notes[0])}\n${code}`], run, command: './install.sh' }); } finally { process.stdout.write = write; }
  const [summary, ...blocks] = text.replace(/\n\n+/g, '\n').split(/\n(?=  (?:note|✓))/), rows = blocks.slice(0, -1);
  assert.equal(rows.length, 3, text);
  const end = Math.max(...summary.split('\n').map(wide));
  assert(end <= edge && end > edge - 5, `${size}: the summary ends at ${end}`);
  for (const [i, block] of rows.entries()) {
    const lines = block.split('\n').filter(Boolean), label = /^  note ?: /.exec(lines[0])[0], last = i === 2 ? lines.pop() : '';
    assert.equal(last, i === 2 ? `  ${code}` : '', text);
    for (const [n, line] of lines.entries()) {
      // A command longer than the column has its own line.
      assert(wide(line) <= edge || commands.includes(line.trim()), `${size}, ${edge}: ${line}`);
      if (n) assert.equal(/^ */.exec(line)[0].length, wide(label), line);
    }
    assert.equal(lines.map((line, n) => line.slice(n ? wide(label) : 2)).join(' '), stays(notes[i % 2]).replaceAll('\u00a0', ' '));
    assert(block.includes(commands[i % 2]), `${size}: ${block}`);
  }
}
// Nor is a command or a path cut that only some notes have. The run is `run` above, for another account.
const folder = 'C:\\Program Files\\nodejs', added = `${run('claude plugin marketplace add')} a/b#1,`.replaceAll('\u00a0', ' ');
for (const lang of ['en', 'fr']) for (let size = 40; size < 100; size++) {
  speak(lang); columns(size);
  let text = '';
  process.stdout.write = more => { text += more; };
  try {
    previewed({ facts: [], run, command: './install.sh', notes: [`note: not installed again, since you uninstalled them: a@b. To get one back, run ${added} then ${commands[0].replace('un', '')}`,
      `note: node is not on your PATH, so the status line and the hooks do not run. Add this folder to it, then restart Claude Code: ${folder}`].map(stays) });
  } finally { process.stdout.write = write; }
  for (const one of [added, commands[0].replace('un', ''), folder]) assert(text.includes(one), `${size}: ${text}`);
}
// In the window, which clips, the details of a run lose no character of a long command.
for (const name of ['setRawMode', 'setEncoding', 'resume', 'pause', 'on', 'off']) process.stdin[name] = () => process.stdin;
const long = 'note: skills/create-orchestrator/ is now skills/create-team/, which is not installed: what you have, changed or deleted under either name stays. To take it, with yours saved first: curl -fsSL https://raw.githubusercontent.com/volchan/volchan-code/main/get.sh | sh -s -- --take skills/create-team';
for (const lang of ['en', 'fr']) for (const size of [80, 81, 100, 130]) {
  speak(lang); columns(size);
  const note = stays(long);
  assert(lang === 'en' || note !== long);
  let text = '';
  process.stdout.write = more => { text += more; };
  try { await openStage({}, { still: true }); text = ''; reading('Details', table([['Notes', note]])); closeStage(); } finally { process.stdout.write = write; }
  // One row of the frame after each move of the cursor.
  const shown = text.split('\x1b[?2026l')[0].split(/\x1b\[\d+;1H/).map(row => /│ +(?:Notes)?(.*?) *│/.exec(stripVTControlCharacters(row))?.[1] ?? '').join('');
  assert.equal(shown.replace(/\s/g, ''), note.replace(/\s/g, ''), `${lang}, ${size}`);
}
