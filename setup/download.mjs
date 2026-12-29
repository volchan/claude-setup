// get.sh and get.ps1 leave no copy of this setup on the machine: the commands that the installer names are then theirs, not ./install.sh.
// They say how they were started in VOLCHAN_CODE_COMMAND, and which version the person asked for, if any, in VOLCHAN_CODE_VERSION.
const { VOLCHAN_CODE_COMMAND, VOLCHAN_CODE_VERSION } = process.env;
export const isDownloaded = !!VOLCHAN_CODE_COMMAND;

const COMMAND = /(git pull(?: &&|, then run) )?((?:env -u CLAUDE_CONFIG_DIR|CLAUDE_CONFIG_DIR=(?:'[^']*'|\\')+) )?\.\/install\.sh(?=( [-[])?)/g;
// The same text, with that command in place of ./install.sh. An update, `git pull` before, is to the last version.
export const withDownload = (text, command = VOLCHAN_CODE_COMMAND, version = VOLCHAN_CODE_VERSION) => (!command ? text
  : text.replace(COMMAND, (_, pull, variable = '', options) => {
    const own = version && !pull ? ` --version ${version}` : '';
    // The variable is for the shell that installs, not for curl.
    if (command.endsWith('| sh')) return `${command.slice(0, -2)}${variable}sh${own || options ? ' -s --' : ''}${own}`;
    return variable + command + own;
  }));
