# אמ;לק / TL;DR — v2

Community notes on clickbait and misleading headlines, shown next to every link to the article, anywhere on the web.
Official extension of the [**אמ;לק** Facebook page](https://www.facebook.com/this.is.amlk/).

**Website:** [tldr.benkol.com](https://tldr.benkol.com) · [English](https://tldr.benkol.com/en/)

```
packages/shared   URL normalization, hashing, Bloom filter, types, he/en strings (used everywhere)
api               Cloudflare Worker (Hono) + D1 + KV — serves /api/* and the static website
extension         WXT, Manifest V3 — builds Chrome, Edge and Firefox
web               Astro static site (Hebrew at /, English at /en/)
scripts           icons, dev seed data, end-to-end test, fixtures
```

## How it works

- **Matching:** every link is normalized (`packages/shared/src/url.ts`). That means no scheme, no `www.`/`m.`, no fragment and no trailing slash, and Facebook/Google redirect wrappers are unwrapped. Shortened links (`t.co`, `bit.ly`, …) are matched only when their tooltip holds the full address, as on X; the shortener is never contacted. Known news sites drop all query params, apart from a keep-list such as Globes `did`. Other sites drop only tracking params (`utm_*`, `fbclid`, …). The normalized URL is then hashed with SHA-256.
- **Privacy and load:**
  - The extension downloads a Bloom filter of all hashes that have notes (`/api/v1/filter`). It is ~1.8 KB per 1,000 articles (sized with 50% head-room for a ~1% false-positive rate), edge-cached, uses ETag, and is refreshed every 15 minutes. Every link is checked against it **locally**.
  - Only filter hits trigger a request, and even then only for a *bucket*: the first 3 hex characters of the hash, so 1 of 4,096 buckets (`/api/v1/bucket/abc`). The server never learns which link you saw. Buckets are edge-cached for 60 seconds and cached in the extension's session storage.
  - Viewer-specific state (your votes) is fetched only when you open a popover while signed in.
- **Identity:**
  - Anonymous users get a random device secret; the server stores only its hash.
  - Signing in with Google or Facebook stores only `HMAC(provider:sub)` (no email, name or picture) plus a nickname you choose.
  - Email sign-in sends a 6-digit code and a one-click link through [Resend](https://resend.com). Only `HMAC(email:<address>)` is stored. Codes last 15 minutes, lock after 5 wrong tries, and are limited to 5 per address per hour. Sending stops at `EMAIL_DAILY_CAP` (default 95) per 24 hours, to stay inside Resend's free 100/day.
  - The server tells clients which sign-in buttons to show (`/api/v1/auth/providers`): a provider appears once its secrets are set, unless it's listed in `HIDDEN_PROVIDERS` in `wrangler.jsonc`.
  - When you sign in, that device's anonymous notes move to your account.
- **AI answers (off by default):** a button in the popup reads the open article and suggests a note, through the user's own Gemini, OpenRouter, OpenAI, Claude or Grok account (`extension/lib/ai`). The browser calls the service directly; the article and the key never reach our server. The user picks the type and posts, and a note that started from an answer is labelled "With AI".
- **Sorting:** net score (helpful − not helpful), then newest first.
- **Leaderboards:** net votes on a user's notes, per country of the news site (`packages/shared/src/country.ts`), plus a worldwide board.
- **Moderation:**
  - A note is auto-hidden after 5 distinct reports.
  - Admins can hide or restore a note, dismiss its reports, or ban its author (account or anonymous device) at `/moderation/`.

## Local development

Requires Node 20+.

```powershell
npm install
npm run icons                                   # renders scripts/logo.svg → extension + site icons
npm run build:web                               # the Worker serves web/dist
npm run db:migrate:local -w @tldr/api           # local D1
npm run dev:api                                 # API + site on http://localhost:8787 (dev sign-in enabled)
node scripts/seed-dev.mjs                       # optional sample users, notes, votes
```

Extension against the local API:

```powershell
"WXT_API_BASE=http://localhost:8787" | Out-File -Encoding utf8 extension/.env.development
npm run dev:ext            # opens a browser with the extension loaded (or: npx wxt build, then load extension/.output/chrome-mv3 unpacked)
```

A dev build shows a **Dev sign-in** button, so you don't need real OAuth apps locally.

For hot reload of the site, run `npm run dev:web` (Astro on :4321, `/api` proxied to :8787).

## Tests

```powershell
npm test                   # shared unit tests (URL normalization, Bloom filter, sorting) + Worker integration tests
node scripts/e2e.mjs       # needs dev:api running + seed data; drives Edge with the real extension (18 checks)
```

## Deploying to tldr.benkol.com (Cloudflare)

Requires a Cloudflare account with the `benkol.com` zone.

1. Create the database and KV namespace, then paste their ids into `api/wrangler.jsonc`:
   ```powershell
   npx wrangler d1 create tldr
   npx wrangler kv namespace create tldr
   npm run db:migrate:remote -w @tldr/api
   ```
2. **Google OAuth:** in Google Cloud Console → Credentials → OAuth client (Web application), set the redirect URI to `https://tldr.benkol.com/api/v1/auth/google/callback`. The only scope needed is `openid`.
3. **Facebook Login:** in Meta for Developers, create an app with Facebook Login. Set the valid OAuth redirect URI to `https://tldr.benkol.com/api/v1/auth/facebook/callback`. The only permission needed is `public_profile`.
4. **Email sign-in (Resend):** create a free account at resend.com, add the domain `benkol.com` (its DNS records can be added automatically on Cloudflare), and create an API key with "Sending access". The sender address is `EMAIL_FROM` in `wrangler.jsonc`.
5. Set the secrets:
   ```powershell
   cd api
   npx wrangler secret put SESSION_SECRET        # long random string — never change it, user ids are derived from it
   npx wrangler secret put GOOGLE_CLIENT_ID
   npx wrangler secret put GOOGLE_CLIENT_SECRET
   npx wrangler secret put FACEBOOK_APP_ID
   npx wrangler secret put FACEBOOK_APP_SECRET
   npx wrangler secret put RESEND_API_KEY
   ```
6. Deploy with `npm run deploy` (builds the site, then deploys the Worker). The custom domain `tldr.benkol.com` is attached by the `routes` entry in `wrangler.jsonc`.
7. Make yourself an admin after signing in once:
   ```powershell
   npx wrangler d1 execute tldr --remote --command "UPDATE users SET role='admin' WHERE nickname='YOUR_NICK'"
   ```
8. Build the store packages with `npm run zip -w @tldr/extension`, which creates zips for Chrome, Edge and Firefox in `extension/.output`. Then put the store URLs and the GitHub URL into `web/src/config.ts`.

Cost: all of this fits the Workers free tier at small scale. The $5/month Workers Paid plan raises the limits on D1, KV writes and CPU when traffic grows.

## Adding a title type later

Insert a row into `comment_types`, for example:

```sql
INSERT INTO comment_types (code,label_he,label_en,color,sort) VALUES ('outdated','ישן','Outdated','#5b7a8a',3);
```

The extension and site read the types from `/api/v1/comment-types`.

## Credits

The logo semicolon is the glyph from [David Libre](https://github.com/meirsadan/david-libre), licensed under the SIL Open Font License 1.1.
