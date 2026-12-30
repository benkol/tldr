import { defineConfig } from 'wxt';

// Production: https://tldr.benkol.com — local dev: WXT_API_BASE=http://localhost:8787 (see .env.example)
const API_BASE = (process.env.WXT_API_BASE ?? 'https://tldr.benkol.com').replace(/\/$/, '');

export default defineConfig({
  manifestVersion: 3,
  manifest: ({ browser }) => ({
    name: '__MSG_extName__',
    short_name: '__MSG_extShortName__',
    description: '__MSG_extDescription__',
    default_locale: 'he',
    version: '2.0.2',
    permissions: ['storage', 'alarms', 'identity', 'activeTab'],
    host_permissions: [`${API_BASE}/*`],
    // Article fetches and BYOK provider calls ask for a single origin at click time.
    // Nothing extra is granted at install, and AI stays off until the user opts in.
    optional_host_permissions: [
      'https://*/*',
      'http://*/*',
      'https://api.openai.com/*',
      'https://api.anthropic.com/*',
      'https://generativelanguage.googleapis.com/*',
      'https://api.groq.com/*',
    ],
    icons: { 16: 'icons/16.png', 32: 'icons/32.png', 48: 'icons/48.png', 128: 'icons/128.png' },
    action: {
      default_title: '__MSG_extName__',
      default_icon: { 16: 'icons/16.png', 32: 'icons/32.png' },
    },
    ...(browser === 'firefox'
      ? {
          browser_specific_settings: {
            gecko: {
              id: 'tldr@benkol.com',
              strict_min_version: '115.0',
              data_collection_permissions: { required: ['authenticationInfo', 'websiteActivity'] },
            },
          },
        }
      : {}),
  }),
});
