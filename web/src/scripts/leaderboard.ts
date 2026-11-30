import { countryLabel, t, type LeaderboardRow } from '@tldr/shared';
import { el } from '@tldr/shared/dom';
import { api, href, lang, message } from './common';

const tabs = document.getElementById('tabs')!;
const out = document.getElementById('board')!;
const L = lang();

async function show(country: string) {
  for (const b of tabs.querySelectorAll('button')) b.setAttribute('aria-selected', String(b.dataset.country === country));
  history.replaceState(null, '', `?country=${country}`);
  out.replaceChildren(message(t(L, 'loading')));
  try {
    const { rows } = await api<{ rows: LeaderboardRow[] }>(`/leaderboard?country=${country}`);
    if (!rows.length) return out.replaceChildren(message(t(L, 'emptyBoard')));
    out.replaceChildren(
      el(
        'table',
        null,
        el('thead', null, el('tr', null, el('th', { class: 'rank' }, t(L, 'rank')), el('th', null, t(L, 'user')), el('th', { class: 'num' }, t(L, 'comments')), el('th', { class: 'num' }, t(L, 'score')))),
        el(
          'tbody',
          null,
          rows.map((r) =>
            el(
              'tr',
              null,
              el('td', { class: 'rank' }, String(r.rank)),
              el('td', null, el('a', { href: href(`/user/?n=${encodeURIComponent(r.nickname)}`) }, el('bdi', null, r.nickname))),
              el('td', { class: 'num' }, String(r.comments)),
              el('td', { class: 'num' }, String(r.score)),
            ),
          ),
        ),
      ),
    );
  } catch {
    out.replaceChildren(message(t(L, 'error'), 'error'));
  }
}

(async () => {
  let countries = ['ALL', 'IL'];
  try {
    const res = await api<{ countries: string[] }>('/leaderboard/countries');
    countries = [...new Set(['ALL', 'IL', ...res.countries])];
  } catch {
    /* keep defaults */
  }
  tabs.replaceChildren(
    ...countries.map((c) => {
      const b = el('button', { class: 'tab', type: 'button', role: 'tab', 'aria-selected': 'false' }, countryLabel(L, c));
      b.dataset.country = c;
      b.addEventListener('click', () => void show(c));
      return b;
    }),
  );
  const wanted = new URLSearchParams(location.search).get('country')?.toUpperCase();
  void show(wanted && countries.includes(wanted) ? wanted : 'IL');
})();
