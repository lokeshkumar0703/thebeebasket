import { randomUUID } from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import {
  contactEnquiryInputSchema,
  contactEnquiryUpdateSchema,
  newsletterBroadcastInputSchema,
  newsletterSubscribeInputSchema,
} from '@thebeebasket/validation';
import type {
  ContactEnquiryStatus,
  ContactEnquirySummary,
  NewsletterSubscriberSummary,
} from '@thebeebasket/types';
import type {
  ContactEnquiryStatus as PrismaContactEnquiryStatus,
  NewsletterSource as PrismaNewsletterSource,
  NewsletterStatus as PrismaNewsletterStatus,
} from '../generated/prisma/enums.js';
import { requireAdmin } from './auth.js';
import {
  buildUnsubscribeUrl,
  getActiveEmailProvider,
  getStorefrontUrl,
  sendOfferOrUpdateEmail,
  verifyUnsubscribeToken,
} from './email.js';
import {
  type AutomationRuleKey,
  getAutomationSnapshot,
  logManualBroadcast,
  sendAutomationRulePreview,
  updateAutomationConfig,
} from './newsletter-automation.js';
import { getPrismaClient } from './prisma.js';

export const engagementRouter = Router();

const rateLimits = new Map<string, { count: number; resetAt: number }>();
const rateWindowMs = 15 * 60 * 1000;
const maxSubmissionsPerWindow = 12;

function isRateLimited(bucket: string, request: Request, response: Response) {
  const key = `${bucket}:${request.ip || 'local'}`;
  const now = Date.now();
  if (rateLimits.size >= 250) {
    for (const [entryKey, entry] of rateLimits) {
      if (entry.resetAt <= now) rateLimits.delete(entryKey);
    }
    while (rateLimits.size >= 10_000) {
      const oldestKey = rateLimits.keys().next().value;
      if (oldestKey === undefined) break;
      rateLimits.delete(oldestKey);
    }
  }
  const state = rateLimits.get(key);
  if (state && state.resetAt > now && state.count >= maxSubmissionsPerWindow) {
    response.status(429).json({
      error: {
        code: 'RATE_LIMITED',
        message: 'Too many requests. Please wait a few minutes and try again.',
      },
    });
    return true;
  }
  rateLimits.set(
    key,
    state && state.resetAt > now
      ? { count: state.count + 1, resetAt: state.resetAt }
      : { count: 1, resetAt: now + rateWindowMs },
  );
  return false;
}

const enquiryStatusToPrisma: Record<ContactEnquiryStatus, PrismaContactEnquiryStatus> = {
  new: 'new',
  'in-progress': 'inProgress',
  resolved: 'resolved',
};
const enquiryStatusFromPrisma: Record<PrismaContactEnquiryStatus, ContactEnquiryStatus> = {
  new: 'new',
  inProgress: 'in-progress',
  resolved: 'resolved',
};
const sourceToPrisma: Record<'home' | 'footer' | 'home_notes_from_hive', PrismaNewsletterSource> = {
  home: 'home',
  home_notes_from_hive: 'home',
  footer: 'footer',
};
const sourceFromPrisma: Record<PrismaNewsletterSource, 'home' | 'footer'> = {
  home: 'home',
  footer: 'footer',
};
const subscriberStatusFromPrisma: Record<PrismaNewsletterStatus, 'subscribed' | 'unsubscribed'> = {
  subscribed: 'subscribed',
  unsubscribed: 'unsubscribed',
};

