# TheBeeBasket — Hosting Setup Folder (`Plan 2A — Final`)

This folder organizes every hosting guide, environment variable template, and backup helper in one place.

> **Status:** Setup files only — **nothing has been deployed yet**.

## Folder Layout

| Path | Service | Purpose |
| --- | --- | --- |
| [`cloudflare/README.md`](cloudflare/README.md) | Cloudflare Pages & DNS | Build settings, custom domains (`thebeebasket.in`, `admin.thebeebasket.in`), DNS & HTTPS |
| [`cloudflare/storefront.env.example`](cloudflare/storefront.env.example) | Cloudflare Pages (Storefront) | `VITE_*` variables for the customer website |
| [`cloudflare/admin.env.example`](cloudflare/admin.env.example) | Cloudflare Pages (Admin) | `VITE_*` variables for the admin dashboard |
| [`render/README.md`](render/README.md) | Render Free (Singapore) | Express API setup (`api.thebeebasket.in`), 750-hr limit, proxy trust |
| [`render/api.env.example`](render/api.env.example) | Render Free (API) | All backend environment variables (placeholders only) |
| [`supabase/README.md`](supabase/README.md) | Supabase Free (Singapore) | IPv4 Session pooler URL, Prisma migrations, backup instructions |
| [`supabase/backup-db.ps1`](supabase/backup-db.ps1) | Supabase Free (Backups) | PowerShell `pg_dump` backup script (saves timestamped SQL outside repo) |
| [`uptimerobot/README.md`](uptimerobot/README.md) | UptimeRobot Free | `/health` keep-alive monitor (prevents Render sleep & Supabase pause) |

## Files That Must Stay Outside `deploy/`

Hosting platforms automatically look for these at specific paths, so do not move them:

- [`../render.yaml`](../render.yaml) — Render Blueprint auto-detection at repository root.
- [`../.nvmrc`](../.nvmrc) — Node.js `22` version pinning for Render and Cloudflare Pages.
- [`../apps/storefront/public/_redirects`](../apps/storefront/public/_redirects) & [`_headers`](../apps/storefront/public/_headers) — Copied by Vite into `apps/storefront/dist/`.
- [`../apps/admin/public/_redirects`](../apps/admin/public/_redirects) & [`_headers`](../apps/admin/public/_headers) — Copied by Vite into `apps/admin/dist/`.

For the single-page full checklist, see [`../HOSTING.md`](../HOSTING.md).

## Recommended Setup Order

1. **Database:** [`supabase/README.md`](supabase/README.md)
2. **Backend API:** [`render/README.md`](render/README.md)
3. **Frontend & DNS:** [`cloudflare/README.md`](cloudflare/README.md)
4. **Keep-Alive & Alerts:** [`uptimerobot/README.md`](uptimerobot/README.md)
