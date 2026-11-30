// Seeds a local dev server (npm run dev:api) with users, notes and votes.
// Usage: node scripts/seed-dev.mjs [http://localhost:8787]
const BASE = (process.argv[2] ?? 'http://localhost:8787') + '/api/v1';

async function call(path, { token, device, body, method } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  if (device) headers['X-TLDR-Device'] = device;
  const res = await fetch(BASE + path, { method: method ?? (body ? 'POST' : 'GET'), headers, body: body && JSON.stringify(body), redirect: 'manual' });
  return res;
}

async function user(name) {
  const res = await call(`/auth/dev/start?client=ext&user=${name}&redirect=${encodeURIComponent('https://seed.chromiumapp.org/')}`);
  const token = decodeURIComponent(res.headers.get('location').split('#token=')[1]);
  await call('/auth/nickname', { token, body: { nickname: name } });
  return token;
}

const notes = [
  ['dana', 'https://www.ynet.co.il/news/article/seed001', 'לא תאמינו מה הוא עשה ברגע שירד מהמטוס', 'clickbait', 'הוא חיבק את אמא שלו.'],
  ['yoni', 'https://www.ynet.co.il/news/article/seed001', 'לא תאמינו מה הוא עשה ברגע שירד מהמטוס', 'misleading', 'זה קרה ב־2019, לא השבוע.'],
  ['yoni', 'https://www.mako.co.il/news-health/Article-seed002.htm', 'מחקר חדש: קפה מרפא סרטן', 'misleading', 'המחקר נעשה על 12 עכברים, לא על בני אדם.'],
  ['noa', 'https://www.maariv.co.il/news/israel/Article-seed003', 'הסוד שחברות הסלולר לא רוצות שתדעו', 'clickbait', 'אפשר לבקש החזר על חיובים כפולים. זה הכול.'],
  ['sam', 'https://www.bbc.co.uk/news/seed004', 'Scientists stunned by what they found under the ice', 'clickbait', 'A layer of ancient bacteria, already reported in 2021.'],
  ['dana', 'https://www.cnn.com/2026/11/30/seed005', 'This one trick will cut your bills in half', 'clickbait', 'Switch to an annual plan. Saves about 15%, not 50%.'],
];

const tokens = {};
for (const n of ['dana', 'yoni', 'noa', 'sam', 'lior', 'maya']) tokens[n] = await user(n);
const ids = [];
for (const [who, url, title, type, body] of notes) {
  const res = await call('/comments', { token: tokens[who], body: { url, title, type, body } });
  const data = await res.json();
  ids.push(data.comment?.id);
}
const votes = [
  [0, ['yoni', 'noa', 'sam', 'lior', 'maya'], 1],
  [1, ['dana', 'noa'], 1],
  [1, ['lior'], -1],
  [2, ['dana', 'noa', 'lior'], 1],
  [3, ['yoni', 'maya'], 1],
  [4, ['dana'], 1],
  [5, ['sam', 'yoni'], 1],
];
for (const [i, voters, value] of votes) {
  for (const v of voters) await call(`/comments/${ids[i]}/vote`, { method: 'PUT', token: tokens[v], body: { value } });
}
console.log(`Seeded ${ids.filter(Boolean).length} notes. Dev sign-in tokens are not printed; use the dev sign-in button.`);
