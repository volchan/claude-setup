// Gives the Bash commands of Claude an empty stdin: when one holds a heredoc, Claude Code leaves stdin open, and a question such as
// that of `rm -i` waits for ever. Runs at SessionStart: Claude Code runs the lines of CLAUDE_ENV_FILE before each Bash command.
// Says nothing, also on failure.
import fs from 'node:fs';

const LINE = 'exec </dev/null', file = process.env.CLAUDE_ENV_FILE;
if (file) try {
  const text = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  if (!text.split('\n').includes(LINE)) fs.appendFileSync(file, `${text && !text.endsWith('\n') ? '\n' : ''}${LINE}\n`);
} catch {}
