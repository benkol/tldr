import { dirOf, t, type Lang } from '@tldr/shared';
import { clear, el } from '@tldr/shared/dom';
import { getSettings, langOf, saveSettings, send } from '../../lib/client';
import { renderAccount } from '../../lib/account';
import { renderAi } from '../../lib/ai/settings';
import type { AuthState, DisplayMode, Settings } from '../../lib/messages';
import { logoSvg } from '../../lib/styles';

const app = document.getElementById('app')!;
let settings: Settings;
let auth: AuthState = { me: null, signedIn: false };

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
      renderAi(lang, settings.ai, (ai) => save({ ai })),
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

(async () => {
  settings = await getSettings();
  auth = (await send({ type: 'auth' })).data ?? auth;
  render();
  // Opened from "Sign in" in the popup or on a page: go straight to the account section.
  if (location.hash === '#account') document.getElementById('account')?.scrollIntoView({ block: 'start' });
})();
