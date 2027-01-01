// Self-check for the colours: node palette.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { PALETTES, paletteOf, strip } from './lib.mjs';

const themes = new URL('../themes/', import.meta.url);
const THEMES = Object.fromEntries(fs.readdirSync(themes).map(f => [path.basename(f, '.json'), JSON.parse(fs.readFileSync(new URL(f, themes), 'utf8'))]));
const soon = s => Math.floor(Date.now() / 1000) + s, environment = { ...process.env };
for (const name of ['HC_TERMINAL_ID', 'STATUSLINE_STATE', 'CLAUDE_PROJECT_DIR', 'COLORFGBG']) delete environment[name];

// The palettes: each text reads on the usual backgrounds, also once Claude Code turned it into one of 256 colours.
{
  const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)), linear = v => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  const mix = (rows, c) => rows.map(row => row.reduce((n, k, i) => n + k * c[i], 0));
  const contrast = (a, b) => { const [low, high] = [a, b].map(c => mix([[0.2126, 0.7152, 0.0722]], c.map(linear))[0]).sort((x, y) => x - y); return (high + 0.05) / (low + 0.05); };
  // As Claude Code 2.1.358 does it (seen on 36 colours, also in tmux): not always the nearest one.
  const few = ([r, g, b]) => {
    if (r === g && g === b) return r < 8 ? [0, 0, 0] : r > 248 ? [255, 255, 255] : Array(3).fill(8 + 10 * Math.round((r - 8) / 247 * 24));
    return [r, g, b].map(v => [0, 95, 135, 175, 215, 255][Math.round(v / 255 * 5)]);
  };
  assert.deepEqual(['#fdcb6e', '#444444', '#fafafa'].map(h => few(rgb(h))), [[255, 215, 135], [68, 68, 68], [255, 255, 255]]);
  assert.equal(contrast([0, 0, 0], [255, 255, 255]).toFixed(2), '21.00');
  const own = Object.fromEntries(Object.entries(THEMES).map(([name, theme]) => [name, { ...theme, palette: paletteOf(theme) }]));
  // White, One Light, Solarized, Gruvbox, Rosé Pine Dawn, Catppuccin Latte, Tokyo Night Day. Black, GitHub, VS Code, Catppuccin Mocha.
  // A theme of ours also on its own background, and on Gruvbox, Dracula and a dark blue: the frozen dark palette is a little under 4.5 there.
  const grounds = { light: ['#ffffff', '#fafafa', '#fdf6e3', '#fbf1c7', '#faf4ed', '#eff1f5', '#e1e2e7'], dark: ['#000000', '#0d1117', '#1e1e1e', '#1e1e2e'] };
  const groundsOf = { light: grounds.light, dark: [...grounds.dark, '#161b29', '#282828', '#282a36'] };
  const forms = hex => [rgb(hex), few(rgb(hex))], reads = (what, hex, all, least) => {
    for (const ground of all) for (const [i, c] of forms(hex).entries()) {
      const got = contrast(c, rgb(ground));
      assert.ok(got >= least, `${what} ${hex}${i ? ' in 256 colours' : ''} on ${ground} has a contrast of ${got.toFixed(2)}, ${least} at least`);
    }
  };
  // Every token is in https://code.claude.com/docs/en/terminal-config#create-a-custom-theme.
  const paired = ['claude', 'warning', 'permission', 'promptBorder', 'inactive', 'fastMode'], hues = ['red', 'orange', 'yellow', 'green', 'blue', 'indigo', 'violet'];
  const backgrounds = ['diffAdded', 'diffRemoved', 'diffAddedDimmed', 'diffRemovedDimmed', 'diffAddedWord', 'diffRemovedWord', 'userMessageBackground', 'userMessageBackgroundHover',
    'bashMessageBackgroundColor', 'memoryBackgroundColor', 'selectionBg', 'composerSidebarBackground'], lines = ['subtle', 'promptBorder', 'promptBorderShimmer', 'rate_limit_fill'];
  const documented = new Set([...backgrounds, ...lines, ...paired, ...paired.map(t => `${t}Shimmer`), 'text', 'inverseText', 'suggestion', 'remember', 'success', 'error', 'merged', 'planMode', 'autoAccept', 'bashBorder', 'ide', 'effortUltra',
    'rate_limit_empty', 'briefLabelYou', 'briefLabelClaude', ...['red', 'blue', 'green', 'yellow', 'purple', 'orange', 'pink', 'cyan'].map(c => `${c}_FOR_SUBAGENTS_ONLY`), ...hues.flatMap(c => [`rainbow_${c}`, `rainbow_${c}_shimmer`])]);
  assert.deepEqual(Object.values(THEMES).map(t => t.name).sort(), ['Atom Dark', 'Catppuccin Latte', 'Catppuccin Mocha', 'Dracula', 'Gruvbox', 'Ink', 'Nord', 'One Dark', 'One Light', 'Solarized Dark', 'Solarized Light',
    'Synthwave', 'Synthwave Light', 'Tokyo Night']);
  for (const [name, { base, overrides, palette, ...more }] of Object.entries(own)) {
    // Apache-2.0 wants a changed file to say so, and JSON has no comment. Claude Code 2.1.358 ignores this key.
    const keys = name === 'volchan-tokyo-night' ? ['name', 'notice'] : ['name'];
    assert.deepEqual([Object.keys(more), ['dark', 'light'].includes(base), !!palette], [keys, true, true], name);
    assert.deepEqual(['ok', 'warn', 'alert'].map(level => palette[level]), ['success', 'warning', 'error'].map(token => overrides[token]), name);
    // The colour of its background is that of what is written on a coloured one.
    const all = [overrides.inverseText, ...groundsOf[base]];
    for (const [token, hex] of Object.entries(overrides)) {
      assert.ok(documented.has(token), `${name}: Claude Code has no ${token}`);
      assert.match(hex, /^#[0-9a-f]{6}$/, `${name}: ${token}`);
      if (backgrounds.includes(token)) forms(hex).forEach((c, i) => {
        const got = contrast(forms(overrides.text)[i], c);
        assert.ok(got >= 4.5, `${name}: the text on ${token}${i ? ' in 256 colours' : ''} has a contrast of ${got.toFixed(2)}`);
      });
      else if (lines.includes(token)) reads(`${name}: ${token}`, hex, all, 3);
      // Those of the bars are below.
      else if (!['inverseText', 'rate_limit_empty'].includes(token) && !token.startsWith('rainbow_')) reads(`${name}: ${token}`, hex, all, 4.5);
    }
    for (const role of ['okBar', 'warnBar', 'highBar', 'alertBar'].filter(role => palette[role])) {
      // Accepted, as in the light palette: this gold gets paler in 256 colours.
      const isGold = palette[role] === PALETTES.light.warnBar;
      if (isGold) for (const ground of all) assert.ok(contrast(rgb(palette[role]), rgb(ground)) >= 3, `${name}: ${role} on ${ground}`);
      reads(`${name}: ${role}`, palette[role], all, isGold ? 2.5 : 3);
    }
    const cells = ['ok', 'warn', 'high', 'alert'].map(level => few(rgb(palette[`${level}Bar`] ?? palette[level])).join());
    assert.equal(new Set(cells).size, 4, `${name}: two levels are the same in 256 colours`);
  }
  // Only #rrggbb goes to the terminal, and every text needs its colour.
  const nord = THEMES['volchan-nord'], edited = more => paletteOf({ ...nord, overrides: { ...nord.overrides, ...more } });
  assert.equal(edited({ claude: '#FFFFFF' }).accent, '#FFFFFF');
  assert.equal(edited({ rainbow_red: '#112233' }).alertBar, '#112233');
  for (const bad of ['\x1b[31m', '#fff', '#ffffff;1', '#ffffff\n', 'red', 'rgb(1,2,3)', '', 3, {}, ['#ffffff'], true]) assert.deepEqual([edited({ claude: bad }), edited({ rainbow_red: bad })], [undefined, undefined], JSON.stringify(bad));
  for (const none of [undefined, null]) assert.equal(edited({ claude: none }), undefined);
  for (const bad of [null, undefined, 3, [], {}, { overrides: 'x' }, { overrides: null }]) assert.equal(paletteOf(bad), undefined);
  for (const [name, palette] of Object.entries(PALETTES)) {
    assert.deepEqual(Object.keys(palette).filter(role => !role.endsWith('Bar')), Object.keys(PALETTES.dark), name);
    if (name.startsWith('light')) assert.deepEqual(Object.keys(palette).slice(12), ['okBar', 'warnBar', 'highBar', 'alertBar'], name);
    for (const [role, hex] of Object.entries(palette)) for (const ground of grounds[name.split('-')[0]]) for (const c of [rgb(hex), few(rgb(hex))]) {
      const got = contrast(c, rgb(ground)), isExact = c.join() === rgb(hex).join();
      let least = 4.5;
      if (role.endsWith('Bar')) least = 3;
      if (role === 'frame') least = name.startsWith('light') ? 3 : 1.4;
      // Accepted: the gold of the light bars gets paler in 256 colours, 2.58 on the darkest of these backgrounds. The number says the level too.
      if (name === 'light' && role === 'warnBar' && !isExact) least = 2.5;
      assert.ok(got >= least, `${name}: ${role} ${hex}${isExact ? '' : ' in 256 colours'} on ${ground} has a contrast of ${got.toFixed(2)}, ${least} at least`);
    }
  }
  // Without red cones, then without green ones (Viénot 1999, on linear light). The distance is that of OKLab: 0.02 is just seen side by side.
  const blind = { protan: [[0.11238, 0.88762, 0], [0.11238, 0.88762, 0], [0.00401, -0.00401, 1]], deutan: [[0.29275, 0.70725, 0], [0.29275, 0.70725, 0], [-0.02234, 0.02234, 1]] };
  const oklab = c => mix([[0.2104542553, 0.793617785, -0.0040720468], [1.9779984951, -2.428592205, 0.4505937099], [0.0259040371, 0.7827717662, -0.808675766]],
    mix([[0.4122214708, 0.5363325363, 0.0514459929], [0.2119034982, 0.6806995451, 0.1073969566], [0.0883024619, 0.2817188376, 0.6299787005]], c).map(Math.cbrt));
  for (const name of ['dark-daltonized', 'light-daltonized']) for (const [eye, rows] of Object.entries(blind)) for (const as of [c => c, few]) for (const end of ['', 'Bar']) {
    const seen = ['ok', 'warn', 'high', 'alert'].map(role => [role + end, oklab(mix(rows, as(rgb(PALETTES[name][role + end] ?? PALETTES[name][role])).map(linear)))]);
    seen.forEach(([a, x], i) => seen.slice(i + 1).forEach(([b, y]) => {
      const apart = Math.hypot(...x.map((v, k) => v - y[k]));
      assert.ok(apart >= 0.06, `${name}, ${eye}${as === few ? ', 256 colours' : ''}: ${a} and ${b} look the same (${apart.toFixed(3)})`);
    }));
  }
}

