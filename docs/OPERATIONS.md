# Operating the application

## Proxy and security configuration

TRUSTED_PROXY_CIDRS is an optional comma-separated list of reverse proxy IP addresses or CIDR ranges. The API ignores forwarded IP headers by default. Set this list to the actual proxy network before deploying behind a proxy. The proxy must overwrite forwarded headers. Do not expose a second direct route that bypasses the proxy.

Set STOREFRONT_ORIGIN and ADMIN_ORIGIN to the exact HTTPS browser origins. Production enables secure customer cookies and API HSTS. Configure security headers on the static frontend host as well. The API CSP applies only to API responses.

## Build and verification

Use Node 24 and npm 11 in CI. Install with npm ci --ignore-scripts, generate the Prisma client explicitly, then run typecheck, test:unit, test:postgres, test:payments and build. Database tests require dedicated local test databases and current migrations. Never point test settings at customer data. The payment suite uses a mock provider and rejects live credentials.

## Deployment and rollback

Deployment is not configured because a hosting target and credentials have not been supplied. Before enabling deployment, select the host and retain the prior immutable release artifact. Take and verify a database backup before migration. Apply compatible additive migrations, deploy the release, then probe /health and exercise sign-in and a synthetic test checkout. Do not send live payments from CI.

On failure restore the previous application artifact and confirm /health and sign-in. Keep payment and email workers on a compatible version. Application rollback does not undo a schema migration. Restore data only through a separately reviewed recovery plan, preserving durable refund and webhook records. Never replay money movement blindly.

## Monitoring

The API exposes /health for database readiness. Configure the chosen hosting system to alert on repeated health failures, 5xx rates, request latency, payment reconciliation worker errors, aged pending refunds/webhooks, and welcome email backlog. Worker failures now emit a generic log without secrets. External alerts and dashboards still require a monitoring destination.

Admin sessions and abuse limits currently live in process memory. Run a single API process until sessions and limits have a shared durable store. Restarting the API signs administrators out. Customer sessions are stored in PostgreSQL. Admin bearer tokens currently use browser sessionStorage and need migration to HttpOnly cookies before stronger production session hardening is complete.
