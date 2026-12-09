// Store screenshots and promo tiles, from a fictional demo feed and a local dev server.
//   1. npm run dev:api            (API on :8787, local D1)
//   2. node scripts/store/shots.mjs
// Writes PNGs to extension/store-assets/.
import { execSync } from 'node:child_process';
import { createServer } from 'node:http';
import { readFile, mkdir, mkdtemp } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright-core';

const root = path.resolve(import.meta.dirname, '../..');
const out = path.join(root, 'extension', 'store-assets');
const API = 'http://localhost:8787/api/v1';
const PORT = 8791;
const FEED = `http://news.localhost:${PORT}/feed.html`;
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';

// ---------- demo notes (fictional) ----------
const url = (lang, n) => `https://news.example.com/${lang}/article/demo${n}`;
const notes = {
  he: [
    ['amit', 1, 'לא תאמינו מה התגלה מתחת לבית הספר בעיר', 'clickbait', 'צינור מים ישן. העירייה החליפה אותו תוך יומיים.', ['shira', 'tal', 'ella', 'omer', 'yael']],
    ['shira', 2, 'מחקר: שוקולד מריר מוריד לחץ דם', 'misleading', 'במחקר השתתפו 30 אנשים במשך שלושה שבועות, והוא מומן בידי יצרנית שוקולד.', ['amit', 'tal', 'ella', 'omer']],
    ['tal', 2, 'מחקר: שוקולד מריר מוריד לחץ דם', 'misleading', 'החוקרים עצמם כתבו שאי אפשר להסיק מזה על קשר סיבתי.', ['amit', 'yael']],
    ['ella', 3, 'הטריק הפשוט שיחסוך לכם מאות שקלים בחשבון החשמל', 'clickbait', 'לכבות את הדוד כשלא צריך אותו. זה הכול.', ['amit', 'shira', 'omer']],
    ['omer', 4, 'הוכרז: מחירי הדלק יורדים', 'misleading', 'ירידה של 3 אגורות לליטר, ורק מהחודש הבא.', ['shira', 'ella']],
  ],
  en: [
    ['ben', 1, "You won't believe what they found under this school", 'clickbait', 'An old water pipe. The city replaced it in two days.', ['kate', 'leo', 'mia', 'noah', 'ruth']],
    ['kate', 2, 'Study: dark chocolate lowers blood pressure', 'misleading', '30 people for three weeks, and the study was paid for by a chocolate maker.', ['ben', 'leo', 'mia', 'noah']],
    ['leo', 2, 'Study: dark chocolate lowers blood pressure', 'misleading', 'The researchers themselves say it shows no cause and effect.', ['ben', 'ruth']],
    ['mia', 3, 'This one simple trick will cut your electricity bill', 'clickbait', "Turn the water heater off when you don't need it. That's it.", ['ben', 'kate', 'noah']],
    ['noah', 4, 'Announced: fuel prices are dropping', 'misleading', 'By 3 cents a litre, and only from next month.', ['kate', 'mia']],
  ],
};

async function call(p, { token, body, method } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  return fetch(API + p, { method: method ?? (body ? 'POST' : 'GET'), headers, body: body && JSON.stringify(body), redirect: 'manual' });
}
const tokens = {};
async function user(name) {
  if (tokens[name]) return tokens[name];
  const res = await call(`/auth/dev/start?client=ext&user=store-${name}&redirect=${encodeURIComponent('https://seed.chromiumapp.org/')}`);
  const token = decodeURIComponent(res.headers.get('location').split('#token=')[1]);
  await call('/auth/nickname', { token, body: { nickname: name } });
  return (tokens[name] = token);
}
async function seed() {
  for (const lang of ['he', 'en']) {
    for (const [who, n, title, type, body, voters] of notes[lang]) {
      const res = await call('/comments', { token: await user(who), body: { url: url(lang, n), title, type, body } });
      const data = await res.json().catch(() => ({}));
      const id = data.comment?.id;
      if (!id) continue; // already seeded on an earlier run
      for (const v of voters) await call(`/comments/${id}/vote`, { method: 'PUT', token: await user(v), body: { value: 1 } });
    }
  }
}

// ---------- browser ----------
await mkdir(out, { recursive: true });
await seed();
// The filter of articles with notes is rebuilt by a cron; drop the cached copy so the next request rebuilds it now.
execSync('npx wrangler kv key delete "filter:v1" --binding KV --local --env dev', { cwd: path.join(root, 'api'), stdio: 'ignore' });
console.log('Building dev extension…');
execSync('npx wxt build', { cwd: path.join(root, 'extension'), stdio: 'ignore', env: { ...process.env, WXT_API_BASE: 'http://localhost:8787' } });
const ext = path.join(root, 'extension', '.output', 'chrome-mv3');

const server = createServer(async (req, res) => {
  try {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(await readFile(path.join(import.meta.dirname, 'feed.html')));
  } catch {
    res.writeHead(404).end();
  }
}).listen(PORT);

