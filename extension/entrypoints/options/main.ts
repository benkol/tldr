import { dirOf, t, type Lang, type StringKey } from '@tldr/shared';
import { clear, el } from '@tldr/shared/dom';
import { getSettings, langOf, saveSettings, send } from '../../lib/client';
import { renderAccount } from '../../lib/account';
import { nanoAvailability } from '../../lib/ai/nano';
import { getAiKeys, getAiSettings, saveAiKey, saveAiSettings } from '../../lib/ai/storage';
import { AI_PROVIDERS, BYOK_PROVIDERS, type AiProviderId, type AiSettings } from '../../lib/ai/types';
import type { AuthState, DisplayMode, Settings } from '../../lib/messages';
import { logoSvg } from '../../lib/styles';

const app = document.getElementById('app')!;
let settings: Settings;
let auth: AuthState = { me: null, signedIn: false };
let ai: AiSettings;
let aiKeys: Partial<Record<Exclude<AiProviderId, 'chrome'>, string>> = {};
let nanoStatus = '';

function render() {
  const lang: Lang = langOf(settings);
  document.documentElement.lang = lang;
  document.documentElement.dir = dirOf(lang);
  document.title = `${t(lang, 'appName')} — ${t(lang, 'settings')}`;
  clear(app);

  const saved = el('span', { class: 'ok', role: 'status' });
  const save = async (patch: Partial<Settings>, rerender = false) => {
    settings = await saveSettings(patch);
    saved.textContent = t(langOf(settings), 'saved');
    setTimeout(() => (saved.textContent = ''), 1500);
    if (rerender) render();
  };

  const logo = el('span');
  logo.innerHTML = logoSvg(36);

  // Language
  const langSelect = el(
    'select',
    { id: 'lang' },
    el('option', { value: 'he' }, 'עברית'),
    el('option', { value: 'en' }, 'English'),
  );
  langSelect.value = lang;
  langSelect.addEventListener('change', () => void save({ lang: langSelect.value as Lang }, true));

  // Display mode
  const modes: DisplayMode[] = ['badge', 'inline', 'tooltip'];
  const modeRadios = modes.map((m) => {
    const input = el('input', { type: 'radio', name: 'mode', value: m, id: `mode-${m}` });
    input.checked = settings.mode === m;
    input.addEventListener('change', () => void save({ mode: m }));
    return el('label', { class: 'radio', for: `mode-${m}` }, input, t(lang, `mode_${m}`));
  });

  // Min score
  const minScore = el('input', { type: 'number', id: 'min', dir: 'ltr', value: String(settings.minScore), step: 1, style: { width: '100px' } });
  minScore.addEventListener('change', () => void save({ minScore: Number(minScore.value) || 0 }));

  // Disabled sites
  const sites = el('textarea', { id: 'sites', dir: 'ltr', spellcheck: false });
  sites.value = settings.disabledSites.join('\n');
  sites.addEventListener('change', () =>
    void save({ disabledSites: sites.value.split(/\s+/).map((s) => s.trim()).filter(Boolean) }),
  );

  app.append(
    el(
      'div',
      { class: 'wrap' },
      el('div', { class: 'top' }, logo, el('div', null, el('h1', null, `${t(lang, 'appName')} · ${t(lang, 'settings')}`), el('div', { class: 'sub' }, t(lang, 'tagline'))), el('div', { class: 'end' }, saved)),
      el('div', { class: 'field' }, el('label', { class: 'title', for: 'lang' }, t(lang, 'language')), langSelect),
      el('div', { class: 'field' }, el('span', { class: 'title', style: { display: 'block', fontWeight: '600', marginBottom: '6px' } }, t(lang, 'displayMode')), modeRadios),
      el('div', { class: 'field' }, el('label', { class: 'title', for: 'min' }, t(lang, 'minScore')), minScore),
      el('div', { class: 'field' }, el('label', { class: 'title', for: 'sites' }, t(lang, 'disabledSites')), sites),
      el('hr'),
      el('h2', { id: 'ai' }, t(lang, 'aiSection')),
      aiFields(lang, save),
      el('hr'),
      el('h2', { id: 'account' }, t(lang, 'account')),
      renderAccount(lang, auth, (a) => {
        auth = a;
        render();
      }),
      el('hr'),
      el('p', { class: 'muted' }, t(lang, 'privacyNote')),
    ),
  );
}

