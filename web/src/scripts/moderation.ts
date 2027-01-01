import { t, typeLabel } from '@tldr/shared';
import { el } from '@tldr/shared/dom';
import { ApiFail, aiLabel, api, clickedHeadline, commentTypes, lang, message } from './common';

const out = document.getElementById('moderation')!;
const L = lang();

interface ReportRow {
  id: string;
  type: string;
  body: string;
  status: 'visible' | 'hidden';
  score: number;
  reports: number;
  created_at: number;
  nickname: string | null;
  normalized_url: string;
  title: string | null;
  clicked_title: string | null;
  ai: number;
  reasons: string | null;
}

async function act(path: string, body: unknown = {}) {
  try {
    await api(path, { body });
    void load();
  } catch {
    alert(t(L, 'error'));
  }
}

async function load() {
  out.replaceChildren(message(t(L, 'loading')));
  try {
    const [{ reports }, types] = await Promise.all([api<{ reports: ReportRow[] }>('/admin/reports'), commentTypes()]);
    if (!reports.length) return out.replaceChildren(message(t(L, 'emptyBoard')));
    out.replaceChildren(
      el(
        'div',
        { class: 'card' },
        reports.map((r) => {
          const reasons = (r.reasons ?? '').split(',').filter(Boolean);
          const counts = [...new Set(reasons)].map((x) => `${t(L, `reportReason_${x as 'spam'}`)} ×${reasons.filter((y) => y === x).length}`);
          return el(
            'div',
            { class: 'comment' },
            el(
              'div',
              { class: 'meta' },
              el('span', { class: `chip ${r.type}` }, typeLabel(L, r.type, types)),
              aiLabel(r.ai === 1),
              el('bdi', null, r.nickname ?? t(L, 'anonymous')),
              el('span', null, `· ${t(L, 'reports')}: ${r.reports}`),
              r.status === 'hidden' ? el('span', { class: 'chip', style: { background: 'var(--muted)' } }, t(L, 'status_hidden')) : null,
            ),
            el('p', { class: 'body', dir: 'auto' }, r.body),
            el('p', { class: 'muted small' }, counts.join(' · ')),
            el('div', { class: 'article' }, el('a', { href: `https://${r.normalized_url}`, target: '_blank', rel: 'noopener nofollow' }, r.title || r.normalized_url), clickedHeadline(r.clicked_title, r.title)),
            el(
              'div',
              { class: 'actions' },
              r.status === 'visible'
                ? el('button', { class: 'btn btn-secondary btn-small', type: 'button', onclick: () => act(`/admin/comments/${r.id}/status`, { status: 'hidden' }) }, t(L, 'hide'))
                : el('button', { class: 'btn btn-secondary btn-small', type: 'button', onclick: () => act(`/admin/comments/${r.id}/status`, { status: 'visible' }) }, t(L, 'restore')),
              el('button', { class: 'btn btn-secondary btn-small', type: 'button', onclick: () => act(`/admin/comments/${r.id}/dismiss`) }, t(L, 'dismiss')),
              el(
                'button',
                { class: 'btn btn-secondary btn-small', type: 'button', onclick: () => confirm(t(L, 'ban') + '?') && act(`/admin/comments/${r.id}/ban-author`) },
                t(L, 'ban'),
              ),
            ),
          );
        }),
      ),
    );
  } catch (e) {
    out.replaceChildren(message(e instanceof ApiFail && (e.status === 401 || e.status === 403) ? t(L, 'notAdmin') : t(L, 'error'), 'error'));
  }
}

void load();
