import { AiError } from './types';

/** Languages the Chrome Prompt API currently documents. Hebrew is not among them. */
export const NANO_LANGS = ['en', 'ja', 'es', 'de', 'fr'] as const;

type Availability = 'unavailable' | 'downloadable' | 'downloading' | 'available';

interface LanguageModelSession {
  prompt(input: string): Promise<string>;
  destroy(): void;
}

interface LanguageModelStatic {
  availability(opts?: unknown): Promise<Availability>;
  create(opts?: unknown): Promise<LanguageModelSession>;
}

function api(): LanguageModelStatic | null {
  const g = globalThis as unknown as { LanguageModel?: LanguageModelStatic };
  return g.LanguageModel ?? null;
}

const SESSION_OPTS = {
  expectedInputs: [{ type: 'text', languages: ['en'] }],
  expectedOutputs: [{ type: 'text', languages: ['en'] }],
};

export async function nanoAvailability(): Promise<Availability | 'missing'> {
  const LM = api();
  if (!LM) return 'missing';
  try {
    return await LM.availability(SESSION_OPTS);
  } catch {
    try {
      return await LM.availability();
    } catch {
      return 'unavailable';
    }
  }
}

/**
 * Run the built-in model. Must be called from a user gesture when the model still needs downloading.
 * Session options stay on English because that is what the Prompt API currently supports;
 * the prompt itself asks for a note in the headline's language.
 */
export async function promptNano(system: string, user: string, onProgress?: (loaded: number) => void): Promise<string> {
  const LM = api();
  if (!LM) throw new AiError('nano_missing');
  const availability = await nanoAvailability();
  if (availability === 'missing') throw new AiError('nano_missing');
  if (availability === 'unavailable') throw new AiError('nano_unavailable');

  const session = await LM.create({
    ...SESSION_OPTS,
    initialPrompts: [{ role: 'system', content: system }],
    temperature: 0.2,
    topK: 3,
    monitor(m: EventTarget) {
      m.addEventListener('downloadprogress', (e) => {
        const loaded = (e as Event & { loaded?: number }).loaded;
        if (typeof loaded === 'number') onProgress?.(loaded);
      });
    },
  });
  try {
    return await session.prompt(user);
  } finally {
    session.destroy();
  }
}
