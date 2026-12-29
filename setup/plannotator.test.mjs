// Which skills of plannotator are taken: none that could run something before the person says yes.
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { runsAlone } from './plannotator.mjs';

const skill = (...header) => `---\nname: a\n${header.map(l => `${l}\n`).join('')}---\n\nRun \`plannotator review\`.\n\n---\n`;
const good = {
  'one line': skill('description: Review: "it", all'),
  'only the person starts it': skill('disable-model-invocation: true', 'description: b'),
  'description on several lines': skill('description: >', '  b', '  c'),
  'Windows line ends': skill('description: b').replaceAll('\n', '\r\n'),
  'code in the text': `${skill('description: b')}\`\`\`bash\nplannotator !x\n\`\`\`\n`,
};
const bad = {
  'no header': 'text',
  'no end': '---\nname: a\n',
  plain: skill('allowed-tools: Bash'),
  quoted: skill('"allowed-tools": Bash'),
  escaped: skill('"allowed\\u002dtools": Bash'),
  'space before the colon': skill('allowed-tools : Bash'),
  'key on its own': skill('? allowed-tools', ': Bash'),
  tag: skill('!!str allowed-tools: Bash'),
  merge: skill('<<: *m'),
  hooks: skill('hooks:', '  PreToolUse: []'),
  'one-line map': '---\n{name: a, allowed-tools: Bash}\n---\n',
  'space after the dashes': skill('allowed-tools: Bash').replace('---\n', '--- \n'),
  BOM: `\ufeff${skill('allowed-tools: Bash')}`,
  'line before': `\n${skill()}`,
  command: `${skill()}!\`id\``,
  'command block': `${skill()}\`\`\`!\nid\n\`\`\``,
  'in a list': `${skill()}- \`\`\`!\nid\n\`\`\``,
  'in a quote': `${skill()}> \`\`\`!\nid\n\`\`\``,
  'four signs': `${skill()}\`\`\`\`!\nid\n\`\`\`\``,
};
for (const [name, text] of Object.entries(good)) assert(!runsAlone(text, ['SKILL.md', 'references/a.b.md']), name);
for (const [name, text] of Object.entries(bad)) assert(runsAlone(text, ['SKILL.md']), name);
for (const f of ['.mcp.json', '.claude-plugin/plugin.json', 'references/.x/a.md']) assert(runsAlone(good['one line'], ['SKILL.md', f]), f);
// A header that does not end is read in linear time. The timeout stops one that is not.
const endless = `---\ndescription: b\n${'\t\t\n'.repeat(5000)}`;
assert(vm.runInNewContext('run()', { run: () => runsAlone(endless, ['SKILL.md']) }, { timeout: 2000 }));
