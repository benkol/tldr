// End-to-end check of the real extension against a local dev server.
//   1. npm run dev:api                (API + site on :8787, local D1)
//   2. node scripts/seed-dev.mjs      (once, on a fresh local DB)
//   3. node scripts/e2e.mjs           (builds the dev extension, drives Edge or Chrome)
import { createHash } from 'node:crypto';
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
  await page.waitForTimeout(4500); // filter download, lookups, the delayed feed item and swapped cards
  const badgeIn = async (id) => page.locator(`[data-tldr-for="${id}"]`).count();
  const marker = (id) => page.locator(`[data-tldr-for="${id}"]`);
  check((await badgeIn('a1')) === 1, 'badge on ynet link despite utm/fbclid params');
  check((await badgeIn('a2')) === 1, 'badge on Facebook-wrapped mako link');
  check((await badgeIn('a3')) === 0, 'no badge on a link without notes');
  check((await badgeIn('a4')) === 0, 'no badge on an image-only link');
  check((await badgeIn('a5')) === 1, 'badge on a link added later (infinite feed)');
  check((await badgeIn('a13')) === 1, 'badge appears when a card is swapped to an article with notes');
  check((await page.evaluate(() => window.a14HadMarker)) && (await badgeIn('a14')) === 0, 'badge goes away when a card is swapped to an article without notes');
  check((await badgeIn('a17')) === 1, 'badge on a t.co link whose tooltip holds the address');
  check((await badgeIn('a18')) === 0, 'no badge on a t.co link that does not say where it leads');
  const badgeLabel = await marker('a1').locator('.badge').getAttribute('aria-label');
  check(/2/.test(badgeLabel ?? '') && !(await marker('a1').locator('.badge').textContent())?.trim(), `badge is just the icon, count in its label ("${badgeLabel}")`);

  // --- icon colour: the top note's type (a1 has both types, clickbait on top; a2 is misleading) ---
  const iconColor = (id) => marker(id).locator('.badge stop').first().getAttribute('stop-color');
  check((await iconColor('a1')) === '#a5814f', 'icon is bronze when the top note says clickbait');
  check((await iconColor('a2')) === '#d93a2f', 'icon is red when the top note says misleading');
  const mislabel = await marker('a2').locator('.badge').getAttribute('title');
  check(/^(Misleading|מטעה) · /.test(mislabel ?? ''), `hover text names the type ("${mislabel}")`);
  const both = await marker('a1').locator('.badge').getAttribute('title');
  check(/^(Clickbait, Misleading|קליקבייט, מטעה) · /.test(both ?? ''), `hover text names both types, top one first ("${both}")`);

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

  // Below the fold, and markers off screen are hidden, so scroll there first.
  await page.evaluate(() => scrollBy(0, document.querySelector('#a12').getBoundingClientRect().top - 200));
  await page.waitForTimeout(600);
  const cut = await page.evaluate(() => {
    const m = document.querySelector('[data-tldr-for="a12"]');
    return { clamp: document.querySelector('#a12 .clamp').getBoundingClientRect().toJSON(), marker: m.getBoundingClientRect().toJSON(), vis: getComputedStyle(m).visibility };
  });
  check(cut.vis === 'visible' && cut.marker.bottom <= cut.clamp.bottom && midY(cut.marker) > midY(cut.clamp),
    'marker of a headline cut off with "…" sits on its last visible line');
  await page.evaluate(() => scrollTo(0, 0));
  await page.waitForTimeout(300);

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
  // A new article every run, so only the extension's own memory of the note can find it.
  const fresh = `e2e${Date.now()}`;
  await page.goto(`${FIX}/home.html?fresh=${fresh}`);
  await page.locator('#a15').scrollIntoViewIfNeeded();
  await page.waitForTimeout(2000);
  check((await badgeIn('a15')) === 0, 'no badge on a new article');
  await send({ type: 'post', url: `${FIX}/news/article/${fresh}`, title: 'כתבה חדשה', commentType: 'clickbait', body: 'הערה ראשונה על כתבה חדשה.' });
  await page.waitForTimeout(1500);
  check((await badgeIn('a15')) === 1, "author sees the new note's badge on a page that was already open");
  // The browser stops an idle background worker, which used to lose the note until the next filter refresh.
  const cdp = await context.newCDPSession(page);
  const { targetInfos } = await cdp.send('Target.getTargets');
  const worker = targetInfos.find((x) => x.type === 'service_worker' && x.url.includes(extId));
  if (worker) await cdp.send('Target.closeTarget', { targetId: worker.targetId });
  check(Boolean(worker), 'background worker stopped');
  await page.reload();
  await page.waitForTimeout(2500);
  check((await badgeIn('a15')) === 1, "the new note's badge survives the background worker being stopped");

  // --- someone else's note: found once the saved filter is a few minutes old, not after 15 ---
  const staleFilter = () => ext.evaluate(async () => {
    const { filterStore } = await chrome.storage.local.get('filterStore');
    const bytes = Uint8Array.from(atob(filterStore.data), (c) => c.charCodeAt(0)).fill(0, 12); // no articles
    await chrome.storage.local.set({ localHits: {}, filterStore: { data: btoa(String.fromCharCode(...bytes)), etag: '"old"', fetchedAt: Date.now() - 4 * 60_000 } });
  });
  await page.goto('about:blank');
  await staleFilter();
  const again = (await cdp.send('Target.getTargets')).targetInfos.find((x) => x.type === 'service_worker' && x.url.includes(extId));
  if (again) await cdp.send('Target.closeTarget', { targetId: again.targetId });
  await page.goto(`${FIX}/home.html`);
  await page.waitForTimeout(3000);
  check((await badgeIn('a1')) === 1, 'a 4-minute-old filter is refreshed before links are checked');

  // --- popup: Post stays off until a headline type is picked ---
  const popup = await context.newPage();
  // Opened as a tab, the popup would find itself as the active tab, so point it at an article instead.
  await popup.addInitScript((url) => {
    chrome.tabs.query = async () => [{ id: -1, url, title: 'כתבה' }];
  }, `${FIX}/news/article/popup${Date.now()}`);
  await popup.goto(`chrome-extension://${extId}/popup.html`);
  const postBtn = popup.locator('form button[type=submit]');
  await postBtn.waitFor();
  check(await postBtn.isDisabled(), 'Post is disabled when the popup opens');
  await popup.locator('form textarea').fill('הערה מהחלון.');
  check(await postBtn.isDisabled(), 'Post stays disabled with text but no headline type');
  await popup.screenshot({ path: path.join(os.tmpdir(), 'tldr-e2e-popup.png') });
  await popup.locator('.type-opt').first().click();
  check(await postBtn.isEnabled(), 'picking a headline type enables Post');
  await postBtn.click();
  await popup.locator('form').waitFor({ state: 'detached' });
  check((await popup.locator('.tl-body').textContent()) === 'הערה מהחלון.', 'note posted from the popup');
  await popup.close();

  // --- the clicked headline: remembered on click, shown in the popup, posted unless removed ---
  const clickedPath = `/news/article/clicked${Date.now()}`;
  const feed = await context.newPage();
  await feed.goto(`${FIX}/home.html`);
  await feed.evaluate((href) => {
    document.addEventListener('click', (e) => e.target.closest('.t') && !e.target.closest('#c-go') && e.preventDefault());
    document.body.insertAdjacentHTML('afterbegin', `
      <a class="t" id="c-go" href="${href}?utm_source=x"><span>חדשות</span><h2>לא תאמינו מה קרה בסוף</h2></a>
      <a class="t" id="c-card" href="${href}-card"><div style="font-size:12px">YNET.CO.IL</div><div style="font-size:17px">הכותרת <b>הגדולה</b> של הכרטיס</div><div style="font-size:14px">תיאור ארוך הרבה יותר מהכותרת, שמופיע מתחתיה באותיות קטנות</div></a>
      <article><h3>הכותרת של הכרטיס כולו</h3><a class="t" id="c-more" href="${href}-more">קראו עוד</a></article>
      <a class="t" id="c-short" href="${href}-short">קראו עוד</a>
      <a class="t" id="c-tco" href="https://t.co/fixture003" title="${location.origin}${href}-tco">הכותרת של קישור מקוצר</a>
      <a class="t" id="c-address" href="https://t.co/fixture004" title="${location.origin}${href}-address">ynet.co.il/news/article/clic…</a>`);
  }, clickedPath);
  const remembered = (suffix) => send({ type: 'clickedTitle', urls: [`${FIX}${clickedPath}${suffix}`] }).then((r) => r.data);
  for (const id of ['c-card', 'c-more', 'c-short', 'c-tco', 'c-address']) await feed.locator(`#${id}`).click();
  await feed.waitForTimeout(300);
  check((await remembered('-card')) === 'הכותרת הגדולה של הכרטיס', 'link preview: takes the headline, not the longer description');
  check((await remembered('-more')) === 'הכותרת של הכרטיס כולו', '"Read more" link: takes its card\'s headline');
  check((await remembered('-short')) === null, '"Read more" link without a card: nothing remembered');
  check((await remembered('-tco')) === 'הכותרת של קישור מקוצר', "t.co link: headline remembered under the article's own address");
  check((await remembered('-address')) === null, 'link that only shows an address: nothing remembered');
  await feed.locator('#c-go').click(); // really leaves the page
  await feed.waitForURL(`**${clickedPath}*`);
  await feed.waitForTimeout(300);
  check((await remembered('')) === 'לא תאמינו מה קרה בסוף', 'headline remembered when the click leaves the page');
  await feed.close();

  const openPopup = async (suffix) => {
    const p = await context.newPage();
    await p.addInitScript((url) => {
      chrome.tabs.query = async () => [{ id: -1, url, title: 'כותרת העמוד' }];
    }, `${FIX}${clickedPath}${suffix}`);
    await p.goto(`chrome-extension://${extId}/popup.html`);
    await p.locator('form button[type=submit]').waitFor();
    return p;
  };
  const postFrom = async (p, body) => {
    await p.locator('.type-opt').first().click();
    await p.locator('form textarea').fill(body);
    await p.locator('form button[type=submit]').click();
    await p.locator('form').waitFor({ state: 'detached' });
    await p.close();
  };
  const kept = await openPopup('');
  check((await kept.locator('.clicked-title').textContent()) === 'לא תאמינו מה קרה בסוף', 'popup shows the clicked headline');
  await kept.screenshot({ path: path.join(os.tmpdir(), 'tldr-e2e-clicked.png') });
  await postFrom(kept, `נשמרה ${clickedPath}`);
  const removed = await openPopup('-card');
  await removed.locator('.clicked .link').click();
  check((await removed.locator('.clicked').count()) === 0 && (await remembered('-card')) === null, 'removing the headline forgets it');
  await postFrom(removed, `הוסרה ${clickedPath}`);
  const { comments: posted } = await (await fetch(`${API}/api/v1/comments?q=${encodeURIComponent(clickedPath)}`)).json();
  const saved = (word) => posted.find((c) => c.body.startsWith(word));
  check(saved('נשמרה')?.clickedTitle === 'לא תאמינו מה קרה בסוף', 'clicked headline saved with the note');
  check(Boolean(saved('הוסרה')) && saved('הוסרה').clickedTitle === null, 'removed headline is not sent');
  const all = await context.newPage();
  await all.goto(`${API}/comments/?q=${encodeURIComponent(clickedPath)}`);
  await all.locator('.comment .article').first().waitFor();
  check((await all.locator('.comment').allTextContents()).filter((x) => x.includes('לא תאמינו מה קרה בסוף')).length === 1, 'comments page shows the clicked headline');
  await all.screenshot({ path: path.join(os.tmpdir(), 'tldr-e2e-comments.png') });
  await all.close();

  // --- AI answers, with a stand-in for Google's service ---
  const aiArticle = await context.newPage();
  await aiArticle.goto(`${FIX}/ai-article.html`);
  await aiArticle.bringToFront();
  const [{ id: aiTab }] = await ext.evaluate(() => chrome.tabs.query({ active: true, currentWindow: true }));
  const openAiPopup = async () => {
    const p = await context.newPage();
    await p.addInitScript(({ id, url }) => {
      chrome.tabs.query = async () => [{ id, url, title: '' }];
    }, { id: aiTab, url: aiArticle.url() });
    await p.goto(`chrome-extension://${extId}/popup.html`);
    await p.locator('form button[type=submit]').waitFor();
    return p;
  };
  const off = await openAiPopup();
  check((await off.locator('.ai-btn').count()) === 0, 'AI: off by default, no button in the popup');
  await off.close();

  const KEY = 'e2e-good-key';
  const asked = [];
  let replies = [];
  const answerWith = (answer) => ({ status: 200, json: { candidates: [{ content: { parts: [{ text: JSON.stringify(answer) }] } }] } });
  await context.route('https://generativelanguage.googleapis.com/**', (route) => {
    const req = route.request();
    const key = req.headers()['x-goog-api-key'];
    if (key !== KEY) return route.fulfill({ status: 400, json: { error: { details: [{ reason: 'API_KEY_INVALID' }] } } });
    if (req.method() === 'GET') return route.fulfill({ json: {} });
    asked.push({ url: req.url(), body: req.postDataJSON() });
    return route.fulfill(replies.shift());
  });
  const options = await context.newPage();
  await options.goto(`chrome-extension://${extId}/options.html`);
  check((await options.locator('#ai').inputValue()) === '', 'AI: Disabled is selected in settings');
  await options.locator('#ai').selectOption('gemini');
  const noKey = await openAiPopup();
  check((await noKey.locator('.ai-btn').count()) === 0, 'AI: no button until a key is connected');
  await noKey.close();
  const keyInput = options.locator('.ai-connection input');
  for (const [lang, name] of [['he', 'he'], ['en', 'en']]) {
    await options.locator('select').first().selectOption(lang);
    await options.waitForFunction((l) => document.documentElement.lang === l, lang);
    for (const id of ['gemini', 'openrouter', 'openai', 'claude', 'grok']) {
      await options.locator('#ai').selectOption(id);
      const how = options.locator('.how-to');
      await how.locator(`a[href*="${{ gemini: 'aistudio', openrouter: 'openrouter', openai: 'openai', claude: 'claude', grok: 'x.ai' }[id]}"]`).first().waitFor({ state: 'attached' });
      await how.locator('summary').click();
      const steps = await how.locator('li').allTextContents();
      check(steps.length >= 4 && !steps.some((s) => /[[\]]|https:/.test(s)) && (await how.locator('li').first().isVisible()), `AI: steps for connecting ${id} (${name})`);
      await options.screenshot({ path: path.join(os.tmpdir(), `tldr-e2e-how-${id}-${name}.png`), fullPage: true });
    }
  }
  await options.locator('#ai').selectOption('gemini');
  await options.locator('.how-to a[href*="aistudio"]').first().waitFor({ state: 'attached' });
  await keyInput.fill('wrong');
  await keyInput.press('Enter');
  await options.locator('.ai-connection .error').waitFor();
  check((await keyInput.count()) === 1, 'AI: a wrong key is refused');
  await options.screenshot({ path: path.join(os.tmpdir(), 'tldr-e2e-ai-options.png'), fullPage: true });
  await keyInput.fill(KEY);
  await keyInput.press('Enter');
  await keyInput.waitFor({ state: 'detached' });
  check(!JSON.stringify(await ext.evaluate(() => chrome.storage.local.get())).includes(KEY), "AI: the key is not in the storage that web pages' scripts can read");

  const ai = await openAiPopup();
  const box = ai.locator('form textarea');
  await box.fill('טיוטה שלי');
  replies = [{ status: 503, json: {} }, answerWith({ fact: 'x', verdict: 'clickbait', short: 'נקניקיות' })];
  const spinner = () => ai.locator('.ai-btn').evaluate((b) => getComputedStyle(b, '::after').animationName);
  await ai.locator('.ai-btn').click();
  // The first reply is "busy", so there's a second of waiting to look at.
  const spinning = await spinner();
  const round = await ai.locator('.ai-btn').evaluate((b) => { const s = getComputedStyle(b, '::after'); return s.width === s.height; });
  await ai.locator('.type-opt').first().click();
  const locked = (await box.isDisabled()) && (await ai.locator('form button[type=submit]').isDisabled());
  await ai.locator('.types input:checked').evaluate((i) => { i.checked = false; i.dispatchEvent(new Event('change')); });
  await ai.screenshot({ path: path.join(os.tmpdir(), 'tldr-e2e-ai-thinking.png') });
  await ai.locator('.ai-status .link').waitFor();
  check(locked && (await box.isEnabled()), 'AI: the text box and the post button are locked while it works');
  check(round && spinning === 'ai-spin' && (await spinner()) === 'none', 'AI: a round spinner shows until the answer arrives');
  check((await box.inputValue()) === 'נקניקיות' && asked.length === 2, 'AI: fills the box, trying again when the service is busy');
  check((await ai.locator('.types input:checked').count()) === 0 && (await ai.locator('form button[type=submit]').isDisabled()), 'AI: the headline type is left to the user');
  const sent = asked[1].body.contents[0].parts[0].text;
  check(['<headline>\nהמאכל הפופולרי', 'מחקר חדש בדק', 'של נקניקיות קשורה', 'חמשת אלפים'].every((x) => sent.includes(x)), 'AI: gets the headline, the line under it and the article');
  check(!['תפריט', 'קראו גם', 'מוסתר', 'תגובת גולש'].some((x) => sent.includes(x)), 'AI: does not get menus, links, hidden text or comments');
  check(!asked[1].url.includes(KEY) && !sent.includes(FIX), "AI: the key and the page's address are not in the request's address or text");
  await ai.screenshot({ path: path.join(os.tmpdir(), 'tldr-e2e-ai-popup.png') });
  await ai.locator('.ai-status .link').click();
  check((await box.inputValue()) === 'טיוטה שלי', "AI: undo brings back the user's text");
  for (const [reply, label] of [
    [answerWith({ fact: '', verdict: 'unknown', short: '' }), 'no answer found'],
    [{ status: 429, json: {} }, 'usage limit'],
  ]) {
    replies = [reply];
    await ai.locator('.ai-btn').click();
    await ai.locator('.ai-status.error').waitFor();
    check((await box.inputValue()) === 'טיוטה שלי', `AI: ${label} shows a message and keeps the text (${await ai.locator('.ai-status').textContent()})`);
  }
  const postAi = async (p, edit) => {
    replies = [answerWith({ fact: 'x', verdict: 'clickbait', short: 'נקניקיות' })];
    await p.locator('.ai-btn').click();
    await p.locator('.ai-status .link').waitFor();
    await edit(p.locator('form textarea'));
    await p.locator('.type-opt').first().click();
    await p.locator('form button[type=submit]').click();
    await p.locator('.tl-item').waitFor();
  };
  // The label follows where the text came from: typed anew after clearing the box, it's the user's own.
  await postAi(ai, async (b) => { await b.fill(''); await b.fill('כתבתי לבד'); });
  check((await ai.locator('.tl-ai').count()) === 0, 'AI: no label on text typed after clearing the answer');
  ai.on('dialog', (d) => d.accept());
  await ai.locator('.tl-link').last().click();
  await ai.locator('form textarea').waitFor();
  await postAi(ai, (b) => b.fill('נקניקיות, לפי מחקר'));
  check((await ai.locator('.tl-item .tl-ai').count()) === 1, 'AI: a comment that started from an answer is labelled');
  await ai.screenshot({ path: path.join(os.tmpdir(), 'tldr-e2e-ai-label.png') });
  const site1 = await context.newPage();
  await site1.goto(`${API}/comments/`);
  await site1.locator('.comment').first().waitFor();
  check((await site1.locator('.comment').first().locator('.ai-label').count()) === 1, 'AI: the label shows on the website');
  await site1.screenshot({ path: path.join(os.tmpdir(), 'tldr-e2e-ai-site.png') });
  await site1.close();
  await ai.locator('.tl-link').last().click(); // delete, so the next run can post again
  await ai.locator('form textarea').waitFor();
  await ai.close();
  await options.locator('.ai-connection button').last().click();
  await keyInput.waitFor();

  for (const [id, host, reply, header] of [
    ['openai', 'api.openai.com', { output: [{ type: 'reasoning' }, { type: 'message', content: [{ type: 'output_text', text: '{"fact":"x","verdict":"clickbait","short":"נקניקיות"}' }] }] }, 'authorization'],
    ['claude', 'api.anthropic.com', { content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: '{"fact":"x","verdict":"clickbait","short":"נקניקיות"}' }] }, 'x-api-key'],
    ['grok', 'api.grok.com', { output: [{ type: 'reasoning' }, { type: 'message', content: [{ type: 'output_text', text: '{"fact":"x","verdict":"clickbait","short":"נקניקיות"}' }] }] }, 'authorization'],
  ]) {
    const calls = [];
    await context.route(`https://${host}/**`, (route) => {
      const req = route.request();
      calls.push({ key: req.headers()[header], body: req.postData() ?? '' });
      return route.fulfill({ json: req.method() === 'GET' ? {} : reply });
    });
    await options.locator('#ai').selectOption(id);
    await keyInput.waitFor();
    await keyInput.fill(KEY);
    await keyInput.press('Enter');
    await keyInput.waitFor({ state: 'detached' });
    const p = await openAiPopup();
    await p.locator('.ai-btn').click();
    await p.locator('.ai-status .link').waitFor();
    check((await p.locator('form textarea').inputValue()) === 'נקניקיות' && calls.length === 2 && calls.every((c) => c.key?.endsWith(KEY)) && calls[1].body.includes('נקניקיות'), `AI: ${id} answers with its own key`);
    await p.close();
  }
  await options.locator('.ai-connection button').last().click();
  await keyInput.waitFor();

  // OpenRouter: a stand-in for its sign-in window, which the browser opens outside the test's reach.
  let freeTier = true;
  const orCalls = [];
  let exchange;
  await context.route('https://openrouter.ai/api/v1/**', (route) => {
    const req = route.request();
    if (req.url().endsWith('/auth/keys')) {
      exchange = req.postDataJSON();
      return route.fulfill({ json: { key: KEY } });
    }
    if (req.headers().authorization !== `Bearer ${KEY}`) return route.fulfill({ status: 401, json: {} });
    if (req.url().endsWith('/key')) return route.fulfill({ json: { data: { is_free_tier: freeTier } } });
    orCalls.push(req.postDataJSON());
    if (freeTier && orCalls.length === 1) return route.fulfill({ status: 429, json: { error: { metadata: { raw: 'model is temporarily rate-limited upstream' } } } });
    const content = freeTier ? '**fact:** x\n\nverdict: clickbait\n\nshort: לפי אח"מ: עד 16 ק"מ' : '{"fact":"x","verdict":"clickbait","short":"נקניקיות"}';
    return route.fulfill({ json: { choices: [{ message: { content } }] } });
  });
  const signInWith = (mode) => options.evaluate((m) => {
    chrome.identity.launchWebAuthFlow = async ({ url }) => {
      window.authUrl = url;
      if (m === 'close') throw new Error('The user did not approve access.');
      const q = new URL(url).searchParams;
      return `${q.get('callback_url')}?code=c1&state=${m === 'forged' ? 'x' : q.get('state')}`;
    };
  }, mode);
  await options.locator('#ai').selectOption('openrouter');
  const connectOr = options.locator('.ai-connection button.primary');
  for (const mode of ['close', 'forged']) {
    await signInWith(mode);
    await connectOr.click();
    await options.locator('.ai-connection .error').waitFor();
    check(exchange === undefined && (await connectOr.isEnabled()), `AI: OpenRouter sign-in, ${mode === 'close' ? 'window closed' : 'reply to another request'}: not connected`);
  }
  await options.screenshot({ path: path.join(os.tmpdir(), 'tldr-e2e-ai-openrouter.png'), fullPage: true });
  await signInWith('ok');
  await connectOr.click();
  await connectOr.waitFor({ state: 'detached' });
  const authQ = new URL(await options.evaluate(() => window.authUrl)).searchParams;
  check(authQ.get('callback_url') === `https://${extId}.chromiumapp.org/` && authQ.get('code_challenge') === createHash('sha256').update(exchange.code_verifier).digest('base64url'), 'AI: OpenRouter sign-in returns to the extension, and only it can use the code');
  for (const free of [true, false]) {
    freeTier = free;
    const p = await openAiPopup();
    await p.locator('.ai-btn').click();
    await p.locator('.ai-status .link').waitFor();
    check((await p.locator('form textarea').inputValue()) === (free ? 'לפי אח"מ: עד 16 ק"מ' : 'נקניקיות') && orCalls.length === (free ? 2 : 3) && orCalls.at(-1).models.every((m) => /free$/.test(m)) === free, `AI: OpenRouter ${free ? 'without credit uses only free models, tries again when busy and keeps quote marks' : 'with credit uses the tested model'}`);
    await p.close();
  }
  await options.locator('.ai-connection button').last().click();
  await connectOr.waitFor();
  const gone = await openAiPopup();
  check((await gone.locator('.ai-btn').count()) === 0, 'AI: removing the key removes the button');
  for (const p of [gone, options, aiArticle]) await p.close();

  const signIn = await send({ type: 'signIn', provider: 'dev', devUser: `e2e-${Date.now()}` });
  check(signIn.ok && signIn.data.signedIn, `dev sign-in through identity.launchWebAuthFlow${signIn.ok ? '' : ` (${signIn.error})`}`);
  const nick = `e2e_${Date.now() % 100000}`;
  const named = await send({ type: 'nickname', nickname: nick });
  check(named.ok && named.data.me.nickname === nick, 'nickname saved');
  const profile = await (await fetch(`${API}/api/v1/users/${nick}`)).json();
  check(profile.comments?.some((c) => c.body === 'לבטל את המנוי לטלוויזיה. זה הטריק.'), 'anonymous note moved to the account');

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

  // --- off on the TL;DR website: by the extension's own check, and by the page's data-tldr for older versions ---
  const markers = '[data-tldr]:not(body):not([data-tldr="layer"])';
  const site = await context.newPage();
  await site.addInitScript(() => addEventListener('DOMContentLoaded', () => document.body.removeAttribute('data-tldr')));
  await site.goto(`${API}/comments/`);
  await site.waitForSelector('.comment .article a');
  await site.waitForTimeout(2000);
  check((await site.locator(markers).count()) === 0, 'no badges on the TL;DR website');
  await site.close();
  const marked = await context.newPage();
  await marked.route('**/home.html', async (route) => {
    const html = await readFile(path.join(root, 'scripts', 'fixtures', 'home.html'), 'utf8');
    await route.fulfill({ contentType: 'text/html; charset=utf-8', body: html.replace('<body', '<body data-tldr') });
  });
  await marked.goto(`${FIX}/home.html`);
  await marked.waitForTimeout(2000);
  check((await marked.locator('body[data-tldr] a').count()) > 0 && (await marked.locator(markers).count()) === 0, 'no badges on a page marked data-tldr');
  await marked.close();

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
