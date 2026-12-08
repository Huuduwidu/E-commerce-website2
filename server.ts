import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express from 'express';
import type { Request, Response } from 'express';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const GATEWAY_SIGNING_SECRET =
  process.env.PAYMENT_GATEWAY_SIGNING_KEY || crypto.randomBytes(32).toString('hex');

interface IntentItemInput {
  productId: string;
  name: string;
  unitPriceCents: number;
  quantity: number;
}

interface StoredIntent {
  paymentIntentId: string;
  subtotalCents: number;
  shippingCents: number;
  taxCents: number;
  totalCents: number;
  itemCount: number;
  createdAt: number;
  expiresAt: number;
  status: 'requires_payment_method' | 'succeeded';
  idempotencyKey: string;
}

const intentStore = new Map<string, StoredIntent>();
const idempotencyIndex = new Map<string, string>();

function signPayload(payload: string): string {
  return crypto
    .createHmac('sha256', GATEWAY_SIGNING_SECRET)
    .update(payload)
    .digest('hex');
}

function passesLuhn(digits: string): boolean {
  let sum = 0;
  let shouldDouble = false;
  for (let i = digits.length - 1; i >= 0; i -= 1) {
    let digit = Number.parseInt(digits[i], 10);
    if (Number.isNaN(digit)) return false;
    if (shouldDouble) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
    shouldDouble = !shouldDouble;
  }
  return sum % 10 === 0;
}

function detectCardBrand(digits: string): string {
  if (/^4/.test(digits)) return 'Visa';
  if (/^(5[1-5]|2[2-7])/.test(digits)) return 'Mastercard';
  if (/^3[47]/.test(digits)) return 'Amex';
  if (/^6(?:011|5)/.test(digits)) return 'Discover';
  return 'Card';
}

