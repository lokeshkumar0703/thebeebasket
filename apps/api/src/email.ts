import { createHmac, timingSafeEqual } from 'node:crypto';

export type EmailProviderName = 'resend' | 'webhook' | 'console';

export interface EmailSendResult {
  provider: EmailProviderName;
  delivered: boolean;
  preview: boolean;
  messageId?: string;
  error?: string;
}

export interface EmailMessage {
  to: string;
  subject: string;
  html: string;
  text: string;
  idempotencyKey?: string;
  replyTo?: string;
}

export interface OfferEmailInput {
  to: string;
  subject: string;
  headline: string;
  body: string;
  highlightTitle?: string;
  highlightBody?: string;
  offerCode?: string;
  ctaLabel?: string;
  ctaUrl?: string;
  unsubscribeUrl: string;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function formatParagraphsHtml(text: string): string {
  return text
    .trim()
    .split(/\n{2,}/)
    .map(
      (paragraph) =>
        `<p style="margin:0 0 16px;color:#5c4529;font-size:15px;line-height:1.75;">${escapeHtml(paragraph).replaceAll('\n', '<br />')}</p>`,
    )
    .join('');
}

export function getStorefrontUrl(): string {
  return (
    process.env.STOREFRONT_URL?.trim() ||
    process.env.STOREFRONT_ORIGIN?.trim() ||
    'http://127.0.0.1:5173'
  ).replace(/\/+$/, '');
}

export function getApiPublicUrl(): string {
  const host = process.env.API_HOST ?? '127.0.0.1';
  const port = process.env.API_PORT ?? '5000';
  return (process.env.API_PUBLIC_URL?.trim() || `http://${host}:${port}`).replace(/\/+$/, '');
}

function getUnsubscribeSecret(): string {
  return (
    process.env.NEWSLETTER_UNSUBSCRIBE_SECRET?.trim() ||
    process.env.ADMIN_PASSWORD?.trim() ||
    process.env.DATABASE_URL?.trim() ||
    'thebeebasket-local-unsubscribe-secret'
  );
}

export function createUnsubscribeToken(subscriberId: string, email: string): string {
  const payload = Buffer.from(
    JSON.stringify({ id: subscriberId, email: email.trim().toLowerCase() }),
    'utf8',
  ).toString('base64url');
  const signature = createHmac('sha256', getUnsubscribeSecret())
    .update(payload)
    .digest('base64url');
  return `${payload}.${signature}`;
}

export function verifyUnsubscribeToken(
  token: string,
): { id: string; email: string } | null {
  const parts = token.trim().split('.');
  if (parts.length !== 2) return null;
  const [payload, signature] = parts;
  if (!payload || !signature) return null;

  const expected = createHmac('sha256', getUnsubscribeSecret())
    .update(payload)
    .digest('base64url');
  const actualBuf = Buffer.from(signature);
  const expectedBuf = Buffer.from(expected);
  if (actualBuf.length !== expectedBuf.length || !timingSafeEqual(actualBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      id?: unknown;
      email?: unknown;
    };
    if (typeof parsed.id === 'string' && typeof parsed.email === 'string' && parsed.id && parsed.email) {
      return { id: parsed.id, email: parsed.email.trim().toLowerCase() };
    }
    return null;
  } catch {
    return null;
  }
}

export function buildUnsubscribeUrl(subscriberId: string, email: string): string {
  const token = createUnsubscribeToken(subscriberId, email);
  return `${getApiPublicUrl()}/api/v1/newsletter/unsubscribe?token=${encodeURIComponent(token)}`;
}

export function getActiveEmailProvider(): EmailProviderName {
  const configured = process.env.EMAIL_PROVIDER?.trim().toLowerCase();
  if (configured === 'resend' && process.env.RESEND_API_KEY?.trim()) return 'resend';
  if (configured === 'webhook' && process.env.EMAIL_WEBHOOK_URL?.trim()) return 'webhook';
  if (configured === 'console') return 'console';
  if (process.env.RESEND_API_KEY?.trim()) return 'resend';
  if (process.env.EMAIL_WEBHOOK_URL?.trim()) return 'webhook';
  return 'console';
}

function getFromAddress(): string {
  return process.env.EMAIL_FROM?.trim() || 'The Bee Basket <hello@thebeebasket.in>';
}

export async function sendEmail(message: EmailMessage): Promise<EmailSendResult> {
  const provider = getActiveEmailProvider();
  const from = getFromAddress();

  if (provider === 'resend') {
    const apiKey = process.env.RESEND_API_KEY?.trim() ?? '';
    try {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          ...(message.idempotencyKey ? { 'Idempotency-Key': message.idempotencyKey } : {}),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from,
          to: [message.to],
          subject: message.subject,
          html: message.html,
          text: message.text,
          ...(message.replyTo ? { reply_to: message.replyTo } : {}),
        }),
        signal: AbortSignal.timeout(10_000),
      });
      const data = (await response.json().catch(() => ({}))) as {
        id?: string;
        message?: string;
      };
      if (!response.ok || !data.id) {
        return {
          provider: 'resend',
          delivered: false,
          preview: false,
          error: data.message ?? `Resend returned HTTP ${response.status}`,
        };
      }
      return {
        provider: 'resend',
        delivered: true,
        preview: false,
        messageId: data.id,
      };
    } catch (error) {
      return {
        provider: 'resend',
        delivered: false,
        preview: false,
        error: error instanceof Error ? error.message : 'Email provider request failed.',
      };
    }
  }

  if (provider === 'webhook') {
    const url = process.env.EMAIL_WEBHOOK_URL?.trim() ?? '';
    const secret = process.env.EMAIL_WEBHOOK_SECRET?.trim();
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(secret ? { Authorization: `Bearer ${secret}` } : {}),
        },
        body: JSON.stringify({ from, ...message }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!response.ok) {
        return {
          provider: 'webhook',
          delivered: false,
          preview: false,
          error: `Email webhook returned HTTP ${response.status}`,
        };
      }
      return { provider: 'webhook', delivered: true, preview: false };
    } catch (error) {
      return {
        provider: 'webhook',
        delivered: false,
        preview: false,
        error: error instanceof Error ? error.message : 'Email webhook failed.',
      };
    }
  }

  // Console preview fallback for local development when no external provider is configured.
  console.info(
    `[TheBeeBasket Email Preview] to=${message.to} | subject="${message.subject}"`,
  );
  return {
    provider: 'console',
    delivered: false,
    preview: true,
    messageId: `preview-${Date.now()}`,
  };
}

