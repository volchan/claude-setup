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
// Started in node's folder: a project could hold a program of that name. Cut short, an answer is none.
const output = (program, ...args) => {
  const r = spawnSync(program, args, { cwd: path.dirname(process.execPath), encoding: 'utf8', timeout: 1000, stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true });
  return r.status === 0 ? r.stdout : '';
};
const MANAGED = { darwin: '/Library/Application Support/ClaudeCode', win32: 'C:\\Program Files\\ClaudeCode' }[process.platform] ?? '/etc/claude-code';

// Where Claude Code keeps settings.local.json: the root of the repository, that of the main checkout for a worktree. The project itself on
// Windows, and when that root is the home: https://code.claude.com/docs/en/settings#where-claude-code-keeps-the-local-file-in-a-git-repository
function repository(project) {
  if (process.platform === 'win32') return project;
  let root = project;
  while (!fs.existsSync(path.join(root, '.git'))) {
    if (path.dirname(root) === root) return project;
    root = path.dirname(root);
  }
  const git = path.join(root, '.git');
  const main = fs.statSync(git).isFile() && /^gitdir: (.+)\/\.git\/worktrees\//.exec(fs.readFileSync(git, 'utf8'))?.[1];
  if (main) root = path.resolve(root, main);
  return path.relative(os.homedir(), root) ? root : project;
}

// Any other value than "auto" is a choice that Claude Code follows by itself in every terminal.
// shortcut: --settings and the other managed sources (server, MDM, managed-settings.d) are not read, nor the project of a later /cd. Read them here if someone sets the channel there.
function channel(dir, project) {
  const local = 'settings.local.json', ofProject = project ? [path.join(repository(project), '.claude', local), ...[local, 'settings.json'].map(name => path.join(project, '.claude', name))] : [];
  const files = [path.join(MANAGED, 'managed-settings.json'), ...ofProject, path.join(dir, 'settings.json')];
  // Older versions of Claude Code saved it in .claude.json, which grows with the projects.
  const saved = path.join(process.env.CLAUDE_CONFIG_DIR ? dir : os.homedir(), '.claude.json');
  return [...files.map(file => readJson(file)), readJson(saved, 1e8)].map(settings => settings?.preferredNotifChannel).find(value => value != null) ?? 'auto';
}

// What this terminal shows or rings, or nothing: where Claude Code notifies, and where the terminal cannot be told, such as over SSH.
function sequence(text) {
  const { TMUX, TERM = '', TERM_PROGRAM = '', TERM_PROGRAM_VERSION = '', VTE_VERSION, KONSOLE_VERSION, XTERM_VERSION, WT_SESSION, TERMINAL_EMULATOR, SSH_CONNECTION } = process.env;
  // These two are sure, also with the TERM_PROGRAM or TMUX of a terminal that opened them.
  if ((TERMINAL_EMULATOR && !/^(tmux|screen)/.test(TERM)) || /^alacritty/.test(TERM)) return BELL;
  // Also in tmux before 3.2, which keeps this name and lets everything pass.
  if (NATIVE.test(TERM_PROGRAM)) return '';
  if (TMUX) {
    // An older tmux, or an editor opened from tmux: Claude Code still wraps for tmux all but the bell.
    if (TERM_PROGRAM && TERM_PROGRAM !== 'tmux') return BELL;
    // With passthrough, Claude Code reaches the terminal around tmux, from any window with "all" and from the one in view with "on", which tmux 3.3
    // calls 1. The bell needs none. -t: the window of Claude, not the one in view.
    const [, passes, outer] = /^(\S* \S*) (.*)/.exec(output('tmux', 'display-message', '-p', '-t', process.env.TMUX_PANE ?? '', '#{allow-passthrough} #{window_active} #{client_termname} #{client_termtype}')) ?? [];
    return outer === undefined || (/^((on|1) 1|all .)$/.test(passes) && NATIVE.test(outer)) ? '' : BELL;
  }
  if (NATIVE.test(TERM)) return '';
  if (TERM_PROGRAM === 'Apple_Terminal') {
    // Claude Code rings when the profile in use has no audible bell. Which one that is cannot be told: one without is enough to stay silent.
    const profiles = output('defaults', 'export', 'com.apple.Terminal', '-');
    return !profiles || /<key>Bell<\/key>\s*<false\/>/.test(profiles) ? '' : BELL;
  }
  if (/^(WezTerm|WarpTerminal)$/.test(TERM_PROGRAM) || /^foot/.test(TERM)) return `\x1b]777;notify;Claude Code;${text}\x07`;
  // Since VS Code 1.110. The editors made from it have version numbers of their own.
  if (TERM_PROGRAM === 'vscode' && /^1\.(\d+)/.exec(TERM_PROGRAM_VERSION)?.[1] >= 110) return `\x1b]99;;Claude Code: ${text}\x07`;
  const isKnown = TERM_PROGRAM || VTE_VERSION || KONSOLE_VERSION || XTERM_VERSION || WT_SESSION || (process.platform === 'win32' && !SSH_CONNECTION);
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
