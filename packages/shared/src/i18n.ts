export type Lang = 'he' | 'en';
export const LANGS: Lang[] = ['he', 'en'];

const he = {
  appName: 'אמ;לק',
  tagline: 'הסיפור האמיתי מאחורי הכותרת',
  // types
  type_clickbait: 'קליקבייט',
  type_misleading: 'מטעה',
  // comments
  helpful: 'מועיל',
  unhelpful: 'לא מועיל',
  anonymous: 'אנונימי',
  report: 'דיווח',
  reported: 'דווח, תודה',
  reportReason_spam: 'ספאם',
  reportReason_abuse: 'פוגעני',
  reportReason_wrong: 'לא נכון',
  reportReason_other: 'אחר',
  commentsCount: '{n} תגובות',
  oneComment: 'תגובה אחת',
  signInToVote: 'יש להתחבר כדי להצביע',
  cantVoteOwn: 'אי אפשר להצביע לתגובה שלך',
  showMore: 'עוד {n}',
  // compose
  addTldr: 'הוספת אמ;לק',
  yourTldr: 'מה הכותרת לא מספרת?',
  placeholder: 'תמצית קצרה ועניינית של הכתבה…',
  chooseType: 'סוג הכותרת',
  submit: 'פרסום',
  save: 'שמירה',
  cancel: 'ביטול',
  edit: 'עריכה',
  delete: 'מחיקה',
  confirmDelete: 'למחוק את התגובה?',
  charsLeft: '{n} תווים',
  postedAnon: 'התגובה תפורסם כאנונימית. התחברות תקשר אותה לחשבון שלך.',
  alreadyCommented: 'כבר הוספת אמ;לק לכתבה הזו. אפשר לערוך אותו.',
  noComments: 'עדיין אין אמ;לק לכתבה הזו.',
  notAvailable: 'אמ;לק לא זמין בעמוד הזה.',
  saved: 'נשמר',
  error: 'משהו השתבש, נסו שוב.',
  rateLimited: 'יותר מדי פעולות, נסו שוב בעוד דקה.',
  // account
  signIn: 'התחברות',
  signInToKeep: 'התחברו כדי להצביע ולשמור את התגובות שלכם',
  signInGoogle: 'התחברות עם Google',
  signInFacebook: 'התחברות עם Facebook',
  signInDev: 'התחברות פיתוח',
  signOut: 'התנתקות',
  signedInAs: 'מחובר/ת בתור {name}',
  chooseNickname: 'בחירת כינוי',
  nicknameHint: '3–24 תווים: אותיות, ספרות, _ . -',
  nicknameTaken: 'הכינוי תפוס',
  nicknameInvalid: 'כינוי לא תקין',
  // settings
  settings: 'הגדרות',
  language: 'שפה',
  displayMode: 'תצוגת התגובות',
  mode_badge: 'תג ליד הקישור (ברירת מחדל)',
  mode_inline: 'שורה מתחת לקישור',
  mode_tooltip: 'רק במעבר עכבר על הקישור',
  minScore: 'הסתרת תגובות עם ציון נמוך מ־',
  disabledSites: 'אתרים שבהם אמ;לק כבוי (דומיין בכל שורה)',
  disableHere: 'כיבוי באתר הזה',
  enableHere: 'הפעלה באתר הזה',
  myComments: 'התגובות שלי',
  account: 'חשבון',
  privacyNote: 'אמ;לק לא שולח לשרת את הכתובות שאתם גולשים בהן. הבדיקה נעשית במחשב שלכם.',
  // website
  navHome: 'ראשי',
  navLeaderboard: 'טבלת המובילים',
  navAccount: 'החשבון שלי',
  navModeration: 'ניהול',
  navPrivacy: 'פרטיות',
  install: 'התקנה',
  installChrome: 'הוספה ל־Chrome',
  installEdge: 'הוספה ל־Edge',
  installFirefox: 'הוספה ל־Firefox',
  github: 'קוד פתוח ב־GitHub',
  facebookPage: 'הדף בפייסבוק',
  leaderboard: 'טבלת המובילים',
  country_ALL: 'כל העולם',
  country_IL: 'ישראל',
  country_US: 'ארה״ב',
  country_GB: 'בריטניה',
  country_XX: 'אחר',
  rank: '#',
  user: 'משתמש',
  score: 'ניקוד',
  comments: 'תגובות',
  emptyBoard: 'אין עדיין נתונים.',
  memberSince: 'הצטרפ/ה ב־{date}',
  userNotFound: 'משתמש לא נמצא',
  loading: 'טוען…',
  status_hidden: 'מוסתר',
  status_deleted: 'נמחק',
  reports: 'דיווחים',
  hide: 'הסתרה',
  restore: 'שחזור',
  ban: 'חסימת משתמש',
  dismiss: 'סגירת הדיווחים',
  notAdmin: 'העמוד הזה למנהלים בלבד.',
  signInPrompt: 'התחברו כדי לראות ולערוך את התגובות שלכם.',
  publicProfile: 'העמוד הציבורי שלי',
  deleteAccount: 'מחיקת החשבון',
  deleteAccountInfo: 'מוחק את החשבון, הכינוי, כל התגובות שלך (כולל אלו שנכתבו לפני ההתחברות), ההצבעות והדיווחים שלך. אי אפשר לבטל.',
  confirmDeleteAccount: 'למחוק את החשבון ואת כל התגובות וההצבעות שלך? אי אפשר לבטל את הפעולה.',
  signInEmail: 'התחברות עם אימייל',
  emailLabel: 'כתובת אימייל',
  sendCode: 'שליחת קוד',
  codeSent: 'שלחנו קוד בן 6 ספרות ל־{email}. הקלידו אותו כאן או לחצו על הקישור שבמייל.',
  codeSentExt: 'שלחנו קוד בן 6 ספרות ל־{email}. אפשר לסגור את החלון, לפתוח את המייל ולחזור לכאן כדי להקליד את הקוד.',
  codeLabel: 'קוד מהמייל',
  verifyCode: 'כניסה',
  otherEmail: 'כתובת אחרת',
  emailInvalid: 'כתובת האימייל לא תקינה',
  codeInvalid: 'הקוד שגוי',
  codeExpired: 'הקוד פג תוקף. בקשו קוד חדש.',
  emailQuota: 'אי אפשר לשלוח מיילים כרגע. נסו מאוחר יותר או התחברו עם Google.',
  orDivider: 'או',
};

