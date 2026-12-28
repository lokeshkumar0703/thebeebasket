# Cloudflare Pages & DNS Setup

## 1. Two Cloudflare Pages Projects (Monorepo Root `/`)

Create **two** separate Pages projects connected to the same Git repository:

| Setting | Storefront | Admin Dashboard |
| --- | --- | --- |
| Custom domain | `thebeebasket.in` | `admin.thebeebasket.in` |
| Framework preset | Vite | Vite |
| Root directory | `/` | `/` |
| Build command | `npm run build:storefront` | `npm run build:admin` |
| Build output directory | `apps/storefront/dist` | `apps/admin/dist` |
| Node version | `22` (auto-detected from `.nvmrc`) | `22` (auto-detected from `.nvmrc`) |
| Env var template | [`storefront.env.example`](storefront.env.example) | [`admin.env.example`](admin.env.example) |

Both apps already include Cloudflare `_redirects` (SPA fallback) and `_headers` (security headers + asset caching; admin also sets `X-Robots-Tag: noindex, nofollow`) inside their `public/` folders.

## 2. Cloudflare DNS & HTTPS

| Subdomain | Target | Proxy status |
| --- | --- | --- |
| `thebeebasket.in` | Cloudflare Pages (Storefront) | Proxied (orange cloud) |
| `admin.thebeebasket.in` | Cloudflare Pages (Admin) | Proxied (orange cloud) |
| `api.thebeebasket.in` | Render custom domain (CNAME) | **DNS only (grey cloud)** recommended |

- Set **SSL/TLS → Overview** to **Full (strict)**.
- Keeping `api.thebeebasket.in` on **DNS only** lets Render manage the TLS certificate directly and matches `TRUSTED_PROXY_CIDRS=1` in [`../render/api.env.example`](../render/api.env.example). If you turn on the orange cloud for `api.thebeebasket.in`, change `TRUSTED_PROXY_CIDRS` on Render to `2`.
- Same-root subdomains allow `SameSite=Lax; Secure; HttpOnly` customer session cookies to work cleanly across `thebeebasket.in` and `api.thebeebasket.in`.

## 3. External Origins to Update

- **Google Cloud Console (OAuth Web Client):** Add `https://thebeebasket.in` under **Authorized JavaScript origins**.
- **Resend:** Add the SPF/DKIM DNS records provided by Resend for `thebeebasket.in`.
