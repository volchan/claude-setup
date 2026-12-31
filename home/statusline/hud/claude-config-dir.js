import * as path from 'node:path';
// volchan-code: the variable is taken as is, like in ../lib.mjs.
export function getClaudeConfigDir(homeDir) {
    return path.resolve(process.env.CLAUDE_CONFIG_DIR || path.join(homeDir, '.claude'));
}
export function getHudPluginDir(homeDir) {
    return path.join(getClaudeConfigDir(homeDir), 'plugins', 'claude-hud');
}
//# sourceMappingURL=claude-config-dir.js.map