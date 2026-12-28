# Render Free — Express API Setup

## Service Settings

Use [`../../render.yaml`](../../render.yaml) as a Blueprint, or configure manually:

| Setting | Value |
| --- | --- |
| Name | `thebeebasket-api` |
| Runtime | Node (version `22` from `.nvmrc`) |
| Region | **Singapore** |
| Plan | **Free** |
| Build command | `npm ci --include=dev && npm run build:api` |
| Start command | `npm run start:api` |
| Health check path | `/health` |
| Custom domain | `api.thebeebasket.in` |
| Auto-deploy | Off (until ready) |

## Environment Variables

Copy values into the Render dashboard (**Environment** tab) using [`api.env.example`](api.env.example). Never commit real secrets to Git.

- **Database URL:** Must be Supabase's **IPv4-compatible Session pooler** URL (port `5432`).
- **Port:** Do **not** set `PORT` manually — Render injects it automatically.
- **Proxy trust:** `TRUSTED_PROXY_CIDRS=1` for DNS-only Cloudflare CNAME (use `2` only if Cloudflare proxy/orange cloud is turned ON in front of Render).

## Free Tier Rules & Notes

- **Keep only 1 free web service** in the Render workspace — staying awake 24/7 uses up to ~744 hrs/month, right inside the 750 free instance hours/month allowance.
- **Restarts:** Deploys and platform maintenance still restart the container, which clears in-memory admin sessions and IP rate-limit counters.
- **Razorpay:** `apps/api/src/razorpay.ts` currently accepts **only** `rzp_test_` keys (`TEST_MODE_REQUIRED`). Keep Test Mode keys until Test Mode verification is complete and live mode is explicitly approved.
- **Verify:** Open `https://api.thebeebasket.in/health` and confirm HTTP `200` with `database: "connected"`.
