// Self-check for the notification hook, in a scratch Claude dir: node volchan-notify.test.mjs. It looks at the bytes and shows no notification.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'notify hook ')), home = path.join(root, 'home'), dir = path.join(root, 'claude'), project = path.join(root, 'project'), bin = path.join(root, 'bin');
const win = process.platform === 'win32', hook = path.join(dir, 'hooks', 'volchan-notify.mjs');
const put = (file, data) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, typeof data === 'string' ? data : JSON.stringify(data)); };
const PRIVATE = 'secret words';

const run = (env, input) => {
  const r = spawnSync(process.execPath, [hook], { encoding: 'utf8', input: typeof input === 'string' ? input : JSON.stringify(input),
    env: { HOME: home, USERPROFILE: home, SystemRoot: process.env.SystemRoot, PATH: bin, CLAUDE_CONFIG_DIR: dir, CLAUDE_PROJECT_DIR: project, ...env } });
  assert.deepEqual([r.status, r.stderr], [0, ''], 'silent, never an error');
  if (!r.stdout) return '';
  const { terminalSequence, ...rest } = JSON.parse(r.stdout);
  assert.deepEqual(rest, {}); assert.ok(!r.stdout.includes(PRIVATE), 'nothing of the conversation');
  return terminalSequence;
};
const sends = (env, type = 'permission_prompt') => run(env, { hook_event_name: 'Notification', notification_type: type, message: PRIVATE, title: PRIVATE, cwd: project });
const program = (name, body) => { put(path.join(bin, name), `#!/bin/sh\n${body}\n`); fs.chmodSync(path.join(bin, name), 0o755); };
const BELL = '\x07', wezterm = { TERM: 'xterm-256color', TERM_PROGRAM: 'WezTerm' }, toast = text => `\x1b]777;notify;Claude Code;${text}\x07`;

