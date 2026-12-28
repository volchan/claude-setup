import * as path from 'node:path';
// volchans-code: the variable is taken as is, like in ../lib.mjs. .claude.json is inside the folder it names, else next to ~/.claude.
export function getClaudeConfigDir(homeDir) {
    return path.resolve(process.env.CLAUDE_CONFIG_DIR || path.join(homeDir, '.claude'));
}
export function getClaudeConfigJsonPath(homeDir) {
    const dir = getClaudeConfigDir(homeDir);
    return process.env.CLAUDE_CONFIG_DIR ? path.join(dir, '.claude.json') : `${dir}.json`;
}
export function getHudPluginDir(homeDir) {
    return path.join(getClaudeConfigDir(homeDir), 'plugins', 'claude-hud');
}
//# sourceMappingURL=claude-config-dir.js.map