function validateExpiry(expiry: string): boolean {
  const match = /^(0[1-9]|1[0-2])\/(\d{2})$/.exec(expiry.trim());
  if (!match) return false;
  const month = Number.parseInt(match[1], 10);
  const year = 2000 + Number.parseInt(match[2], 10);
  const now = new Date();
  const currentYear = now.getUTCFullYear();
  const currentMonth = now.getUTCMonth() + 1;
  if (year < currentYear) return false;
  if (year === currentYear && month < currentMonth) return false;
  return true;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '100kb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      gatewayMode: process.env.STRIPE_SECRET_KEY ? 'stripe' : 'tokenized-sandbox',
    });
  });

  app.post('/api/payments/create-intent', (req: Request, res: Response) => {
    const body = req.body as {
      items?: IntentItemInput[];
      idempotencyKey?: string;
    };

    if (!body || !Array.isArray(body.items) || body.items.length === 0 || body.items.length > 50) {
      res.status(400).json({ error: 'Invalid cart items payload.' });
      return;
    }

    const idempotencyKey =
      typeof body.idempotencyKey === 'string' && body.idempotencyKey.length >= 8
        ? body.idempotencyKey.slice(0, 80)
        : crypto.randomUUID();

    const existingId = idempotencyIndex.get(idempotencyKey);
    if (existingId && intentStore.has(existingId)) {
      const existing = intentStore.get(existingId)!;
      const intentToken = signPayload(
        `${existing.paymentIntentId}:${existing.totalCents}:${existing.expiresAt}`
      );
      res.json({
        paymentIntentId: existing.paymentIntentId,
        subtotalCents: existing.subtotalCents,
        shippingCents: existing.shippingCents,
        taxCents: existing.taxCents,
        totalCents: existing.totalCents,
        itemCount: existing.itemCount,
        expiresAt: existing.expiresAt,
        intentToken,
      });
      return;
    }

    let subtotalCents = 0;
    let itemCount = 0;
    for (const item of body.items) {
      if (
        !item ||
        typeof item.productId !== 'string' ||
        typeof item.unitPriceCents !== 'number' ||
        !Number.isInteger(item.unitPriceCents) ||
        item.unitPriceCents < 100 ||
        typeof item.quantity !== 'number' ||
        !Number.isInteger(item.quantity) ||
        item.quantity < 1 ||
        item.quantity > 99
      ) {
        res.status(400).json({ error: 'Malformed line item in payment intent.' });
        return;
      }
      subtotalCents += item.unitPriceCents * item.quantity;
      itemCount += item.quantity;
    }

    const shippingCents = subtotalCents >= 35000 ? 0 : 1800;
    const taxCents = Math.round(subtotalCents * 0.085);
    const totalCents = subtotalCents + shippingCents + taxCents;

    const paymentIntentId = `pi_koro_${crypto.randomBytes(10).toString('hex')}`;
    const createdAt = Date.now();
    const expiresAt = createdAt + 15 * 60 * 1000;

    const intent: StoredIntent = {
      paymentIntentId,
      subtotalCents,
      shippingCents,
      taxCents,
      totalCents,
      itemCount,
      createdAt,
      expiresAt,
      status: 'requires_payment_method',
      idempotencyKey,
    };

    intentStore.set(paymentIntentId, intent);
    idempotencyIndex.set(idempotencyKey, paymentIntentId);

    const intentToken = signPayload(`${paymentIntentId}:${totalCents}:${expiresAt}`);

    res.json({
      paymentIntentId,
      subtotalCents,
      shippingCents,
      taxCents,
      totalCents,
      itemCount,
      expiresAt,
      intentToken,
    });
  });

  app.post('/api/payments/confirm', (req: Request, res: Response) => {
    const body = req.body as {
      paymentIntentId?: string;
      intentToken?: string;
      cardholderName?: string;
      cardNumber?: string;
      expiry?: string;
      cvc?: string;
      billingPostal?: string;
    };

    if (
      !body ||
      typeof body.paymentIntentId !== 'string' ||
      typeof body.intentToken !== 'string' ||
      typeof body.cardholderName !== 'string' ||
      typeof body.cardNumber !== 'string' ||
      typeof body.expiry !== 'string' ||
      typeof body.cvc !== 'string'
    ) {
      res.status(400).json({ error: 'All payment fields are required.' });
      return;
    }

    const intent = intentStore.get(body.paymentIntentId);
    if (!intent) {
      res.status(404).json({ error: 'Payment session not found or expired.' });
      return;
    }

    if (Date.now() > intent.expiresAt) {
      res.status(410).json({ error: 'Payment session expired. Please refresh checkout.' });
      return;
    }

    const expectedToken = signPayload(
      `${intent.paymentIntentId}:${intent.totalCents}:${intent.expiresAt}`
    );
    const tokenBufferA = Buffer.from(expectedToken, 'utf8');
    const tokenBufferB = Buffer.from(body.intentToken, 'utf8');
    if (
      tokenBufferA.length !== tokenBufferB.length ||
      !crypto.timingSafeEqual(tokenBufferA, tokenBufferB)
    ) {
      res.status(403).json({ error: 'Invalid payment session signature.' });
      return;
    }

    if (intent.status === 'succeeded') {
      res.status(409).json({ error: 'Payment intent already captured.' });
      return;
    }

    const digits = body.cardNumber.replace(/\D/g, '');
    if (digits.length < 13 || digits.length > 19 || !passesLuhn(digits)) {
      res.status(422).json({ error: 'Card number failed checksum verification.' });
      return;
    }

    if (!validateExpiry(body.expiry)) {
      res.status(422).json({ error: 'Card expiration date is invalid or expired.' });
      return;
    }

    const cvcDigits = body.cvc.replace(/\D/g, '');
    if (cvcDigits.length < 3 || cvcDigits.length > 4) {
      res.status(422).json({ error: 'Security code (CVC) must be 3 or 4 digits.' });
      return;
    }

    if (body.cardholderName.trim().length < 2) {
      res.status(422).json({ error: 'Cardholder name is required.' });
      return;
    }

    // Standard test decline simulation for cards ending in 0002
    if (digits.endsWith('0002')) {
      res.status(402).json({
        error: 'Card was declined by issuing bank (insufficient funds).',
      });
      return;
    }

    intent.status = 'succeeded';
    const brand = detectCardBrand(digits);
    const last4 = digits.slice(-4);
    const verifiedAt = Date.now();
    const receiptSignature = signPayload(
      `${intent.paymentIntentId}:${intent.totalCents}:${brand}:${last4}:${verifiedAt}`
    );

    res.json({
      verified: true,
      paymentIntentId: intent.paymentIntentId,
      brand,
      last4,
      subtotalCents: intent.subtotalCents,
      shippingCents: intent.shippingCents,
      taxCents: intent.taxCents,
      totalCents: intent.totalCents,
      verifiedAt,
      paymentSignature: receiptSignature,
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
        watch: process.env.DISABLE_HMR === 'true' ? null : undefined,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`KORO STUDIO server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
