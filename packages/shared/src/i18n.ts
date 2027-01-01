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
  headlineYouClicked: 'הכותרת שלחצתם עליה',
  headlineYouClickedNote: 'תפורסם יחד עם התגובה.',
  removeHeadline: 'הסרת הכותרת',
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
  // AI answers
  aiTitle: 'תשובות AI',
  aiOff: 'כבוי',
  aiIntro: 'כפתור בתיבת התגובה שקורא את הכתבה ומציע תשובה. אתם בודקים אותה, בוחרים את סוג הכותרת ומפרסמים.',
  aiHowKey: 'איך יוצרים מפתח?',
  aiHowSignIn: 'איך מתחברים?',
  // Steps: one per line, with [text](address) links. Button names stay in English, as on the services' sites.
  aiStepsGemini: `פותחים את [Google AI Studio](https://aistudio.google.com/apikey) ומתחברים עם חשבון Google.
מאשרים את התנאים, אם מופיעים. לפעמים כבר מחכה שם מפתח מוכן.
אם אין מפתח, לוחצים על ״Create API key״. לא צריך כרטיס אשראי.
מעתיקים את המפתח, מדביקים אותו כאן ולוחצים על ״חיבור״.`,
  aiStepsOpenRouter: `לוחצים על ״התחברות עם OpenRouter״. נפתח חלון של OpenRouter.
מתחברים או פותחים חשבון. לא צריך לקנות קרדיט.
מאשרים את החיבור. מגבלת ההוצאה המוצעת היא דולר אחד, ואפשר לשנות אותה.
החלון נסגר והתוסף מחובר. אם מופיעה הודעה שהגדרות הפרטיות חוסמות את המודל, מאפשרים מודלים חינמיים ב[הגדרות הפרטיות](https://openrouter.ai/settings/privacy).`,
  aiStepsOpenAi: `מתחברים ל[אתר המפתחים של OpenAI](https://platform.openai.com/api-keys). ייתכן שתתבקשו לאמת מספר טלפון.
מוודאים שיש קרדיט ב[עמוד החיוב](https://platform.openai.com/settings/organization/billing/overview). החיוב נפרד מהמנוי ל־ChatGPT.
ב[עמוד המפתחות](https://platform.openai.com/api-keys) יוצרים מפתח חדש ומעתיקים אותו מיד.
מדביקים את המפתח כאן ולוחצים על ״חיבור״.`,
  aiStepsClaude: `מתחברים ל־[Claude Console](https://platform.claude.com/keys/api-keys). זה חשבון נפרד מ־claude.ai.
מוודאים שיש קרדיט ב[עמוד החיוב](https://platform.claude.com/settings/billing).
ב[עמוד המפתחות](https://platform.claude.com/keys/api-keys) לוחצים על ״Create key״. אם מוצעות דרכי חיבור אחרות, בוחרים ״Somewhere else״.
תחת ״Scope״ בוחרים סביבת עבודה (workspace), ולא ״Organization״.
מעתיקים את המפתח מיד, כי הוא מוצג פעם אחת. מדביקים אותו כאן ולוחצים על ״חיבור״.`,
  aiStepsGrok: `מתחברים ל־[Grok Console](https://console.x.ai). החיוב נפרד מהמנוי ל־Grok.
קונים קרדיט ב[עמוד החיוב](https://console.x.ai/team/default/billing).
יוצרים מפתח ב[עמוד המפתחות](https://console.x.ai/team/default/api-keys) ומעתיקים אותו.
מדביקים את המפתח כאן ולוחצים על ״חיבור״.`,
  aiKey: 'מפתח {name}',
  aiSignIn: 'התחברות עם {name}',
  aiSigningIn: 'ממשיכים בחלון שנפתח…',
  aiKeyConnect: 'חיבור',
  aiKeyReady: '{name} מחובר.',
  aiKeyWorks: 'המפתח עובד.',
  aiKeyTest: 'בדיקה',
  aiKeyRemove: 'הסרת המפתח',
  aiChecking: 'בודק…',
  aiPrivacy: 'המפתח נשמר רק בדפדפן הזה. בלחיצה על הכפתור, הכותרת וטקסט הכתבה נשלחים ישירות אל {company}, ולא אלינו.',
  aiNoteGemini: 'המפתח חינמי. בשימוש החינמי יש מגבלה יומית, ו־Google משתמשת במידע לשיפור המוצרים שלה. לפי התנאים של Google, השימוש מגיל 18, ובאירופה ובבריטניה צריך להפעיל תשלום.',
  aiNotePaid: 'השימוש בתשלום, לפי החשבון שלכם בשירות. מנוי רגיל לצ׳אט לא תמיד כולל אותו. עדיין לא בדקנו את התשובות בעברית.',
  aiNoteOpenRouter: 'בלי להעתיק מפתח, ומגיל 18. בלי קרדיט בחשבון משתמשים במודל חינמי, עד 50 תשובות ביום, ומי שמפעיל אותו עשוי להשתמש במידע. אם קניתם קרדיט, התשובות מגיעות מ־Gemini ועולות בערך עשירית סנט כל אחת. בבדיקה שלנו המודל החינמי ענה טוב בעברית, אבל לאט יותר, ולפעמים הוא עמוס.',
  aiFill: 'הצעת תשובה עם AI',
  aiWorking: 'ה־AI קורא את הכתבה וחושב…',
  aiCheckIt: 'נכתב על ידי AI. בדקו לפני הפרסום. התגובה תסומן ״בעזרת AI״.',
  aiLabel: 'בעזרת AI',
  aiLabelHint: 'הכותב/ת התחיל/ה מתשובה שהציע AI.',
  aiUndo: 'ביטול השינוי',
  aiBadKey: 'המפתח לא התקבל. בדקו שהועתק במלואו, או התחברו מחדש בהגדרות.',
  aiLimit: 'הגעתם למגבלת השימוש ב־AI, או שנגמר הקרדיט בחשבון.',
  aiBusy: 'שירות ה־AI עמוס. נסו שוב בעוד רגע.',
  aiOffline: 'אין חיבור לשירות ה־AI.',
  aiNotSignedIn: 'ההתחברות לא הושלמה. נסו שוב.',
  aiDataPolicy: 'הגדרות הפרטיות בחשבון OpenRouter חוסמות את המודל. אפשר לשנות אותן ב־openrouter.ai/settings/privacy.',
  aiNoPage: 'לא הצלחנו לקרוא את העמוד. רעננו אותו ונסו שוב.',
  aiNoArticle: 'לא נמצא מספיק טקסט בעמוד. אולי הכתבה למנויים בלבד.',
  aiNoAnswer: 'ה־AI לא מצא תשובה בכתבה.',
  // website
  headlineInArticle: 'הכותרת בכתבה עצמה',
  navHome: 'ראשי',
  navComments: 'כל התגובות',
  browseLead: 'מה הקהילה כתבה על כתבות מכל האתרים.',
  searchComments: 'חיפוש בתגובות ובכותרות',
  sortBy: 'מיון',
  sort_new: 'החדשות קודם',
  sort_old: 'הישנות קודם',
  sort_top: 'הניקוד הגבוה קודם',
  sort_low: 'הניקוד הנמוך קודם',
  site: 'אתר',
  allSites: 'כל האתרים',
  allTypes: 'כל הסוגים',
  articleLanguage: 'שפת הכתבה',
  allLanguages: 'כל השפות',
  otherLanguage: 'אחרת',
  dates: 'תאריך',
  dates_all: 'כל הזמנים',
  dates_1: 'היום',
  dates_7: '7 הימים האחרונים',
  dates_30: '30 הימים האחרונים',
  dates_custom: 'טווח תאריכים…',
  dateFrom: 'מתאריך',
  dateTo: 'עד תאריך',
  minVotes: 'ניקוד מינימלי',
  moreFilters: 'עוד סינונים',
  clearFilters: 'ניקוי הסינון',
  copyLink: 'העתקת קישור לתוצאות',
  linkCopied: 'הקישור הועתק',
  loadMore: 'עוד תגובות',
  noMatches: 'אין תגובות שמתאימות לסינון.',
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
  headlineYouClicked: 'The headline you clicked',
  headlineYouClickedNote: 'It will be posted with your comment.',
  removeHeadline: 'Remove headline',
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
  aiTitle: 'AI answers',
  aiOff: 'Disabled',
  aiIntro: 'A button in the comment box that reads the article and suggests an answer. You check it, pick the headline type and post.',
  aiHowKey: 'How do I get a key?',
  aiHowSignIn: 'How do I connect?',
  aiStepsGemini: `Open [Google AI Studio](https://aistudio.google.com/apikey) and sign in with your Google account.
Accept the terms if they appear. A key may already be waiting for you there.
If there is no key, click "Create API key". You don't need a credit card.
Copy the key, paste it here and click "Connect".`,
  aiStepsOpenRouter: `Click "Sign in with OpenRouter". An OpenRouter window opens.
Sign in or create an account. You don't need to buy credit.
Approve the connection. The suggested spending limit is $1, and you can change it.
The window closes and the extension is connected. If a message says your privacy settings block the model, allow free models in the [privacy settings](https://openrouter.ai/settings/privacy).`,
  aiStepsOpenAi: `Sign in to [OpenAI's developer site](https://platform.openai.com/api-keys). You may be asked to verify a phone number.
Check that you have credit on the [billing page](https://platform.openai.com/settings/organization/billing/overview). It's billed separately from ChatGPT.
On the [keys page](https://platform.openai.com/api-keys), create a new key and copy it right away.
Paste the key here and click "Connect".`,
  aiStepsClaude: `Sign in to the [Claude Console](https://platform.claude.com/keys/api-keys). It's a separate account from claude.ai.
Check that you have credit on the [billing page](https://platform.claude.com/settings/billing).
On the [keys page](https://platform.claude.com/keys/api-keys), click "Create key". If it offers other ways to connect, choose "Somewhere else".
Under "Scope", choose a workspace, not "Organization".
Copy the key right away, as it's shown only once. Paste it here and click "Connect".`,
  aiStepsGrok: `Sign in to the [Grok Console](https://console.x.ai). It's billed separately from a Grok subscription.
Buy credit on the [billing page](https://console.x.ai/team/default/billing).
Create a key on the [keys page](https://console.x.ai/team/default/api-keys) and copy it.
Paste the key here and click "Connect".`,
  aiKey: '{name} key',
  aiSignIn: 'Sign in with {name}',
  aiSigningIn: 'Continue in the window that opened…',
  aiKeyConnect: 'Connect',
  aiKeyReady: '{name} is connected.',
  aiKeyWorks: 'The key works.',
  aiKeyTest: 'Test',
  aiKeyRemove: 'Remove key',
  aiChecking: 'Checking…',
  aiPrivacy: 'The key is kept only in this browser. When you click the button, the headline and the article text are sent directly to {company}, not to us.',
  aiNoteGemini: 'The key is free. Free use has a daily limit, and Google uses the data to improve its products. Google\'s terms require you to be 18 or older, and to turn on billing in Europe and the UK.',
  aiNotePaid: "Use is paid, through your account with the service. A regular chat subscription doesn't always include it. We haven't tested its answers in Hebrew yet.",
  aiNoteOpenRouter: "No key to copy; you must be 18 or older. Without credit in your account you get a free model, up to 50 answers a day, and whoever runs it may use the data. If you bought credit, answers come from Gemini and cost about a tenth of a cent each. In our test the free model answered well in Hebrew, but it's slower and sometimes busy.",
  aiFill: 'Suggest an answer with AI',
  aiWorking: 'The AI is reading the article and thinking…',
  aiCheckIt: 'Written by AI. Check it before posting. Your comment will be marked "With AI".',
  aiLabel: 'With AI',
  aiLabelHint: 'The author started from an answer suggested by AI.',
  aiUndo: 'Undo',
  aiBadKey: "The key wasn't accepted. Check that it was copied in full, or connect again in Settings.",
  aiLimit: "You've reached the AI usage limit, or your account is out of credit.",
  aiBusy: 'The AI service is busy. Try again in a moment.',
  aiOffline: "Can't reach the AI service.",
  aiNotSignedIn: "Sign-in wasn't completed. Try again.",
  aiDataPolicy: 'The privacy settings of your OpenRouter account block this model. You can change them at openrouter.ai/settings/privacy.',
  aiNoPage: "Couldn't read the page. Reload it and try again.",
  aiNoArticle: 'Not enough text on the page. The article may be for subscribers only.',
  aiNoAnswer: "The AI didn't find an answer in the article.",
  headlineInArticle: 'Headline in the article',
  navHome: 'Home',
  navComments: 'All comments',
  browseLead: 'What the community wrote about articles from every site.',
  searchComments: 'Search comments and headlines',
  sortBy: 'Sort',
  sort_new: 'Newest first',
  sort_old: 'Oldest first',
  sort_top: 'Highest score first',
  sort_low: 'Lowest score first',
  site: 'Site',
  allSites: 'All sites',
  allTypes: 'All types',
  articleLanguage: 'Article language',
  allLanguages: 'All languages',
  otherLanguage: 'Other',
  dates: 'Date',
  dates_all: 'Any time',
  dates_1: 'Today',
  dates_7: 'Last 7 days',
  dates_30: 'Last 30 days',
  dates_custom: 'Date range…',
  dateFrom: 'From date',
  dateTo: 'To date',
  minVotes: 'Minimum score',
  moreFilters: 'More filters',
  clearFilters: 'Clear filters',
  copyLink: 'Copy link to these results',
  linkCopied: 'Link copied',
  loadMore: 'More comments',
  noMatches: 'No comments match these filters.',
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
