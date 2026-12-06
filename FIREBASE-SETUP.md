# PitStop — Firebase Setup (shared project)

The whole team uses **one** Firebase project. Use these values; don't create your own project.

| | |
|---|---|
| Project name | PitStop |
| Project ID | `pitstop-5ba45` |
| Console | https://console.firebase.google.com/project/pitstop-5ba45 |
| Firestore | `(default)` database, Standard edition, **asia-south1 (Mumbai)** |
| Auth | **Google sign-in enabled** |
| Security rules | Published from `firestore.rules` (Part B) |
| Plan | Spark (free). Firebase Storage is **not used**: photos and videos go to Cloudflare R2 (section 4) |

## 1. Web app config (copy into `.env.local`)

These values are **public** by design (they ship to every visitor's browser), so they're safe to keep in this private repo.

```env
NEXT_PUBLIC_FIREBASE_API_KEY=AIzaSyBA9T3LkeW43KCtjUZUNZjJFpsheykOTSk
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=pitstop-5ba45.firebaseapp.com
NEXT_PUBLIC_FIREBASE_PROJECT_ID=pitstop-5ba45
NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET=pitstop-5ba45.firebasestorage.app
NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=401753971738
NEXT_PUBLIC_FIREBASE_APP_ID=1:401753971738:web:9e968d52df6409f33045a3
```

## 2. Secrets — NOT in GitHub

These two are real secrets. Anyone who has them can read/write the whole database or spend our Claude credits. Never commit them, even to this private repo.

- `FIREBASE_SERVICE_ACCOUNT` — Firebase console → Project settings → **Service accounts** → **Generate new private key**. Paste the whole JSON on **one line**. Shaheryar generates it and sends it privately (WhatsApp).
- `ANTHROPIC_API_KEY` — **not shared with anyone.** It is set only in **Vercel → Project → Settings → Environment Variables** by whoever deploys. Locally, leave it empty: the app works, only the AI Assistant and the "Someone already asked this" check show an error. Test those two on the deployed site.

## 3. To-dos before the demo

- [ ] Put `FIREBASE_SERVICE_ACCOUNT` in your own `.env.local`.
- [ ] On Vercel, add all the variables above, including `ANTHROPIC_API_KEY` (the only place it lives).
- [ ] Run the seed once: `npm run seed` (Part B's `scripts/seed.ts`).
- [ ] Create Firestore indexes: open each screen once and click the "index required" link, or run `firebase deploy --only firestore:indexes` (uses `firestore.indexes.json`).
- [ ] Add the Vercel domain in Authentication → Settings → **Authorized domains** after the first deploy, or Google sign-in fails on the live site.
- [ ] Set up Cloudflare media (section 4), then run `npm run seed-media` once, before `npm run seed`.

## 4. Media uploads — Cloudflare R2 + Turnstile

Product photos, store logos, portfolio and post photos, and product review videos are stored in **Cloudflare R2**, not Firebase Storage (which needs the Blaze plan).

How an upload works: the browser shrinks the photo (WebP, max 1600 px) → asks `POST /api/upload-url` for a presigned URL, sending its Firebase ID token and a Turnstile token → the server checks sign-in, bot check, folder, type and size → the browser PUTs the file **straight to R2** → the public URL is saved in Firestore as before. Code: `lib/upload.ts` (browser), `app/api/upload-url/route.ts` + `lib/r2.ts` + `lib/turnstile.ts` (server), `lib/media-rules.ts` (limits).

| Limit | Images | Videos |
|---|---|---|
| Types | JPEG, PNG, WebP (others are converted in the browser) | MP4, WebM |
| Size | 5 MB each, up to 4 per upload | 50 MB, 60 seconds, 1 per upload |

### One-time Cloudflare setup (team account)

1. **R2 → Create bucket** `pitstop-media`.
2. Bucket → **Settings → CORS policy**:
   ```json
   [{ "AllowedOrigins": ["http://localhost:3000", "https://<your-vercel-domain>"],
      "AllowedMethods": ["PUT", "GET"], "AllowedHeaders": ["content-type"], "MaxAgeSeconds": 3600 }]
   ```
3. Bucket → **Settings → Public access**: connect a **custom domain** on Cloudflare (e.g. `media.<domain>`) — recommended, it is cached and can resize images. For a quick demo you can instead enable the **r2.dev** URL (rate-limited, no resizing).
4. Custom domain only: **Images → Transformations → enable** for that zone. Free plan: 5,000 unique transformations / month (`lib/media.ts` asks for a few fixed widths). If you skip this, set `NEXT_PUBLIC_MEDIA_TRANSFORMS=off`.
5. **R2 → Manage API tokens → Create**: *Object Read & Write*, limited to `pitstop-media`. Copy the Access Key ID, Secret and your Account ID.
6. **Turnstile → Add widget** (Managed), hostnames `localhost` and the Vercel domain. Copy the site key and secret key.
7. Put these in `.env.local` and in Vercel (see `.env.local.example`):
   `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` (secrets), `R2_BUCKET`, `NEXT_PUBLIC_MEDIA_BASE_URL`, `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` (secret).
8. `npm run seed-media` uploads the 12 demo product photos (`scripts/seed-media/`, credits in `CREDITS.md`); then `npm run seed`.

Costs: R2 free tier is 10 GB-month storage, 1M uploads and 10M reads a month, and **downloads are free** (no egress fees), which keeps video playback cheap. R2 may ask for a payment method on the Cloudflare account even within the free tier. Turnstile is free.

Locally, if the two Turnstile keys are empty the bot check is skipped (the server only allows that outside production).

**Later, for many videos:** move review videos to Cloudflare Stream (adaptive HLS streaming, automatic thumbnails; $5 per 1,000 minutes stored + $1 per 1,000 minutes watched). Videos are saved as `{ url, durationSec, provider: "r2" }`, so this means a new upload route and `provider: "stream"`; existing videos keep working.
