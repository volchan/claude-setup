// Draws site/share.png, the picture that other sites show with a link to the page: node site/share.mjs <folder of site/build.mjs>
// Run it when the intro changes. It has no number, so that it stays true.
import fs from 'node:fs';
import path from 'node:path';
import { withChrome } from './chrome.mjs';

const folder = process.argv[2];
if (!folder) { console.error('usage: node site/share.mjs <folder of site/build.mjs>'); process.exit(1); }
const read = name => fs.readFileSync(path.join(folder, name), 'utf8');
const page = read('index.html');
const [, dark] = /--page: light-dark\(#\w{6}, (#\w{6})\)/.exec(page), [, title] = /<h1>([^<]+)</.exec(page);
const intro = read('img/installer-intro-still.svg').replace(/<text[^>]*>\d+<\/text>/g, '');

const html = `<style>
  body { margin: 0; width: 1200px; height: 630px; display: grid; grid-template-columns: 760px 1fr; align-items: center; background: ${dark} }
  svg { width: 760px; height: auto; margin-left: 20px }
  p { margin: 0 50px 0 40px; font: 700 42px/1.3 'JetBrains Mono', 'Cascadia Mono', Menlo, Consolas, 'DejaVu Sans Mono', monospace; color: #f3ebff }
</style>${intro}<p>${title}</p>`;
await withChrome(async chrome => {
  await chrome.resize(1200, 630);
  await chrome.run(`document.body.innerHTML = ${JSON.stringify(html)}`);
  fs.writeFileSync(new URL('share.png', import.meta.url), Buffer.from(await chrome.capture(), 'base64'));
});
