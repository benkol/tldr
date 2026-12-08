// End-to-end check of the real extension against a local dev server.
//   1. npm run dev:api                (API + site on :8787, local D1)
//   2. node scripts/seed-dev.mjs      (once, on a fresh local DB)
//   3. node scripts/e2e.mjs           (builds the dev extension, drives Edge or Chrome)
import { execSync } from 'node:child_process';
import { createServer } from 'node:http';
import { readFile, mkdtemp } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright-core';

const root = path.resolve(import.meta.dirname, '..');
const API = 'http://localhost:8787';
const FIX_PORT = 8790;
const FIX = `http://ynet.co.il.localhost:${FIX_PORT}`;

let failures = 0;
const check = (ok, label) => {
  console.log(`${ok ? '✔' : '✘'} ${label}`);
  if (!ok) failures++;
};

console.log('Building dev extension…');
execSync('npx wxt build', { cwd: path.join(root, 'extension'), stdio: 'ignore', env: { ...process.env, WXT_API_BASE: API } });
const extPath = path.join(root, 'extension', '.output', 'chrome-mv3');

const server = createServer(async (req, res) => {
  const file = path.join(root, 'scripts', 'fixtures', path.basename(new URL(req.url, FIX).pathname) || 'home.html');
  try {
    const body = await readFile(file);
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(body);
  } catch {
    res.writeHead(404).end('not found');
  }
}).listen(FIX_PORT);

const executablePath = [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/microsoft-edge',
  '/usr/bin/chromium',
].find((p) => existsSync(p));

const context = await chromium.launchPersistentContext(await mkdtemp(path.join(os.tmpdir(), 'tldr-e2e-')), {
  executablePath,
  headless: false,
  args: [`--disable-extensions-except=${extPath}`, `--load-extension=${extPath}`, '--no-first-run'],
});

