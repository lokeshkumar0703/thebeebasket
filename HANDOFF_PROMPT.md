# TheBeeBasket — New Chat Handoff

Continue the existing TheBeeBasket project in this repository:

```text
E:\Thebeebasket
```

Do not create a second project, start duplicate services, or overwrite unrelated work. Before making changes, read `CHAT_MEMORY.md`, `PROJECT_SPEC.md`, `README.md` and `project.md`, then inspect the relevant source and current working tree. Treat current code and runtime as the authority over older notes.

## Current architecture and database

- `apps/storefront`: React + Vite, `http://127.0.0.1:5173`.
- `apps/admin`: React + Vite, `http://127.0.0.1:5174`.
- `apps/api`: Express + Prisma, `http://127.0.0.1:5000`.
- PostgreSQL 18 is the active app database (`thebeebasket_dev`, local Windows service `postgresql-x64-18`).
- MongoDB was retained as migration source/rollback copy. Its Docker container/volume and backups must remain untouched until the user reviews and accepts the cutover.
- Validated backups are outside the repo at `E:\Thebeebasket-db-backups\phase7-20261213`. Never print secrets from `.env`.

## Completed database migration work

- PostgreSQL schema/migrations and Prisma persistence were implemented; Phase 7 transferred and reconciled the source data without changing MongoDB.
- Phase 8 fixed frontend/API compatibility: admin customer account types distinguish guest and registered profiles; storefront session email is optional to match API responses. Storefront/admin builds and API smoke checks passed.
- Phase 9 read-only runtime availability check passed: PostgreSQL health connected, API/catalog/categories returned successfully, four active honey products listed, and storefront/admin served HTTP 200. The browser automation tool was unavailable in the last session.
- Full browser end-to-end account/cart/checkout/order/tracking review is still not complete. Do not label it verified. No test order has been added during Phase 9.

## Product and safety context

TheBeeBasket is a local-first honey business in Madurai, Tamil Nadu. Preserve the established cream/gold/deep-brown brand and the current architecture. Active public products are Hill Honey, Kombu Honey, Multifloral Honey and Raw Honey. Legacy Natural Honey, Forest Honey and Honey Comb records remain archived in PostgreSQL and must not be reactivated without instruction.

The local preview does not collect payments or reserve/deduct inventory. There is a security gap: signup can match an existing guest profile by email without proving ownership. Email verification/recovery, mobile OTP, safe guest-order claim, payment, stock reservations, email notifications, durable order history, and production deployment remain unfinished. The original spec says guest checkout; current storefront requires sign-in. Do not silently decide the permanent behavior. Do not deploy or add live payment credentials without explicit direction.

## Next recommended work

Complete Phase 9 browser-level verification when the local browser tool is available, preferably using a disposable test database/customer so existing records remain unchanged. Verify account session persistence, basket retention, authenticated checkout, order-to-customer linkage, and tracking refresh. If a test order would touch the only local dataset, first propose and use a safe isolated test setup. Then update `PROJECT_SPEC.md` with observed results. Continue with a concrete feature only after recording what remains unverified.