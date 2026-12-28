import { randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { CatalogProduct } from '@thebeebasket/types';
import {
  buildUnsubscribeUrl,
  getActiveEmailProvider,
  getStorefrontUrl,
  sendOfferOrUpdateEmail,
  sendWelcomeEmail,
} from './email.js';
import { getPrismaClient } from './prisma.js';

export type AutomationRuleKey =
  | 'welcomeEmail'
  | 'newProductLaunch'
  | 'priceDropOffer'
  | 'backInStock';

export interface AutomationConfig {
  welcomeEmail: boolean;
  newProductLaunch: boolean;
  priceDropOffer: boolean;
  backInStock: boolean;
}

export interface AutomationLogEntry {
  id: string;
  trigger: AutomationRuleKey | 'manualBroadcast' | 'testPreview';
  subject: string;
  summary: string;
  recipientCount: number;
  sent: number;
  failed: number;
  provider: string;
  preview: boolean;
  createdAt: string;
}

interface PersistedState {
  config: AutomationConfig;
  logs: AutomationLogEntry[];
}

const stateFilePath = resolve(
  dirname(fileURLToPath(import.meta.url)),
  '../.newsletter-automation-state.json',
);

const defaultConfig: AutomationConfig = {
  welcomeEmail: true,
  newProductLaunch: true,
  priceDropOffer: true,
  backInStock: true,
};

const maxLogs = 25;
const cooldownMs = 60 * 60 * 1000; // 1 hour deduplication per event key
const recentTriggers = new Map<string, number>();

function loadState(): PersistedState {
  try {
    const raw = readFileSync(stateFilePath, 'utf8');
    const parsed = JSON.parse(raw) as Partial<PersistedState>;
    return {
      config: { ...defaultConfig, ...(parsed.config ?? {}) },
      logs: Array.isArray(parsed.logs) ? parsed.logs.slice(0, maxLogs) : [],
    };
  } catch {
    return { config: { ...defaultConfig }, logs: [] };
  }
}

let state: PersistedState = loadState();

function saveState() {
  try {
    writeFileSync(stateFilePath, JSON.stringify(state, null, 2), 'utf8');
  } catch {
    // Non-fatal if filesystem is read-only.
  }
}

function recordLog(entry: Omit<AutomationLogEntry, 'id' | 'createdAt'>) {
  const full: AutomationLogEntry = {
    id: randomUUID(),
    createdAt: new Date().toISOString(),
    ...entry,
  };
  state = {
    ...state,
    logs: [full, ...state.logs].slice(0, maxLogs),
  };
  saveState();
  return full;
}

function shouldSkipCooldown(eventKey: string): boolean {
  const now = Date.now();
  const prev = recentTriggers.get(eventKey);
  if (prev && now - prev < cooldownMs) return true;
  recentTriggers.set(eventKey, now);
  if (recentTriggers.size > 500) {
    for (const [k, ts] of recentTriggers) {
      if (now - ts >= cooldownMs) recentTriggers.delete(k);
    }
  }
  return false;
}

export function getAutomationSnapshot() {
  return {
    config: { ...state.config },
    logs: state.logs,
    emailProvider: getActiveEmailProvider(),
  };
}

export function updateAutomationConfig(patch: Partial<AutomationConfig>) {
  state = {
    ...state,
    config: {
      welcomeEmail:
        typeof patch.welcomeEmail === 'boolean'
          ? patch.welcomeEmail
          : state.config.welcomeEmail,
      newProductLaunch:
        typeof patch.newProductLaunch === 'boolean'
          ? patch.newProductLaunch
          : state.config.newProductLaunch,
      priceDropOffer:
        typeof patch.priceDropOffer === 'boolean'
          ? patch.priceDropOffer
          : state.config.priceDropOffer,
      backInStock:
        typeof patch.backInStock === 'boolean'
          ? patch.backInStock
          : state.config.backInStock,
    },
  };
  saveState();
  return getAutomationSnapshot();
}

export function logNewsletterWelcome(accepted: boolean, provider: string) {
  recordLog({
    trigger: 'welcomeEmail', subject: 'Welcome to The Bee Basket family!',
    summary: 'Newsletter welcome email', recipientCount: 1,
    sent: accepted ? 1 : 0, failed: accepted ? 0 : 1, provider, preview: false,
  });
}

async function dispatchAutomatedBroadcast(params: {
  trigger: Exclude<AutomationRuleKey, 'welcomeEmail'>;
  summary: string;
  subject: string;
  headline: string;
  body: string;
  highlightTitle?: string;
  highlightBody?: string;
  offerCode?: string;
  ctaLabel: string;
  ctaUrl: string;
}) {
  const activeSubscribers = await getPrismaClient().newsletterSubscriber.findMany({
    where: { status: 'subscribed' },
    orderBy: { createdAt: 'desc' },
  });
  if (activeSubscribers.length === 0) return null;

  let sent = 0;
  let failed = 0;
  const provider = getActiveEmailProvider();
  const batchSize = 5;

  for (let i = 0; i < activeSubscribers.length; i += batchSize) {
    const batch = activeSubscribers.slice(i, i + batchSize);
    const results = await Promise.all(
      batch.map((subscriber) =>
        sendOfferOrUpdateEmail({
          to: subscriber.email,
          subject: params.subject,
          headline: params.headline,
          body: params.body,
          highlightTitle: params.highlightTitle,
          highlightBody: params.highlightBody,
          offerCode: params.offerCode,
          ctaLabel: params.ctaLabel,
          ctaUrl: params.ctaUrl,
          unsubscribeUrl: buildUnsubscribeUrl(subscriber.id, subscriber.email),
        }),
      ),
    );
    for (const res of results) {
      if (res.delivered || res.preview) sent += 1;
      else failed += 1;
    }
  }

  return recordLog({
    trigger: params.trigger,
    subject: params.subject,
    summary: params.summary,
    recipientCount: activeSubscribers.length,
    sent,
    failed,
    provider,
    preview: provider === 'console',
  });
}

function formatInr(amount: number): string {
  return `₹${amount.toLocaleString('en-IN')}`;
}

export async function handleProductUpdatedAutomation(
  previous: CatalogProduct | null,
  updated: CatalogProduct,
) {
  if (updated.visibility !== 'published') return;
  const storefrontUrl = getStorefrontUrl();
  const productUrl = `${storefrontUrl}/#/product/${encodeURIComponent(updated.id)}`;

  // 1. Newly published product launch
  if (
    state.config.newProductLaunch &&
    (!previous || previous.visibility !== 'published') &&
    !shouldSkipCooldown(`launch:${updated.id}`)
  ) {
    const lowestPrice = updated.variants.length
      ? Math.min(...updated.variants.map((v) => v.price))
      : undefined;
    const packList = updated.variants.map((v) => v.packSize).join(' · ');
    await dispatchAutomatedBroadcast({
      trigger: 'newProductLaunch',
      summary: `Auto launch alert for ${updated.name}`,
      subject: `New from the Hive: ${updated.name} is here 🍯`,
      headline: `Meet our newest harvest: ${updated.name}.`,
      body: `${updated.subtitle || 'A fresh natural honey selection gathered around Madurai is now available on TheBeeBasket.'}\n\nAs part of The Bee Basket family, you’re the first to know before our small batch sells out.`,
      highlightTitle: updated.name,
      highlightBody: [
        packList ? `Available packs: ${packList}` : '',
        lowestPrice !== undefined ? `Starting from ${formatInr(lowestPrice)}` : '',
      ]
        .filter(Boolean)
        .join(' · '),
      ctaLabel: `Explore ${updated.name}`,
      ctaUrl: productUrl,
    });
    return;
  }

  if (!previous) return;

  // 2. Price drop / automatic offer detection
  if (state.config.priceDropOffer) {
    const dropped = updated.variants.find((variant) => {
      const oldVariant = previous.variants.find(
        (item) => item.id === variant.id || item.packSize === variant.packSize,
      );
      return oldVariant && variant.price < oldVariant.price;
    });
    if (dropped && !shouldSkipCooldown(`offer:${updated.id}:${dropped.packSize}:${dropped.price}`)) {
      const oldVariant = previous.variants.find(
        (item) => item.id === dropped.id || item.packSize === dropped.packSize,
      )!;
      const savings = oldVariant.price - dropped.price;
      await dispatchAutomatedBroadcast({
        trigger: 'priceDropOffer',
        summary: `Auto price-drop offer for ${updated.name} (${dropped.packSize}: ${formatInr(oldVariant.price)} → ${formatInr(dropped.price)})`,
        subject: `Sweet Offer: ${updated.name} (${dropped.packSize}) now ${formatInr(dropped.price)} 🍯`,
        headline: `A special price on ${updated.name}.`,
        body: `Good news from Madurai — we’ve just updated the price on our ${updated.name} (${dropped.packSize}) pack from ${formatInr(oldVariant.price)} to ${formatInr(dropped.price)}.\n\nSave ${formatInr(savings)} per jar while this batch lasts.`,
        highlightTitle: `${updated.name} · ${dropped.packSize}`,
        highlightBody: `Now ${formatInr(dropped.price)} (was ${formatInr(oldVariant.price)})`,
        ctaLabel: 'Claim this offer',
        ctaUrl: productUrl,
      });
      return;
    }
  }

  // 3. Back-in-stock detection via product update
  if (state.config.backInStock) {
    const restocked = updated.variants.find((variant) => {
      const oldVariant = previous.variants.find(
        (item) => item.id === variant.id || item.packSize === variant.packSize,
      );
      return oldVariant && oldVariant.stock.available === 0 && variant.stock.available > 0;
    });
    if (restocked && !shouldSkipCooldown(`restock:${updated.id}:${restocked.packSize}`)) {
      await handleRestockAutomation(updated, restocked.id);
    }
  }
}

export async function handleRestockAutomation(
  product: CatalogProduct,
  variantId: string,
) {
  if (!state.config.backInStock || product.visibility !== 'published') return;
  const variant = product.variants.find((item) => item.id === variantId);
  if (!variant || variant.stock.available <= 0) return;
  if (shouldSkipCooldown(`restock:${product.id}:${variant.packSize}`)) return;

  const storefrontUrl = getStorefrontUrl();
  const productUrl = `${storefrontUrl}/#/product/${encodeURIComponent(product.id)}`;

  await dispatchAutomatedBroadcast({
    trigger: 'backInStock',
    summary: `Auto restock alert for ${product.name} (${variant.packSize})`,
    subject: `Back in Stock: ${product.name} (${variant.packSize}) is fresh from the hive 🍯`,
    headline: `${product.name} is back in stock.`,
    body: `Our ${product.name} (${variant.packSize}) jars have just been freshly restocked from our Madurai beekeeper partners.\n\nOrder yours now before this small harvest runs out again.`,
    highlightTitle: `${product.name} · ${variant.packSize}`,
    highlightBody: `${formatInr(variant.price)} · ${variant.stock.available} ${variant.stock.available === 1 ? 'jar' : 'jars'} freshly available`,
    ctaLabel: `Shop ${product.name}`,
    ctaUrl: productUrl,
  });
}

export async function sendAutomationRulePreview(
  rule: AutomationRuleKey,
  toEmail: string,
) {
  const cleanEmail = toEmail.trim().toLowerCase();
  const storefrontUrl = getStorefrontUrl();
  const unsubscribeUrl = buildUnsubscribeUrl('preview', cleanEmail);

  let result;
  let subject = '';
  if (rule === 'welcomeEmail') {
    subject = 'Welcome to The Bee Basket Family 🍯';
    result = await sendWelcomeEmail({ to: cleanEmail, unsubscribeUrl });
  } else if (rule === 'newProductLaunch') {
    subject = '[Auto Preview] New from the Hive: Wild Forest Honey is here 🍯';
    result = await sendOfferOrUpdateEmail({
      to: cleanEmail,
      subject,
      headline: 'Meet our newest harvest: Wild Forest Honey.',
      body: 'A fresh natural honey selection gathered around Madurai is now available on TheBeeBasket.\n\nAs part of The Bee Basket family, you’re the first to know before our small batch sells out.',
      highlightTitle: 'Wild Forest Honey',
      highlightBody: 'Available packs: 250g · 500g · 1kg · Starting from ₹299',
      ctaLabel: 'Explore Wild Forest Honey',
      ctaUrl: `${storefrontUrl}/#/shop`,
      unsubscribeUrl,
    });
  } else if (rule === 'priceDropOffer') {
    subject = '[Auto Preview] Sweet Offer: Hill Honey (500g) now ₹499 🍯';
    result = await sendOfferOrUpdateEmail({
      to: cleanEmail,
      subject,
      headline: 'A special price on Hill Honey.',
      body: 'Good news from Madurai — we’ve just updated the price on our Hill Honey (500g) pack from ₹579 to ₹499.\n\nSave ₹80 per jar while this batch lasts.',
      highlightTitle: 'Hill Honey · 500g',
      highlightBody: 'Now ₹499 (was ₹579)',
      ctaLabel: 'Claim this offer',
      ctaUrl: `${storefrontUrl}/#/product/hill-honey`,
      unsubscribeUrl,
    });
  } else {
    subject = '[Auto Preview] Back in Stock: Kombu Honey (250g) is fresh from the hive 🍯';
    result = await sendOfferOrUpdateEmail({
      to: cleanEmail,
      subject,
      headline: 'Kombu Honey is back in stock.',
      body: 'Our Kombu Honey (250g) jars have just been freshly restocked from our Madurai beekeeper partners.\n\nOrder yours now before this small harvest runs out again.',
      highlightTitle: 'Kombu Honey · 250g',
      highlightBody: '₹399 · Freshly restocked batch',
      ctaLabel: 'Shop Kombu Honey',
      ctaUrl: `${storefrontUrl}/#/product/kombu-honey`,
      unsubscribeUrl,
    });
  }

  const ok = result.delivered || result.preview;
  recordLog({
    trigger: 'testPreview',
    subject,
    summary: `Preview (${rule}) → ${cleanEmail}`,
    recipientCount: 1,
    sent: ok ? 1 : 0,
    failed: ok ? 0 : 1,
    provider: result.provider,
    preview: result.preview,
  });

  return result;
}

export function logManualBroadcast(params: {
  subject: string;
  mode: 'test' | 'broadcast';
  recipientCount: number;
  sent: number;
  failed: number;
  provider: string;
  preview: boolean;
}) {
  return recordLog({
    trigger: params.mode === 'test' ? 'testPreview' : 'manualBroadcast',
    subject: params.subject,
    summary:
      params.mode === 'test'
        ? 'Manual test email'
        : `Manual broadcast to ${params.recipientCount} subscribers`,
    recipientCount: params.recipientCount,
    sent: params.sent,
    failed: params.failed,
    provider: params.provider,
    preview: params.preview,
  });
}
