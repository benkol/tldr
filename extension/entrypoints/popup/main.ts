import { browser } from '#imports';
import { MAX_BODY, commentsLabel, dirOf, t, typeLabel, type CommentType, type Lang, type ViewerComment } from '@tldr/shared';
import { clear, el } from '@tldr/shared/dom';
import { getSettings, isDisabled, langOf, saveSettings, send } from '../../lib/client';
import { renderAccount } from '../../lib/account';
import type { AuthState, PageInfo, Settings } from '../../lib/messages';
import { COMMENT_CSS, logoSvg } from '../../lib/styles';
import { errorText, renderList } from '../../lib/ui';

const app = document.getElementById('app')!;
document.head.append(el('style', null, COMMENT_CSS));

let settings: Settings;
let lang: Lang;
let types: CommentType[] = [];
let auth: AuthState = { me: null, signedIn: false };
let page: PageInfo | null = null;
let tabHost = '';

async function pageInfo(): Promise<PageInfo | null> {
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id || !tab.url || !/^https?:/.test(tab.url)) return null;
  tabHost = new URL(tab.url).hostname;
  try {
    return (await browser.tabs.sendMessage(tab.id, { type: 'getPageInfo' })) as PageInfo;
  } catch {
    // Content script not there yet (e.g. tab opened before install): fall back to the tab URL.
    return { url: tab.url, title: tab.title ?? null };
  }
}

function header(): HTMLElement {
  const logo = el('span');
  logo.innerHTML = logoSvg(28);
  return el(
    'div',
    { class: 'top' },
    logo,
    el('div', null, el('h1', null, t(lang, 'appName')), el('div', { class: 'sub' }, t(lang, 'tagline'))),
    el(
      'div',
      { class: 'end' },
      el('button', { class: 'icon-btn', type: 'button', title: t(lang, 'settings'), 'aria-label': t(lang, 'settings'), onclick: () => browser.runtime.openOptionsPage() }, '⚙'),
    ),
  );
}

function composeForm(existing: ViewerComment | null, onDone: () => void): HTMLElement {
  const name = `type-${Math.random().toString(36).slice(2)}`;
  const options = types.map((tp) => {
    const input = el('input', { type: 'radio', name, value: tp.code, required: true });
    input.checked = existing ? existing.type === tp.code : false;
    const label = el('span', null, typeLabel(lang, tp.code, types));
    return { tp, input, label };
  });
  const paint = () => options.forEach((o) => (o.label.style.background = o.input.checked ? o.tp.color : ''));
  options.forEach((o) => o.input.addEventListener('change', paint));
  paint();
  const radios = options.map((o) => el('label', { class: 'type-opt' }, o.input, o.label));
  const textarea = el('textarea', { maxlength: MAX_BODY, placeholder: t(lang, 'placeholder'), required: true, dir: 'auto', 'aria-label': t(lang, 'yourTldr') });
  textarea.value = existing?.body ?? '';
  const counter = el('span', { class: 'counter' });
  const updateCounter = () => (counter.textContent = t(lang, 'charsLeft', { n: MAX_BODY - [...textarea.value].length }));
  textarea.addEventListener('input', updateCounter);
  updateCounter();
  const status = el('p', { class: 'muted', role: 'status', style: { margin: '6px 0 0' } });
  const submit = el('button', { class: 'primary', type: 'submit' }, existing ? t(lang, 'save') : t(lang, 'submit'));

  const form = el(
    'form',
    null,
    el('div', { class: 'muted' }, t(lang, 'chooseType')),
    el('div', { class: 'types', role: 'radiogroup', 'aria-label': t(lang, 'chooseType') }, radios),
    textarea,
    el(
      'div',
      { class: 'row' },
      counter,
      el('span', { class: 'grow' }),
      existing ? el('button', { class: 'secondary', type: 'button', onclick: onDone }, t(lang, 'cancel')) : null,
      submit,
    ),
    !auth.signedIn && !existing ? el('p', { class: 'muted', style: { margin: '6px 0 0' } }, t(lang, 'postedAnon')) : null,
    status,
  );

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const type = (form.querySelector<HTMLInputElement>('input[type=radio]:checked'))?.value;
    const body = textarea.value.trim();
    if (!type || body.length < 2 || !page) return;
    submit.disabled = true;
    const res = existing
      ? await send({ type: 'edit', id: existing.id, commentType: type, body, url: page.url })
      : await send({ type: 'post', url: page.url, title: page.title, commentType: type, body });
    submit.disabled = false;
    if (!res.ok) {
      status.className = 'error';
      status.textContent = res.error === 'already_commented' ? t(lang, 'alreadyCommented') : errorText(lang, res.error);
      return;
    }
    onDone();
  });
  return form;
}