function aiFields(lang: Lang, save: (patch: Partial<Settings>, rerender?: boolean) => Promise<void>): HTMLElement {
  const wrap = el('div');
  const enable = el('input', { type: 'checkbox', id: 'ai-enable' });
  enable.checked = ai.enabled;
  enable.addEventListener('change', async () => {
    ai = await saveAiSettings({ enabled: enable.checked });
    render();
  });

  const provider = el(
    'select',
    { id: 'ai-provider' },
    AI_PROVIDERS.map((p) => el('option', { value: p }, t(lang, `aiProvider_${p}` as StringKey))),
  );
  provider.value = ai.provider;
  provider.disabled = !ai.enabled;
  provider.addEventListener('change', async () => {
    ai = await saveAiSettings({ provider: provider.value as AiProviderId });
    render();
  });

  wrap.append(
    el('div', { class: 'field' }, el('label', { class: 'radio', for: 'ai-enable' }, enable, t(lang, 'aiEnable')), el('p', { class: 'muted' }, t(lang, 'aiEnableHint'))),
    el('div', { class: 'field' }, el('label', { class: 'title', for: 'ai-provider' }, t(lang, 'aiProvider')), provider),
  );

  if (ai.provider === 'chrome') {
    wrap.append(el('p', { class: 'muted' }, t(lang, 'aiNanoHint')));
    if (nanoStatus) wrap.append(el('p', { class: 'muted' }, nanoStatus));
  } else if (BYOK_PROVIDERS.includes(ai.provider as Exclude<AiProviderId, 'chrome'>)) {
    const id = ai.provider as Exclude<AiProviderId, 'chrome'>;
    const key = el('input', { type: 'password', id: 'ai-key', dir: 'ltr', autocomplete: 'off', spellcheck: false });
    key.value = aiKeys[id] ?? '';
    key.disabled = !ai.enabled;
    const saveKey = el('button', { class: 'secondary', type: 'button' }, t(lang, 'save'));
    saveKey.disabled = !ai.enabled;
    saveKey.addEventListener('click', async () => {
      aiKeys = await saveAiKey(id, key.value);
      key.value = aiKeys[id] ?? '';
      savedFlash(wrap, lang);
    });
    const clear = el('button', { class: 'link', type: 'button' }, t(lang, 'aiClearKey'));
    clear.addEventListener('click', async () => {
      aiKeys = await saveAiKey(id, '');
      key.value = '';
    });
    wrap.append(
      el('div', { class: 'field' }, el('label', { class: 'title', for: 'ai-key' }, t(lang, 'aiApiKey')), key, el('p', { class: 'muted' }, t(lang, 'aiApiKeyHint'))),
      el('div', { class: 'row' }, saveKey, clear),
    );
  }

  const practice = el('input', { type: 'checkbox', id: 'ai-practice' });
  practice.checked = ai.practiceMode;
  practice.disabled = !ai.enabled;
  practice.addEventListener('change', async () => {
    ai = await saveAiSettings({ practiceMode: practice.checked });
  });
  wrap.append(
    el('div', { class: 'field' }, el('label', { class: 'radio', for: 'ai-practice' }, practice, t(lang, 'aiPractice')), el('p', { class: 'muted' }, t(lang, 'aiPracticeHint'))),
    el('p', { class: 'muted' }, t(lang, 'aiPrivacy')),
  );
  void save;
  return wrap;
}

function savedFlash(wrap: HTMLElement, lang: Lang) {
  const n = el('span', { class: 'ok' }, t(lang, 'saved'));
  wrap.append(n);
  setTimeout(() => n.remove(), 1500);
}

(async () => {
  settings = await getSettings();
  auth = (await send({ type: 'auth' })).data ?? auth;
  ai = await getAiSettings();
  aiKeys = await getAiKeys();
  const avail = await nanoAvailability();
  nanoStatus = avail === 'available' || avail === 'downloadable' || avail === 'downloading' ? '' : avail === 'missing' ? '' : '';
  render();
  // Opened from "Sign in" in the popup or on a page: go straight to the account section.
  if (location.hash === '#account') document.getElementById('account')?.scrollIntoView({ block: 'start' });
  if (location.hash === '#ai') document.getElementById('ai')?.scrollIntoView({ block: 'start' });
})();
