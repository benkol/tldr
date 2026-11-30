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
  { code: 'clickbait', label_he: 'קליקבייט', label_en: 'Clickbait', color: '#b4533f', sort: 1 },
  { code: 'misleading', label_he: 'מטעה', label_en: 'Misleading', color: '#b7862b', sort: 2 },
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
  status: 'visible' | 'hidden' | 'deleted';
}

export type ReportReason = 'spam' | 'abuse' | 'wrong' | 'other';
export const REPORT_REASONS: ReportReason[] = ['spam', 'abuse', 'wrong', 'other'];

export const MAX_BODY = 280;
export const MIN_BODY = 2;
export const NICKNAME_RE = /^[\p{L}\p{N}_.\-]{3,24}$/u;
