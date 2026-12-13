# TheBeeBasket — Project Specification

This document is the working product and engineering brief for TheBeeBasket. Use it as the source of truth when implementing features. Update it when the user changes a requirement. The requirements are based on the user's finalized brief; Furic is only a user-experience reference.

## Source conversation

The finalized project context and the instruction to continue in this existing workspace are recorded in the [shared conversation](https://chatgpt.com/share/6ac4985e-0a24-83ee-b137-f45046eb01ef). Continue the existing local TheBeeBasket implementation in place, preserve its current local setup, and do not create a second project or start another development server. The requirements below capture the decisions from that conversation for ongoing implementation.

## Product direction

- **Product:** Custom-built, local-first direct-to-consumer honey e-commerce website.
- **Brand:** TheBeeBasket.
- **Tagline:** “From the Hive to Your Home”.
- **Positioning:** Premium, natural, friendly, and trustworthy.
- **Reference:** Use Furic to understand common D2C flows and page structure. Do not copy Furic's branding, wording, images, exact visual design, or implementation. Do not use Shopify.
- **Language:** English only for the initial release.
- **Current development goal:** Build and review locally first. Do not deploy until the user explicitly moves to production planning.

## Brand system

- Honey gold: `#F4B942` (primary accent).
- Warm cream: `#FFF5DF` (primary background).
- Deep brown: `#593914` (primary text and actions).
- Typography: elegant serif headings with a clean sans-serif body font.
- Personality: natural, premium, friendly, trustworthy.
- Logo: the user-supplied final logo is stored at `apps/storefront/public/brand/thebeebasket-logo.png`. Use its bee-and-basket emblem in compact brand marks and preserve the original image for full-lockup use. Do not redraw, replace, or treat a temporary mark as approved artwork.
- Product visuals: AI-generated/mockup product imagery at first; keep image references replaceable with real product photography.

## Customers and fulfillment

- Business location and sourcing context: Madurai, Tamil Nadu; honey sourced from local beekeepers.
- Initial delivery coverage: Tamil Nadu.
- Design the address, shipping-zone, and courier model so India-wide delivery can be enabled later without redesigning the order model.
- Configure courier tracking rather than hard-coding one courier provider.

## Products and catalog

Initial product categories:

1. Natural Honey
2. Forest Honey
3. Honey Comb

Each product supports 250 g, 500 g, and 1 kg variants. Prices are configurable in the admin panel, not hard-coded in the storefront.

Each product page should support:

- Product image gallery.
- Product name, rating/review summary, current price and MRP.
- Pack-size/variant selection, quantity, Add to Cart, and Buy Now.
- Delivery information and availability.
- Source/origin, taste/texture, ingredients, packaging, usage, and storage details.
- Quality/testing information only when verified and supplied by the business.
- Product FAQ, reviews, and related products.

Never make unsupported product claims. In particular, do not label products organic, raw, 100% pure, medicinal, or chemical-free unless the business provides evidence and approves the claim.

## Storefront information architecture

### Homepage

Build the page in this order, adapting spacing and responsive behavior to the design system:

1. Announcement bar
2. Navigation bar
3. Hero
4. Trust strip
5. Shop by category
6. Best sellers
7. Why TheBeeBasket
8. Brand story
9. Featured products
10. Source story / how it works
11. Reviews
12. FAQ
13. Social section
14. Newsletter signup
15. Footer

### Other storefront areas

- Shop/collection with category navigation, availability filtering, and price filtering.
- Product details as specified above.
- Cart and checkout, including guest checkout.
- Customer account and order history/tracking.
- Contact/support, FAQ, and brand/story content.
- Wishlist architecture should be supported but the customer-facing wishlist remains hidden initially.
- Coupons are excluded from the initial release.

## Customer accounts and order flow

- Sign-in options: Google, email/password, and mobile OTP.
- Guest checkout is supported. After a guest places an order, create/link a customer account using the verified contact information and provide a secure account-claim/sign-in flow; do not create an account with an unverified identity.
- Order states: **Order Placed → Confirmed → Packed → Shipped → Out for Delivery → Delivered**.
- Keep status history/timestamps for order tracking.
- Courier and tracking reference are configurable per shipment.
- Notifications: email initially. Keep the notification boundary extensible for WhatsApp/SMS later.

## Reviews

- Only customers with a verified delivered/purchased order can submit a review.
- Support written reviews and optional photos.
- Admin moderation is required before reviews are published.
- Display a verified-purchase badge on approved reviews.

## Inventory and availability

Inventory is managed per sellable variant and must include:

- Full inventory movement history.
- Stock-in, stock-out, and manual adjustments with reason and actor.
- Low-stock thresholds/alerts.
- Available stock and reserved stock.
- Reservation release/expiry behavior for abandoned or failed orders.
- Automatic stock deduction only after successful order/payment according to the chosen order workflow; prevent overselling under concurrent checkout.
- Clear out-of-stock behavior in the storefront.

## Admin panel

Admin areas:

- Dashboard
- Products
- Inventory
- Orders
- Customers
- Reviews
- Categories
- Homepage Content
- Settings

Product/variant management should include price, MRP, stock, SKU, images, product details, SEO metadata, and visibility/publication status. Admin changes must eventually feed the storefront through the API rather than separate hard-coded data.

## Technical architecture

### Applications and packages

```text
apps/
  storefront/     React + Vite customer website
  admin/          Separate React + Vite admin application
  api/            Node.js + Express API
packages/
  types/          Shared TypeScript contracts
  validation/     Shared request/form validation schemas
  shared/         Cross-app utilities/components only when useful
```

### Planned stack

- TypeScript throughout.
- React + Vite for storefront and admin.
- Tailwind CSS for styling, with shared design tokens.
- Zustand for client state where appropriate.
- Axios for API communication.
- Node.js + Express for the API.
- PostgreSQL via Prisma for API persistence; MongoDB is preserved locally as the migration source and rollback copy.
- JWT/auth providers when the authentication stage is implemented.
- Framer Motion for purposeful, accessible motion.
- Razorpay test mode during local development only.
- Cloudinary later for managed product/review media.
- Docker Compose retains the local MongoDB source container and named volume.

### Local development

- Storefront: `http://localhost:5173`
- Admin: `http://localhost:5174`
- API: `http://127.0.0.1:5000`
- PostgreSQL: local application database. MongoDB: preserved migration source.
- Keep configuration in environment files. Commit `.env.example`, never real secrets.
- Use distinct environment configuration for local, staging, and production.
- Do not use live payment credentials in local development.

### Production (future only)

Potential hosting: Vercel for frontend apps; Render, Railway, or AWS for API; MongoDB Atlas for database; Cloudinary for media; Razorpay live mode for payments. These are future options, not current implementation or authorization to deploy.

## Implementation sequence

1. Keep the repository foundation stable: workspaces, scripts, TypeScript, lint/format, environment templates, README, and this specification.
2. Complete the shared design system and responsive storefront/admin shells using the approved brand palette and final logo when available.
3. Complete storefront homepage, collection filtering, product details, cart, guest checkout, account pages, and tracking UI using clearly labeled mock data first.
4. Build the admin screens and product/variant editing flows using mock data first.
5. Add Express API structure and validation boundaries.
6. Original plan: add MongoDB/Mongoose. Superseded by the PostgreSQL/Prisma migration recorded below.
7. Implement authentication, role protection, and guest-account linking.
8. Connect product/catalog and inventory admin workflows to the storefront.
9. Implement cart/order lifecycle, stock reservations, status tracking, and email notifications.
10. Integrate Razorpay test mode; verify payment/order edge cases without live credentials.
11. Review locally: responsive behavior, accessibility, security, data integrity, and end-to-end flows. Refine from user feedback.
12. Discuss staging/production, hosting, secrets, backups, and deployment only after local review is accepted.

## Current implementation status (updated 2026-12-13)

Status labels below describe source-code presence from repository review, not a claim that every browser flow has passed end-to-end verification. Do not mark an item fully verified until it has been checked against the running API and PostgreSQL.

### Complete in the local preview

- npm workspaces contain the React/Vite storefront, React/Vite admin, Express API, shared TypeScript types, and validation package.
- Docker Compose defines local MongoDB 8 on `127.0.0.1:27017` with persistent named-volume storage.
- Storefront layout/pages include the home page, product/category browsing, cart, checkout, account, order tracking, story, contact, and FAQs. The UI uses the approved warm cream, honey-gold, and deep-brown direction, with bee mascot and product/category image assets.
- Product catalog, variant pricing/stock, inventory adjustments, orders, customers, courier details, and fulfillment status are backed by PostgreSQL/API routes.
- Admin email/password sign-in and protected local admin routes exist. Admin sessions are kept in API memory and expire after 12 hours.
- Order status path exists: Order Placed -> Confirmed -> Packed -> Shipped -> Out for Delivery -> Delivered. Shipped status requires courier name and tracking number.
- Order numbers are generated server-side as `TB-YYYYMMDD-XXXXXX`, where the suffix is six uppercase characters from a UUID. The full tracking token is a separate UUID and belongs in a private tracking link. The order number is an identifier, not an authorization secret.
- The storefront now has email/password and Google customer sign-in source code. Google credentials are verified server-side using Google's auth library and the configured Web client ID. Choosing Continue to checkout routes to the account screen, and the cart remains in browser local storage while a customer signs in. An authenticated customer-order API route associates orders with the registered customer record.
- Customer sign-up has inline client checks and matching API validation for name, email, optional Indian mobile, and password confirmation. New passwords require 12+ characters plus upper/lowercase, a number, and a symbol. Password visibility, accessible inline field errors, and a pending-submit state are present. The API rejects duplicate email registrations.
- Passwords are hashed with Node's scrypt implementation. Customer sessions use random opaque tokens in HTTP-only cookies; only a token hash is stored in PostgreSQL. These are local-preview measures and are not equivalent to production security review.
- The API exposes a legacy guest order endpoint. The current storefront checkout is account-gated; requirements for guest checkout and account linking below remain future product decisions/work.

### In progress / needs runtime verification

- Sign-in/sign-up field validation is implemented in the storefront and API. The remaining account flow—duplicate account messaging, cookie persistence, logout, browser refresh, cart retention, authenticated checkout, PostgreSQL order linkage, and API errors—still needs an end-to-end browser review.
- The account screen can show the latest tracking link saved in the same browser. A secure server-side order-history endpoint and cross-device order history are not implemented.
- The requested Aceternity-style login reference has not been confirmed against the final page styling. Preserve TheBeeBasket colors and typography while refining the account page to the reference if needed.
- The latest image/layout changes need responsive visual review; user feedback has requested further adjustments to image suitability, cropping, and logo visibility in the past.
- Database/API failure recovery and error messaging for customer sessions should be reviewed, including expired session cookies and API restart behavior.

### Not implemented yet

- Customer email verification, password reset/recovery, mobile OTP, and account suspension/status controls. Email verification and recovery need an approved mail provider, verified sender/domain, expiring single-use tokens, and user-facing templates. No terms/privacy policy has been supplied, so there is no terms checkbox or consent copy yet.
- Secure verified-identity migration/claim of a guest order into a registered account. Current sign-up code can upgrade an existing guest record by matching its email without verifying email ownership; do not expose that behavior publicly. Add a verified claim flow or prevent claiming guest history before production.
- Customer server-side order history, multiple saved addresses, profile editing, account deletion, and account recovery.
- Payment gateway integration (Razorpay test mode), payment webhooks/reconciliation/refunds, and order/payment edge-case handling. Current preview orders collect no money.
- Stock reservation, reservation expiry/release, transactional stock deduction, and oversell prevention. Current local orders do not reserve or deduct inventory.
- Email notifications, later SMS/WhatsApp notification boundary, and customer order updates.
- Review submission tied to verified delivered purchases, moderation, verified-purchase badges, and review image storage.
- Admin dashboard metrics, full CMS/settings features, category management behavior, SEO metadata workflows, image upload management, and production-safe role/auth controls as specified.
- Production/staging deployment, secrets management, backups, monitoring, HTTPS/domain, privacy/legal policies, operational support, and security audit. No deployment is authorized or configured.

### Recommended next steps

1. Start Docker Compose MongoDB only when using or backing up the preserved source; start API, storefront, and admin using project.md; verify /health reports PostgreSQL connected.
2. In the storefront, add an item, choose Continue to checkout, create an account, refresh, sign out, sign in again, and confirm the basket and cookie behavior.
3. Complete a local preview order, confirm its `TB-YYYYMMDD-XXXXXX` order number and tracking link, refresh the tracking route, then change status from the admin and verify tracking updates.
4. Review the sign-in/sign-up layout on desktop and mobile against the supplied reference while retaining the brand colors and accessible contrast.
5. Before using accounts beyond local development, implement email verification and safe guest-order claiming; prevent takeover of any unverified guest profile.
6. Decide whether the product should support guest checkout (as the original brief states) or require account sign-in. If guest checkout is retained, keep it and offer an explicit secure account-claim option after placing the order.
7. Implement persistent order history, stock/payment lifecycle, email notifications, reviews, and remaining admin modules in small verified stages.
8. Only after local review is approved, plan staging/production with security, privacy, operations, and backups. Do not deploy or connect live payment credentials without explicit user direction.

### Known local-preview limitations and cautions

- `.env` contains private local credentials and must never be copied into docs, chat, or version control. Values in `.env.example` are examples and should be replaced in `.env`.
- Customer sign-up requires 12 characters plus uppercase, lowercase, number, and symbol. The `Honey@2026` sample in the pasted guidance is only 10 characters and does not meet this policy; use a unique 12+ character password. Passwords are hashed with Node scrypt, not stored in plaintext.
- Sign-in throttling currently uses an in-memory IP-based counter. It helps in local development but resets on API restart and is not shared across multiple API instances; production needs a shared rate limiter and abuse monitoring. Generic incorrect-credential messaging and a submit loading lock are present.
- Local HTTP is used for development. Production HTTPS, email verification, password reset, suspension controls, and a business-approved terms/privacy consent flow remain future requirements.
- The API runs on localhost by default. Keep it local; do not expose it to the public internet.
- Preview product prices/stock are not confirmed real inventory. No medicinal, organic, raw, purity, or certification claim should be added without business evidence and approval.
- The current account-first storefront flow differs from the original requirement for guest checkout. Ask the user before treating one as the permanent product decision.

## PostgreSQL migration progress — 2026-12-13

- Phases 1–8 are complete. Phase 9 read-only runtime availability checks passed; browser-level end-to-end verification remains pending. PostgreSQL 18.4 and Prisma 7.10.1 are configured in the API workspace. The Phase 4 schema was approved before migration.
- The initial migration `apps/api/prisma/migrations/20261212131230_initial_schema/migration.sql` was reviewed and applied to `thebeebasket_dev`, which had no public tables before application. It creates seven application tables plus Prisma’s `_prisma_migrations` tracking table.
- Read-only verification confirmed 26 indexes, 6 foreign keys, and 11 named validation checks. Prisma reports the database schema up to date. The migration contains no drop, truncate, or delete statements.
- Phase 6 changed API persistence to PostgreSQL. Phase 7 copied MongoDB records without changing or deleting the MongoDB source or its Docker volume.
- The custom SQL checks preserve current stock, price, order-quantity, currency, and country validation. Prisma’s schema language does not describe these checks, so keep them in migration SQL and include equivalent checks in any future baseline/rebuild process.
- The current application still has no database-backed cart, category entity, or payment integration; none were added to PostgreSQL.
- Phase 6 replaced active Mongoose database operations with Prisma while preserving API routes and response contracts. Phase 7 data migration is complete as recorded below.

Schema decisions: application-visible IDs are explicit string fields (UUID/hex values or catalog IDs); MongoDB’s internal `_id` is not used by API queries. `Customer.email` is indexed but not unique to preserve current guest-account behavior; duplicate registered-email checks remain in application code. The Prisma client is generated under `apps/api/generated/prisma`, outside the watched source directory to avoid Windows file-lock issues.

### Phase 6 completion — 2026-12-13

- API persistence now uses PostgreSQL through Prisma for catalog products/variants, inventory movements, customers and sessions, orders, and order status history.
- API startup connects to PostgreSQL; /health reports database connected, and /api/v1 reports dataMode local-postgresql.
- Admin login remains in-memory. Customer password hashing, Google identity verification, HTTP-only session cookie behavior, route paths, and API response mappings are preserved.
- API type check and production build passed. The read-only database checker confirmed 7 application tables, 26 indexes, 6 foreign keys, and 11 custom checks. Source search found no active Mongoose imports or API references; the Mongoose dependency remains for later cleanup.
- MongoDB remains untouched with its original records and Docker volume. Do not remove it until the PostgreSQL-backed application has been reviewed and accepted.
- Phase 7 data transfer completed after both databases were backed up; see the Phase 7 completion record below.

### Phase 7 completion — 2026-12-13

- Created and validated MongoDB and PostgreSQL backups outside the repository at E:\Thebeebasket-db-backups\phase7-20261213. Access is restricted to the current Windows user.
- Imported 9 customers, 7 products, 21 variants, 3 inventory movements, 8 orders, 11 order lines, and 24 order status events. Source and target counts match.
- Preserved customer password hashes, Google subject, session token hashes, and session expiries. All order-to-customer, movement-to-product, and variant-to-product references resolve; stock consistency checks pass.
- The three retired products (Natural Honey, Forest Honey, Honey Comb) were preserved in PostgreSQL with archived visibility. Their categories were added using a non-destructive enum migration. They remain excluded from public catalog lookup and inventory adjustment, honoring the previous request to remove them from the active offerings.
- The API type check and production build passed. The local API health endpoint reports PostgreSQL connected, and the public catalog returns only Hill Honey, Kombu Honey, Multifloral Honey, and Raw Honey.
- MongoDB remains unchanged and should be retained until the PostgreSQL-backed application has been reviewed and accepted.
- Phase 8 frontend compatibility review is complete. Phase 9 read-only runtime checks passed, but browser-level checkout/order/tracking verification remains outstanding because browser automation could not initialize. Do not remove MongoDB or its backup yet.
### Phase 8 completion — 2026-12-13

- Admin customer types and labels now distinguish registered accounts from guest profiles, matching the API response. Admin section/ledger copy was updated accordingly.
- Storefront `CustomerSession.email` is optional, matching API sessions that may omit an email.
- Storefront and admin production builds passed. Storefront emitted an existing large JavaScript chunk warning (724.52 kB); the build succeeded.
- Read-only API smoke checks passed: PostgreSQL health connected; categories 200/4; catalog 200/4 (Hill Honey, Kombu Honey, Multifloral Honey, Raw Honey); all four product detail routes 200; unauthenticated order history 401; admin login/catalog/inventory/movement/orders/customers endpoints responded as expected; existing private tracking route returned 200. Admin logout returned 204. No data was changed by these checks.
- Files changed: `apps/admin/src/main.tsx`, `apps/storefront/src/main.tsx`.

### Phase 9 runtime check — 2026-12-13

- PostgreSQL API health returned `status: ok`, `database: connected`; API metadata identified `local-postgresql`. The read-only `db:check` also passed against PostgreSQL 18.4: 7 application tables, 26 indexes, 6 foreign keys and 11 custom checks.
- Category and product catalog GET routes returned four records each, with the active storefront products listed above.
- Storefront and admin development servers both returned HTTP 200. PostgreSQL and the preserved MongoDB Docker container were already running.
- Browser automation could not initialize in this environment. No visual browser checks or sign-in-to-order journey were completed, and no migrated customer/order records were created or altered.
- Phase 9 is only partially complete: read-only service/API availability passed; rendered-page behavior, account/session persistence, basket retention, authenticated checkout, PostgreSQL order linkage and tracking refresh still need a browser-based review using isolated test data.