function mapEnquiry(row: {
  id: string;
  name: string;
  email: string;
  message: string;
  status: PrismaContactEnquiryStatus;
  adminNote: string | null;
  createdAt: Date;
  updatedAt: Date;
}): ContactEnquirySummary {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    message: row.message,
    status: enquiryStatusFromPrisma[row.status],
    adminNote: row.adminNote ?? undefined,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function mapSubscriber(row: {
  id: string;
  email: string;
  source: PrismaNewsletterSource;
  status: PrismaNewsletterStatus;
  createdAt: Date;
}): NewsletterSubscriberSummary {
  return {
    id: row.id,
    email: row.email,
    source: sourceFromPrisma[row.source],
    status: subscriberStatusFromPrisma[row.status],
    createdAt: row.createdAt.toISOString(),
  };
}

engagementRouter.post('/contact', async (request, response) => {
  if (isRateLimited('contact', request, response)) return;
  const parsed = contactEnquiryInputSchema.safeParse(request.body);
  if (!parsed.success) {
    return response.status(400).json({
      error: {
        code: 'INVALID_ENQUIRY',
        message: parsed.error.issues[0]?.message ?? 'Check your enquiry details.',
      },
    });
  }
  const now = new Date();
  const created = await getPrismaClient().contactEnquiry.create({
    data: {
      id: randomUUID(),
      name: parsed.data.name,
      email: parsed.data.email,
      message: parsed.data.message,
      status: 'new',
      createdAt: now,
    },
  });
  return response.status(201).json({
    data: mapEnquiry(created),
  });
});

engagementRouter.get('/contact/admin', requireAdmin, async (_request, response) => {
  const rows = await getPrismaClient().contactEnquiry.findMany({
    orderBy: { createdAt: 'desc' },
  });
  return response.json({ data: rows.map(mapEnquiry), source: 'local-database' });
});

engagementRouter.patch('/contact/admin/:id', requireAdmin, async (request, response) => {
  const parsed = contactEnquiryUpdateSchema.safeParse(request.body);
  if (!parsed.success) {
    return response.status(400).json({
      error: {
        code: 'INVALID_ENQUIRY_UPDATE',
        message: parsed.error.issues[0]?.message ?? 'Check the enquiry status fields.',
      },
    });
  }
  const existing = await getPrismaClient().contactEnquiry.findUnique({
    where: { id: String(request.params.id) },
  });
  if (!existing) {
    return response.status(404).json({
      error: { code: 'ENQUIRY_NOT_FOUND', message: 'Enquiry not found.' },
    });
  }
  const updated = await getPrismaClient().contactEnquiry.update({
    where: { id: existing.id },
    data: {
      status: enquiryStatusToPrisma[parsed.data.status],
      ...(parsed.data.adminNote !== undefined ? { adminNote: parsed.data.adminNote || null } : {}),
    },
  });
  return response.json({ data: mapEnquiry(updated), source: 'local-database' });
});

function renderUnsubscribeHtml(params: {
  ok: boolean;
  title: string;
  message: string;
}): string {
  const storefrontUrl = getStorefrontUrl();
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width,initial-scale=1.0" />
    <title>${params.title} — TheBeeBasket</title>
    <style>
      body{margin:0;min-height:100vh;display:grid;place-items:center;padding:24px;background:#fff5df;color:#593914;font-family:'DM Sans',system-ui,sans-serif}
      main{max-width:480px;width:100%;padding:36px 32px;background:#fffbf2;border:1px solid #e6d4b0;border-radius:16px;text-align:center;box-shadow:0 18px 44px -20px rgba(89,57,20,.18)}
      .eyebrow{margin:0 0 10px;color:#9e6814;font-size:11px;font-weight:700;letter-spacing:.16em;text-transform:uppercase}
      h1{margin:0 0 12px;font-family:Georgia,serif;font-size:28px;font-weight:500;line-height:1.2}
      p{margin:0 0 24px;color:#735c3e;font-size:14px;line-height:1.7}
      a{display:inline-block;padding:12px 22px;border-radius:8px;background:#593914;color:#fff5df;font-size:13px;font-weight:600;text-decoration:none}
      .badge{display:inline-grid;place-items:center;width:44px;height:44px;margin-bottom:14px;border-radius:50%;background:${params.ok ? '#f4b94238' : '#f7dfd8'};color:${params.ok ? '#8e5a0f' : '#9c3b22'};font-size:20px}
    </style>
  </head>
  <body>
    <main>
      <div class="badge" aria-hidden="true">${params.ok ? '&#10035;' : '!'}</div>
      <p class="eyebrow">THE BEE BASKET · MADURAI</p>
      <h1>${params.title}</h1>
      <p>${params.message}</p>
      <a href="${storefrontUrl}">Return to TheBeeBasket &rarr;</a>
    </main>
  </body>
</html>`;
}

engagementRouter.post('/newsletter/subscribe', async (request, response) => {
  if (isRateLimited('newsletter', request, response)) return;
  const parsed = newsletterSubscribeInputSchema.safeParse(request.body);
  if (!parsed.success) {
    return response.status(400).json({
      error: {
        code: 'INVALID_NEWSLETTER_EMAIL',
        message: parsed.error.issues[0]?.message ?? 'Enter a valid email address.',
      },
    });
  }
  // Honeypot spam trap: silently acknowledge without storing or emailing.
  if (parsed.data.website && parsed.data.website.trim().length > 0) {
    return response.status(200).json({
      data: {
        alreadySubscribed: false,
        welcomeEmailQueued: false,
        emailProvider: getActiveEmailProvider(),
      },
    });
  }

  const prisma = getPrismaClient();
  const email = parsed.data.email;
  const source = sourceToPrisma[parsed.data.source];
  const { subscriber, isNew, isResubscribed, alreadySubscribed, welcomeEmailQueued } = await prisma.$transaction(async (tx) => {
    const inserted = await tx.newsletterSubscriber.createMany({
      data: [{ id: randomUUID(), email, source, status: 'subscribed', createdAt: new Date() }],
      skipDuplicates: true,
    });
    const resumed = inserted.count === 0
      ? await tx.newsletterSubscriber.updateMany({
          where: { email, status: 'unsubscribed' },
          data: { status: 'subscribed', source },
        })
      : null;
    const subscriber = await tx.newsletterSubscriber.findUniqueOrThrow({ where: { email } });
    const isNew = inserted.count > 0;
    const isResubscribed = Boolean(resumed && resumed.count > 0);
    const alreadySubscribed = !isNew && !isResubscribed;

    const welcomeEmailQueued = !alreadySubscribed && getAutomationSnapshot().config.welcomeEmail;
    if (welcomeEmailQueued) {
      await tx.welcomeEmail.create({ data: {
        id: `newsletter/${randomUUID()}`, kind: 'newsletter', ownerId: subscriber.id, email,
      } });
    }
    return { subscriber, isNew, isResubscribed, alreadySubscribed, welcomeEmailQueued };
  });

  return response.status(isNew ? 201 : 200).json({
    data: {
      subscriber: mapSubscriber(subscriber),
      alreadySubscribed,
      resubscribed: isResubscribed,
      welcomeEmailQueued,
      emailProvider: getActiveEmailProvider(),
    },
  });
});

engagementRouter.get('/newsletter/unsubscribe', async (request, response) => {
  const token = typeof request.query.token === 'string' ? request.query.token : '';
  const verified = token ? verifyUnsubscribeToken(token) : null;
  const wantsJson = request.accepts(['html', 'json']) === 'json';

  if (!verified) {
    if (wantsJson) {
      return response.status(400).json({
        error: { code: 'INVALID_UNSUBSCRIBE_TOKEN', message: 'This unsubscribe link is invalid or expired.' },
      });
    }
    return response.status(400).type('html').send(
      renderUnsubscribeHtml({
        ok: false,
        title: 'Invalid unsubscribe link',
        message: 'We could not verify this unsubscribe link. If you still need help, contact hello.thebeebasket@gmail.com.',
      }),
    );
  }

  await getPrismaClient().newsletterSubscriber.updateMany({
    where: { id: verified.id, email: verified.email },
    data: { status: 'unsubscribed' },
  });

  if (wantsJson) {
    return response.json({ data: { unsubscribed: true, email: verified.email } });
  }
  return response.status(200).type('html').send(
    renderUnsubscribeHtml({
      ok: true,
      title: 'You’ve been unsubscribed',
      message: `We have removed ${verified.email} from Notes from the Hive. You will no longer receive harvest notes or offer emails, and you can rejoin anytime.`,
    }),
  );
});

async function handleListNewsletterSubscribers(_request: Request, response: Response) {
  const rows = await getPrismaClient().newsletterSubscriber.findMany({
    orderBy: { createdAt: 'desc' },
  });
  const subscribed = rows.filter((row) => row.status === 'subscribed').length;
  const snapshot = getAutomationSnapshot();
  return response.json({
    data: rows.map(mapSubscriber),
    summary: {
      total: rows.length,
      subscribed,
      unsubscribed: rows.length - subscribed,
      emailProvider: snapshot.emailProvider,
    },
    automations: snapshot,
    source: 'local-database',
  });
}

async function handleBroadcastNewsletter(request: Request, response: Response) {
  const parsed = newsletterBroadcastInputSchema.safeParse(request.body);
  if (!parsed.success) {
    return response.status(400).json({
      error: {
        code: 'INVALID_BROADCAST',
        message: parsed.error.issues[0]?.message ?? 'Check the campaign details.',
      },
    });
  }
  const input = parsed.data;
  const provider = getActiveEmailProvider();

  if (input.testEmail) {
    const testEmail = input.testEmail.trim().toLowerCase();
    const result = await sendOfferOrUpdateEmail({
      to: testEmail,
      subject: `[Test] ${input.subject}`,
      headline: input.headline,
      body: input.body,
      highlightTitle: input.highlightTitle,
      highlightBody: input.highlightBody,
      offerCode: input.offerCode,
      ctaLabel: input.ctaLabel,
      ctaUrl: input.ctaUrl,
      unsubscribeUrl: buildUnsubscribeUrl('test-preview', testEmail),
    });
    return response.json({
      data: {
        mode: 'test',
        provider: result.provider,
        preview: result.preview,
        totalRecipients: 1,
        sent: result.delivered || result.preview ? 1 : 0,
        failed: result.delivered || result.preview ? 0 : 1,
        error: result.error,
      },
    });
  }

  const activeSubscribers = await getPrismaClient().newsletterSubscriber.findMany({
    where: { status: 'subscribed' },
    orderBy: { createdAt: 'desc' },
  });
  if (activeSubscribers.length === 0) {
    return response.status(400).json({
      error: {
        code: 'NO_ACTIVE_SUBSCRIBERS',
        message: 'There are no active subscribers to send this campaign to yet.',
      },
    });
  }

  let sent = 0;
  let failed = 0;
  const batchSize = 5;
  for (let i = 0; i < activeSubscribers.length; i += batchSize) {
    const batch = activeSubscribers.slice(i, i + batchSize);
    const results = await Promise.all(
      batch.map((subscriber) =>
        sendOfferOrUpdateEmail({
          to: subscriber.email,
          subject: input.subject,
          headline: input.headline,
          body: input.body,
          highlightTitle: input.highlightTitle,
          highlightBody: input.highlightBody,
          offerCode: input.offerCode,
          ctaLabel: input.ctaLabel,
          ctaUrl: input.ctaUrl,
          unsubscribeUrl: buildUnsubscribeUrl(subscriber.id, subscriber.email),
        }),
      ),
    );
    for (const result of results) {
      if (result.delivered || result.preview) sent += 1;
      else failed += 1;
    }
  }

  logManualBroadcast({
    subject: input.subject,
    mode: 'broadcast',
    recipientCount: activeSubscribers.length,
    sent,
    failed,
    provider,
    preview: provider === 'console',
  });

  return response.json({
    data: {
      mode: 'broadcast',
      provider,
      preview: provider === 'console',
      totalRecipients: activeSubscribers.length,
      sent,
      failed,
    },
  });
}

async function handleGetAutomations(_request: Request, response: Response) {
  return response.json({ data: getAutomationSnapshot() });
}

async function handleUpdateAutomations(request: Request, response: Response) {
  const body = (request.body ?? {}) as Record<string, unknown>;
  const updated = updateAutomationConfig({
    ...(typeof body.welcomeEmail === 'boolean' ? { welcomeEmail: body.welcomeEmail } : {}),
    ...(typeof body.newProductLaunch === 'boolean' ? { newProductLaunch: body.newProductLaunch } : {}),
    ...(typeof body.priceDropOffer === 'boolean' ? { priceDropOffer: body.priceDropOffer } : {}),
    ...(typeof body.backInStock === 'boolean' ? { backInStock: body.backInStock } : {}),
  });
  return response.json({ data: updated });
}

async function handlePreviewAutomation(request: Request, response: Response) {
  const body = (request.body ?? {}) as { rule?: unknown; email?: unknown };
  const validRules: AutomationRuleKey[] = [
    'welcomeEmail',
    'newProductLaunch',
    'priceDropOffer',
    'backInStock',
  ];
  const rule = validRules.includes(body.rule as AutomationRuleKey)
    ? (body.rule as AutomationRuleKey)
    : null;
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  if (!rule || !email || !email.includes('@')) {
    return response.status(400).json({
      error: { code: 'INVALID_PREVIEW', message: 'Choose an automation rule and a valid email address.' },
    });
  }
  const result = await sendAutomationRulePreview(rule, email);
  return response.json({
    data: {
      rule,
      email,
      provider: result.provider,
      preview: result.preview,
      delivered: result.delivered,
      error: result.error,
      automations: getAutomationSnapshot(),
    },
  });
}

engagementRouter.get('/newsletter/admin', requireAdmin, handleListNewsletterSubscribers);
engagementRouter.get('/admin/newsletter/subscribers', requireAdmin, handleListNewsletterSubscribers);
engagementRouter.post('/newsletter/admin/broadcast', requireAdmin, handleBroadcastNewsletter);
engagementRouter.post('/admin/newsletter/broadcast', requireAdmin, handleBroadcastNewsletter);
engagementRouter.get('/newsletter/admin/automations', requireAdmin, handleGetAutomations);
engagementRouter.patch('/newsletter/admin/automations', requireAdmin, handleUpdateAutomations);
engagementRouter.post('/newsletter/admin/automations/preview', requireAdmin, handlePreviewAutomation);
engagementRouter.get('/admin/newsletter/automations', requireAdmin, handleGetAutomations);
engagementRouter.patch('/admin/newsletter/automations', requireAdmin, handleUpdateAutomations);
engagementRouter.post('/admin/newsletter/automations/preview', requireAdmin, handlePreviewAutomation);
