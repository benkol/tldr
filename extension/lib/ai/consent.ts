/**
 * Firefox asks the user, in its own dialog, before an extension sends page content anywhere.
 * Other browsers, and Firefox before it had this, don't know this permission.
 */
import { browser } from '#imports';

const CONTENT = 'websiteContent';
type DataPermissions = { data_collection?: string[] };

export async function hasConsent(): Promise<boolean> {
  const granted = ((await browser.permissions.getAll()) as DataPermissions).data_collection;
  return !granted || granted.includes(CONTENT);
}

/** Must be called straight from a click, before any other waiting. */
export async function askConsent(): Promise<boolean> {
  if (!import.meta.env.FIREFOX) return true;
  try {
    return await browser.permissions.request({ data_collection: [CONTENT] } as DataPermissions as Parameters<typeof browser.permissions.request>[0]);
  } catch {
    return hasConsent();
  }
}
