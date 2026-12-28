import { buildUnsubscribeUrl, getActiveEmailProvider, sendAccountWelcome, sendWelcomeEmail } from './email.js';
import { getAutomationSnapshot, logNewsletterWelcome } from './newsletter-automation.js';
import { getPrismaClient } from './prisma.js';

let running = false;

export async function processWelcomeEmails() {
  const provider = getActiveEmailProvider();
  if (running || provider === 'console') return;
  running = true;
  try {
    const db = getPrismaClient();
    const jobs = await db.welcomeEmail.findMany({
      where: { status: 'pending', nextAttempt: { lte: new Date() } },
      orderBy: { nextAttempt: 'asc' }, take: 5,
    });
    for (const job of jobs) {
      const now = new Date();
      const claim = await db.welcomeEmail.updateMany({
        where: { id: job.id, status: 'pending', attempts: job.attempts, nextAttempt: { lte: now } },
        data: { attempts: { increment: 1 }, firstTry: job.firstTry ?? now,
          nextAttempt: new Date(now.getTime() + 120_000) },
      });
      if (!claim.count) continue;
      const where = { id: job.id, attempts: job.attempts + 1 };
      // Resend keeps idempotency keys for 24 hours. Ambiguous older attempts need review.
      if (job.firstTry && (now.getTime() - job.firstTry.getTime() >= 23 * 3600_000 || provider !== 'resend')) {
        await db.welcomeEmail.updateMany({ where, data: { status: 'failed', lastError: 'Review previous provider attempt before retrying.' } });
        continue;
      }
      const newsletter = job.kind === 'newsletter';
      const owner = newsletter
        ? await db.newsletterSubscriber.findFirst({ where: { id: job.ownerId, email: job.email, status: 'subscribed' }, select: { id: true } })
        : await db.customer.findFirst({ where: { id: job.ownerId, email: job.email, accountType: 'registered' }, select: { id: true } });
      if (!owner || (newsletter && !getAutomationSnapshot().config.welcomeEmail)) {
        await db.welcomeEmail.updateMany({ where, data: { status: 'skipped' } });
        continue;
      }
      const result = newsletter
        ? await sendWelcomeEmail({ to: job.email, unsubscribeUrl: buildUnsubscribeUrl(job.ownerId, job.email), idempotencyKey: job.id })
        : await sendAccountWelcome(job.email, job.name, job.id);
      const retry = !result.delivered && where.attempts < 8 && result.provider === 'resend';
      await db.welcomeEmail.updateMany({ where, data: {
        status: result.delivered ? 'accepted' : retry ? 'pending' : 'failed',
        providerId: result.messageId, acceptedAt: result.delivered ? new Date() : null,
        lastError: result.delivered ? null : (result.error ?? 'Provider unavailable').slice(0, 400),
        nextAttempt: new Date(Date.now() + 60_000 * 2 ** job.attempts),
      } });
      if (newsletter) logNewsletterWelcome(result.delivered, result.provider);
    }
  } finally {
    running = false;
  }
}
