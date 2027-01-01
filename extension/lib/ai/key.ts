/**
 * The user's own AI keys, kept in the extension's IndexedDB: unlike storage.local,
 * the scripts we run on web pages can't read it. Only the popup and options pages use it.
 */
import type { AiProvider } from '../messages';

const STORE = 'keys';

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('tldr-ai', 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function run<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = action(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export async function getKey(provider: AiProvider): Promise<string | null> {
  const key: unknown = await run('readonly', (s) => s.get(provider));
  return typeof key === 'string' ? key : null;
}

export async function saveKey(provider: AiProvider, key: string): Promise<void> {
  await run('readwrite', (s) => s.put(key, provider));
}

export async function removeKey(provider: AiProvider): Promise<void> {
  await run('readwrite', (s) => s.delete(provider));
}