try {
  for (const name of ['notify', 'new-version', 'new-version-notice']) put(path.join(dir, 'hooks', `volchan-${name}.mjs`), fs.readFileSync(fileURLToPath(new URL(`volchan-${name}.mjs`, import.meta.url)), 'utf8'));
  fs.mkdirSync(bin);

  // Claude Code notifies there.
  for (const env of [{ TERM_PROGRAM: 'iTerm.app' }, { TERM_PROGRAM: 'ghostty' }, { TERM: 'xterm-ghostty' }, { TERM: 'xterm-kitty' }, { TERM: 'xterm-kitty', TERM_PROGRAM: 'WezTerm' }]) assert.equal(sends({ TERM: 'xterm-256color', ...env }), '', JSON.stringify(env));

  // A notification where the terminal has one, else the bell.
  assert.equal(sends(wezterm), toast('Claude is waiting for your answer'));
  assert.equal(sends(wezterm, 'elicitation_dialog'), toast('Claude is waiting for your answer'));
  assert.equal(sends(wezterm, 'idle_prompt'), toast('Claude has finished'));
  for (const env of [{ TERM_PROGRAM: 'WarpTerminal' }, { TERM: 'foot' }, { TERM: 'foot-extra' }]) assert.match(sends(env), /^\x1b\]777;/, JSON.stringify(env));
  const code = TERM_PROGRAM_VERSION => sends({ TERM_PROGRAM: 'vscode', TERM_PROGRAM_VERSION }, 'idle_prompt');
  for (const version of ['1.110.0', '1.131.2-insider']) assert.equal(code(version), '\x1b]99;;Claude Code: Claude has finished\x07', version);
  for (const version of ['1.109.5', '3.2.11', '']) assert.equal(code(version), BELL, version);
  for (const env of [{ VTE_VERSION: '8000' }, { KONSOLE_VERSION: '250400' }, { XTERM_VERSION: 'XTerm(390)' }, { WT_SESSION: '1' }, { TERMINAL_EMULATOR: 'JetBrains-JediTerm' }, { TERM: 'alacritty' }, { TERM_PROGRAM: 'mintty' }]) assert.equal(sends(env), BELL, JSON.stringify(env));

  // It could be a terminal where Claude Code notifies.
  assert.equal(sends({ TERM: 'xterm-256color', SSH_CONNECTION: '1 2 3 4' }), '', 'over SSH');
  assert.equal(sends({ TERM: 'xterm-256color' }), win ? BELL : '', 'nothing says which terminal');

  if (!win) {
    // tmux gives the bell on. Around it, Claude Code only reaches its own terminals, and only with passthrough.
    const tmux = answer => { program('tmux', `[ "$1 $2" = 'display-message -p' ] && echo '${answer}'`); return sends({ TMUX: '/tmp/x,1,0', TERM: 'tmux-256color', TERM_PROGRAM: 'tmux' }); };
    for (const answer of ['off xterm-ghostty ghostty 1.3', ' xterm-kitty ', 'on xterm-256color WezTerm 2026', 'all  ']) assert.equal(tmux(answer), BELL, answer);
    for (const answer of ['on xterm-ghostty ', 'all xterm-256color iTerm2 3.6.1', 'on xterm-256color kitty(0.45)']) assert.equal(tmux(answer), '', answer);
    program('tmux', 'exit 1'); assert.equal(sends({ TMUX: 'x' }), '', 'tmux fails');
    fs.rmSync(path.join(bin, 'tmux')); assert.equal(sends({ TMUX: 'x' }), '', 'no tmux');

    // Claude Code rings in a profile without the audible bell.
    const apple = profiles => { program('defaults', `[ "$*" = 'export com.apple.Terminal -' ] && printf '%s' '${profiles}'`); return sends({ TERM_PROGRAM: 'Apple_Terminal' }); };
    assert.equal(apple('<dict>\n\t<key>VisualBell</key>\n\t<false/>\n</dict>'), BELL);
    assert.equal(apple('<dict>\n\t<key>Bell</key>\n\t<true/>\n</dict>'), BELL);
    assert.equal(apple('<dict>\n\t<key>Bell</key>\n\t<true/>\n</dict><dict>\n\t<key>Bell</key>\n\t<false/>\n</dict>'), '');
    fs.rmSync(path.join(bin, 'defaults')); assert.equal(sends({ TERM_PROGRAM: 'Apple_Terminal' }), '', 'not known');
  }

  // The language of the status line.
  put(path.join(dir, 'statusline', 'lang'), 'fr\n');
  assert.equal(sends(wezterm), toast('Claude attend ta réponse')); assert.equal(sends(wezterm, 'idle_prompt'), toast('Claude a terminé'));
  put(path.join(dir, 'statusline', 'lang'), 'xx'); assert.equal(sends(wezterm, 'idle_prompt'), toast('Claude has finished'));

  // The setting of the person: the nearest one counts, and Claude Code follows any value but auto by itself.
  const places = [path.join(dir, '.claude.json'), path.join(dir, 'settings.json'), path.join(project, '.claude', 'settings.json'), path.join(project, '.claude', 'settings.local.json')];
  for (const [i, file] of places.entries()) {
    for (const value of ['notifications_disabled', 'terminal_bell', 'kitty']) { put(file, { preferredNotifChannel: value }); assert.equal(sends(wezterm), '', `${value} in ${places[i]}`); }
    put(file, { preferredNotifChannel: 'auto' }); assert.ok(sends(wezterm), `auto in ${places[i]}`);
  }
  for (const file of places.slice(1)) put(file, { theme: 'auto' });
  put(places[0], { projects: 'x'.repeat(2e6), preferredNotifChannel: 'notifications_disabled' }); assert.equal(sends(wezterm), '', 'a long .claude.json');
  assert.ok(sends({ ...wezterm, CLAUDE_CONFIG_DIR: undefined }), 'that of another account');
  put(path.join(home, '.claude.json'), { preferredNotifChannel: 'notifications_disabled' }); assert.equal(sends({ ...wezterm, CLAUDE_CONFIG_DIR: undefined }), '', 'the one of the default account');
  for (const file of places) put(file, '{'); assert.ok(sends(wezterm), 'damaged files');

  for (const input of ['', '{', 'null', '{}', '[]']) assert.equal(run(wezterm, input), '', input);
  console.log('notification hook ok');
} finally { fs.rmSync(root, { recursive: true, force: true }); }
