import React, { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  collection,
  doc,
  runTransaction,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import { CheckCircle2, CreditCard, Lock, ShieldCheck, X } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import type {
  CartEntry,
  PaymentIntentResponse,
  PaymentReceipt,
  Product,
  UserPrivateProfile,
} from '../types/store';
import { BLUEPRINT_LIMITS, formatCurrency } from '../types/store';

interface CheckoutModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: User | null;
  onSignIn: () => Promise<void>;
  cartItems: CartEntry[];
  productsById: Map<string, Product>;
  savedProfile: UserPrivateProfile | null;
  onOrderCompleted: (orderId: string, orderNumber: string) => void;
  onClearCartAfterOrder: () => Promise<void>;
}

function formatCardDigits(value: string): string {
  const digits = value.replace(/\D/g, '').slice(0, 16);
  return digits.replace(/(\d{4})(?=\d)/g, '$1 ');
}

function formatExpiryInput(value: string): string {
  const digits = value.replace(/\D/g, '').slice(0, 4);
  if (digits.length >= 3) {
    return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  }
  return digits;
}

export const CheckoutModal: React.FC<CheckoutModalProps> = ({
  isOpen,
  onClose,
  user,
  onSignIn,
  cartItems,
  productsById,
  savedProfile,
  onOrderCompleted,
  onClearCartAfterOrder,
}) => {
  const [customerName, setCustomerName] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [shippingAddress, setShippingAddress] = useState('');
  const [shippingCity, setShippingCity] = useState('');
  const [shippingPostal, setShippingPostal] = useState('');
  const [saveShippingProfile, setSaveShippingProfile] = useState(true);

  const [cardholderName, setCardholderName] = useState('');
  const [cardNumber, setCardNumber] = useState('');
  const [expiry, setExpiry] = useState('');
  const [cvc, setCvc] = useState('');

  const [paymentIntent, setPaymentIntent] = useState<PaymentIntentResponse | null>(null);
  const [receipt, setReceipt] = useState<{
    orderNumber: string;
    orderId: string;
    payment: PaymentReceipt;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      setReceipt(null);
      setPaymentIntent(null);
      setError(null);
      setCvc('');
    }
  }, [isOpen]);

  useEffect(() => {
    if (user) {
      setCustomerName((prev) => prev || user.displayName || '');
      setCustomerEmail((prev) => prev || user.email || '');
      setCardholderName((prev) => prev || user.displayName || '');
    }
    if (savedProfile) {
      if (savedProfile.shippingAddress) setShippingAddress((p) => p || savedProfile.shippingAddress || '');
      if (savedProfile.city) setShippingCity((p) => p || savedProfile.city || '');
      if (savedProfile.postalCode) setShippingPostal((p) => p || savedProfile.postalCode || '');
    }
  }, [user, savedProfile]);

  const resolvedItems = cartItems
    .map((entry) => {
      const product = productsById.get(entry.productId);
      return product ? { entry, product } : null;
    })
    .filter((x): x is { entry: CartEntry; product: Product } => x !== null);

  useEffect(() => {
    if (!isOpen || resolvedItems.length === 0 || receipt) return;

    const controller = new AbortController();
    const idempotencyKey = `koro_${user?.uid || 'guest'}_${resolvedItems
      .map((i) => `${i.product.id}:${i.entry.quantity}`)
      .join('_')}`;

    fetch('/api/payments/create-intent', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        idempotencyKey,
        items: resolvedItems.map((i) => ({
          productId: i.product.id,
          name: i.product.name,
          unitPriceCents: i.product.priceCents,
          quantity: i.entry.quantity,
        })),
      }),
    })
      .then(async (res) => {
        if (!res.ok) {
          const data = (await res.json()) as { error?: string };
          throw new Error(data.error || 'Unable to initialize payment gateway.');
        }
        return res.json() as Promise<PaymentIntentResponse>;
      })
      .then((intent) => {
        setPaymentIntent(intent);
        setError(null);
      })
      .catch((err) => {
        if (err instanceof Error && err.name !== 'AbortError') {
          setError(err.message);
        }
      });

    return () => controller.abort();
  }, [isOpen, resolvedItems.length, user?.uid, receipt]);

  if (!isOpen) return null;

  const fillTestCard = (type: 'visa' | 'decline') => {
    setCardholderName(customerName || user?.displayName || 'Angelo Vongavasan');
    setCardNumber(type === 'visa' ? '4242 4242 4242 4242' : '4000 0000 0000 0002');
    setExpiry('12/29');
    setCvc('424');
    setError(null);
  };

  const handleCheckoutSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    if (!paymentIntent) {
      setError('Payment session is still initializing.');
      return;
    }

    const trimmedName = customerName.trim().slice(0, BLUEPRINT_LIMITS.customerNameMax);
    const trimmedAddr = shippingAddress.trim().slice(0, BLUEPRINT_LIMITS.addressMax);
    const trimmedCity = shippingCity.trim().slice(0, BLUEPRINT_LIMITS.cityMax);
    const trimmedPostal = shippingPostal.trim().slice(0, BLUEPRINT_LIMITS.postalMax);

    if (
      trimmedName.length < 1 ||
      trimmedAddr.length < BLUEPRINT_LIMITS.addressMin ||
      trimmedCity.length < BLUEPRINT_LIMITS.cityMin ||
      trimmedPostal.length < BLUEPRINT_LIMITS.postalMin
    ) {
      setError('Please complete all shipping address fields.');
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      // 1. Verify payment through tokenized backend gateway
      const payRes = await fetch('/api/payments/confirm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          paymentIntentId: paymentIntent.paymentIntentId,
          intentToken: paymentIntent.intentToken,
          cardholderName: cardholderName.trim(),
          cardNumber,
          expiry,
          cvc,
          billingPostal: trimmedPostal,
        }),
      });

      const payData = (await payRes.json()) as PaymentReceipt & { error?: string };
      if (!payRes.ok || !payData.verified) {
        throw new Error(payData.error || 'Payment authorization declined.');
      }

      // 2. Atomically verify live inventory, decrement stock, record order + items + audit logs
      const orderRef = doc(collection(db, 'orders'));
      const orderNumber = `KORO-${orderRef.id.slice(0, 6).toUpperCase()}`;

      try {
        await runTransaction(db, async (tx) => {
          const snapshots = await Promise.all(
            resolvedItems.map(async ({ product, entry }) => {
              const pRef = doc(db, 'products', product.id);
              const snap = await tx.get(pRef);
              if (!snap.exists()) {
                throw new Error(`${product.name} is no longer available.`);
              }
              const data = snap.data() as Product;
              if (data.status !== 'active') {
                throw new Error(`${product.name} has been archived.`);
              }
              if (data.stock < entry.quantity) {
                throw new Error(
                  `Insufficient stock for ${product.name}: ${data.stock} remaining.`
                );
              }
              return { pRef, currentData: data, requestedQty: entry.quantity, product };
            })
          );

          tx.set(orderRef, {
            orderNumber,
            userId: user.uid,
            customerName: trimmedName,
            customerEmail: (customerEmail || user.email || '').slice(0, 160),
            shippingAddress: trimmedAddr,
            shippingCity: trimmedCity,
            shippingPostal: trimmedPostal,
            subtotalCents: payData.subtotalCents,
            shippingCents: payData.shippingCents,
            taxCents: payData.taxCents,
            totalCents: payData.totalCents,
            itemCount: resolvedItems.reduce((sum, i) => sum + i.entry.quantity, 0),
            status: 'confirmed',
            paymentIntentId: payData.paymentIntentId,
            paymentBrand: payData.brand,
            paymentLast4: payData.last4,
            paymentSignature: payData.paymentSignature,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });

          for (const { pRef, currentData, requestedQty, product } of snapshots) {
            const newStock = currentData.stock - requestedQty;
            tx.update(pRef, {
              stock: newStock,
              updatedAt: serverTimestamp(),
            });

            const itemRef = doc(collection(db, 'orders', orderRef.id, 'items'));
            tx.set(itemRef, {
              productId: product.id,
              sku: currentData.sku,
              name: currentData.name,
              unitPriceCents: currentData.priceCents,
              quantity: requestedQty,
              imageUrl: currentData.imageUrl,
            });

            const logRef = doc(collection(db, 'inventory_logs'));
            tx.set(logRef, {
              productId: product.id,
              productName: currentData.name,
              sku: currentData.sku,
              delta: -requestedQty,
              previousStock: currentData.stock,
              newStock,
              reason: 'order_fulfilled',
              actorId: user.uid,
              referenceId: orderNumber,
              createdAt: serverTimestamp(),
            });
          }
        });
      } catch (txErr) {
        if (
          txErr instanceof Error &&
          (txErr.message.includes('Missing or insufficient permissions') ||
            txErr.message.includes('PERMISSION_DENIED'))
        ) {
          handleFirestoreError(txErr, OperationType.WRITE, 'orders');
        }
        throw txErr;
      }

      if (saveShippingProfile) {
        try {
          await setDoc(
            doc(db, 'users', user.uid, 'private', 'profile'),
            {
              uid: user.uid,
              email: user.email || customerEmail,
              shippingAddress: trimmedAddr,
              city: trimmedCity,
              postalCode: trimmedPostal,
              country: 'United States',
              updatedAt: serverTimestamp(),
            },
            { merge: true }
          );
        } catch {
          // Non-blocking profile save
        }
      }

      await onClearCartAfterOrder();
      setReceipt({ orderNumber, orderId: orderRef.id, payment: payData });
      onOrderCompleted(orderRef.id, orderNumber);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Checkout failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="checkout-title"
    >
      <div className="bg-white border border-zinc-200 rounded-xl max-w-4xl w-full max-h-[92vh] overflow-y-auto">
        <div className="px-6 py-5 border-b border-zinc-200 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Lock className="w-4 h-4 text-teal-700" />
            <h2 id="checkout-title" className="font-display text-2xl font-semibold text-zinc-900">
              {receipt ? `Order ${receipt.orderNumber} Confirmed` : 'Secure Checkout'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close checkout"
            className="p-2 text-zinc-500 hover:text-zinc-900 rounded-lg cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {receipt ? (
          <div className="p-8 space-y-6">
            <div className="flex items-start gap-4 p-5 bg-emerald-50 border border-emerald-200 rounded-xl">
              <CheckCircle2 className="w-6 h-6 text-emerald-700 shrink-0 mt-0.5" />
              <div>
                <h3 className="text-base font-semibold text-zinc-900">
                  Order #{receipt.orderNumber} Confirmed — Preparing Shipment
                </h3>
                <p className="text-sm text-zinc-600 mt-1">
                  Inventory has been reserved in real time and your payment receipt has been signed.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 border border-zinc-200 rounded-xl p-6 text-sm">
              <div>
                <p className="text-xs text-zinc-500 mb-1">Payment Verification</p>
                <p className="font-medium text-zinc-900">
                  {receipt.payment.brand} ending in {receipt.payment.last4}
                </p>
                <p className="font-mono-tabular text-xs text-zinc-500 mt-1">
                  Intent: {receipt.payment.paymentIntentId}
                </p>
              </div>
              <div>
                <p className="text-xs text-zinc-500 mb-1">Amount Charged</p>
                <p className="font-mono-tabular text-lg font-semibold text-zinc-900">
                  {formatCurrency(receipt.payment.totalCents)}
                </p>
                <p className="font-mono-tabular text-xs text-zinc-500 mt-1 truncate">
                  Sig: {receipt.payment.paymentSignature.slice(0, 24)}...
                </p>
              </div>
            </div>

            <div className="flex justify-end gap-3">
              <button
                type="button"
                onClick={onClose}
                className="px-5 py-2.5 bg-zinc-900 text-white text-sm font-medium rounded-lg hover:bg-zinc-800 cursor-pointer"
              >
                Return to Storefront
              </button>
            </div>
          </div>
        ) : !user ? (
          <div className="p-10 text-center max-w-md mx-auto">
            <ShieldCheck className="w-10 h-10 text-zinc-900 mx-auto mb-3" />
            <h3 className="font-display text-2xl font-semibold text-zinc-900 mb-2">
              Sign in to complete purchase
            </h3>
            <p className="text-sm text-zinc-600 mb-6">
              Authentication protects your order history, saved shipping details, and real-time stock reservation.
            </p>
            <button
              type="button"
              onClick={() => onSignIn()}
              className="px-6 py-3 bg-zinc-900 text-white text-sm font-medium rounded-lg hover:bg-zinc-800 cursor-pointer"
            >
              Continue with Google
            </button>
          </div>
        ) : (
          <form onSubmit={handleCheckoutSubmit} className="grid grid-cols-1 lg:grid-cols-12">
            <div className="lg:col-span-7 p-6 sm:p-8 space-y-6">
              {error && (
                <div className="p-3.5 bg-red-50 border border-red-200 rounded-lg text-sm text-red-800">
                  {error}
                </div>
              )}

              <div>
                <h3 className="text-sm font-semibold text-zinc-900 mb-3">1. Shipping Destination</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-zinc-600 mb-1">Full Name</label>
                    <input
                      type="text"
                      required
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-lg focus:outline-none focus:border-zinc-900"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-zinc-600 mb-1">Receipt Email</label>
                    <input
                      type="email"
                      required
                      value={customerEmail}
                      onChange={(e) => setCustomerEmail(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-lg focus:outline-none focus:border-zinc-900"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs text-zinc-600 mb-1">Street Address</label>
                    <input
                      type="text"
                      required
                      placeholder="420 Mercer Street, Apt 4B"
                      value={shippingAddress}
                      onChange={(e) => setShippingAddress(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-lg focus:outline-none focus:border-zinc-900"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-zinc-600 mb-1">City</label>
                    <input
                      type="text"
                      required
                      placeholder="Portland"
                      value={shippingCity}
                      onChange={(e) => setShippingCity(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-lg focus:outline-none focus:border-zinc-900"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-zinc-600 mb-1">Postal Code</label>
                    <input
                      type="text"
                      required
                      placeholder="97209"
                      value={shippingPostal}
                      onChange={(e) => setShippingPostal(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-lg focus:outline-none focus:border-zinc-900"
                    />
                  </div>
                </div>
                <label className="mt-3 inline-flex items-center gap-2 text-xs text-zinc-600 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={saveShippingProfile}
                    onChange={(e) => setSaveShippingProfile(e.target.checked)}
                    className="rounded border-zinc-300"
                  />
                  Save shipping address to encrypted profile
                </label>
              </div>

              <div className="pt-5 border-t border-zinc-200">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-sm font-semibold text-zinc-900 flex items-center gap-2">
                    <CreditCard className="w-4 h-4 text-zinc-600" />
                    2. Tokenized Payment Gateway
                  </h3>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => fillTestCard('visa')}
                      className="text-xs text-teal-700 hover:underline font-medium cursor-pointer"
                    >
                      Use Test Visa
                    </button>
                    <span className="text-zinc-300" aria-hidden="true">|</span>
                    <button
                      type="button"
                      onClick={() => fillTestCard('decline')}
                      className="text-xs text-zinc-500 hover:underline cursor-pointer"
                    >
                      Test Decline
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-xs text-zinc-600 mb-1">Cardholder Name</label>
                    <input
                      type="text"
                      required
                      value={cardholderName}
                      onChange={(e) => setCardholderName(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-lg focus:outline-none focus:border-zinc-900"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs text-zinc-600 mb-1">Card Number</label>
                    <input
                      type="text"
                      inputMode="numeric"
                      required
                      placeholder="4242 4242 4242 4242"
                      value={cardNumber}
                      onChange={(e) => setCardNumber(formatCardDigits(e.target.value))}
                      className="w-full px-3 py-2 text-sm font-mono-tabular border border-zinc-300 rounded-lg focus:outline-none focus:border-zinc-900"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-zinc-600 mb-1">Expiration (MM/YY)</label>
                    <input
                      type="text"
                      inputMode="numeric"
                      required
                      placeholder="12/29"
                      value={expiry}
                      onChange={(e) => setExpiry(formatExpiryInput(e.target.value))}
                      className="w-full px-3 py-2 text-sm font-mono-tabular border border-zinc-300 rounded-lg focus:outline-none focus:border-zinc-900"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-zinc-600 mb-1">Security Code (CVC)</label>
                    <input
                      type="password"
                      inputMode="numeric"
                      maxLength={4}
                      required
                      placeholder="424"
                      value={cvc}
                      onChange={(e) => setCvc(e.target.value.replace(/\D/g, '').slice(0, 4))}
                      className="w-full px-3 py-2 text-sm font-mono-tabular border border-zinc-300 rounded-lg focus:outline-none focus:border-zinc-900"
                    />
                  </div>
                </div>
                <p className="text-[11px] text-zinc-500 mt-3">
                  Card numbers are validated with Luhn checksums and tokenized on the server. Raw card digits are never persisted.
                </p>
              </div>
            </div>

            <div className="lg:col-span-5 bg-zinc-50 border-t lg:border-t-0 lg:border-l border-zinc-200 p-6 sm:p-8 flex flex-col justify-between">
              <div>
                <h3 className="text-sm font-semibold text-zinc-900 mb-4">Order Summary</h3>
                <div className="space-y-3 mb-6">
                  {resolvedItems.map(({ product, entry }) => (
                    <div key={product.id} className="flex justify-between text-xs gap-3">
                      <div className="min-w-0">
                        <p className="font-medium text-zinc-900 truncate">{product.name}</p>
                        <p className="text-zinc-500 font-mono-tabular">Qty {entry.quantity}</p>
                      </div>
                      <span className="font-mono-tabular text-zinc-900 shrink-0">
                        {formatCurrency(product.priceCents * entry.quantity)}
                      </span>
                    </div>
                  ))}
                </div>

                {paymentIntent && (
                  <div className="border-t border-zinc-200 pt-4 space-y-2 text-xs">
                    <div className="flex justify-between text-zinc-600">
                      <span>Subtotal</span>
                      <span className="font-mono-tabular">
                        {formatCurrency(paymentIntent.subtotalCents)}
                      </span>
                    </div>
                    <div className="flex justify-between text-zinc-600">
                      <span>Insured Dispatch</span>
                      <span className="font-mono-tabular">
                        {paymentIntent.shippingCents === 0
                          ? 'Free'
                          : formatCurrency(paymentIntent.shippingCents)}
                      </span>
                    </div>
                    <div className="flex justify-between text-zinc-600">
                      <span>Tax (8.5%)</span>
                      <span className="font-mono-tabular">
                        {formatCurrency(paymentIntent.taxCents)}
                      </span>
                    </div>
                    <div className="flex justify-between text-sm font-semibold text-zinc-900 pt-2 border-t border-zinc-200">
                      <span>Total Due</span>
                      <span className="font-mono-tabular">
                        {formatCurrency(paymentIntent.totalCents)}
                      </span>
                    </div>
                  </div>
                )}
              </div>

              <button
                type="submit"
                disabled={submitting || !paymentIntent}
                className="mt-6 w-full py-3 px-5 bg-zinc-900 text-white text-sm font-medium rounded-lg hover:bg-zinc-800 disabled:bg-zinc-400 transition-colors cursor-pointer"
              >
                {submitting
                  ? 'Authorizing & Reserving Stock...'
                  : paymentIntent
                  ? `Authorize ${formatCurrency(paymentIntent.totalCents)}`
                  : 'Preparing Payment Session...'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
