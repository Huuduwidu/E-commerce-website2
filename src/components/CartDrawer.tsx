import React from 'react';
import { Minus, Plus, Trash2, X } from 'lucide-react';
import type { CartEntry, Product } from '../types/store';
import { formatCurrency } from '../types/store';
import { ProductVisual } from './ProductVisual';

interface CartDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  cartItems: CartEntry[];
  productsById: Map<string, Product>;
  onUpdateQty: (productId: string, quantity: number) => void;
  onRemoveItem: (productId: string) => void;
  onProceedToCheckout: () => void;
}

export const CartDrawer: React.FC<CartDrawerProps> = ({
  isOpen,
  onClose,
  cartItems,
  productsById,
  onUpdateQty,
  onRemoveItem,
  onProceedToCheckout,
}) => {
  if (!isOpen) return null;

  const resolvedItems = cartItems
    .map((entry) => {
      const product = productsById.get(entry.productId);
      return product ? { entry, product } : null;
    })
    .filter((item): item is { entry: CartEntry; product: Product } => item !== null);

  const subtotalCents = resolvedItems.reduce(
    (sum, item) => sum + item.product.priceCents * item.entry.quantity,
    0
  );
  const shippingCents = subtotalCents === 0 ? 0 : subtotalCents >= 35000 ? 0 : 1800;
  const taxCents = Math.round(subtotalCents * 0.085);
  const totalCents = subtotalCents + shippingCents + taxCents;

  const hasStockConflict = resolvedItems.some(
    (item) => item.product.stock < item.entry.quantity || item.product.stock === 0
  );

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/45" role="dialog" aria-modal="true" aria-label="Shopping Bag">
      <div className="bg-white w-full max-w-md h-full flex flex-col border-l border-zinc-200">
        <div className="px-6 py-5 border-b border-zinc-200 flex items-center justify-between">
          <div>
            <h2 className="font-display text-2xl font-semibold text-zinc-900">Shopping Bag</h2>
            <p className="text-xs text-zinc-500 font-mono-tabular">
              {resolvedItems.reduce((sum, i) => sum + i.entry.quantity, 0)} items
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close bag"
            className="p-2 text-zinc-500 hover:text-zinc-900 rounded-lg cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5 divide-y divide-zinc-200">
          {resolvedItems.length === 0 ? (
            <div className="py-16 text-center">
              <p className="text-sm font-medium text-zinc-900 mb-1">Your bag is empty</p>
              <p className="text-xs text-zinc-500 mb-6">
                Add architectural objects from the studio catalog to begin checkout.
              </p>
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 bg-zinc-900 text-white text-xs font-medium rounded-lg hover:bg-zinc-800 cursor-pointer"
              >
                Browse Catalog
              </button>
            </div>
          ) : (
            resolvedItems.map(({ entry, product }) => {
              const overStock = entry.quantity > product.stock;
              return (
                <div key={product.id} className="py-4 first:pt-0 flex gap-4">
                  <div className="w-20 h-20 rounded-lg overflow-hidden bg-zinc-100 shrink-0 border border-zinc-200">
                    <ProductVisual product={product} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-semibold text-zinc-900 truncate">{product.name}</p>
                        <p className="text-xs text-zinc-500 font-mono-tabular">{product.sku}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onRemoveItem(product.id)}
                        aria-label={`Remove ${product.name}`}
                        className="p-1 text-zinc-400 hover:text-red-600 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>

                    {overStock && (
                      <p className="text-xs text-red-700 mt-1 font-medium">
                        Only {product.stock} available in real-time inventory.
                      </p>
                    )}

                    <div className="mt-3 flex items-center justify-between">
                      <div className="inline-flex items-center border border-zinc-200 rounded-md">
                        <button
                          type="button"
                          onClick={() => onUpdateQty(product.id, entry.quantity - 1)}
                          aria-label="Decrease item quantity"
                          className="p-1.5 text-zinc-600 hover:bg-zinc-100 cursor-pointer"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <span className="px-2.5 font-mono-tabular text-xs font-medium">
                          {entry.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateQty(product.id, Math.min(product.stock, entry.quantity + 1))
                          }
                          disabled={entry.quantity >= product.stock}
                          aria-label="Increase item quantity"
                          className="p-1.5 text-zinc-600 hover:bg-zinc-100 disabled:opacity-40 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <span className="font-mono-tabular text-sm font-medium text-zinc-900">
                        {formatCurrency(product.priceCents * entry.quantity)}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {resolvedItems.length > 0 && (
          <div className="px-6 py-5 border-t border-zinc-200 bg-zinc-50 space-y-3">
            <div className="space-y-1.5 text-xs">
              <div className="flex justify-between text-zinc-600">
                <span>Subtotal</span>
                <span className="font-mono-tabular">{formatCurrency(subtotalCents)}</span>
              </div>
              <div className="flex justify-between text-zinc-600">
                <span>Insured Dispatch {subtotalCents >= 35000 ? '(Complimentary)' : ''}</span>
                <span className="font-mono-tabular">
                  {shippingCents === 0 ? 'Free' : formatCurrency(shippingCents)}
                </span>
              </div>
              <div className="flex justify-between text-zinc-600">
                <span>Estimated Tax (8.5%)</span>
                <span className="font-mono-tabular">{formatCurrency(taxCents)}</span>
              </div>
              <div className="flex justify-between text-sm font-semibold text-zinc-900 pt-2 border-t border-zinc-200">
                <span>Total</span>
                <span className="font-mono-tabular">{formatCurrency(totalCents)}</span>
              </div>
            </div>

            <button
              type="button"
              disabled={hasStockConflict}
              onClick={onProceedToCheckout}
              className="w-full py-3 px-4 bg-zinc-900 text-white text-sm font-medium rounded-lg hover:bg-zinc-800 disabled:bg-zinc-300 disabled:text-zinc-500 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {hasStockConflict ? 'Adjust Quantities to Stock' : 'Proceed to Secure Checkout'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
