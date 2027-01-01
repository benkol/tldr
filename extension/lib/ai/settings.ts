import { t, type Lang, type StringKey } from '@tldr/shared';
import { el } from '@tldr/shared/dom';
import type { AiProvider } from '../messages';
import { askConsent } from './consent';
import { aiErrorText } from './errors';
import { SERVICES, connectedKey } from './index';
import { removeKey, saveKey } from './key';

/** "AI answers" on the options page: which service to use, and connecting it. */
export function renderAi(lang: Lang, current: AiProvider | null, onChange: (ai: AiProvider | null) => Promise<void>): HTMLElement {
  const select = el(
    'select',
    { id: 'ai' },
    el('option', { value: '' }, t(lang, 'aiOff')),
    Object.entries(SERVICES).map(([id, s]) => el('option', { value: id }, s.name)),
  );
  select.value = current ?? '';
  const connection = el('div', { class: 'ai-connection' });
  const paint = async () => {
    const ai = (select.value || null) as AiProvider | null;
    const content = ai ? await connectionBox(lang, ai, () => void paint()) : [];
    // Another choice may have been made while the key was being read.
    if ((select.value || null) === ai) connection.replaceChildren(...content);
  };
  select.addEventListener('change', () => {
    void onChange((select.value || null) as AiProvider | null);
    void paint();
  });
  void paint();
  return el(
    'div',
    { class: 'field' },
    el('label', { class: 'title', for: 'ai' }, t(lang, 'aiTitle')),
    select,
    el('p', { class: 'muted' }, t(lang, 'aiIntro')),
    connection,
  );
}

async function connectionBox(lang: Lang, ai: AiProvider, repaint: () => void): Promise<HTMLElement[]> {
  const { name, company, signIn, steps, note, check: checkKey } = SERVICES[ai];
  const saved = await connectedKey(ai);
  const status = el('p', { class: 'muted', role: 'status' });
  const show = (cls: string, text: string) => {
    status.className = cls;
    status.textContent = text;
  };
  /** Runs while the button is off; resolves to whether the key works. */
  const check = async (key: string, button: HTMLButtonElement) => {
    button.disabled = true;
    show('muted', t(lang, 'aiChecking'));
    try {
      await checkKey(key);
      return true;
    } catch (e) {
      show('error', aiErrorText(lang, e));
      return false;
    } finally {
      button.disabled = false;
    }
  };
  const privacy = el('p', { class: 'muted' }, t(lang, 'aiPrivacy', { company }), ' ', t(lang, note));

  if (saved) {
    const test = el('button', { class: 'secondary', type: 'button' }, t(lang, 'aiKeyTest'));
    test.addEventListener('click', async () => {
      if (await check(saved, test)) show('ok', t(lang, 'aiKeyWorks'));
    });
    const remove = el('button', { class: 'secondary', type: 'button' }, t(lang, 'aiKeyRemove'));
    remove.addEventListener('click', async () => {
      await removeKey(ai);
      repaint();
    });
    return [el('div', { class: 'row' }, el('span', { class: 'grow ok' }, t(lang, 'aiKeyReady', { name })), test, remove), status, privacy];
  }

  if (signIn) {
    const button = el('button', { class: 'primary', type: 'button' }, t(lang, 'aiSignIn', { name }));
    button.addEventListener('click', async () => {
      if (!(await askConsent())) return;
      button.disabled = true;
      show('muted', t(lang, 'aiSigningIn'));
      try {
        await saveKey(ai, await signIn());
        repaint();
      } catch (e) {
        show('error', aiErrorText(lang, e));
      } finally {
        button.disabled = false;
      }
    });
    return [button, status, howTo(lang, 'aiHowSignIn', steps), privacy];
  }

  const input = el('input', { type: 'password', dir: 'ltr', autocomplete: 'off', spellcheck: false, required: true, 'aria-label': t(lang, 'aiKey', { name }), placeholder: t(lang, 'aiKey', { name }) });
  const submit = el('button', { class: 'primary', type: 'submit' }, t(lang, 'aiKeyConnect'));
  const form = el('form', { class: 'row' }, input, submit);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const key = input.value.trim();
    if (!key || !(await askConsent()) || !(await check(key, submit))) return;
    await saveKey(ai, key);
    repaint();
  });
  return [
    form,
    status,
    howTo(lang, 'aiHowKey', steps),
    privacy,
  ];
}

/** Steps that open under the field, so they stay in view while following them in another tab. */
function howTo(lang: Lang, title: StringKey, steps: StringKey): HTMLElement {
  const items = t(lang, steps).split('\n').map((step) =>
    // Every third part is a link's address, after its text.
    el('li', null, step.split(/\[(.+?)\]\((.+?)\)/).map((part, i, parts) =>
      i % 3 === 0 ? part : i % 3 === 1 ? el('a', { href: parts[i + 1]!, target: '_blank', rel: 'noopener' }, part) : '',
    )),
  );
  return el('details', { class: 'how-to' }, el('summary', null, t(lang, title)), el('ol', null, items));
}
