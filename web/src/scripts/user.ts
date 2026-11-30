import { t, type UserComment } from '@tldr/shared';
import { el } from '@tldr/shared/dom';
import { ApiFail, api, articleLink, commentMeta, commentTypes, lang, message } from './common';

const out = document.getElementById('profile')!;
const L = lang();

interface Profile {
  user: { nickname: string; createdAt: number; score: number; comments: number };
  comments: UserComment[];
}

(async () => {
  const nick = new URLSearchParams(location.search).get('n');
  if (!nick) return out.replaceChildren(message(t(L, 'userNotFound')));
  try {
    const [p, types] = await Promise.all([api<Profile>(`/users/${encodeURIComponent(nick)}`), commentTypes()]);
    document.title = `${p.user.nickname} · ${t(L, 'appName')}`;
    const joined = new Intl.DateTimeFormat(L, { year: 'numeric', month: 'long' }).format(p.user.createdAt);
    out.replaceChildren(
      el('h1', null, el('bdi', null, p.user.nickname)),
      el('p', { class: 'muted' }, `${t(L, 'memberSince', { date: joined })} · ${t(L, 'score')}: ${p.user.score} · ${t(L, 'comments')}: ${p.user.comments}`),
      el(
        'div',
        { class: 'card' },
        p.comments.length
          ? p.comments.map((c) => el('div', { class: 'comment' }, commentMeta(c, types), el('p', { class: 'body', dir: 'auto' }, c.body), articleLink(c)))
          : message(t(L, 'emptyBoard')),
      ),
    );
  } catch (e) {
    out.replaceChildren(message(e instanceof ApiFail && e.status === 404 ? t(L, 'userNotFound') : t(L, 'error'), 'error'));
  }
})();
