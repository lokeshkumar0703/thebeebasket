# UptimeRobot Free — Keep-Alive & Alerts

## Monitor Configuration

Create **1 HTTP(s) monitor** in UptimeRobot:

| Setting | Value |
| --- | --- |
| Monitor type | HTTP(s) |
| Friendly name | `TheBeeBasket API` |
| URL | `https://api.thebeebasket.in/health` |
| Monitoring interval | `5 minutes` (Free tier fixed interval) |
| Alert contact | Your email |

## Why This Matters

- `/health` calls `isPostgresConnected()` in [`apps/api/src/prisma.ts`](../../apps/api/src/prisma.ts), which executes a lightweight `SELECT 1` query against PostgreSQL.
- **Render Free:** Prevents the 15-minute idle spin-down (~50+ s cold starts).
- **Supabase Free:** Prevents the 7-day inactivity pause.
- **Alerts:** Emails you immediately if the API goes down or returns HTTP `503` (database disconnected).

## Commercial Note

UptimeRobot's Free tier is meant for non-commercial use. Once the store is live and growing, you can swap this monitor for a free **Cloudflare Worker Cron Trigger** inside your existing Cloudflare account.
