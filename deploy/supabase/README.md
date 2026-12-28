# Supabase Free — PostgreSQL Setup

## 1. Create the Project

- **Region:** **Singapore (`ap-southeast-1`)** — matches Render Singapore for low latency.
- **Plan:** Free (`500 MB` database limit).

## 2. Copy the Correct Connection String

Go to **Project Settings → Database → Connection string** and choose:

- **Method:** **Session pooler** (IPv4-compatible, port `5432`)
- **Why:** Render outbound traffic is IPv4, while Supabase's direct DB host (`db.<ref>.supabase.co`) is IPv6-only on Free tier. Session pooler also supports Prisma prepared statements and `Serializable` transactions cleanly.
- Ensure `?sslmode=require` is included in `DATABASE_URL`.

## 3. Apply Migrations Once

From `E:\Thebeebasket` in PowerShell (sets `DATABASE_URL` only for the current terminal session so your local `.env` is untouched):

```powershell
$env:DATABASE_URL="postgresql://postgres.<ref>:<password>@aws-0-ap-southeast-1.pooler.supabase.com:5432/postgres?sslmode=require"
npm --workspace @thebeebasket/api run prisma:deploy
npm --workspace @thebeebasket/api run db:check
Remove-Item Env:DATABASE_URL
```

Verify `db:check` reports all tables, indexes, foreign keys, and 11 custom checks.

## 4. Backups (Required Before Live Orders)

Supabase Free has **no automated backups**. Run [`backup-db.ps1`](backup-db.ps1) regularly (or schedule it with Windows Task Scheduler) to save timestamped backups outside the repository:

```powershell
$env:SUPABASE_DATABASE_URL="postgresql://..."
.\deploy\supabase\backup-db.ps1
```

## 5. Inactivity Pause Prevention

Supabase Free pauses projects after 7 days of no database activity. The UptimeRobot monitor in [`../uptimerobot/README.md`](../uptimerobot/README.md) hits `/health` (which runs `SELECT 1`), keeping the database active automatically.
