import type { Env } from './env';
import { ApiError } from './util';

export type MailLang = 'he' | 'en';

export interface SignInMail {
  to: string;
  code: string;
  link: string;
  lang: MailLang;
}

const TEXT = {
  he: {
    subject: (code: string) => `קוד הכניסה שלך לאמ;לק: ${code}`,
    intro: 'הקוד שלך לכניסה לאמ;לק:',
    or: 'או לחצו על הקישור כדי להתחבר באתר:',
    button: 'כניסה לאמ;לק',
    expiry: 'הקוד והקישור תקפים ל־15 דקות ולשימוש אחד.',
    ignore: 'לא ביקשתם להתחבר? אפשר להתעלם מההודעה הזו.',
  },
  en: {
    subject: (code: string) => `Your TL;DR sign-in code: ${code}`,
    intro: 'Your code for signing in to TL;DR:',
    or: 'Or click the link to sign in on the website:',
    button: 'Sign in to TL;DR',
    expiry: 'The code and link are valid for 15 minutes and can be used once.',
    ignore: "Didn't ask to sign in? You can ignore this email.",
  },
};

const esc = (s: string) => s.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);

export function renderSignInMail(m: SignInMail): { subject: string; html: string; text: string } {
  const t = TEXT[m.lang];
  const dir = m.lang === 'he' ? 'rtl' : 'ltr';
  const html = `<!doctype html><html lang="${m.lang}" dir="${dir}"><body style="margin:0;background:#f7f4ef;font-family:Arial,Helvetica,sans-serif;color:#1d1a16">
<div style="max-width:440px;margin:0 auto;padding:32px 20px" dir="${dir}">
<p style="font-size:16px;margin:0 0 12px">${esc(t.intro)}</p>
<p style="font-size:32px;letter-spacing:6px;font-weight:bold;margin:0 0 24px;direction:ltr;text-align:${dir === 'rtl' ? 'right' : 'left'}">${esc(m.code)}</p>
<p style="font-size:15px;margin:0 0 12px">${esc(t.or)}</p>
<p style="margin:0 0 24px"><a href="${esc(m.link)}" style="display:inline-block;background:#6e5233;color:#fff;text-decoration:none;padding:10px 18px;border-radius:6px;font-size:15px">${esc(t.button)}</a></p>
<p style="font-size:13px;color:#6b645b;margin:0 0 6px">${esc(t.expiry)}</p>
<p style="font-size:13px;color:#6b645b;margin:0">${esc(t.ignore)}</p>
</div></body></html>`;
  const text = `${t.intro}\n\n${m.code}\n\n${t.or}\n${m.link}\n\n${t.expiry}\n${t.ignore}\n`;
  return { subject: t.subject(m.code), html, text };
}

export async function sendSignInMail(env: Env, m: SignInMail): Promise<void> {
  const { subject, html, text } = renderSignInMail(m);
  if (env.DEV_AUTH === '1' && !env.RESEND_API_KEY) {
    // Development only: keep the last message so tests and the local e2e can read the code.
    await env.KV.put(`dev-mail:${m.to}`, JSON.stringify(m), { expirationTtl: 600 });
    console.log(`[dev email] ${m.to}: ${m.code} ${m.link}`);
    return;
  }
  if (!env.RESEND_API_KEY || !env.EMAIL_FROM) throw new ApiError(500, 'email_not_configured');
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: env.EMAIL_FROM, to: [m.to], subject, html, text }),
  });
  if (res.status === 429) throw new ApiError(503, 'email_quota');
  if (!res.ok) {
    console.error('resend failed', res.status, await res.text().catch(() => ''));
    throw new ApiError(502, 'email_failed');
  }
}
