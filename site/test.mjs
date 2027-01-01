// Tests the page in Chrome, without a window: node site/test.mjs <folder of site/build.mjs> [folder for captures]
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { sleep, withChrome } from './chrome.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), [folder, captures] = process.argv.slice(2);
if (!folder) { console.error('usage: node site/test.mjs <folder of site/build.mjs> [folder for captures]'); process.exit(1); }
const { PALETTES } = await import(pathToFileURL(path.join(root, 'home/statusline/lib.mjs')).href);
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const files = fs.readdirSync(folder, { recursive: true, withFileTypes: true }).filter(file => file.isFile())
  .map(file => path.relative(folder, path.join(file.parentPath, file.name)).split(path.sep).join('/'));
const html = fs.readFileSync(path.join(folder, 'index.html'), 'utf8');

let failures = 0;
function check(name, passed, details = '') {
  if (!passed) failures++;
  console.log(`${passed ? 'ok  ' : 'FAIL'}  ${name}${details === '' ? '' : `: ${details}`}`);
}

// ── What the files say ──
const ADDRESS = 'https://volchan.github.io/volchan-code/';
const metaOf = name => new RegExp(`<meta (?:name|property)="${name}" content="([^"]+)"`).exec(html)?.[1];
check('canonical address', html.includes(`<link rel="canonical" href="${ADDRESS}">`) && metaOf('og:url') === ADDRESS);
for (const name of ['description', 'og:title', 'og:description', 'og:image:alt', 'twitter:card']) check(`meta ${name}`, metaOf(name));
const share = fs.readFileSync(path.join(folder, 'share.png'));
const size = share.length > 24 && share.subarray(1, 4).toString() === 'PNG' && `${share.readUInt32BE(16)}x${share.readUInt32BE(20)}`;
check('share picture', metaOf('og:image') === `${ADDRESS}share.png` && size === '1200x630' && share.length < 300_000, `${size}, ${share.length} bytes`);
const pictures = files.filter(file => file.startsWith('img/'));
check('every picture is used', pictures.length && pictures.every(file => html.includes(file)), pictures.join(' '));
const OUTSIDE = /(src|srcset)="(https?:)?\/\/|url\((?!#)|@import|<link (?!rel="canonical"|rel="icon" href="data:)/;
check('nothing loads from outside', ![html, ...pictures.map(file => fs.readFileSync(path.join(folder, file), 'utf8'))].some(text => OUTSIDE.test(text)));

