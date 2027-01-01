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
    version: '2.1.0',
    permissions: ['storage', 'alarms', 'identity', 'activeTab'],
    host_permissions: [`${API_BASE}/*`],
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
              // The optional one is asked for when the user connects an AI service (lib/ai/consent.ts).
              data_collection_permissions: { required: ['authenticationInfo', 'websiteActivity'], optional: ['websiteContent'] },
            },
          },
        }
      : {}),
  }),
});
