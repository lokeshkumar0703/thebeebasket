CREATE TABLE "WelcomeEmail" (
  "id" TEXT PRIMARY KEY,
  "kind" TEXT NOT NULL,
  "ownerId" TEXT NOT NULL,
  "email" TEXT NOT NULL,
  "name" TEXT,
  "status" TEXT NOT NULL DEFAULT 'pending',
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "nextAttempt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "firstTry" TIMESTAMPTZ(3),
  "acceptedAt" TIMESTAMPTZ(3),
  "providerId" TEXT,
  "lastError" TEXT
);
CREATE INDEX "WelcomeEmail_status_nextAttempt_idx" ON "WelcomeEmail" ("status", "nextAttempt");