type Strings = typeof he;
export type StringKey = keyof Strings;

const en: Strings = {
  appName: 'TL;DR',
  tagline: 'The real story behind the headline',
  type_clickbait: 'Clickbait',
  type_misleading: 'Misleading',
  helpful: 'Helpful',
  unhelpful: 'Not helpful',
  anonymous: 'Anonymous',
  report: 'Report',
  reported: 'Reported, thanks',
  reportReason_spam: 'Spam',
  reportReason_abuse: 'Abusive',
  reportReason_wrong: 'Incorrect',
  reportReason_other: 'Other',
  commentsCount: '{n} comments',
  oneComment: '1 comment',
  signInToVote: 'Sign in to vote',
  cantVoteOwn: "You can't vote on your own comment",
  showMore: '{n} more',
  addTldr: 'Add a TL;DR',
  yourTldr: "What doesn't the headline tell you?",
  placeholder: 'A short, factual summary of the article…',
  chooseType: 'Headline type',
  submit: 'Post',
  save: 'Save',
  cancel: 'Cancel',
  edit: 'Edit',
  delete: 'Delete',
  confirmDelete: 'Delete this comment?',
  charsLeft: '{n} characters',
  postedAnon: 'This will be posted anonymously. Signing in links it to your account.',
  alreadyCommented: 'You already added a TL;DR for this article. You can edit it.',
  noComments: 'No TL;DR for this article yet.',
  notAvailable: 'TL;DR is not available on this page.',
  saved: 'Saved',
  error: 'Something went wrong, please try again.',
  rateLimited: 'Too many actions, try again in a minute.',
  signIn: 'Sign in',
  signInToKeep: 'Sign in to vote and keep your comments',
  signInGoogle: 'Sign in with Google',
  signInFacebook: 'Sign in with Facebook',
  signInDev: 'Dev sign-in',
  signOut: 'Sign out',
  signedInAs: 'Signed in as {name}',
  chooseNickname: 'Choose a nickname',
  nicknameHint: '3–24 characters: letters, digits, _ . -',
  nicknameTaken: 'That nickname is taken',
  nicknameInvalid: 'Invalid nickname',
  settings: 'Settings',
  language: 'Language',
  displayMode: 'Comment display',
  mode_badge: 'Badge next to the link (default)',
  mode_inline: 'Line under the link',
  mode_tooltip: 'Only when hovering the link',
  minScore: 'Hide comments scoring below',
  disabledSites: 'Sites where TL;DR is off (one domain per line)',
  disableHere: 'Turn off on this site',
  enableHere: 'Turn on on this site',
  myComments: 'My comments',
  account: 'Account',
  privacyNote: "TL;DR never sends the addresses you browse to the server. Matching happens on your computer.",
  navHome: 'Home',
  navLeaderboard: 'Leaderboard',
  navAccount: 'My account',
  navModeration: 'Moderation',
  navPrivacy: 'Privacy',
  install: 'Install',
  installChrome: 'Add to Chrome',
  installEdge: 'Add to Edge',
  installFirefox: 'Add to Firefox',
  github: 'Open source on GitHub',
  facebookPage: 'Facebook page',
  leaderboard: 'Leaderboard',
  country_ALL: 'Worldwide',
  country_IL: 'Israel',
  country_US: 'United States',
  country_GB: 'United Kingdom',
  country_XX: 'Other',
  rank: '#',
  user: 'User',
  score: 'Score',
  comments: 'Comments',
  emptyBoard: 'No data yet.',
  memberSince: 'Joined {date}',
  userNotFound: 'User not found',
  loading: 'Loading…',
  status_hidden: 'Hidden',
  status_deleted: 'Deleted',
  reports: 'Reports',
  hide: 'Hide',
  restore: 'Restore',
  ban: 'Ban user',
  dismiss: 'Dismiss reports',
  notAdmin: 'This page is for moderators only.',
  signInPrompt: 'Sign in to see and edit your comments.',
  publicProfile: 'My public page',
  deleteAccount: 'Delete account',
  deleteAccountInfo: 'Deletes your account, nickname, all your comments (including those written before you signed in), your votes and your reports. This cannot be undone.',
  confirmDeleteAccount: 'Delete your account and all your comments and votes? This cannot be undone.',
  signInEmail: 'Sign in with email',
  emailLabel: 'Email address',
  sendCode: 'Send code',
  codeSent: 'We sent a 6-digit code to {email}. Type it here or click the link in the email.',
  codeSentExt: 'We sent a 6-digit code to {email}. You can close this window, open the email and come back here to type the code.',
  codeLabel: 'Code from the email',
  verifyCode: 'Sign in',
  otherEmail: 'Different address',
  emailInvalid: 'That email address is not valid',
  codeInvalid: 'Wrong code',
  codeExpired: 'The code has expired. Ask for a new one.',
  emailQuota: "We can't send emails right now. Try again later or sign in with Google.",
  orDivider: 'or',
};