function wrapEmailLayout(params: {
  eyebrow: string;
  headline: string;
  bodyHtml: string;
  ctaLabel?: string;
  ctaUrl?: string;
  unsubscribeUrl?: string;
}): string {
  const storefrontUrl = getStorefrontUrl();
  const ctaHtml =
    params.ctaLabel && params.ctaUrl
      ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:26px 0 8px;">
          <tr>
            <td style="border-radius:8px;background:#593914;">
              <a href="${escapeHtml(params.ctaUrl)}" style="display:inline-block;padding:13px 24px;color:#FFF5DF;font-family:'DM Sans',Arial,sans-serif;font-size:14px;font-weight:600;text-decoration:none;letter-spacing:0.01em;">
                ${escapeHtml(params.ctaLabel)} &rarr;
              </a>
            </td>
          </tr>
        </table>`
      : '';

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width,initial-scale=1.0" />
    <title>${escapeHtml(params.headline)}</title>
  </head>
  <body style="margin:0;padding:0;background:#F7EDD6;font-family:'DM Sans',Arial,Helvetica,sans-serif;color:#593914;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F7EDD6;padding:32px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:580px;background:#FFFBF0;border:1px solid #E8D5AE;border-radius:16px;overflow:hidden;">
            <tr>
              <td style="background:#593914;padding:24px 32px;text-align:center;">
                <a href="${escapeHtml(storefrontUrl)}" style="color:#FFF5DF;font-family:Georgia,'Times New Roman',serif;font-size:22px;font-weight:600;text-decoration:none;letter-spacing:-0.02em;">
                  TheBeeBasket
                </a>
                <div style="margin-top:4px;color:#F4B942;font-size:10px;font-weight:700;letter-spacing:0.18em;text-transform:uppercase;">
                  FROM THE HIVE TO YOUR HOME &middot; MADURAI
                </div>
              </td>
            </tr>
            <tr>
              <td style="height:4px;background:linear-gradient(90deg,#F4B942,#D89620,#F4B942);"></td>
            </tr>
            <tr>
              <td style="padding:36px 32px 28px;">
                <div style="margin:0 0 10px;color:#A16A14;font-size:11px;font-weight:700;letter-spacing:0.16em;text-transform:uppercase;">
                  ${escapeHtml(params.eyebrow)}
                </div>
                <h1 style="margin:0 0 20px;color:#593914;font-family:Georgia,'Times New Roman',serif;font-size:30px;font-weight:500;line-height:1.18;">
                  ${escapeHtml(params.headline)}
                </h1>
                ${params.bodyHtml}
                ${ctaHtml}
              </td>
            </tr>
            <tr>
              <td style="padding:20px 32px 26px;background:#FFF5DF;border-top:1px solid #EAD9B4;text-align:center;">
                <p style="margin:0 0 8px;color:#7D6444;font-size:12px;line-height:1.6;">
                  R.S. Global Enterprises &middot; Tiruppalai, Madurai &ndash; 625014, Tamil Nadu
                </p>
                <p style="margin:0;color:#8D7554;font-size:11px;line-height:1.6;">
                  ${params.unsubscribeUrl ? `You received this note because you joined Notes from the Hive.
                  <br /><a href="${escapeHtml(params.unsubscribeUrl)}" style="color:#8C5810;text-decoration:underline;">Unsubscribe in one click</a>`
                  : 'You received this note because you created a The Bee Basket account.'}

                </p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

export async function sendWelcomeEmail(params: {
  idempotencyKey?: string;
  to: string;
  unsubscribeUrl: string;
}): Promise<EmailSendResult> {
  const storefrontUrl = getStorefrontUrl();
  const shopUrl = `${storefrontUrl}/#/shop`;

  const bodyHtml = `
    <p style="margin:0 0 16px;color:#5c4529;font-size:15px;line-height:1.75;">
      We’re so glad to welcome you into <strong>The Bee Basket family</strong>. Thank you for connecting with our little corner of Madurai.
    </p>
    <p style="margin:0 0 18px;color:#5c4529;font-size:15px;line-height:1.75;">
      As part of our hive, you’ll be the first to hear about:
    </p>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 20px;background:#FFF5DF;border:1px solid #EAD9B4;border-radius:10px;">
      <tr>
        <td style="padding:16px 20px;color:#593914;font-size:14px;line-height:1.8;">
          <div style="margin-bottom:6px;"><strong style="color:#A16A14;">&#10035;</strong> <strong>Fresh Madurai harvest stories</strong> &mdash; notes straight from our local beekeeper partners.</div>
          <div style="margin-bottom:6px;"><strong style="color:#A16A14;">&#10035;</strong> <strong>Early restock alerts</strong> &mdash; Raw Honey, Hill Honey, Multifloral Honey, and rare Kombu Honey.</div>
          <div><strong style="color:#A16A14;">&#10035;</strong> <strong>Subscriber-only offers</strong> &mdash; thoughtful seasonal treats reserved for our email family.</div>
        </td>
      </tr>
    </table>
    <p style="margin:0 0 6px;color:#5c4529;font-size:15px;line-height:1.75;">
      No clutter, no spam &mdash; just warm updates whenever something genuinely good is ready from the hive.
    </p>`;

  const html = wrapEmailLayout({
    eyebrow: 'NOTES FROM THE HIVE',
    headline: 'Welcome to The Bee Basket family!',
    bodyHtml,
    ctaLabel: 'Explore the honey collection',
    ctaUrl: shopUrl,
    unsubscribeUrl: params.unsubscribeUrl,
  });

  const text = [
    'Welcome to The Bee Basket family!',
    '',
    'We are so glad to welcome you into The Bee Basket family. Thank you for connecting with our little corner of Madurai.',
    '',
    'As part of our hive, you will be the first to hear about:',
    '- Fresh Madurai harvest stories from our local beekeeper partners',
    '- Early restock alerts for Raw Honey, Hill Honey, Multifloral Honey, and Kombu Honey',
    '- Subscriber-only seasonal offers',
    '',
    `Explore the honey collection: ${shopUrl}`,
    '',
    `Unsubscribe anytime: ${params.unsubscribeUrl}`,
  ].join('\n');

  return sendEmail({
    to: params.to,
    subject: 'Welcome to The Bee Basket family!',
    idempotencyKey: params.idempotencyKey,
    html,
    text,
    replyTo: 'hello.thebeebasket@gmail.com',
  });
}