async function render() {
  clear(app);
  document.documentElement.lang = lang;
  document.documentElement.dir = dirOf(lang);
  const wrap = el('div', { class: 'wrap' }, header());
  app.append(wrap);

  if (!page) {
    wrap.append(el('p', { class: 'muted' }, t(lang, 'notAvailable')));
    wrap.append(el('h2', null, t(lang, 'account')), renderAccount(lang, auth, onAuth));
    return;
  }

  const articleBox = el('div', { class: 'card' }, el('p', { class: 'muted' }, t(lang, 'loading')));
  wrap.append(articleBox);
  const res = await send({ type: 'article', url: page.url });
  clear(articleBox);
  const comments = res.data?.comments ?? [];
  const mine = comments.find((c) => c.mine) ?? null;

  articleBox.append(
    el('p', { class: 'article-title', dir: 'auto' }, res.data?.article?.title ?? page.title ?? ''),
    el('p', { class: 'article-domain' }, tabHost),
  );

  wrap.append(el('h2', null, comments.length ? commentsLabel(lang, comments.length) : t(lang, 'noComments')));
  if (comments.length) {
    const listCard = el('div', { class: 'card' });
    listCard.append(
      renderList(comments, {
        lang,
        types,
        signedIn: auth.signedIn,
        url: page.url,
        onNeedSignIn: () => accountSection.scrollIntoView({ behavior: 'smooth' }),
        onEdit: (c) => {
          const form = composeForm(c, () => void render());
          listCard.replaceChildren(form);
          form.querySelector('textarea')?.focus();
        },
        onDelete: async (c) => {
          if (!confirm(t(lang, 'confirmDelete'))) return;
          await send({ type: 'delete', id: c.id, url: page!.url });
          void render();
        },
      }),
    );
    wrap.append(listCard);
  }

  if (!mine) {
    wrap.append(el('h2', null, t(lang, 'addTldr')), el('div', { class: 'card' }, composeForm(null, () => void render())));
  }

  const accountSection = el('div', null, el('h2', null, t(lang, 'account')), el('div', { class: 'card' }, renderAccount(lang, auth, onAuth)));
  wrap.append(accountSection);

  const disabled = isDisabled(settings, tabHost);
  wrap.append(
    el(
      'div',
      { class: 'row', style: { marginTop: '12px' } },
      el('span', { class: 'grow muted' }, t(lang, 'privacyNote')),
    ),
    el(
      'div',
      { class: 'row' },
      el(
        'button',
        {
          class: 'secondary',
          type: 'button',
          onclick: async () => {
            const host = tabHost.replace(/^www\./, '');
            settings = await saveSettings({
              disabledSites: disabled
                ? settings.disabledSites.filter((d) => !isDisabled({ ...settings, disabledSites: [d] }, host))
                : [...settings.disabledSites, host],
            });
            void render();
          },
        },
        disabled ? t(lang, 'enableHere') : t(lang, 'disableHere'),
      ),
    ),
  );
}

function onAuth(a: AuthState) {
  auth = a;
  void render();
}

(async () => {
  settings = await getSettings();
  lang = langOf(settings);
  const [p, tp, au] = await Promise.all([pageInfo(), send({ type: 'commentTypes' }), send({ type: 'auth' })]);
  page = p;
  types = tp.data ?? [];
  auth = au.data ?? auth;
  await render();
})();