check('no link from the root, which is another site on GitHub Pages', !/(src|srcset|href)="\//.test(html));

const readme = read('README.md').replace(/\s+/g, ' ');

// ── Colours ──
const numbersOf = colour => colour.match(/[\d.]+/g).map(Number);
const asRgb = hex => `rgb(${[1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)).join(', ')})`;
function contrast(a, b) {
  const light = colour => numbersOf(colour).slice(0, 3).map(v => v / 255).map(v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
    .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
  const [high, low] = [light(a), light(b)].sort((x, y) => y - x);
  return (high + 0.05) / (low + 0.05);
}
// The lowest contrast of texts { text, colour, ground }.
function checkContrast(name, texts) {
  const [worst] = texts.map(({ text, colour, ground }) => ({ text, ratio: contrast(colour, ground) })).sort((a, b) => a.ratio - b.ratio);
  check(name, worst?.ratio >= 4.5, `${worst?.ratio.toFixed(2)} for "${worst?.text.trim()}", of ${texts.length} texts`);
}

// The themes as the repo has them, on the background that docs/themes.svg draws under their name.
const grounds = Object.fromEntries([...read('docs/themes.svg').matchAll(/rx="10" fill="(#\w+)".*?✻ <\/text><text[^>]*>([^<]+)/g)].map(([, ground, name]) => [name, ground]));
const themes = { default: { name: 'Default', base: 'dark', ground: '#0d1117', accent: PALETTES.dark.accent } };
for (const file of fs.readdirSync(path.join(root, 'home/themes'))) {
  const { name, base, overrides } = JSON.parse(read(`home/themes/${file}`));
  themes[file.replace(/^volchan-|\.json$/g, '')] = { name, base, ground: grounds[name] ?? overrides.inverseText, accent: overrides.claude };
}

// ── In the browser ──
// Under the same path as on GitHub Pages: a link from the root finds nothing.
const BASE = '/volchan-code/', TYPES = { html: 'text/html; charset=utf-8', svg: 'image/svg+xml', png: 'image/png' }, missing = [];
const server = http.createServer(({ url }, response) => {
  const file = url.startsWith(BASE) ? url.slice(BASE.length) || 'index.html' : '';
  if (!files.includes(file)) { missing.push(url); response.writeHead(404).end(); return; }
  response.writeHead(200, { 'Content-Type': TYPES[file.split('.').at(-1)] ?? 'application/octet-stream' }).end(fs.readFileSync(path.join(folder, file)));
});
await new Promise(ready => server.listen(0, '127.0.0.1', ready));
const origin = `http://127.0.0.1:${server.address().port}`;

async function testPage(chrome) {
  const { run, resize, capture, send } = chrome;
  const prefer = (mode, motion = 'no-preference') => send('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-color-scheme', value: mode }, { name: 'prefers-reduced-motion', value: motion }],
  });
  const load = async () => {
    await send('Page.navigate', { url: origin + BASE });
    while (await run('document.readyState') !== 'complete') await sleep(50);
    await sleep(600);
  };
  const click = async selector => { await run(`document.querySelector('${selector}').click()`); await sleep(700); };
  const KEYS = { Enter: [13, '\r'], ' ': [32, ' '], ArrowRight: [39] };
  async function press(selector, key) {
    await run(`document.querySelector('${selector}').focus()`);
    const [windowsVirtualKeyCode, text] = KEYS[key], event = { key, code: key === ' ' ? 'Space' : key, windowsVirtualKeyCode };
    await send('Input.dispatchKeyEvent', { type: 'keyDown', text, ...event });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', ...event });
  }
  async function save(name, area) {
    if (captures) fs.writeFileSync(path.join(captures, `${name}.png`), Buffer.from(await capture(area), 'base64'));
  }
  const chosen = () => run('document.querySelector("input[name=theme]:checked").id.slice(6)');
  // The mode, and all that must follow it.
  const PAGE = { light: 'rgb(255, 255, 255)', dark: 'rgb(17, 9, 48)' };
  async function checkMode(name, mode, theme = 'default') {
    const is = await run(`({
      mode: root.dataset.mode, page: getComputedStyle(document.body).backgroundColor, button: document.querySelector('#mode').innerText.trim(),
      intro: [...document.querySelectorAll('.intro img')].filter(img => img.offsetParent).map(img => img.currentSrc.includes('-light') ? 'light' : 'dark').join(),
    })`);
    const passed = is.mode === mode && is.page === PAGE[mode] && is.intro === mode && is.button === (mode === 'light' ? 'Dark mode' : 'Light mode');
    check(name, passed && await chosen() === theme, `${Object.values(is).join(', ')}, ${await chosen()}`);
  }

  await chrome.ask('Browser.grantPermissions', { origin, permissions: ['clipboardReadWrite', 'clipboardSanitizedWrite'] });

  // Light and dark.
  await resize(1440);
  await prefer('light');
  await load();
  await checkMode('first visit on a light system', 'light');
  await prefer('dark');
  await sleep(700);
  await checkMode('the browser changes', 'dark');
  await press('#mode', 'Enter');
  await sleep(700);
  await checkMode('the mode changes with Enter', 'light');
  await send('Page.addScriptToEvaluateOnNewDocument', { source: 'requestAnimationFrame(() => { window.firstFrame = document.documentElement.dataset.mode; })' });
  await load();
  await checkMode('a reload takes the mode of the browser again', 'dark');
  check('the first frame has the mode already', await run('firstFrame') === 'dark');
  await press('#mode', ' ');
  await sleep(700);
  await checkMode('the mode changes with Space', 'light');
  await prefer('light');
  await sleep(700);
  await prefer('dark');
  await sleep(700);
  await checkMode('the browser changes after a click', 'dark');
  await click('#theme-nord');
  await click('#mode');
  await checkMode('the mode leaves the theme alone', 'light', 'nord');
  await click('#mode');

  // The facts.
  await load();
  const said = (await run('document.querySelector("main").textContent')).replace(/\s+/g, ' ');
  for (const [here, there] of [
    ['Node.js 18 or newer', 'Node.js 18 or newer'], ['2 to 5 minutes', 'The plugins take 2 to 5 minutes'], ['Always five rows', 'always has 5 rows'],
    ['a quota reaches 85%', 'A quota at 85%'], ['the context 80%', 'The context at 80%'], ['compaction at 400k tokens', 'compaction at 400k tokens'],
    ['The 5 newest are kept', 'The 5 newest are kept'], ['a net, not a guarantee', 'a net, not a guarantee'], ['traffic history', 'traffic history'],
  ]) check(`the README says it too: ${here}`, said.includes(here) && readme.includes(there));

  // The list of themes.
  const listed = await run(`[...document.querySelectorAll('.kind')].flatMap(kind => [...kind.querySelectorAll('input')].map(input =>
    [input.id.slice(6), input.parentElement.textContent.trim(), kind.querySelector('span').textContent.toLowerCase()].join()))`);
  const expected = Object.entries(themes).map(([slug, { name, base }]) => [slug, name, base].join());
  check('every theme of the repo, in its group', [...listed].sort().join('\n') === expected.sort().join('\n'), listed.length);
  check('Default is first, and chosen', listed[0].startsWith('default,') && await chosen() === 'default');
  const walked = [];
  for (const _ of listed) { await press('input[name=theme]:checked', 'ArrowRight'); walked.push(await chosen()); }
  check('the arrow keys reach every theme', new Set(walked).size === listed.length && walked.at(-1) === 'default');

  // The intro.
  const introArea = () => run('(({ x, y, width, height }) => ({ x, y: y + scrollY, width, height }))(document.querySelector(".intro").getBoundingClientRect())');
  const pixels = `async data => {
    const image = new Image();
    image.src = 'data:image/png;base64,' + data;
    await image.decode();
    const context = new OffscreenCanvas(image.width, image.height).getContext('2d');
    context.drawImage(image, 0, 0);
    return context.getImageData(0, 0, image.width, image.height);
  }`;
  // The most pixels that clearly differ from a first capture. Two captures of a still page can differ by a few.
  async function movement() {
    const all = [], area = await introArea();
    for (let i = 0; i < 8; i++) { all.push(await capture(area)); await sleep(300); }
    return run(`(async () => {
      const [first, ...others] = await Promise.all(${JSON.stringify(all)}.map(${pixels}));
      return Math.max(...others.map(({ data }) => {
        let changed = 0;
        for (let i = 0; i < data.length; i += 4) if ([0, 1, 2].some(c => Math.abs(data[i + c] - first.data[i + c]) > 24)) changed++;
        return changed;
      }));
    })()`);
  }
  const moves = async (name, expected, others = true) => { const n = await movement(); check(name, n > 100 === expected && others, `${n} pixels`); };
  // Each colour on the edge of the picture. The outline of a button that has the focus can be there. Without a GPU, a colour can be one unit off.
  async function checkEdge(name, mode) {
    await run('document.activeElement.blur()');
    const edge = await run(`(async () => {
      const { data, width, height } = await (${pixels})(${JSON.stringify(await capture(await introArea()))}), found = new Set();
      for (let y = 1; y < height - 1; y++) for (let x = 1; x < width - 1; x++) {
        if (Math.min(x, y, width - 1 - x, height - 1 - y) < 5) found.add('rgb(' + data.subarray(4 * (y * width + x)).slice(0, 3).join(', ') + ')');
      }
      return [...found];
    })()`);
    const page = numbersOf(PAGE[mode]), isPage = colour => numbersOf(colour).every((v, i) => Math.abs(v - page[i]) <= 2);
    check(name, edge.length && edge.every(isPage), edge.slice(0, 5).join(' '));
  }
  const label = () => run('document.querySelector("#motion").getAttribute("aria-label")');
  await moves('the intro moves', true, await label() === 'Pause the animation');
  await checkEdge('the intro melts into the dark page', 'dark');
  await press('#motion', 'Enter');
  await sleep(500);
  await moves('Enter pauses the intro', false, await label() === 'Play the animation');
  await checkEdge('the paused intro melts into the dark page', 'dark');
  await click('#mode');
  await moves('it stays paused in the other mode', false);
  await checkEdge('the paused intro melts into the light page', 'light');
  await click('#motion');
  await moves('the intro plays again', true);
  await checkEdge('the intro melts into the light page', 'light');
  await prefer('dark', 'reduce');
  await load();
  const isStill = await run('!document.querySelector("#motion").offsetParent && document.querySelector(".intro img").currentSrc.endsWith("-still.svg")');
  await moves('with reduced motion, a still picture and no button', false, isStill);
  await prefer('dark');
  await load();

  // The commands.
  const RAW = 'https://raw.githubusercontent.com/volchan/volchan-code/main/get.';
  const COMMANDS = {
    sh: option => `curl -fsSL ${RAW}sh | sh${option && ` -s -- ${option}`}`,
    ps: option => (option ? `& ([scriptblock]::Create((irm ${RAW}ps1))) ${option}` : `irm ${RAW}ps1 | iex`),
  };
  await send('Page.bringToFront');
  for (const [system, commandOf] of Object.entries(COMMANDS)) {
    if (system === 'ps') await press('#os-sh', 'ArrowRight');
    check(`commands for ${system}`, await run(`document.querySelector('#os-${system}').checked`));
    for (const [i, option] of ['', '', '--restore', '--uninstall'].entries()) {
      await run(`document.querySelectorAll('[data-copy]')[${i}].click()`);
      await sleep(150);
      const copied = await run('navigator.clipboard.readText()');
      check(`copy button ${i + 1}`, copied === commandOf(option), copied);
    }
    for (const option of ['', '--uninstall']) check(`the README has the command ${option}`, readme.includes(commandOf(option)));
  }
  check('each copy button has its own name', await run('new Set([...document.querySelectorAll("[data-copy]")].map(button => button.ariaLabel)).size') === 4);
  check('a copy is announced', await run('document.querySelector("#said").textContent') === 'Copied the uninstall command');
  await sleep(2700);
  check('the copy buttons come back', await run('[...document.querySelectorAll("[data-copy]")].every(button => button.textContent === "Copy")'));
  await run('navigator.clipboard.writeText = () => Promise.reject(new Error()); document.querySelector("[data-copy]").click()');
  await sleep(150);
  check('a refused copy selects the command', await run('getSelection().toString()') === COMMANDS.ps(''));

  // Each theme, in the wide and the narrow session.
  for (const width of [1440, 390]) {
    await resize(width);
    for (const [slug, { ground, accent }] of Object.entries(themes)) {
      await run(`document.querySelector('#theme-${slug}').click()`);
      const shown = await run(`(() => {
        const terminal = document.querySelector('.terminal'), ground = getComputedStyle(terminal).backgroundColor;
        const svg = [...terminal.querySelectorAll('svg')].find(one => one.getBoundingClientRect().width), fill = one => getComputedStyle(one).fill;
        const backs = [...svg.querySelectorAll('rect')].map(one => [one.getBoundingClientRect(), fill(one)]).filter(([, colour]) => colour !== 'rgba(0, 0, 0, 0)');
        return { ground, accent: fill(svg.querySelector('.c-accent')), texts: [...svg.querySelectorAll('text')].map(one => {
          const { top, bottom } = one.getBoundingClientRect(), y = (top + bottom) / 2;
          const back = backs.filter(([area]) => area.height > 8 && area.top < y && area.bottom > y).at(-1);
          return { text: one.textContent, colour: fill(one), ground: back?.[1] ?? ground };
        }) };
      })()`);
      check(`colours of ${slug} at ${width}`, shown.ground === asRgb(ground) && shown.accent === asRgb(accent));
      checkContrast(`contrast of ${slug} at ${width}`, shown.texts.filter(({ text }) => /[a-z0-9]/i.test(text)));
    }
  }

  // The layout and the texts, in both modes.
  for (const mode of ['dark', 'light']) {
    await prefer(mode, 'reduce');
    for (const width of [1440, 1024, 1000, 999, 768, 720, 719, 600, 390, 360]) {
      await resize(width);
      await load();
      const over = await run(`[...document.querySelectorAll('body *')].filter(one =>
        !one.closest('.picture, .sr, svg') && one.getBoundingClientRect().right > innerWidth + 1).map(one => one.tagName + '.' + one.className)`);
      check(`no horizontal scroll, ${mode} at ${width}`, !over.length && await run('document.documentElement.scrollWidth <= innerWidth'), over.join(' '));
    }
    checkContrast(`contrast of the page, ${mode}`, await run(`(() => {
      const all = [], texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      while (texts.nextNode()) {
        const text = texts.currentNode.data, parent = texts.currentNode.parentElement;
        if (!text.trim() || !parent.offsetParent || parent.closest('svg, script, .sr')) continue;
        let behind = parent;
        while (getComputedStyle(behind).backgroundColor === 'rgba(0, 0, 0, 0)') behind = behind.parentElement;
        all.push({ text: text.slice(0, 30), colour: getComputedStyle(parent).color, ground: getComputedStyle(behind).backgroundColor });
      }
      return all;
    })()`));
    for (const width of captures ? [1440, 390] : []) {
      await resize(width);
      await prefer(mode);
      await load();
      await sleep(5500);
      await save(`${mode}-${width}-top`);
      await run('document.querySelector("#session").scrollIntoView(); document.querySelectorAll("img").forEach(img => { img.loading = "eager"; })');
      await sleep(300);
      await save(`${mode}-${width}-session`);
      await run('document.querySelector("header").style.position = "relative"');
      await save(`${mode}-${width}-page`, { x: 0, y: 0, width, height: await run('document.documentElement.scrollHeight') });
    }
  }

  await run('document.querySelectorAll("img").forEach(img => { img.loading = "eager"; })');
  await sleep(1000);
  check('every picture loads', await run('[...document.images].every(img => img.naturalWidth)'));
  const asked = chrome.events.filter(({ method }) => method === 'Network.requestWillBeSent').map(({ params }) => params.request.url);
  const outside = asked.filter(url => !url.startsWith(origin + BASE) && !url.startsWith('data:') && url !== 'about:blank');
  check('no request leaves the page', asked.length && !outside.length, outside.join(' '));
  check('no file is missing', !missing.length, missing.join(' '));
  const messages = chrome.events.filter(({ method }) => ['Runtime.exceptionThrown', 'Runtime.consoleAPICalled', 'Log.entryAdded'].includes(method));
  check('no message in the console', !messages.length, messages.length ? JSON.stringify(messages).slice(0, 500) : '');
}

if (captures) fs.mkdirSync(captures, { recursive: true });
try {
  await withChrome(testPage);
} finally {
  server.closeAllConnections();
  server.close();
}
console.log(failures ? `${failures} failed` : 'all passed');
process.exitCode = failures ? 1 : 0;