try {
  let [sw] = context.serviceWorkers();
  sw ??= await context.waitForEvent('serviceworker', { timeout: 15000 });
  const extId = new URL(sw.url()).host;
  check(Boolean(extId), `extension loaded (${extId})`);

  // An extension page lets us talk to the background like the popup does.
  const ext = await context.newPage();
  await ext.goto(`chrome-extension://${extId}/options.html`);
  const send = (msg) => ext.evaluate((m) => chrome.runtime.sendMessage(m), msg);

  // --- badges on a feed page ---
  const page = await context.newPage();
  await page.goto(`${FIX}/home.html`);
  await page.waitForTimeout(3500); // filter download, lookups, the delayed feed item
  const badgeIn = async (id) => page.locator(`[data-tldr-for="${id}"]`).count();
  const marker = (id) => page.locator(`[data-tldr-for="${id}"]`);
  check((await badgeIn('a1')) === 1, 'badge on ynet link despite utm/fbclid params');
  check((await badgeIn('a2')) === 1, 'badge on Facebook-wrapped mako link');
  check((await badgeIn('a3')) === 0, 'no badge on a link without notes');
  check((await badgeIn('a4')) === 0, 'no badge on an image-only link');
  check((await badgeIn('a5')) === 1, 'badge on a link added later (infinite feed)');
  const badgeLabel = await marker('a1').locator('.badge').getAttribute('aria-label');
  check(/2/.test(badgeLabel ?? '') && !(await marker('a1').locator('.badge').textContent())?.trim(), `badge is just the icon, count in its label ("${badgeLabel}")`);

  // --- markers float: no space in the headline, at the end of its last line, never clipped ---
  check((await page.locator('#a1 a [data-tldr]').count()) === 0, 'marker is not inside the link (takes no space)');
  const geo = await page.evaluate(() => {
    const box = (el) => el.getBoundingClientRect();
    const textEnd = (h) => { const r = document.createRange(); r.selectNodeContents(h.firstChild); const rs = [...r.getClientRects()]; return rs[rs.length - 1]; };
    const m = (id) => document.querySelector(`[data-tldr-for="${id}"]`);
    const vis = (id) => getComputedStyle(m(id)).visibility;
    return {
      a1: { text: textEnd(document.querySelector('#a1 h2')), marker: box(m('a1')), vis: vis('a1') },
      a7: { clip: box(document.querySelector('#a7 .clip')), marker: box(m('a7')), vis: vis('a7') },
      a8: { vis: m('a8') ? vis('a8') : 'hidden' },
      sizes: ['a1', 'a9', 'a10', 'a11'].map((id) => Math.round(box(m(id)).width)),
    };
  });
  const midY = (r) => r.top + r.height / 2;
  check(geo.a1.vis === 'visible' && Math.abs(geo.a1.marker.right - (geo.a1.text.left - 4)) <= 2 && Math.abs(midY(geo.a1.marker) - midY(geo.a1.text)) <= 2,
    `marker sits right after the text, centred on the line (${JSON.stringify({ text: geo.a1.text.left, marker: geo.a1.marker.right })})`);
  check(geo.a7.vis === 'visible' && geo.a7.marker.right <= geo.a7.clip.left + 1, 'marker outside an overflow:hidden card still shows in full');
  check(geo.a8.vis === 'hidden', 'marker of a carousel slide scrolled out of view is hidden');
  check(JSON.stringify(geo.sizes) === JSON.stringify([16, 14, 24, 28]), `marker follows the text size within 14–28px (20px→16, 13px→14, 30px→24, 60px→28: got ${geo.sizes})`);

  await page.screenshot({ path: path.join(os.tmpdir(), 'tldr-e2e-feed.png') });

  // --- popover ---
  await marker('a1').click();
  await page.waitForTimeout(300);
  check(page.url().endsWith('/home.html'), 'clicking the badge does not follow the link');
  const bodies = await page.locator('.pop .tl-body').allTextContents();
  check(bodies.length === 2 && bodies[0] === 'הוא חיבק את אמא שלו.', 'popover lists notes, highest score first');
  await page.locator('.pop .tl-btn').first().click();
  await page.waitForTimeout(300);
  const notes = await page.locator('.pop .tl-note').allTextContents();
  check(notes.some((n) => n.includes('להתחבר') || n.includes('Sign in to vote')), `voting asks anonymous users to sign in (${JSON.stringify(notes)})`);
  await page.keyboard.press('Escape');

  // --- anonymous post, then sign in moves it to the account ---
  const post = await send({ type: 'post', url: `${FIX}/article.html`, title: 'הטריק שיחסוך לכם אלפי שקלים', commentType: 'clickbait', body: 'לבטל את המנוי לטלוויזיה. זה הטריק.' });
  check(post.ok, `anonymous post accepted${post.ok ? '' : ` (${post.error})`}`);
  await page.reload();
  await page.waitForTimeout(2000);
  check((await badgeIn('a6')) === 1, "author sees the new note's badge immediately");

  const signIn = await send({ type: 'signIn', provider: 'dev', devUser: `e2e-${Date.now()}` });
  check(signIn.ok && signIn.data.signedIn, `dev sign-in through identity.launchWebAuthFlow${signIn.ok ? '' : ` (${signIn.error})`}`);
  const nick = `e2e_${Date.now() % 100000}`;
  const named = await send({ type: 'nickname', nickname: nick });
  check(named.ok && named.data.me.nickname === nick, 'nickname saved');
  const profile = await (await fetch(`${API}/api/v1/users/${nick}`)).json();
  check(profile.comments?.[0]?.body === 'לבטל את המנוי לטלוויזיה. זה הטריק.', 'anonymous note moved to the account');

  // --- voting when signed in ---
  await page.reload();
  await page.waitForTimeout(2000);
  await marker('a1').click();
  await page.waitForTimeout(400);
  const upBefore = Number(await page.locator('.pop .tl-btn').first().locator('span').textContent());
  await page.locator('.pop .tl-btn').first().click();
  await page.waitForTimeout(700);
  const upAfter = Number(await page.locator('.pop .tl-btn').first().locator('span').textContent());
  check(upAfter === upBefore + 1, `helpful vote counted (${upBefore} → ${upAfter})`);
  check((await page.locator('.pop .tl-btn').first().getAttribute('aria-pressed')) === 'true', 'vote button shows pressed');
  await page.keyboard.press('Escape');

  // --- email sign-in in the extension (dev server keeps the last email in local KV) ---
  await send({ type: 'signOut' });
  const address = `e2e-${Date.now()}@example.test`;
  const started = await send({ type: 'emailStart', email: address, lang: 'en' });
  check(started.ok && started.data.pendingEmail === address, `email code requested${started.ok ? '' : ` (${started.error})`}`);
  await ext.reload();
  await ext.waitForTimeout(500);
  check((await ext.locator('input[autocomplete="one-time-code"]').count()) === 1, 'code box survives the page closing');
  await ext.screenshot({ path: path.join(os.tmpdir(), 'tldr-e2e-email.png') });
  const raw = execSync(`npx wrangler kv key get "dev-mail:${address}" --binding KV --local --env dev`, { cwd: path.join(root, 'api'), encoding: 'utf8' });
  const { code } = JSON.parse(raw.slice(raw.indexOf('{')));
  const bad = await send({ type: 'emailVerify', code: code === '000000' ? '111111' : '000000' });
  check(!bad.ok && bad.error === 'code_invalid', `wrong code rejected (${bad.error})`);
  const verified = await send({ type: 'emailVerify', code });
  check(verified.ok && verified.data.signedIn, `email code signs the extension in${verified.ok ? '' : ` (${verified.error})`}`);

  // --- settings: English + inline strip ---
  await ext.evaluate(async () => {
    const { settings } = await chrome.storage.local.get('settings');
    await chrome.storage.local.set({ settings: { ...(settings ?? {}), lang: 'en', mode: 'inline' } });
  });
  await page.waitForTimeout(500);
  const strip = await page.locator('#a1 [data-tldr] .strip').textContent();
  check(Boolean(strip?.startsWith('TL;DR:')), `inline mode in English (${strip?.slice(0, 40)}…)`);

  // --- disable on this site ---
  await ext.evaluate(async () => {
    const { settings } = await chrome.storage.local.get('settings');
    await chrome.storage.local.set({ settings: { ...settings, disabledSites: ['ynet.co.il.localhost'] } });
  });
  await page.waitForTimeout(500);
  check((await page.locator('[data-tldr]:not([data-tldr="layer"])').count()) === 0, 'turning the site off removes everything');
} finally {
  await context.close();
  server.close();
}

console.log(failures ? `\n${failures} check(s) failed` : '\nAll checks passed');
process.exit(failures ? 1 : 0);