export const STRINGS: Record<Lang, Strings> = { he, en };

export function t(lang: Lang, key: StringKey, vars?: Record<string, string | number>): string {
  let s: string = STRINGS[lang][key] ?? STRINGS.en[key] ?? key;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, String(v));
  return s;
}

export function dirOf(lang: Lang): 'rtl' | 'ltr' {
  return lang === 'he' ? 'rtl' : 'ltr';
}

export function detectLang(navLang: string | undefined): Lang {
  return navLang?.toLowerCase().startsWith('he') || navLang?.toLowerCase().startsWith('iw') ? 'he' : 'en';
}

export function commentsLabel(lang: Lang, n: number): string {
  return n === 1 ? t(lang, 'oneComment') : t(lang, 'commentsCount', { n });
}

export function countryLabel(lang: Lang, code: string): string {
  const key = `country_${code}` as StringKey;
  if (key in STRINGS[lang]) return t(lang, key);
  try {
    return new Intl.DisplayNames([lang], { type: 'region' }).of(code) ?? code;
  } catch {
    return code;
  }
}

export function timeAgo(ts: number, lang: Lang, now = Date.now()): string {
  const rtf = new Intl.RelativeTimeFormat(lang, { numeric: 'auto' });
  const sec = Math.round((ts - now) / 1000);
  const abs = Math.abs(sec);
  if (abs < 60) return rtf.format(sec, 'second');
  if (abs < 3600) return rtf.format(Math.round(sec / 60), 'minute');
  if (abs < 86400) return rtf.format(Math.round(sec / 3600), 'hour');
  if (abs < 86400 * 30) return rtf.format(Math.round(sec / 86400), 'day');
  if (abs < 86400 * 365) return rtf.format(Math.round(sec / (86400 * 30)), 'month');
  return rtf.format(Math.round(sec / (86400 * 365)), 'year');
}

/** Label for a comment type, preferring server-provided labels. */
export function typeLabel(
  lang: Lang,
  code: string,
  types?: Array<{ code: string; label_he: string; label_en: string }>,
): string {
  const found = types?.find((x) => x.code === code);
  if (found) return lang === 'he' ? found.label_he : found.label_en;
  const key = `type_${code}` as StringKey;
  return key in STRINGS[lang] ? t(lang, key) : code;
}