export async function sendOfferOrUpdateEmail(
  input: OfferEmailInput,
): Promise<EmailSendResult> {
  const storefrontUrl = getStorefrontUrl();
  const ctaUrl = input.ctaUrl?.trim() || `${storefrontUrl}/#/shop`;
  const ctaLabel = input.ctaLabel?.trim() || 'Shop The Bee Basket';

  const highlightHtml =
    input.highlightTitle?.trim() || input.highlightBody?.trim()
      ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:18px 0;background:#FFF5DF;border:1px solid #E5CE9A;border-left:4px solid #F4B942;border-radius:10px;">
          <tr>
            <td style="padding:16px 20px;">
              ${input.highlightTitle?.trim() ? `<div style="margin:0 0 6px;color:#593914;font-family:Georgia,'Times New Roman',serif;font-size:18px;font-weight:600;">${escapeHtml(input.highlightTitle.trim())}</div>` : ''}
              ${input.highlightBody?.trim() ? `<div style="color:#695031;font-size:14px;line-height:1.65;">${escapeHtml(input.highlightBody.trim()).replaceAll('\n', '<br />')}</div>` : ''}
            </td>
          </tr>
        </table>`
      : '';

  const offerCodeHtml = input.offerCode?.trim()
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:18px 0;background:#593914;border-radius:10px;">
        <tr>
          <td style="padding:16px 20px;text-align:center;">
            <div style="color:#F4B942;font-size:10px;font-weight:700;letter-spacing:0.18em;text-transform:uppercase;margin-bottom:6px;">
              SUBSCRIBER OFFER CODE
            </div>
            <div style="color:#FFF5DF;font-family:monospace;font-size:22px;font-weight:700;letter-spacing:0.14em;">
              ${escapeHtml(input.offerCode.trim().toUpperCase())}
            </div>
          </td>
        </tr>
      </table>`
    : '';

  const html = wrapEmailLayout({
    eyebrow: 'NOTES FROM THE HIVE · UPDATE',
    headline: input.headline,
    bodyHtml: `${formatParagraphsHtml(input.body)}${highlightHtml}${offerCodeHtml}`,
    ctaLabel,
    ctaUrl,
    unsubscribeUrl: input.unsubscribeUrl,
  });

  const textParts = [
    input.headline,
    '',
    input.body.trim(),
    ...(input.highlightTitle?.trim() ? ['', input.highlightTitle.trim()] : []),
    ...(input.highlightBody?.trim() ? [input.highlightBody.trim()] : []),
    ...(input.offerCode?.trim()
      ? ['', `Offer code: ${input.offerCode.trim().toUpperCase()}`]
      : []),
    '',
    `${ctaLabel}: ${ctaUrl}`,
    '',
    `Unsubscribe anytime: ${input.unsubscribeUrl}`,
  ];

  return sendEmail({
    to: input.to,
    subject: input.subject.trim(),
    html,
    text: textParts.join('\n'),
    replyTo: 'hello.thebeebasket@gmail.com',
  });
}

export function sendAccountWelcome(to: string, name: string | null, idempotencyKey: string) {
  const greeting = name ? `Welcome, ${name}!` : 'Welcome!';
  const subject = 'Welcome to The Bee Basket family!';
  const body = 'We’re so happy to have you with us. Your account is ready. Explore our Madurai honey collection and track your orders from your account.';
  const shop = `${getStorefrontUrl()}/#/shop`;
  return sendEmail({
    to, subject, idempotencyKey,
    html: wrapEmailLayout({ eyebrow: 'THE BEE BASKET', headline: subject,
      bodyHtml: formatParagraphsHtml(`${greeting}\n\n${body}`), ctaLabel: 'Explore the honey', ctaUrl: shop }),
    text: `${greeting}\n\n${body}\n\nExplore the honey: ${shop}`,
  });
}
