import { MAX_BODY, NICKNAME_RE, t, typeLabel, type CommentType, type Me, type UserComment } from '@tldr/shared';
import { el } from '@tldr/shared/dom';
import { ApiFail, api, articleLink, commentMeta, commentTypes, href, lang, message } from './common';

const out = document.getElementById('account')!;
const L = lang();
const isDev = ['localhost', '127.0.0.1'].includes(location.hostname);

function signInButtons(): HTMLElement {
  const ret = encodeURIComponent(location.pathname);
  const link = (p: string, label: string) =>
    el('a', { class: 'btn btn-secondary', href: `/api/v1/auth/${p}/start?client=web&return=${ret}` }, label);
  return el(
    'div',
    null,
    message(t(L, 'signInPrompt')),
    el(
      'div',
      { class: 'row' },
      link('google', t(L, 'signInGoogle')),
      link('facebook', t(L, 'signInFacebook')),
      isDev ? link('dev', t(L, 'signInDev')) : null,
    ),
  );
}

function nicknameForm(): HTMLElement {
  const input = el('input', { type: 'text', maxlength: 24, dir: 'auto', 'aria-label': t(L, 'chooseNickname') });
  const status = el('p', { class: 'muted small' }, t(L, 'nicknameHint'));
  const form = el(
    'form',
    { class: 'card' },
    el('h2', { style: { marginTop: '0' } }, t(L, 'chooseNickname')),
    el('div', { class: 'row' }, el('div', { class: 'grow' }, input), el('button', { class: 'btn btn-primary', type: 'submit' }, t(L, 'save'))),
    status,
  );
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const nickname = input.value.trim();
    if (!NICKNAME_RE.test(nickname)) {
      status.className = 'error small';
      status.textContent = t(L, 'nicknameInvalid');
      return;
    }
    try {
      await api('/auth/nickname', { body: { nickname } });
      void load();
    } catch (err) {
      status.className = 'error small';
      status.textContent = err instanceof ApiFail && err.code === 'nickname_taken' ? t(L, 'nicknameTaken') : t(L, 'error');
    }
  });
  return form;
}

function commentRow(c: UserComment, types: CommentType[]): HTMLElement {
  const row = el('div', { class: 'comment' });
  const view = () => {
    row.replaceChildren(
      commentMeta(c, types),
      el('p', { class: 'body', dir: 'auto' }, c.body),
      articleLink(c),
      el(
        'div',
        { class: 'actions' },
        el('button', { class: 'btn btn-secondary btn-small', type: 'button', onclick: edit }, t(L, 'edit')),
        el('button', { class: 'btn btn-secondary btn-small', type: 'button', onclick: remove }, t(L, 'delete')),
      ),
    );
  };
  const edit = () => {
    const select = el('select', { 'aria-label': t(L, 'chooseType') }, types.map((tp) => el('option', { value: tp.code }, typeLabel(L, tp.code, types))));
    select.value = c.type;
    const text = el('textarea', { maxlength: MAX_BODY, dir: 'auto', 'aria-label': t(L, 'yourTldr') });
    text.value = c.body;
    const status = el('span', { class: 'error small' });
    row.replaceChildren(
      el('div', { style: { maxWidth: '200px', marginBottom: '8px' } }, select),
      text,
      el(
        'div',
        { class: 'actions' },
        el(
          'button',
          {
            class: 'btn btn-primary btn-small',
            type: 'button',
            onclick: async () => {
              try {
                const r = await api<{ type: string; body: string }>(`/comments/${c.id}`, { method: 'PATCH', body: { type: select.value, body: text.value } });
                c = { ...c, type: r.type, body: r.body };
                view();
              } catch {
                status.textContent = t(L, 'error');
              }
            },
          },
          t(L, 'save'),
        ),
        el('button', { class: 'btn btn-secondary btn-small', type: 'button', onclick: view }, t(L, 'cancel')),
        status,
      ),
    );
    text.focus();
  };
  const remove = async () => {
    if (!confirm(t(L, 'confirmDelete'))) return;
    try {
      await api(`/comments/${c.id}`, { method: 'DELETE' });
      row.remove();
    } catch {
      alert(t(L, 'error'));
    }
  };
  view();
  return row;
}

async function load() {
  out.replaceChildren(message(t(L, 'loading')));
  try {
    const { user } = await api<{ user: Me | null }>('/me');
    if (!user) return out.replaceChildren(signInButtons());
    const parts: Node[] = [];
    const signOut = el('button', { class: 'btn btn-secondary btn-small', type: 'button', onclick: async () => { await api('/auth/logout', { body: {} }); void load(); } }, t(L, 'signOut'));
    parts.push(
      el(
        'div',
        { class: 'row', style: { marginBottom: '16px' } },
        el('span', { class: 'grow' }, t(L, 'signedInAs', { name: '' }), el('bdi', { style: { fontWeight: '600' } }, user.nickname ?? '—')),
        user.nickname ? el('a', { class: 'btn btn-secondary btn-small', href: href(`/user/?n=${encodeURIComponent(user.nickname)}`) }, t(L, 'publicProfile')) : null,
        user.role === 'admin' ? el('a', { class: 'btn btn-secondary btn-small', href: href('/moderation/') }, t(L, 'navModeration')) : null,
        signOut,
      ),
    );
    if (!user.nickname) parts.push(nicknameForm());
    const [{ comments }, types] = await Promise.all([api<{ comments: UserComment[] }>('/me/comments'), commentTypes()]);
    parts.push(
      el('h2', null, t(L, 'myComments')),
      el('div', { class: 'card' }, comments.length ? comments.map((c) => commentRow(c, types)) : message(t(L, 'emptyBoard'))),
    );
    out.replaceChildren(...parts);
  } catch {
    out.replaceChildren(message(t(L, 'error'), 'error'));
  }
}

void load();
