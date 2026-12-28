# TheBeeBasket

TheBeeBasket is a local-first honey storefront and admin workspace for a Madurai-based business. This monorepo contains the customer storefront, admin site, Express API, shared packages, and a preserved MongoDB migration source. The active API database is PostgreSQL through Prisma.

## Project location

```text
E:\Thebeebasket
```

Open this folder in VS Code and run commands from the repository root (the folder containing `package.json`).

## Current architecture

- `apps/storefront` — React + Vite customer website (`127.0.0.1:5173`).
- `apps/admin` — React + Vite administration website (`127.0.0.1:5174`).
- `apps/api` — Express API (`127.0.0.1:5000`), Prisma persistence.
- PostgreSQL 18 — active local application database, database `thebeebasket_dev`, service `postgresql-x64-18`, port `5432`.
- MongoDB — retained Docker migration source/rollback copy. The website no longer needs MongoDB to run. Keep its container, volume and backups until the PostgreSQL-backed site is fully reviewed and accepted.

## Implemented

- Responsive storefront pages for home, shop/catalog, products, cart, account, checkout, order tracking, story, contact and FAQs.
- Admin workflows for catalog, inventory, orders, customers and fulfillment.
- PostgreSQL-backed products/variants, inventory movements, customers/sessions, orders/lines and order status history.
- Customer email/password and Google sign-in code; admin sign-in; local preview order and tracking flows.
- Public catalog currently lists Hill Honey, Kombu Honey, Multifloral Honey and Raw Honey. Legacy Natural Honey, Forest Honey and Honey Comb records remain archived in PostgreSQL.

See [PROJECT_SPEC.md](PROJECT_SPEC.md) for verified status and limitations. A successful build or endpoint check does not prove every browser journey works.

## Requirements and first setup

Use Node.js 20.19+ or 22.12+, npm 11, and PostgreSQL 18. The current machine has a local PostgreSQL 18 Windows service. Create a private root `.env` from `.env.example` and set the local PostgreSQL `DATABASE_URL` plus your own admin credentials. Keep `.env` private; never paste its values into documentation or chat. Prisma generation is run by the API workspace's `predev`, `prebuild`, and `pretypecheck` scripts.

The project also includes Docker Compose for the preserved MongoDB migration source. Start Docker only when you need to inspect or back up that source; MongoDB is not required for normal application development.

## Start the application

From `E:\Thebeebasket`:

```powershell
npm install
npm run dev
```

`npm run dev` starts storefront, admin and API. Keep the terminal open.

- Storefront: <http://127.0.0.1:5173>
- Admin: <http://127.0.0.1:5174>
- API health: <http://127.0.0.1:5000/health>

Health should report `status: ok` and `database: connected`. To start services separately, use `npm run dev:api`, `npm run dev:storefront` and `npm run dev:admin` in separate terminals.

Useful checks:

```powershell
npm --workspace @thebeebasket/api run db:check
npm --workspace @thebeebasket/storefront run typecheck
npm --workspace @thebeebasket/admin run typecheck
```

## Migration safety and backups

Phase 7 created validated MongoDB and PostgreSQL backups at:

```text
E:\Thebeebasket-db-backups\phase7-20261213
```

They are outside the repository and access is restricted to the current Windows user. Do not delete, overwrite or move the MongoDB source container/volume or these backups as part of routine development. No customer payment is collected in the local preview. The app does not reserve or deduct inventory when a preview order is placed.

## Important limitations

- Full browser journey across account, basket, checkout, order creation and tracking has not yet been verified after the database migration. Phase 9 status is in `PROJECT_SPEC.md`.
- Email verification, password recovery, mobile OTP and secure guest-order claiming are not implemented. Signup matching an existing guest by email must not be exposed publicly without proof of email ownership.
- The original product brief asks for guest checkout; current storefront requires sign-in. Confirm the permanent product behavior before changing it.
- Payment, stock reservations, email notifications, multi-device order history and production deployment are not configured.
- Local product prices and stock are preview data. Do not add unverified product or health claims.
- Do not expose the local API to the public internet or add live payment credentials without explicit authorization.

## Handoff documents

- [project.md](project.md) — local Windows setup and startup guide
- [HOSTING.md](HOSTING.md) — production hosting layout and setup guide (Plan 2A — Final, paused until authorized)
- [deploy/README.md](deploy/README.md) — organized host setup folder (Cloudflare, Render, Supabase, UptimeRobot)
- [PROJECT_SPEC.md](PROJECT_SPEC.md) — scope, architecture, current status and remaining work
- [CHAT_MEMORY.md](CHAT_MEMORY.md) — concise continuation context
- [HANDOFF_PROMPT.md](HANDOFF_PROMPT.md) — ready-to-paste prompt for a new chat