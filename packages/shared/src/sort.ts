import type { PublicComment } from './types';

/** Votes first (net score, highest first), then newest first. Stable tie-break by id. */
export function compareComments(a: PublicComment, b: PublicComment): number {
  return b.score - a.score || b.createdAt - a.createdAt || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

export function sortComments<T extends PublicComment>(list: T[]): T[] {
  return [...list].sort(compareComments);
}
