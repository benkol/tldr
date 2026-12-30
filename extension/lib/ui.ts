import { REPORT_REASONS, t, timeAgo, typeLabel, type CommentType, type Lang, type ReportReason, type ViewerComment } from '@tldr/shared';
import { el } from '@tldr/shared/dom';
import { send } from './client';

export interface ListContext {
  lang: Lang;
  types: CommentType[];
  signedIn: boolean;
  /** Article URL, so the background can drop the right cached bucket after a vote. */
  url?: string;
  onEdit?: (c: ViewerComment) => void;
  onDelete?: (c: ViewerComment) => void;
  /** Called when a vote needs sign-in. */
  onNeedSignIn?: () => void;
}

const ERROR_KEYS: Record<string, Parameters<typeof t>[1]> = {
  rate_limited: 'rateLimited',
  sign_in_required: 'signInToVote',
  own_comment: 'cantVoteOwn',
};

export function errorText(lang: Lang, code: string | undefined): string {
  return t(lang, (code && ERROR_KEYS[code]) || 'error');
}

function typeColor(types: CommentType[], code: string): string {
  return types.find((x) => x.code === code)?.color ?? '#8a6a42';
}

export function renderComment(c: ViewerComment, ctx: ListContext): HTMLLIElement {
  const { lang } = ctx;
  let vote = c.myVote ?? 0;
  const note = el('p', { class: 'tl-note', role: 'status' });
  note.hidden = true;

  const upCount = el('span', null, String(c.up));
  const downCount = el('span', null, String(c.down));
  const up = el('button', { class: 'tl-btn', type: 'button', title: t(lang, 'helpful'), 'aria-label': t(lang, 'helpful') }, '▲ ', upCount);
  const down = el('button', { class: 'tl-btn', type: 'button', title: t(lang, 'unhelpful'), 'aria-label': t(lang, 'unhelpful') }, '▼ ', downCount);
  const paint = () => {
    up.setAttribute('aria-pressed', String(vote === 1));
    down.setAttribute('aria-pressed', String(vote === -1));
  };
  paint();
  if (c.mine) {
    up.disabled = down.disabled = true;
    up.title = down.title = t(lang, 'cantVoteOwn');
  }

  const doVote = async (value: 1 | -1) => {
    if (!ctx.signedIn) {
      note.textContent = t(lang, 'signInToVote');
      note.hidden = false;
      ctx.onNeedSignIn?.();
      return;
    }
    const next = vote === value ? 0 : value;
    up.disabled = down.disabled = true;
    const res = await send({ type: 'vote', id: c.id, value: next, url: ctx.url });
    up.disabled = down.disabled = false;
    if (!res.ok || !res.data) {
      note.textContent = errorText(lang, res.error);
      note.hidden = false;
      return;
    }
    vote = res.data.myVote;
    upCount.textContent = String(res.data.up);
    downCount.textContent = String(res.data.down);
    paint();
  };
  up.addEventListener('click', () => void doVote(1));
  down.addEventListener('click', () => void doVote(-1));

  // Report: a small inline reason picker.
  const reportBox = el('span');
  const reportLink = el('button', { class: 'tl-link', type: 'button' }, t(lang, 'report'));
  reportLink.addEventListener('click', () => {
    const select = el(
      'select',
      { class: 'tl-select', 'aria-label': t(lang, 'report') },
      el('option', { value: '' }, '—'),
      REPORT_REASONS.map((r) => el('option', { value: r }, t(lang, `reportReason_${r}`))),
    );
    select.addEventListener('change', async () => {
      if (!select.value) return;
      select.disabled = true;
      const res = await send({ type: 'report', id: c.id, reason: select.value as ReportReason });
      reportBox.replaceChildren(el('span', { class: 'tl-note' }, res.ok ? t(lang, 'reported') : errorText(lang, res.error)));
    });
    reportBox.replaceChildren(select);
    select.focus();
  });
  reportBox.append(reportLink);

  const ownerActions = c.mine
    ? [
        ctx.onEdit && el('button', { class: 'tl-link', type: 'button', onclick: () => ctx.onEdit!(c) }, t(lang, 'edit')),
        ctx.onDelete && el('button', { class: 'tl-link', type: 'button', onclick: () => ctx.onDelete!(c) }, t(lang, 'delete')),
      ]
    : [reportBox];

  return el(
    'li',
    { class: 'tl-item' },
    el(
      'div',
      { class: 'tl-meta' },
      el('span', { class: 'tl-chip', style: { background: typeColor(ctx.types, c.type) } }, typeLabel(lang, c.type, ctx.types)),
      c.aiGenerated ? el('span', { class: 'tl-chip tl-ai', title: t(lang, 'aiGeneratedHint') }, t(lang, 'aiGenerated')) : null,
      el('bdi', null, c.author ?? t(lang, 'anonymous')),
      el('span', null, '·'),
      el('time', { datetime: new Date(c.createdAt).toISOString() }, timeAgo(c.createdAt, lang)),
    ),
    el('p', { class: 'tl-body', dir: 'auto' }, c.body),
    el('div', { class: 'tl-actions' }, up, down, el('span', { class: 'tl-spacer' }), ...ownerActions),
    note,
  );
}

export function renderList(comments: ViewerComment[], ctx: ListContext): HTMLUListElement {
  return el('ul', { class: 'tl-list' }, comments.map((c) => renderComment(c, ctx)));
}
