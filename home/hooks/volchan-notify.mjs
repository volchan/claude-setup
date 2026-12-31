// Tells the person that Claude waits for them or has finished, in the terminals where Claude Code itself does not (Notification, with the
// types that merge.mjs gives). A hook has no terminal: Claude Code writes the sequence for it. Silent otherwise, and on any failure.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { readJson } from './volchan-new-version.mjs';
import { textFor } from './volchan-new-version-notice.mjs';

const TEXTS = {
  en: { waits: 'Claude is waiting for your answer', finished: 'Claude has finished' },
  fr: { waits: 'Claude attend ta réponse', finished: 'Claude a terminé' },
};
const BELL = '\x07';
// Claude Code notifies in these: https://code.claude.com/docs/en/terminal-config#get-a-terminal-bell-or-notification
const NATIVE = /iterm|ghostty|kitty/i;
const output = (program, ...args) => spawnSync(program, args, { encoding: 'utf8', timeout: 1000, stdio: ['ignore', 'pipe', 'ignore'] }).stdout ?? '';

// Any other value than "auto" is a choice that Claude Code follows by itself in every terminal.
// shortcut: the managed settings and --settings are not read. Read them here if someone sets the channel there.
function channel(dir, project) {
  const files = [...(project ? ['settings.local.json', 'settings.json'].map(name => path.join(project, '.claude', name)) : []), path.join(dir, 'settings.json')];
  // Older versions of Claude Code saved it in .claude.json, which grows with the projects.
  const saved = path.join(process.env.CLAUDE_CONFIG_DIR ? dir : os.homedir(), '.claude.json');
  return [...files.map(file => readJson(file)), readJson(saved, 1e8)].map(settings => settings?.preferredNotifChannel).find(value => value != null) ?? 'auto';
}

// What this terminal shows or rings, or nothing: where Claude Code notifies, and where the terminal cannot be told, such as over SSH.
function sequence(text) {
  const { TMUX, TERM = '', TERM_PROGRAM = '', TERM_PROGRAM_VERSION = '', VTE_VERSION, KONSOLE_VERSION, XTERM_VERSION, WT_SESSION, TERMINAL_EMULATOR, SSH_CONNECTION } = process.env;
  if (TMUX) {
    // With passthrough, Claude Code reaches the terminal around tmux. The bell needs none.
    const [, passes, outer] = /^(\S*) (.*)/.exec(output('tmux', 'display-message', '-p', '#{allow-passthrough} #{client_termname} #{client_termtype}')) ?? [];
    return outer === undefined || (/^(on|all)$/.test(passes) && NATIVE.test(outer)) ? '' : BELL;
  }
  if (NATIVE.test(TERM) || NATIVE.test(TERM_PROGRAM)) return '';
  if (TERM_PROGRAM === 'Apple_Terminal') {
    // Claude Code rings when the profile in use has no audible bell. Which one that is cannot be told: one without is enough to stay silent.
    const profiles = output('defaults', 'export', 'com.apple.Terminal', '-');
    return !profiles || /<key>Bell<\/key>\s*<false\/>/.test(profiles) ? '' : BELL;
  }
  if (/^(WezTerm|WarpTerminal)$/.test(TERM_PROGRAM) || /^foot/.test(TERM)) return `\x1b]777;notify;Claude Code;${text}\x07`;
  // Since VS Code 1.110. The editors made from it have version numbers of their own.
  if (TERM_PROGRAM === 'vscode' && /^1\.(\d+)/.exec(TERM_PROGRAM_VERSION)?.[1] >= 110) return `\x1b]99;;Claude Code: ${text}\x07`;
  const isKnown = TERM_PROGRAM || VTE_VERSION || KONSOLE_VERSION || XTERM_VERSION || WT_SESSION || TERMINAL_EMULATOR || /^alacritty/.test(TERM) || (process.platform === 'win32' && !SSH_CONNECTION);
  return isKnown ? BELL : '';
}

try {
  const { notification_type: type, cwd } = JSON.parse(fs.readFileSync(0, 'utf8'));
  // By the path of the command: it tells the account, also when hooks/ is a link.
  const dir = path.dirname(path.dirname(process.argv[1]));
  if (type && channel(dir, process.env.CLAUDE_PROJECT_DIR ?? cwd) === 'auto') {
    const terminalSequence = sequence(textFor(dir, TEXTS)[type === 'idle_prompt' ? 'finished' : 'waits']);
    if (terminalSequence) process.stdout.write(JSON.stringify({ terminalSequence }));
  }
} catch {}
