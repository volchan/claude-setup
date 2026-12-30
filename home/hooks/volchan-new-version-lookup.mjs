// Asks GitHub for the last published version, and saves it. Started in the background by volchan-new-version.mjs, with the Claude dir.
// The redirection of releases/latest names its tag, without the API and its quota, and leaves test versions out. It is read, not
// followed. The request says nothing about the person or the machine.
import fs from 'node:fs';
import https from 'node:https';
import { pathToFileURL } from 'node:url';
import { PLAIN, save } from './volchan-new-version.mjs';
import { refresh } from './volchan-terminal.mjs';

const REPO = 'https://github.com/volchan/volchan-code', TAG = `${REPO}/releases/tag/v`;

// The version, or null. address and request: for the tests.
export const lookUp = (address = `${REPO}/releases/latest`, request = https.request) => new Promise(resolve => {
  try {
    request(address, { method: 'HEAD', agent: false, signal: AbortSignal.timeout(10000) }, response => {
      const to = String(response.headers.location), version = to.slice(TAG.length);
      response.resume();
      resolve([301, 302].includes(response.statusCode) && to.startsWith(TAG) && PLAIN.test(version) ? version : null);
    }).on('error', () => resolve(null)).end();
  } catch { resolve(null); }
});

try {
  if (pathToFileURL(fs.realpathSync(process.argv[1])).href === import.meta.url) {
    const version = await lookUp();
    // Uninstalled meanwhile: nothing is left behind.
    if (version && fs.existsSync(process.argv[1])) {
      save(process.argv[2], { captured_at: Math.floor(Date.now() / 1000), version });
      refresh();
    }
  }
} catch {}
