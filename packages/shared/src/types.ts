/** Comment type codes are data-driven (comment_types table); these are the seeded ones. */
export type CommentTypeCode = 'clickbait' | 'misleading' | (string & {});

export interface CommentType {
  code: CommentTypeCode;
  label_he: string;
  label_en: string;
  color: string;
  sort: number;
}

export const DEFAULT_COMMENT_TYPES: CommentType[] = [
  { code: 'clickbait', label_he: 'קליקבייט', label_en: 'Clickbait', color: '#8a6a42', sort: 1 },
  { code: 'misleading', label_he: 'מטעה', label_en: 'Misleading', color: '#b3261e', sort: 2 },
];

/** Public, cacheable view of a comment (no viewer-specific data). */
export interface PublicComment {
  id: string;
  type: CommentTypeCode;
  body: string;
  up: number;
  down: number;
  score: number;
  createdAt: number;
  /** null = anonymous or no nickname yet. */
  author: string | null;
  /** The author started from an answer suggested by AI. */
  ai: boolean;
}

/** A comment as seen by a specific viewer. */
export interface ViewerComment extends PublicComment {
  mine?: boolean;
  myVote?: -1 | 0 | 1;
}

/** GET /bucket/:prefix */
export interface BucketPayload {
  prefix: string;
  generatedAt: number;
  /** url hash → comments, already sorted. */
  articles: Record<string, PublicComment[]>;
}

export interface ArticleInfo {
  hash: string;
  url: string;
  domain: string;
  country: string;
  title: string | null;
}

/** GET /article/:hash */
export interface ArticlePayload {
  article: ArticleInfo | null;
  comments: ViewerComment[];
}

export interface Me {
  id: string;
  nickname: string | null;
  role: 'user' | 'admin';
}

export interface LeaderboardRow {
  rank: number;
  nickname: string;
  score: number;
  comments: number;
}

export interface UserComment extends ViewerComment {
  article: { url: string; title: string | null; domain: string; country: string };
  /** The headline the author clicked to get to the article; null when unknown or left out. */
  clickedTitle: string | null;
  status: 'visible' | 'hidden' | 'deleted';
}

/** new/old: by date. top/low: by score. */
export type CommentSort = 'new' | 'old' | 'top' | 'low';

/** GET /comments */
export interface CommentPage {
  /** Matching comments in all pages; null on pages after the first. */
  total: number | null;
  /** Pass back as `cursor` for the next page; null on the last page. */
  next: string | null;
  comments: UserComment[];
}

/** GET /comments/facets */
export interface CommentFacets {
  sites: Array<{ value: string; count: number }>;
  langs: Array<{ value: string; count: number }>;
}

export type ReportReason = 'spam' | 'abuse' | 'wrong' | 'other';
export const REPORT_REASONS: ReportReason[] = ['spam', 'abuse', 'wrong', 'other'];

export const MAX_BODY = 280;
export const MIN_BODY = 2;
export const MAX_TITLE = 300;
export const NICKNAME_RE = /^[\p{L}\p{N}_.\-]{3,24}$/u;
