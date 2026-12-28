# TheBeeBasket — Production Hosting Guide (Plan 2A — Final)

> **Status:** Codebase is organized and ready for deployment, **nothing has been deployed yet**. Complete local pre-launch checks and explicitly approve go-live before deploying or switching to live Razorpay keys.

## Finalized Architecture

| Component | Planned hosting |
| --- | --- |
| Customer storefront | Cloudflare Pages Free → `thebeebasket.in` |
| Admin dashboard | Cloudflare Pages Free → `admin.thebeebasket.in` |
| Express API | Render Free, Singapore → `api.thebeebasket.in` |
| PostgreSQL database | Supabase Free, Singapore |
| Product images/media | Cloudinary Free |
| DNS and HTTPS | Cloudflare |
| Uptime monitoring | UptimeRobot Free, checking `/health` every 5–10 minutes |

All three web origins share the same root domain (`thebeebasket.in`) so `SameSite=Lax; Secure; HttpOnly` customer session cookies work reliably over HTTPS.

---

## Hosting Files Added in This Repo

- [`render.yaml`](render.yaml) — Render Blueprint for `thebeebasket-api` (Singapore, Free tier, `autoDeploy: false`, `/health` check).
- [`.env.production.example`](.env.production.example) — Variable checklist for Render, Storefront Pages, and Admin Pages (no real secrets).
- [`.nvmrc`](.nvmrc) — Pins Node.js 22 for Render and Cloudflare Pages.
- [`packages/validation/tsconfig.json`](packages/validation/tsconfig.json) — Compiles `@thebeebasket/validation` to `dist/` so plain `node` on Render can import it without TypeScript loaders.
- [`apps/admin/vite.config.ts`](apps/admin/vite.config.ts) — Matches storefront Vite config so both apps build consistently from the monorepo root.
- [`apps/storefront/public/_redirects`](apps/storefront/public/_redirects) & [`_headers`](apps/storefront/public/_headers) — SPA fallback, security headers, and asset caching for Cloudflare Pages.
- [`apps/admin/public/_redirects`](apps/admin/public/_redirects) & [`_headers`](apps/admin/public/_headers) — SPA fallback, security headers, asset caching, and `X-Robots-Tag: noindex, nofollow`.

---

## Step-by-Step Setup Order

### 1. Supabase Free (PostgreSQL, Singapore)

1. Create a new Supabase project in the **Singapore (`ap-southeast-1`)** region.
2. Open **Project Settings → Database → Connection string** and copy the **Session pooler** URL (IPv4-compatible, port `5432`).
   - Do **not** use the direct DB host (`db.<ref>.supabase.co`) from Render — it is IPv6-only on the Free tier, whereas Render outbound traffic is IPv4.
   - Append `?sslmode=require` if not already present.
3. Apply existing Prisma migrations once from your local machine against the new empty database (keep your local `.env` separate — pass `DATABASE_URL` in the shell only for that command):
   ```powershell
   $env:DATABASE_URL="postgresql://..."
   npm --workspace @thebeebasket/api run prisma:deploy
   npm --workspace @thebeebasket/api run db:check
   ```
   (Verify `db:check` reports all tables, indexes, foreign keys, and 11 custom checks.)
4. **Backups (required before live orders):** Supabase Free has **no automated backups**. Schedule a daily external `pg_dump` backup to private storage before accepting paid customer orders.

### 2. Render Free (Express API, Singapore)

1. Connect the repository in Render (either via Blueprint using `render.yaml` or manually with the settings below):
   - **Region:** Singapore
   - **Plan:** Free (**keep only 1 free web service** in the workspace so 24/7 uptime stays under 750 free instance hours/month)
   - **Build Command:** `npm ci --include=dev && npm run build:api`
   - **Start Command:** `npm run start:api`
   - **Health Check Path:** `/health`
   - **Auto-Deploy:** Off until ready
