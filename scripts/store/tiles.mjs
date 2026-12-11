// Store promo tiles (440×280 and 1400×560), on the website's hero background.
//   node scripts/store/tiles.mjs
// Needs nothing running. Writes PNGs to extension/store-assets/.
import { readFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const root = path.resolve(import.meta.dirname, '../..');
const out = path.join(root, 'extension', 'store-assets');
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';

const TILES = [
  // bgX: where the background sits. The small tile is too small for the tagline, so it shows just the names.
  { name: 'promo-small-440x280', w: 440, h: 280, s: 0.5, bgX: '-120px', tagline: false },
  { name: 'promo-marquee-1400x560', w: 1400, h: 560, s: 1, bgX: 'left', tagline: true },
];

export async function renderTiles(browser) {
  await mkdir(out, { recursive: true });
  const logo = (await readFile(path.join(root, 'scripts', 'logo.svg'), 'utf8'))
    .replace(/<\?xml[^>]*>/, '')
    .replace(/width="\d+"/, 'width="100%"')
    .replace(/height="\d+"/, 'height="100%"');
  // The listing is Hebrew-first, so the tile is right-to-left: papers on the left, text on the right,
  // the same as the Hebrew hero.
  const bg = (await readFile(path.join(root, 'web', 'public', 'hero-bg-he.webp'))).toString('base64');
  const page = await browser.newPage();
  const files = [];
  for (const { name, w, h, s, bgX, tagline } of TILES) {
    await page.setViewportSize({ width: w, height: h });
    await page.setContent(`<!doctype html><html dir="rtl" lang="he"><head><style>
      body { margin: 0; width: ${w}px; height: ${h}px; position: relative; overflow: hidden; font-family: 'Segoe UI', Arial, sans-serif; color: #2b2118;
        background: #f6efe3 url(data:image/webp;base64,${bg}) ${bgX} center / auto 100% no-repeat; }
      /* Wash behind the text so it reads cleanly over the paper edges. */
      body::before { content: ""; position: absolute; inset: 0;
        background: linear-gradient(to left, rgba(247,241,230,.97) 0%, rgba(247,241,230,.9) 45%, rgba(247,241,230,0) 72%); }
      .content { position: absolute; inset-block: 0; right: ${Math.round(80 * s)}px; display: flex; align-items: center; gap: ${Math.round(40 * s)}px; }
      .logo { width: ${Math.round(200 * s)}px; height: ${Math.round(200 * s)}px; flex: none; filter: drop-shadow(0 ${Math.round(10 * s)}px ${Math.round(24 * s)}px rgba(60,40,20,.3)); }
      .name { font-size: ${Math.round(96 * s)}px; font-weight: 800; line-height: 1; }
      .en { font-size: ${Math.round(52 * s)}px; font-weight: 700; margin-top: ${Math.round(10 * s)}px; color: #5a4126; direction: ltr; text-align: right; }
      .tag { font-size: ${Math.round(32 * s)}px; margin-top: ${Math.round(20 * s)}px; white-space: nowrap; color: #4a3d30; }
    </style></head><body>
      <div class="content">
        <div class="logo">${logo}</div>
        <div><div class="name">אמ;לק</div><div class="en">TL;DR</div>${tagline ? '<div class="tag">הסיפור האמיתי מאחורי הכותרת</div>' : ''}</div>
      </div>
    </body></html>`);
    await page.evaluate(() => document.fonts.ready);
    const file = path.join(out, `${name}.png`);
    await page.screenshot({ path: file });
    files.push(file);
  }
  await page.close();
  return files;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const browser = await chromium.launch({ executablePath: EDGE });
  try {
    const files = await renderTiles(browser);
    console.log(files.map((f) => path.relative(root, f)).join('\n'));
  } finally {
    await browser.close();
  }
}
