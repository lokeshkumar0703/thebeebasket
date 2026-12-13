# TheBeeBasket — Chat Memory

Snapshot: 2026-12-13 (Asia/Kolkata)

## Project and working rules

- Project: TheBeeBasket, a honey storefront and admin for a Madurai, Tamil Nadu business.
- Active repository: `E:\Thebeebasket`. Continue here; do not create another project or start duplicate services.
- Work locally. No production deployment or live payments have been authorized.
- Keep the approved warm cream `#FFF5DF`, honey gold `#F4B942`, deep brown `#593914`, serif headings, sans-serif body, logo and honey visuals.
- User likes step-by-step, plain English. Verify against actual code/runtime and distinguish complete, pending and unverified work.
- Never expose values from `.env` or put secrets into docs/chat.

## Current technical state

- Monorepo apps: `apps/storefront` React/Vite at `127.0.0.1:5173`; `apps/admin` React/Vite at `127.0.0.1:5174`; `apps/api` Express/Prisma at `127.0.0.1:5000`.
- Active app database: local PostgreSQL 18, service `postgresql-x64-18`, database `thebeebasket_dev`, port 5432.
- MongoDB is the preserved migration source/rollback copy; its Docker container, volume and records were not changed by the transfer. Do not delete them or the external backup files at `E:\Thebeebasket-db-backups\phase7-20261213` before migration acceptance.
- Public catalog contains Hill Honey, Kombu Honey, Multifloral Honey and Raw Honey. Legacy Natural Honey, Forest Honey and Honey Comb are archived and excluded from listing.

## PostgreSQL migration phases

- Phases 1–7: setup, schema, API persistence cutover, backup and data transfer completed. Counts reconciled: 9 customers, 7 products, 21 variants, 3 inventory movements, 8 orders, 11 order lines and 24 status events. Source MongoDB remains unchanged.
- Phase 8: completed frontend compatibility review. Admin now correctly distinguishes guest/registered customers; storefront session email optionality matches the API. Admin/storefront production builds and read-only API checks passed.
- Phase 9: read-only live checks passed on 2026-12-13: PostgreSQL health connected; the read-only structure check confirmed 7 tables, 26 indexes, 6 foreign keys and 11 custom checks; API metadata and catalog GET routes returned correctly, four active products listed, storefront and admin both HTTP 200. CUA browser automation failed to initialize, so no rendered-page/browser end-to-end verification was possible. No order or customer data was created/modified for this phase.
- Next: finish browser-level account/cart/checkout/order/tracking verification using isolated test data. Do not mutate the existing migrated records to test.

## Known project behavior and limitations

- Customer email/password and Google auth code, admin auth, product/inventory/order admin routes, customer/order session routes, and private tracking exist.
- Current storefront requires sign-in before checkout; original product brief specifies guest checkout. Ask before making a permanent policy decision.
- Local preview orders do not collect payment or reserve/deduct stock.
- High-priority preproduction issue: signup may claim an existing guest record via matching email without verified email ownership. Do not expose publicly until secure verification/claim flow exists.
- Email verification, password reset, mobile OTP, safe guest-order claim, persistent cross-device order history, stock reservation/oversell protection, payment, email notifications, reviews, and production security/deployment remain unfinished.
- API uses Prisma/PostgreSQL. A leftover Mongoose dependency in package metadata is not evidence the API still reads/writes Mongo; review before cleanup.
- The current shop prices/stock are preview data. Do not add unapproved health/quality claims.

## Read first when continuing

1. `PROJECT_SPEC.md` for current product status and phase records.
2. `README.md` for concise project overview.
3. `project.md` for Windows startup and DB guidance.
4. `HANDOFF_PROMPT.md` for a ready continuation prompt.

Do not assume an older chat snapshot is current. Inspect code, environment service status and current documents before implementation. Do not run a test order against the only migrated database without isolating test data first.