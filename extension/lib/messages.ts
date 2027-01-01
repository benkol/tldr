import type { ArticlePayload, CommentType, Me, PublicComment, ReportReason } from '@tldr/shared';

export type DisplayMode = 'badge' | 'inline' | 'tooltip';

/** AI services the user can connect with their own key. */
export type AiProvider = 'gemini' | 'openrouter' | 'openai' | 'claude' | 'grok';

export interface Settings {
  /** null = follow the browser language */
  lang: 'he' | 'en' | null;
  mode: DisplayMode;
  minScore: number;
  disabledSites: string[];
  /** null = AI answers are off */
  ai: AiProvider | null;
}

export const DEFAULT_SETTINGS: Settings = { lang: null, mode: 'badge', minScore: -5, disabledSites: [], ai: null };

export type Provider = 'google' | 'facebook' | 'email' | 'dev';

export interface AuthState {
  me: Me | null;
  signedIn: boolean;
  /** Sign-in providers the server currently offers. */
  providers?: Provider[];
  /** An emailed code is waiting to be typed in (kept while the popup is closed). */
  pendingEmail?: string | null;
}

/** Messages from content script / popup / options → background. */
export type Msg =
  | { type: 'lookup'; urls: string[] }
  | { type: 'pageSeen'; url: string }
  | { type: 'article'; url: string }
  | { type: 'commentTypes' }
  | { type: 'clicked'; url: string; title: string }
  | { type: 'clickedTitle'; urls: string[] }
  | { type: 'forgetClicked'; urls: string[] }
  | { type: 'post'; url: string; title: string | null; clickedTitle?: string | null; commentType: string; body: string; ai?: boolean }
  | { type: 'edit'; id: string; commentType?: string; body?: string; ai?: boolean; url: string }
  | { type: 'delete'; id: string; url: string }
  | { type: 'vote'; id: string; value: -1 | 0 | 1; url?: string }
  | { type: 'report'; id: string; reason: ReportReason }
  | { type: 'state'; ids: string[] }
  | { type: 'auth' }
  | { type: 'signIn'; provider: Provider; devUser?: string }
  | { type: 'signOut' }
  | { type: 'nickname'; nickname: string }
  | { type: 'emailStart'; email: string; lang: 'he' | 'en' }
  | { type: 'emailVerify'; code: string }
  | { type: 'emailCancel' }
  | { type: 'openOptions' };

export interface LookupHit {
  /** index into the request's `urls` */
  i: number;
  hash: string;
  comments: PublicComment[];
}

export interface Result<T> {
  ok: boolean;
  data?: T;
  error?: string;
}

export interface Responses {
  lookup: LookupHit[];
  pageSeen: null;
  article: ArticlePayload & { hash: string | null };
  commentTypes: CommentType[];
  clicked: null;
  clickedTitle: string | null;
  forgetClicked: null;
  post: { hash: string };
  edit: null;
  delete: null;
  vote: { up: number; down: number; score: number; myVote: -1 | 0 | 1 };
  report: null;
  state: { votes: Record<string, number>; mine: string[] };
  auth: AuthState;
  signIn: AuthState;
  signOut: AuthState;
  nickname: AuthState;
  emailStart: AuthState;
  emailVerify: AuthState;
  emailCancel: AuthState;
  openOptions: null;
}

/** Content script → page info, answered by the content script for the popup. */
export interface PageInfo {
  url: string;
  title: string | null;
}
