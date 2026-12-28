// Blocks an agent asked for herdr UI work whose prompt does not name DESIGN.md. On any failure, the agent starts.
import fs from 'node:fs';

// \b would take é as the end of a word.
const UI = /(?<![\p{L}\p{N}_])(ui|ux|design|modal|modale|dialog|render|icon|icons|layout|island|bouton|button|redesign|mockup|maquette)(?![\p{L}\p{N}_])/iu;

function blocks(raw) {
  const prompt = JSON.parse(raw).tool_input.prompt;
  if (/DESIGN\.md/.test(prompt) || !UI.test(prompt)) return false;
  // Many projects have a mods/ folder: it means herdr only when the session runs in a herdr folder.
  return /herdr/.test(prompt) || (/mods[\\/]/.test(prompt) && /"cwd" *: *"[^"]*herdr/.test(raw));
}

try {
  if (blocks(fs.readFileSync(0, 'utf8'))) {
    console.error('Herdr UI work: the agent prompt must tell it to read ~/.config/herdr-app/DESIGN.md first and follow it.');
    process.exitCode = 2;
  }
} catch {}
