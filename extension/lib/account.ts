import { NICKNAME_RE, t, type Lang } from '@tldr/shared';
import { el } from '@tldr/shared/dom';
import { IS_DEV, send, siteUrl } from './client';
import type { AuthState } from './messages';

/** Account box: sign-in buttons, nickname picker, or "signed in as". Shared by popup and options. */
export function renderAccount(lang: Lang, auth: AuthState, onChange: (a: AuthState) => void): HTMLElement {
  const box = el('div', { class: 'account' });
  const status = el('p', { class: 'muted', role: 'status' });

  const run = async (p: Promise<{ ok: boolean; data?: AuthState; error?: string }>, errMap?: Record<string, string>) => {
    status.className = 'muted';
    status.textContent = t(lang, 'loading');
    const res = await p;
    if (res.ok && res.data) {
      status.textContent = '';
      onChange(res.data);
    } else {
      status.className = 'error';
      status.textContent = (res.error && errMap?.[res.error]) || t(lang, 'error');
    }
  };

  if (!auth.signedIn) {
    const providers = el(
      'div',
      { class: 'providers' },
      el('button', { class: 'secondary', type: 'button', onclick: () => run(send({ type: 'signIn', provider: 'google' })) }, t(lang, 'signInGoogle')),
      el('button', { class: 'secondary', type: 'button', onclick: () => run(send({ type: 'signIn', provider: 'facebook' })) }, t(lang, 'signInFacebook')),
    );
    if (IS_DEV) {
      const name = el('input', { type: 'text', placeholder: 'dev user', value: 'tester', style: { width: '110px' } });
      providers.append(
        name,
        el('button', { class: 'secondary', type: 'button', onclick: () => run(send({ type: 'signIn', provider: 'dev', devUser: name.value })) }, t(lang, 'signInDev')),
      );
    }
    box.append(providers, status);
    return box;
  }

  if (!auth.me?.nickname) {
    const input = el('input', { type: 'text', maxlength: 24, placeholder: t(lang, 'chooseNickname'), 'aria-label': t(lang, 'chooseNickname'), dir: 'auto' });
    const form = el(
      'form',
      { class: 'row' },
      el('div', { class: 'grow' }, input),
      el('button', { class: 'primary', type: 'submit' }, t(lang, 'save')),
    );
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const nickname = input.value.trim();
      if (!NICKNAME_RE.test(nickname)) {
        status.className = 'error';
        status.textContent = t(lang, 'nicknameInvalid');
        return;
      }
      void run(send({ type: 'nickname', nickname }), { nickname_taken: t(lang, 'nicknameTaken'), nickname_invalid: t(lang, 'nicknameInvalid') });
    });
    box.append(el('p', { style: { margin: '0 0 4px', fontWeight: '600' } }, t(lang, 'chooseNickname')), el('p', { class: 'muted', style: { margin: '0' } }, t(lang, 'nicknameHint')), form, status);
    return box;
  }

  box.append(
    el(
      'div',
      { class: 'row', style: { marginTop: '0' } },
      el('span', { class: 'grow' }, t(lang, 'signedInAs', { name: '' }), el('bdi', { style: { fontWeight: '600' } }, auth.me.nickname)),
      el('a', { href: siteUrl(lang, '/account/'), target: '_blank', rel: 'noopener' }, t(lang, 'myComments')),
      el('button', { class: 'secondary', type: 'button', onclick: () => run(send({ type: 'signOut' })) }, t(lang, 'signOut')),
    ),
    status,
  );
  return box;
}