const ctx = await chromium.launchPersistentContext(await mkdtemp(path.join(os.tmpdir(), 'tldr-store-')), {
  executablePath: EDGE,
  headless: false,
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, '--no-first-run'],
});
const shots = [];
try {
  let [sw] = ctx.serviceWorkers();
  sw ??= await ctx.waitForEvent('serviceworker', { timeout: 20000 });
  const id = new URL(sw.url()).host;
  const extPage = await ctx.newPage();
  await extPage.goto(`chrome-extension://${id}/options.html`);
  const setSettings = (s) => extPage.evaluate((v) => chrome.storage.local.set({ settings: v }), s);

  const page = await ctx.newPage();
  await page.setViewportSize({ width: 1280, height: 800 });

  for (const lang of ['he', 'en']) {
    await setSettings({ lang, mode: 'badge' });
    await page.goto(`${FEED}?lang=${lang}`);
    await page.waitForTimeout(3500);
    // 1. Markers on the feed, with one opened.
    await page.locator('[data-tldr-for="l2"]').click();
    await page.waitForTimeout(800);
    await page.evaluate(() => document.activeElement instanceof HTMLElement && document.activeElement.blur());
    const feedShot = path.join(out, `screenshot-${lang}-1-markers.png`);
    await page.screenshot({ path: feedShot });
    shots.push(feedShot);
    await page.keyboard.press('Escape');
    await page.mouse.click(1240, 780);

    // 2. The popup on an article, drawn over the page where Chrome shows it.
    const pop = await ctx.newPage();
    await pop.setViewportSize({ width: 380, height: 560 });
    const tab = { id: 999999, url: url(lang, 1), title: notes[lang][0][2] };
    await pop.addInitScript((t) => {
      const q = chrome.tabs.query.bind(chrome.tabs);
      chrome.tabs.query = async (o) => (o?.active ? [t] : q(o));
    }, tab);
    await pop.goto(`chrome-extension://${id}/popup.html`);
    await pop.waitForTimeout(2000);
    const popupPng = (await pop.screenshot({ fullPage: true })).toString('base64');
    await pop.close();
    const bg = (await page.screenshot()).toString('base64');
    const comp = await ctx.newPage();
    await comp.setViewportSize({ width: 1280, height: 800 });
    await comp.setContent(`<body style="margin:0;width:1280px;height:800px;position:relative;overflow:hidden">
      <img src="data:image/png;base64,${bg}" style="position:absolute;inset:0;filter:brightness(.82)">
      <img src="data:image/png;base64,${popupPng}" style="position:absolute;top:16px;right:24px;width:380px;border-radius:10px;box-shadow:0 18px 50px rgba(0,0,0,.35)">
    </body>`);
    const popShot = path.join(out, `screenshot-${lang}-2-popup.png`);
    await comp.screenshot({ path: popShot });
    shots.push(popShot);
    await comp.close();

    // 3. Inline mode: the top note under each headline.
    await setSettings({ lang, mode: 'inline' });
    await page.reload();
    await page.waitForTimeout(3500);
    const inlineShot = path.join(out, `screenshot-${lang}-3-inline.png`);
    await page.screenshot({ path: inlineShot });
    shots.push(inlineShot);
  }

  // Promo tiles.
  const logo = (await readFile(path.join(root, 'scripts', 'logo.svg'), 'utf8')).replace(/<\?xml[^>]*>/, '');
  const tile = await ctx.newPage();
  for (const [name, w, h, big] of [['promo-small-440x280', 440, 280, false], ['promo-marquee-1400x560', 1400, 560, true]]) {
    await tile.setViewportSize({ width: w, height: h });
    await tile.setContent('<!doctype html><html dir="rtl"><body></body></html>');
    await tile.evaluate(({ w, h, big, icon }) => {
      document.documentElement.innerHTML = `<body style="margin:0;width:${w}px;height:${h}px;display:flex;align-items:center;justify-content:center;gap:${big ? 48 : 22}px;
        background:linear-gradient(135deg,#f7f1e6,#e8dcc8);font-family:'Segoe UI',Arial,sans-serif;color:#2b2118">
        <div style="width:${big ? 220 : 110}px;height:${big ? 220 : 110}px;flex:none">${icon.replace(/width="\d+"/, 'width="100%"').replace(/height="\d+"/, 'height="100%"')}</div>
        <div><div style="font-size:${big ? 92 : 46}px;font-weight:800;line-height:1">אמ;לק</div>
        <div style="font-size:${big ? 52 : 26}px;font-weight:700;margin-top:${big ? 10 : 4}px;color:#5a4126">TL;DR</div>
        <div style="font-size:${big ? 30 : 15}px;margin-top:${big ? 18 : 10}px;white-space:nowrap;line-height:1.35;color:#4a3d30" dir="rtl">הסיפור האמיתי מאחורי הכותרת</div></div></body>`;
    }, { w, h, big, icon: logo });
    const p = path.join(out, `${name}.png`);
    await tile.screenshot({ path: p });
    shots.push(p);
  }
} finally {
  await ctx.close();
  server.close();
}
console.log(shots.map((s) => path.relative(root, s)).join('\n'));
