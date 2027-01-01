// A Chrome without a window, for site/test.mjs and site/share.mjs. It needs Node 22, which has WebSocket.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const NAMES = ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser'];
function findChrome() {
  const places = [
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    ...(process.env.PATH ?? '').split(path.delimiter).flatMap(dir => NAMES.map(name => path.join(dir, name))),
  ];
  const found = process.env.CHROME || places.find(file => fs.existsSync(file));
  if (!found) throw new Error('no Chrome found: put its path in CHROME');
  return found;
}

export const sleep = ms => new Promise(done => setTimeout(done, ms));

// Runs use(page) with an empty page of a Chrome of its own, and stops that one whatever happens.
export async function withChrome(use) {
  if (!globalThis.WebSocket) throw new Error('this needs Node 22 or newer');
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'volchan-chrome-'));
  // The machines of GitHub may not allow its sandbox. It only opens our page there.
  const more = process.env.CI ? ['--no-sandbox'] : [];
  const chrome = spawn(findChrome(), ['--headless=new', `--user-data-dir=${profile}`, '--remote-debugging-port=0', '--hide-scrollbars', ...more, 'about:blank'],
    { stdio: ['ignore', 'ignore', 'pipe'] });
  const ended = new Promise(done => { chrome.once('exit', done); chrome.once('error', done); });
  const kill = () => chrome.kill('SIGKILL'), interrupt = () => process.exit(130);
  let page;
  process.once('exit', kill);
  process.once('SIGINT', interrupt);
  process.once('SIGTERM', interrupt);
  try {
    const address = await new Promise((found, fail) => {
      let text = '';
      chrome.stderr.on('data', data => {
        text += data;
        const match = /(ws:\/\/\S+)\s/.exec(text);
        if (match) found(match[1]);
      });
      ended.then(() => fail(new Error(`Chrome did not start: ${text.slice(-500)}`)));
      setTimeout(() => fail(new Error('Chrome did not start in 30 seconds')), 30000).unref();
    });
    page = await connect(address, ended);
    return await use(page);
  } finally {
    // Closed, not killed: its children would still write in the profile.
    const limit = setTimeout(kill, page ? 5000 : 0);
    page?.ask('Browser.close').catch(() => {});
    await ended;
    clearTimeout(limit);
    process.off('exit', kill).off('SIGINT', interrupt).off('SIGTERM', interrupt);
    try {
      fs.rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    } catch (error) {
      console.error(`${profile} is left: ${error.message}`);
    }
  }
}

async function connect(address, ended) {
  const socket = new WebSocket(address), waiting = new Map(), events = [];
  await new Promise((open, fail) => { socket.onopen = open; socket.onerror = () => fail(new Error('no answer from Chrome')); });
  let last = 0;
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data), answer = waiting.get(message.id);
    waiting.delete(message.id);
    if (typeof answer === 'function') answer(message); else events.push(message);
  };
  async function ask(method, params = {}, sessionId = undefined) {
    const id = ++last, answer = new Promise(done => waiting.set(id, done));
    socket.send(JSON.stringify({ id, method, params, sessionId }));
    const message = await Promise.race([answer, ended.then(() => ({ error: 'Chrome ended' }))]);
    if (message.error) throw new Error(`${method}: ${JSON.stringify(message.error)}`);
    return message.result;
  }
  const { targetId } = await ask('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await ask('Target.attachToTarget', { targetId, flatten: true });
  const send = (method, params) => ask(method, params, sessionId);
  for (const domain of ['Page', 'Runtime', 'Log', 'Network']) await send(`${domain}.enable`);

  return {
    events, ask, send,
    // The value of an expression in the page, as after a click of the person.
    async run(expression) {
      const { result, exceptionDetails } = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true });
      if (exceptionDetails) throw new Error(`${expression}: ${exceptionDetails.exception?.description ?? exceptionDetails.text}`);
      return result.value;
    },
    resize: (width, height = 900) =>
      send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: width < 500 ? 2 : 1, mobile: width < 500 }),
    // A PNG, in base64: what shows, or an area of the page { x, y, width, height }.
    async capture(area) {
      const clip = area && { ...area, scale: 1 };
      return (await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: !!clip, clip })).data;
    },
  };
}
