import { browser } from '#imports';
import { MAX_BODY, commentsLabel, dirOf, t, typeLabel, type CommentType, type Lang, type ViewerComment } from '@tldr/shared';
import { clear, el, icon } from '@tldr/shared/dom';
import { aiReady, answer } from '../../lib/ai';
import { aiErrorText } from '../../lib/ai/errors';
import { SITE_BASE, getSettings, isDisabled, langOf, openAccount, saveSettings, send, siteUrl } from '../../lib/client';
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
let tabUrl = '';
/** The headline the user clicked to get here; posted with the note unless they remove it. */
let clickedTitle: string | null = null;
let hasAi = false;

async function pageInfo(): Promise<PageInfo | null> {
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id || !tab.url || !/^https?:/.test(tab.url)) return null;
  if (new URL(tab.url).origin === new URL(SITE_BASE).origin) return null; // our own website
  tabHost = new URL(tab.url).hostname;
  tabUrl = tab.url;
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

/** The link may have used the page's address or its canonical one. */
const clickedUrls = () => (page ? [page.url, tabUrl] : []);

function clickedBox(): HTMLElement {
  const box = el(
    'div',
    { class: 'clicked' },
    el('div', { class: 'muted' }, `${t(lang, 'headlineYouClicked')}:`),
    el('div', { class: 'clicked-title', dir: 'auto' }, clickedTitle),
    el(
      'div',
      { class: 'muted' },
      t(lang, 'headlineYouClickedNote'),
      ' ',
      el('button', {
        class: 'link',
        type: 'button',
        onclick: () => {
          clickedTitle = null;
          void send({ type: 'forgetClicked', urls: clickedUrls() });
          box.remove();
        },
      }, t(lang, 'removeHeadline')),
    ),
  );
  return box;
}

/**
 * The button in the corner of the text box that fills it with an AI answer, and the line under it.
 * `used`: the text started from such an answer, even if the user changed it since.
 */
/** `onBusy` runs when the AI starts and stops working; the box is locked in between. */
function aiFill(textarea: HTMLTextAreaElement, onBusy: () => void): { button: HTMLElement; status: HTMLElement; used(): boolean } {
  let used = false;
  const status = el('p', { class: 'ai-status muted', role: 'status' });
  const show = (cls: string, ...content: Array<Node | string>) => {
    status.className = `ai-status ${cls}`;
    status.replaceChildren(...content);
  };
  const setText = (text: string) => {
    textarea.value = text;
    textarea.dispatchEvent(new Event('input'));
  };
  textarea.addEventListener('input', () => {
    if (textarea.value.trim()) return;
    used = false;
    status.replaceChildren();
  });
  const button = el('button', { class: 'ai-btn', type: 'button', title: t(lang, 'aiFill'), 'aria-label': t(lang, 'aiFill') }, icon('sparkle'));
  button.addEventListener('click', async () => {
    const setBusy = (busy: boolean) => {
      button.disabled = textarea.disabled = busy;
      onBusy();
    };
    setBusy(true);
    show('muted', t(lang, 'aiWorking'));
    try {
      const text = await answer(settings, clickedTitle ?? page?.title ?? '');
      const before = { text: textarea.value, used };
      setText(text);
      used = true;
      const undo = el('button', { class: 'link', type: 'button' }, t(lang, 'aiUndo'));
      undo.addEventListener('click', () => {
        setText(before.text);
        used = before.used;
        status.replaceChildren();
        textarea.focus();
      });
      show('muted', t(lang, 'aiCheckIt'), ' ', undo);
    } catch (e) {
      show('error', aiErrorText(lang, e));
    }
    setBusy(false);
  });
  return { button, status, used: () => used };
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
  const ai = hasAi ? aiFill(textarea, () => updateSubmit()) : null;
  const status = el('p', { class: 'muted', role: 'status', style: { margin: '6px 0 0' } });
  const submit = el('button', { class: 'primary', type: 'submit' }, existing ? t(lang, 'save') : t(lang, 'submit'));
  let sending = false;
  const updateSubmit = () => (submit.disabled = sending || textarea.disabled || !options.some((o) => o.input.checked));
  options.forEach((o) => o.input.addEventListener('change', updateSubmit));
  updateSubmit();

  const form = el(
    'form',
    null,
    clickedTitle && !existing ? clickedBox() : null,
    el('div', { class: 'muted' }, t(lang, 'chooseType')),
    el('div', { class: 'types', role: 'radiogroup', 'aria-label': t(lang, 'chooseType') }, radios),
    ai ? el('div', { class: 'ai-box' }, textarea, ai.button) : textarea,
    ai?.status,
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
    sending = true;
    updateSubmit();
    const res = existing
      ? await send({ type: 'edit', id: existing.id, commentType: type, body, ai: ai?.used(), url: page.url })
      : await send({ type: 'post', url: page.url, title: page.title, clickedTitle, commentType: type, body, ai: ai?.used() });
    sending = false;
    updateSubmit();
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
    wrap.append(accountLine());
    return;
  }

  const loading = el('p', { class: 'muted' }, t(lang, 'loading'));
  wrap.append(loading);
  const res = await send({ type: 'article', url: page.url });
  loading.remove();
  const comments = res.data?.comments ?? [];
  const mine = comments.find((c) => c.mine) ?? null;

  wrap.append(el('h2', null, comments.length ? commentsLabel(lang, comments.length) : t(lang, 'noComments')));
  if (comments.length) {
    const listCard = el('div', { class: 'card' });
    listCard.append(
      renderList(comments, {
        lang,
        types,
        signedIn: auth.signedIn,
        url: page.url,
        onNeedSignIn: () => void signIn(),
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

  wrap.append(accountLine());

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

async function signIn() {
  await openAccount();
  window.close();
}

/** One line instead of the full account box: sign-in itself happens on the options page. */
function accountLine(): HTMLElement {
  const me = auth.me;
  if (!auth.signedIn) {
    return el('p', { class: 'account-line' }, el('button', { class: 'link', type: 'button', onclick: () => void signIn() }, t(lang, 'signInToKeep')));
  }
  if (!me?.nickname) {
    return el('p', { class: 'account-line' }, el('button', { class: 'link', type: 'button', onclick: () => void signIn() }, t(lang, 'chooseNickname')));
  }
  return el(
    'p',
    { class: 'account-line' },
    el('span', null, t(lang, 'signedInAs', { name: '' })),
    el('a', { href: siteUrl(lang, '/account/'), target: '_blank', rel: 'noopener' }, el('bdi', null, me.nickname)),
    el('span', { 'aria-hidden': 'true' }, ' · '),
    el('button', {
      class: 'link',
      type: 'button',
      onclick: async () => {
        const res = await send({ type: 'signOut' });
        if (res.ok && res.data) auth = res.data;
        void render();
      },
    }, t(lang, 'signOut')),
  );
}

(async () => {
  settings = await getSettings();
  lang = langOf(settings);
  const [p, tp, au, ready] = await Promise.all([pageInfo(), send({ type: 'commentTypes' }), send({ type: 'auth' }), aiReady(settings)]);
  page = p;
  hasAi = ready;
  clickedTitle = (await send({ type: 'clickedTitle', urls: clickedUrls() })).data ?? null;
  types = tp.data ?? [];
  auth = au.data ?? auth;
  await render();
})();
