import React, { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  collection,
  doc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { ChevronDown, ChevronUp, Package } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import type { OrderItem, OrderRecord } from '../types/store';
import { formatCurrency, formatTimestamp } from '../types/store';

interface OrderHistoryViewProps {
  user: User | null;
  authReady: boolean;
  onSignIn: () => Promise<void>;
  onReturnToCatalog: () => void;
}

const STATUS_LABEL: Record<OrderRecord['status'], string> = {
  confirmed: 'Confirmed — Preparing Shipment',
  processing: 'Processing in Studio',
  shipped: 'Dispatched with Carrier',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
};

const STATUS_TEXT_CLASS: Record<OrderRecord['status'], string> = {
  confirmed: 'text-teal-700',
  processing: 'text-amber-700',
  shipped: 'text-blue-700',
  delivered: 'text-emerald-700',
  cancelled: 'text-red-700',
};

export const OrderHistoryView: React.FC<OrderHistoryViewProps> = ({
  user,
  authReady,
  onSignIn,
  onReturnToCatalog,
}) => {
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [expandedOrderId, setExpandedOrderId] = useState<string | null>(null);
  const [itemsByOrder, setItemsByOrder] = useState<Record<string, OrderItem[]>>({});
  const [cancellingId, setCancellingId] = useState<string | null>(null);

  useEffect(() => {
    if (!authReady) return;
    if (!user) {
      setOrders([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    const q = query(
      collection(db, 'orders'),
      where('userId', '==', user.uid),
      orderBy('createdAt', 'desc'),
      limit(30)
    );

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const list: OrderRecord[] = snapshot.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<OrderRecord, 'id'>),
        }));
        setOrders(list);
        setLoading(false);
      },
      (err) => {
        setLoading(false);
        handleFirestoreError(err, OperationType.LIST, 'orders');
      }
    );

    return unsubscribe;
  }, [authReady, user]);

  const toggleExpand = async (orderId: string) => {
    if (expandedOrderId === orderId) {
      setExpandedOrderId(null);
      return;
    }
    setExpandedOrderId(orderId);
    if (!itemsByOrder[orderId]) {
      const path = `orders/${orderId}/items`;
      try {
        const snap = await getDocs(collection(db, 'orders', orderId, 'items'));
        const loaded = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<OrderItem, 'id'>),
        }));
        setItemsByOrder((prev) => ({ ...prev, [orderId]: loaded }));
      } catch (err) {
        handleFirestoreError(err, OperationType.LIST, path);
      }
    }
  };

  const handleCancelOrder = async (orderId: string) => {
    setCancellingId(orderId);
    try {
      await updateDoc(doc(db, 'orders', orderId), {
        status: 'cancelled',
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `orders/${orderId}`);
    } finally {
      setCancellingId(null);
    }
  };

  if (!user) {
    return (
      <section className="max-w-3xl mx-auto px-6 py-20 text-center">
        <Package className="w-10 h-10 text-zinc-400 mx-auto mb-4" />
        <h1 className="font-display text-4xl font-semibold text-zinc-900 mb-3">
          Order History &amp; Receipts
        </h1>
        <p className="text-sm text-zinc-600 mb-6">
          Sign in with your Google account to view past purchases, fulfillment tracking, and verified payment receipts.
        </p>
        <button
          type="button"
          onClick={() => onSignIn()}
          className="px-6 py-3 bg-zinc-900 text-white text-sm font-medium rounded-lg hover:bg-zinc-800 cursor-pointer"
        >
          Sign In with Google
        </button>
      </section>
    );
  }

  return (
    <section className="max-w-5xl mx-auto px-6 py-12">
      <div className="flex flex-wrap items-end justify-between gap-4 pb-6 border-b border-zinc-200 mb-8">
        <div>
          <p className="text-xs text-zinc-500 mb-1">Account Ledger</p>
          <h1 className="font-display text-4xl font-semibold text-zinc-900">Order History</h1>
        </div>
        <button
          type="button"
          onClick={onReturnToCatalog}
          className="px-4 py-2 text-xs font-medium border border-zinc-300 rounded-lg text-zinc-800 hover:bg-zinc-100 whitespace-nowrap shrink-0 cursor-pointer"
        >
          Continue Shopping
        </button>
      </div>

      {loading ? (
        <div className="space-y-4">
          {[1, 2, 3].map((row) => (
            <div key={row} className="h-24 bg-zinc-100 rounded-xl animate-pulse" />
          ))}
        </div>
      ) : orders.length === 0 ? (
        <div className="border border-zinc-200 bg-white rounded-xl p-12 text-center">
          <p className="text-base font-medium text-zinc-900 mb-2">No orders placed yet</p>
          <p className="text-sm text-zinc-500 mb-6">
            Completed checkouts appear here immediately with line items and signed payment receipts.
          </p>
          <button
            type="button"
            onClick={onReturnToCatalog}
            className="px-5 py-2.5 bg-zinc-900 text-white text-sm font-medium rounded-lg hover:bg-zinc-800 cursor-pointer"
          >
            Explore Catalog
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {orders.map((order) => {
            const isExpanded = expandedOrderId === order.id;
            const items = itemsByOrder[order.id] || [];
            return (
              <div
                key={order.id}
                className="bg-white border border-zinc-200 rounded-xl overflow-hidden"
              >
                <div className="p-6 flex flex-wrap items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 text-xs text-zinc-500">
                      <span className="font-mono-tabular font-semibold text-zinc-900">
                        {order.orderNumber}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{formatTimestamp(order.createdAt)}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-tabular">{order.itemCount} items</span>
                    </div>
                    <p className={`text-sm font-medium ${STATUS_TEXT_CLASS[order.status]}`}>
                      {STATUS_LABEL[order.status]}
                    </p>
                  </div>

                  <div className="flex items-center gap-4">
                    <div className="text-right">
                      <p className="font-mono-tabular text-base font-semibold text-zinc-900">
                        {formatCurrency(order.totalCents)}
                      </p>
                      <p className="text-xs text-zinc-500 font-mono-tabular">
                        {order.paymentBrand} ···· {order.paymentLast4}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => toggleExpand(order.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-zinc-200 rounded-lg hover:bg-zinc-50 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {isExpanded ? 'Hide Details' : 'View Receipt'}
                      {isExpanded ? (
                        <ChevronUp className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                </div>

                {isExpanded && (
                  <div className="border-t border-zinc-200 bg-zinc-50 p-6 space-y-5">
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                      <div>
                        <p className="text-zinc-500 mb-1">Shipping Address</p>
                        <p className="font-medium text-zinc-900">{order.customerName}</p>
                        <p className="text-zinc-700">{order.shippingAddress}</p>
                        <p className="text-zinc-700">
                          {order.shippingCity}, {order.shippingPostal}
                        </p>
                      </div>
                      <div>
                        <p className="text-zinc-500 mb-1">Payment Verification</p>
                        <p className="font-mono-tabular text-zinc-900">{order.paymentIntentId}</p>
                        <p className="font-mono-tabular text-zinc-500 truncate mt-0.5">
                          Sig: {order.paymentSignature.slice(0, 20)}...
                        </p>
                      </div>
                      <div className="md:text-right">
                        <p className="text-zinc-500 mb-1">Breakdown</p>
                        <p className="font-mono-tabular text-zinc-700">
                          Subtotal {formatCurrency(order.subtotalCents)} · Shipping{' '}
                          {order.shippingCents === 0 ? 'Free' : formatCurrency(order.shippingCents)}
                        </p>
                        <p className="font-mono-tabular text-zinc-700">
                          Tax {formatCurrency(order.taxCents)}
                        </p>
                      </div>
                    </div>

                    <div className="border-t border-zinc-200 pt-4">
                      <p className="text-xs font-medium text-zinc-700 mb-3">Line Items</p>
                      <div className="divide-y divide-zinc-200 bg-white border border-zinc-200 rounded-lg">
                        {items.map((item, idx) => (
                          <div
                            key={item.id || `${item.productId}_${idx}`}
                            className="px-4 py-3 flex items-center justify-between text-xs"
                          >
                            <div>
                              <p className="font-medium text-zinc-900">{item.name}</p>
                              <p className="font-mono-tabular text-zinc-500">
                                {item.sku} · Qty {item.quantity} ×{' '}
                                {formatCurrency(item.unitPriceCents)}
                              </p>
                            </div>
                            <span className="font-mono-tabular font-medium text-zinc-900">
                              {formatCurrency(item.unitPriceCents * item.quantity)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>

                    {order.status === 'confirmed' && (
                      <div className="flex justify-end">
                        <button
                          type="button"
                          disabled={cancellingId === order.id}
                          onClick={() => handleCancelOrder(order.id)}
                          className="px-4 py-2 text-xs font-medium text-red-700 border border-red-200 rounded-lg hover:bg-red-50 cursor-pointer"
                        >
                          {cancellingId === order.id ? 'Cancelling...' : 'Cancel Order'}
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