// The palette follows the theme of Claude Code.
const themed = fs.mkdtempSync(path.join(os.tmpdir(), 'statusline-'));
try {
  const cfg = path.join(themed, '.claude'), project = path.join(themed, 'project');
  const put = (f, data) => { fs.mkdirSync(path.dirname(path.join(themed, f)), { recursive: true }); fs.writeFileSync(path.join(themed, f), typeof data === 'string' ? data : JSON.stringify(data)); };
  const env = { ...environment, HOME: themed, USERPROFILE: themed, COLUMNS: '104', STATUSLINE_REFRESH: '1' };
  delete env.CLAUDE_CONFIG_DIR;
  const all = { __proto__: null, ...PALETTES, ...Object.fromEntries(Object.entries(THEMES).map(([slug, theme]) => [slug, paletteOf(theme)])) };
  // Every role but the default account, which has its own test: the badges and the levels too.
  put('.claude/.caveman-active', 'full'); fs.mkdirSync(project);
  const input = { model: { display_name: 'Opus' }, cwd: project, workspace: { current_dir: project, project_dir: project, added_dirs: ['/a'] }, effort: { level: 'high' }, thinking: { enabled: true },
    output_style: { name: 'Learning' }, permission_mode: 'bypassPermissions', context_window: { used_percentage: 60, current_usage: { input_tokens: 9 } },
    rate_limits: { five_hour: { used_percentage: 20, resets_at: soon(3600) }, seven_day: { used_percentage: 75, resets_at: soon(86400) } } };
  const draw = (extra = {}) => {
    const r = spawnSync(process.execPath, [fileURLToPath(new URL('./e-cadre.mjs', import.meta.url))], { encoding: 'utf8', timeout: 10000, input: JSON.stringify(input), env: { ...env, ...extra } });
    assert.equal(r.stderr, '');
    assert.ok(r.stdout, 'something is drawn');
    const used = new Set(Array.from(r.stdout.matchAll(/\x1b\[38;2;(\d+);(\d+);(\d+)m/g), ([, ...c]) => `#${c.map(v => Number(v).toString(16).padStart(2, '0')).join('')}`));
    const names = Object.keys(all).filter(name => [...used].every(c => Object.values(all[name]).includes(c)));
    return { name: names[0] ?? `none: ${[...used]}`, layout: strip(r.stdout), out: r.stdout };
  };
  const follows = (expected, when, extra) => assert.equal(draw(extra).name, expected, when);
  follows('dark', 'no settings');
  put('.claude.json', { theme: 'light' }); follows('light', 'the theme of an older version');
  const { layout } = draw();
  for (const [theme, expected] of [['dark', 'dark'], ['light', 'light'], ['dark-daltonized', 'dark-daltonized'], ['light-daltonized', 'light-daltonized'], ['dark-ansi', 'dark'], ['light-ansi', 'light'],
    ['auto', 'dark'], ['new-theme', 'dark'], ['__proto__', 'dark'], ['', 'dark'], ['custom:gone', 'dark'], ['custom:../settings', 'dark'], ['custom:plugin:light', 'dark']]) {
    put('.claude/settings.json', { theme }); follows(expected, theme);
    assert.equal(draw().layout, layout, `${theme}: only the colours change`);
  }
  // The dots of a gauge and its number, at 20, 60, 75 and 90%.
  const code = hex => `\x1b[38;2;${[1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)).join(';')}m`;
  for (const [name, palette] of Object.entries(all)) for (const [p, level] of [[20, 'ok'], [60, 'warn'], [75, 'high'], [90, 'alert']]) {
    if (THEMES[name]) put(`.claude/themes/${name}.json`, THEMES[name]);
    put('.claude/settings.json', { theme: THEMES[name] ? `custom:${name}` : name }); input.context_window.used_percentage = p;
    const row = draw().out.split('\n')[1];
    assert.ok(row.includes(`${code(palette[`${level}Bar`] ?? palette[level])}●`), `${name}, ${p}%: the dots`);
    assert.ok(row.includes(`${code(palette[level])}${p}%`), `${name}, ${p}%: the number`);
  }
  for (const [theme, expected] of [[{ base: 'light' }, 'light'], [{ base: 'light-daltonized', overrides: { text: '#000000' } }, 'light-daltonized'], [{ name: 'x' }, 'dark'], [{ base: 'x' }, 'dark'], [{ base: { toString: 1 } }, 'dark'], ['{', 'dark'], ['null', 'dark']]) {
    put('.claude/settings.json', { theme: 'custom:mine' }); put('.claude/themes/mine.json', theme); follows(expected, `custom: ${JSON.stringify(theme)}`);
  }
  if (process.platform !== 'win32') {
    assert.equal(spawnSync('mkfifo', [path.join(cfg, 'themes', 'pipe.json')]).status, 0);
    put('.claude/settings.json', { theme: 'custom:pipe' }); follows('dark', 'a file that never ends does not block the render');
  }
  put('work/settings.json', { theme: 'custom:mine' }); put('work/themes/mine.json', { base: 'light' }); follows('light', 'the theme of another account', { CLAUDE_CONFIG_DIR: path.join(themed, 'work') });
  // Our themes give their colours, from their file. Another one with the same tokens does not, nor does one of ours that is broken.
  fs.rmSync(path.join(cfg, 'themes'), { recursive: true }); input.context_window.used_percentage = 60;
  for (const [slug, theme] of Object.entries(THEMES)) {
    put('.claude/settings.json', { theme: `custom:${slug}` }); follows('dark', `${slug}: no file`);
    put(`.claude/themes/${slug}.json`, theme); follows(slug, slug);
    assert.equal(draw().layout, layout, `${slug}: only the colours change`);
    put(`.claude/themes/${slug}.json`, { ...theme, overrides: { ...theme.overrides, claude: '\x1b]0;x\x07' } }); follows(theme.base, `${slug}: a colour that is none`);
    put('.claude/themes/other.json', theme); put('.claude/settings.json', { theme: 'custom:other' }); follows(theme.base, `the colours of ${slug} in a theme that is not ours`);
  }
  // Only COLORFGBG tells the background to `auto`, and `auto` alone reads it.
  put('.claude/settings.json', { theme: 'auto' });
  for (const [COLORFGBG, expected] of [['0;15', 'light'], ['0;default;15', 'light'], ['0;7', 'light'], ['15;0', 'dark'], ['7;8', 'dark'], ['12;8', 'dark'], ['0;default', 'dark'], ['15', 'dark'], ['x', 'dark'], ['', 'dark']]) follows(expected, `auto, ${COLORFGBG}`, { COLORFGBG });
  put('.claude/settings.json', { theme: 'dark' }); follows('dark', 'dark is chosen', { COLORFGBG: '0;15' });
  put('project/.claude/settings.json', { theme: 'light' }); follows('light', 'the project wins');
  put('project/.claude/settings.local.json', { theme: 'dark-daltonized' }); follows('dark-daltonized', 'then its local settings');
  put('project/.claude/settings.local.json', { theme: 3 }); follows('light', 'a value that is no text does not count');
} finally { fs.rmSync(themed, { recursive: true, force: true }); }
console.log('ok');