2. Add every variable marked `sync: false` in `render.yaml` (see [`.env.production.example`](.env.production.example)).
   - **Proxy trust:** Keep `TRUSTED_PROXY_CIDRS=1` if `api.thebeebasket.in` points straight to Render (Cloudflare **DNS-only / grey cloud**). Change to `2` if you turn on Cloudflare Proxy (**orange cloud**).
3. Add custom domain `api.thebeebasket.in` in Render Settings.
4. Confirm `https://api.thebeebasket.in/health` returns HTTP `200` with `{"status":"ok",...,"database":"connected"}`.

> **Important Razorpay note:** `apps/api/src/razorpay.ts` currently accepts **only** `rzp_test_` keys (`TEST_MODE_REQUIRED`). Keep Test Mode keys until end-to-end verification is complete and you explicitly approve live-mode code changes.

### 3. Cloudflare Pages Free (Storefront & Admin)

Create **two** separate Cloudflare Pages projects from the same repository (both using the monorepo root `/`):

| Setting | Storefront | Admin |
| --- | --- | --- |
| Custom domain | `thebeebasket.in` | `admin.thebeebasket.in` |
| Framework preset | Vite | Vite |
| Root directory | `/` | `/` |
| Build command | `npm run build:storefront` | `npm run build:admin` |
| Build output directory | `apps/storefront/dist` | `apps/admin/dist` |
| Node version | `22` (from `.nvmrc`) | `22` (from `.nvmrc`) |
| Env vars | `VITE_API_BASE_URL=https://api.thebeebasket.in/api/v1`, `VITE_GOOGLE_CLIENT_ID=<web-client-id>`, `VITE_ALLOW_SAMPLE_CATALOG=false` | `VITE_API_BASE_URL=https://api.thebeebasket.in/api/v1` |

### 4. Cloudflare DNS & HTTPS

1. Point `thebeebasket.in` → Storefront Pages project.
2. Point `admin.thebeebasket.in` → Admin Pages project.
3. Point `api.thebeebasket.in` → Render custom domain (`DNS-only` grey cloud recommended so Render manages the TLS certificate directly, matching `TRUSTED_PROXY_CIDRS=1`).
4. Set Cloudflare SSL/TLS encryption mode to **Full (strict)**.

### 5. UptimeRobot Free (Keep-Alive & Alerts)

- Create **1 HTTP(s) monitor**:
  - **URL:** `https://api.thebeebasket.in/health`
  - **Interval:** `5 minutes` (Free tier fixed interval)
  - **Alert contact:** Your email
- Because `/health` runs a lightweight `SELECT 1` via Prisma, this single monitor prevents Render's 15-minute idle spin-down **and** Supabase Free's 7-day inactivity pause.
- Note: UptimeRobot Free is for non-commercial use; once the store grows, you can replace this with a free **Cloudflare Worker Cron Trigger** on your existing Cloudflare account.

### 6. External Service Origins

- **Google Cloud OAuth (Web client):** Add `https://thebeebasket.in` to Authorized JavaScript origins.
- **Resend:** Verify domain `thebeebasket.in` (SPF/DKIM DNS records in Cloudflare) before sending from `hello@thebeebasket.in`.
- **Razorpay:** Set webhook URL to `https://api.thebeebasket.in/api/v1/orders/customer/razorpay/webhook` once Test Mode testing begins.
- **Cloudinary:** Product image delivery is already configured via `@cloudinary/url-gen` in `apps/storefront/src/productImages.ts`.

---

## Clean Build Verification Checklist (Run Locally)

When running on your machine with Node 22 + npm 11:

```powershell
# Optional: remove stale pre-migration build artifacts locally
Remove-Item -Recurse -Force apps/api/dist -ErrorAction SilentlyContinue

npm run typecheck
npm run build
npm run test:unit
```

---

## Known Limitations on Free Tiers

- **Render Free restarts** during deploys/maintenance reset in-memory state (admin login sessions and IP rate-limit counters).
- **Supabase Free** has a 500 MB database limit and no automated backups.
- **Upgrade path:** When steady paid orders start, upgrading Render to Starter (\$7/mo) eliminates restarts/spin-down pressure while Cloudflare Pages, DNS, and Cloudinary can stay Free.
