import React, { useEffect, useState } from 'react';
import { Minus, Plus, X } from 'lucide-react';
import type { Product } from '../types/store';
import { formatCurrency } from '../types/store';
import { ProductVisual } from './ProductVisual';

interface ProductDetailModalProps {
  product: Product | null;
  onClose: () => void;
  onAddToCart: (product: Product, quantity: number) => void;
  cartQuantity: number;
}

export const ProductDetailModal: React.FC<ProductDetailModalProps> = ({
  product,
  onClose,
  onAddToCart,
  cartQuantity,
}) => {
  const [quantity, setQuantity] = useState(1);

  useEffect(() => {
    setQuantity(1);
  }, [product?.id]);

  if (!product) return null;

  const remainingAvailable = Math.max(0, product.stock - cartQuantity);
  const isOutOfStock = product.stock === 0;
  const isLowStock = product.stock > 0 && product.stock <= product.lowStockThreshold;
  const cappedQty = Math.min(quantity, Math.max(1, remainingAvailable));

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pdp-title"
    >
      <div className="bg-white border border-zinc-200 rounded-xl max-w-4xl w-full overflow-hidden grid grid-cols-1 lg:grid-cols-12 max-h-[90vh] overflow-y-auto">
        <div className="lg:col-span-7 bg-[#F4F4F5] flex flex-col">
          <div className="aspect-[4/3] w-full">
            <ProductVisual product={product} />
          </div>
          <div className="p-6 border-t border-zinc-200 bg-white grid grid-cols-2 gap-4 text-xs">
            <div>
              <p className="text-zinc-500 mb-1">Dimensions</p>
              <p className="font-mono-tabular text-zinc-900 font-medium">{product.dimensions}</p>
            </div>
            <div>
              <p className="text-zinc-500 mb-1">Materials</p>
              <p className="text-zinc-900 font-medium">{product.material}</p>
            </div>
          </div>
        </div>

        <div className="lg:col-span-5 p-6 sm:p-8 flex flex-col justify-between bg-white border-t lg:border-t-0 lg:border-l border-zinc-200">
          <div>
            <div className="flex items-start justify-between gap-4 mb-4">
              <div className="text-xs text-zinc-500 flex items-center gap-2">
                <span>{product.category}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-tabular">{product.sku}</span>
                <span aria-hidden="true">·</span>
                <span>{product.editionLabel}</span>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close product details"
                className="p-2 -mr-2 -mt-2 text-zinc-500 hover:text-zinc-900 rounded-lg focus-visible:outline-2 focus-visible:outline-zinc-900 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <h2
              id="pdp-title"
              className="font-display text-3xl font-semibold text-zinc-900 tracking-tight mb-2"
            >
              {product.name}
            </h2>
            <p className="font-mono-tabular text-xl font-medium text-zinc-900 mb-6">
              {formatCurrency(product.priceCents)}
            </p>

            <p className="text-sm text-zinc-600 leading-relaxed mb-6">{product.description}</p>

            <div className="py-3 border-y border-zinc-200 mb-6 flex items-center justify-between text-xs">
              <span className="text-zinc-500">Live Inventory</span>
              <span
                className={`font-mono-tabular font-medium ${
                  isOutOfStock
                    ? 'text-red-700'
                    : isLowStock
                    ? 'text-amber-700'
                    : 'text-emerald-700'
                }`}
              >
                {isOutOfStock
                  ? 'Sold Out (0 units)'
                  : isLowStock
                  ? `Low Stock (${product.stock} remaining)`
                  : `In Stock (${product.stock} units)`}
              </span>
            </div>
          </div>

          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-zinc-700">Quantity</span>
              <div className="inline-flex items-center border border-zinc-300 rounded-lg">
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  disabled={cappedQty <= 1 || isOutOfStock}
                  aria-label="Decrease quantity"
                  className="p-2.5 text-zinc-700 hover:bg-zinc-100 disabled:opacity-40 cursor-pointer"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <span className="px-4 font-mono-tabular text-sm font-medium text-zinc-900">
                  {isOutOfStock ? 0 : cappedQty}
                </span>
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.min(remainingAvailable || 1, q + 1))}
                  disabled={cappedQty >= remainingAvailable || isOutOfStock}
                  aria-label="Increase quantity"
                  className="p-2.5 text-zinc-700 hover:bg-zinc-100 disabled:opacity-40 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
            </div>

            {cartQuantity > 0 && (
              <p className="text-xs text-zinc-500 font-mono-tabular">
                {cartQuantity} currently in your bag.
              </p>
            )}

            <button
              type="button"
              disabled={isOutOfStock || remainingAvailable === 0}
              onClick={() => {
                onAddToCart(product, cappedQty);
                onClose();
              }}
              className="w-full py-3 px-6 bg-zinc-900 text-white text-sm font-medium rounded-lg hover:bg-zinc-800 disabled:bg-zinc-300 disabled:text-zinc-500 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isOutOfStock
                ? 'Out of Stock'
                : remainingAvailable === 0
                ? 'Max Stock in Bag'
                : `Add to Bag — ${formatCurrency(product.priceCents * cappedQty)}`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
