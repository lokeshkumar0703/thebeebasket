# TheBeeBasket — Local Project Guide

## Project location

```text
E:\Thebeebasket
```

Open this exact folder in VS Code and run commands from its root, where `package.json` is located. Read `PROJECT_SPEC.md` for completed work, limitations and next steps. This guide is for local development only; it does not deploy the site or configure live payments.

## Local services

- PostgreSQL 18 Windows service: `postgresql-x64-18`, port `5432`; active app database: `thebeebasket_dev`.
- API: `http://127.0.0.1:5000`
- Storefront: `http://127.0.0.1:5173`
- Admin: `http://127.0.0.1:5174`
- MongoDB Docker container/volume: preserved migration source and rollback copy only. Do not remove it or its volume while the migration is under review. Docker is not needed to run the current API.

## One-time setup

1. Install Node.js 20.19+ (or 22.12+) with npm 11, and PostgreSQL 18.
2. From the repository root, install dependencies:

   ```powershell
   npm install
   ```

3. If needed, create a private environment file from the template:

   ```powershell
   Copy-Item .env.example .env
   ```

4. Set `DATABASE_URL` for the local PostgreSQL database and configure your own `ADMIN_EMAIL` and `ADMIN_PASSWORD` in `.env`. Keep `.env` private and ignored by Git. Never put actual credentials in documentation or chat. The API loads `.env` from the repository root.
5. Google sign-in uses the Web client ID configured in `GOOGLE_CLIENT_ID` and `VITE_GOOGLE_CLIENT_ID`. Keep real values private. Restart API and storefront after changing them.

## Start the project

Make sure the PostgreSQL Windows service is running, then open a terminal at `E:\Thebeebasket` and run:

```powershell
npm run dev
```

This starts the API, storefront and admin. Leave the terminal open. Or run each command in its own terminal:

```powershell
npm run dev:api
npm run dev:storefront
npm run dev:admin
```

The API's `/health` response should report `status: ok` and `database: connected`. You can run the read-only database check with:

```powershell
npm --workspace @thebeebasket/api run db:check
```

## MongoDB source and backup safety

MongoDB was the source database for the migration. Its Docker container and volume remain preserved; they are not used by the active API. The validated backups are stored outside the repository at `E:\Thebeebasket-db-backups\phase7-20261213`. Do not run `docker compose down -v`, delete containers/volumes, or remove backups while this migration is still under review.

If you need to inspect or back up the source, start Docker Desktop and use `docker compose up -d`. Do not do this to start the website.

## Current application behavior and limits

The customer basket is preserved in the browser through account sign-in. Sign-in/sign-up and Google auth source code exist. Local preview orders do not collect payment or reserve/deduct stock. The current storefront requires sign-in before checkout even though the original brief asked for guest checkout. Email verification, password recovery, mobile OTP and safe guest-account claiming remain unfinished. Do not expose the local API publicly.

The migration's API/catalog read-only checks pass, but a complete browser journey through sign-in, checkout, placing an order and refreshing tracking has not been confirmed. See the phase status in `PROJECT_SPEC.md` before treating that flow as verified.

## Troubleshooting

- **API does not start or reports database disconnected:** Confirm PostgreSQL service `postgresql-x64-18` is running, check `DATABASE_URL` locally in `.env`, then restart the API. Do not share `.env` values.
- **Storefront/admin shows “Failed to fetch”:** Confirm API is running and `http://127.0.0.1:5000/health` reports `database: connected`.
- **Admin sign-in fails:** Check your local `ADMIN_EMAIL` and `ADMIN_PASSWORD` configuration in `.env`, then restart the API.
- **Google sign-in fails:** Check the Web client ID in both environment variables, verify local JavaScript origins in Google Cloud, then restart API and storefront.
- **Port already in use:** Check for an existing service on 5173, 5174 or 5000 before starting another copy.

To stop dev servers, press Ctrl+C in their terminals. Stopping the MongoDB source, if it was started, does not require deleting its data; never remove its volume while migration review is ongoing.