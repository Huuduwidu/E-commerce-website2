import React, { useMemo, useState } from 'react';
import { ArrowRight, Search } from 'lucide-react';
import { HERO_IMAGE_PATH } from '../data/seedCatalog';
import type { CartEntry, Product, ProductCategory } from '../types/store';
import { formatCurrency } from '../types/store';
import { ProductVisual } from './ProductVisual';

interface StorefrontViewProps {
  products: Product[];
  loadingCatalog: boolean;
  isPreviewCatalog: boolean;
  cartItems: CartEntry[];
  onSelectProduct: (product: Product) => void;
  onQuickAdd: (product: Product) => void;
  onNavigateOrders: () => void;
  onNavigateAdmin: () => void;
}

const CATEGORIES: ('All' | ProductCategory)[] = [
  'All',
  'Lighting',
  'Ceramics',
  'Furniture',
  'Objects',
];

export const StorefrontView: React.FC<StorefrontViewProps> = ({
  products,
  loadingCatalog,
  isPreviewCatalog,
  cartItems,
  onSelectProduct,
  onQuickAdd,
  onNavigateOrders,
  onNavigateAdmin,
}) => {
  const [selectedCategory, setSelectedCategory] = useState<'All' | ProductCategory>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<'featured' | 'price-asc' | 'price-desc'>('featured');

  const cartQtyMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of cartItems) {
      map.set(item.productId, item.quantity);
    }
    return map;
  }, [cartItems]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = products.filter((p) => {
      if (p.status !== 'active') return false;
      if (selectedCategory !== 'All' && p.category !== selectedCategory) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.material.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
      );
    });

    if (sortBy === 'price-asc') {
      return [...list].sort((a, b) => a.priceCents - b.priceCents);
    }
    if (sortBy === 'price-desc') {
      return [...list].sort((a, b) => b.priceCents - a.priceCents);
    }
    return list;
  }, [products, selectedCategory, searchQuery, sortBy]);

  const scrollToCatalog = () => {
    document.getElementById('catalog')?.scrollIntoView({ behavior: 'smooth' });
  };

  return (
    <div>
      {/* 1. Storefront Hero */}
      <section className="max-w-7xl mx-auto px-6 pt-8 pb-10">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch border border-zinc-200 bg-white rounded-xl overflow-hidden">
          <div className="lg:col-span-5 p-8 sm:p-10 lg:p-12 flex flex-col justify-between">
            <div>
              <p className="text-xs text-zinc-500 mb-4 flex items-center gap-2">
                <span>Kyoto &amp; Portland</span>
                <span aria-hidden="true">·</span>
                <span>Winter Collection 2026</span>
              </p>
              <h1 className="font-display text-[clamp(2.25rem,4vw,3.5rem)] leading-[1.05] font-semibold text-zinc-900 text-balance mb-5">
                Architectural Objects for Quiet Living
              </h1>
              <p className="text-[15px] text-zinc-600 leading-relaxed max-w-md mb-8">
                Small-batch lighting, raw stoneware, and oiled timber furniture crafted in numbered studio runs with live warehouse inventory.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={scrollToCatalog}
                className="inline-flex items-center gap-2 px-6 py-3 bg-zinc-900 text-white text-sm font-medium rounded-lg hover:bg-zinc-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Explore Collection
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={onNavigateOrders}
                className="px-4 py-3 text-sm font-medium text-zinc-700 hover:text-zinc-900 whitespace-nowrap shrink-0 cursor-pointer"
              >
                Track Orders
              </button>
            </div>
          </div>

          <div className="lg:col-span-7 min-h-[300px] lg:min-h-[440px] bg-zinc-100 relative">
            <img
              src={HERO_IMAGE_PATH}
              alt="KORO STUDIO sunlit architectural living room showcasing brass pendant light, travertine table, and walnut lounge chair"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
        </div>

        {/* 4-Column Store Guarantees Strip */}
        <div className="mt-6 grid grid-cols-2 lg:grid-cols-4 gap-4 border border-zinc-200 bg-white rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-zinc-200">
          <div className="p-4 sm:p-5">
            <p className="text-xs text-zinc-500 mb-1">Insured Dispatch</p>
            <p className="text-sm font-medium text-zinc-900">Complimentary over $350</p>
          </div>
          <div className="p-4 sm:p-5">
            <p className="text-xs text-zinc-500 mb-1">Inventory Sync</p>
            <p className="text-sm font-medium text-zinc-900">Real-time atomic stock</p>
          </div>
          <div className="p-4 sm:p-5">
            <p className="text-xs text-zinc-500 mb-1">Payment Security</p>
            <p className="text-sm font-medium text-zinc-900">Tokenized server gateway</p>
          </div>
          <div className="p-4 sm:p-5">
            <p className="text-xs text-zinc-500 mb-1">Studio Guarantee</p>
            <p className="text-sm font-medium text-zinc-900">5-year material warranty</p>
          </div>
        </div>
      </section>

      {/* 2. Featured Collection & Filterable Catalog */}
      <section id="catalog" className="max-w-7xl mx-auto px-6 py-12">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 pb-6 border-b border-zinc-200 mb-8">
          <div>
            <p className="text-xs text-zinc-500 mb-1">
              {isPreviewCatalog ? 'Catalog Preview · Live Sync Pending Admin Publish' : 'Live Studio Catalog'}
            </p>
            <h2 className="font-display text-3xl sm:text-4xl font-semibold text-zinc-900">
              Objects &amp; Editions
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="relative">
              <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search SKU or piece..."
                aria-label="Search catalog"
                className="pl-9 pr-3 py-2 text-xs bg-white border border-zinc-200 rounded-lg w-48 sm:w-56 focus:outline-none focus:border-zinc-900"
              />
            </div>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as 'featured' | 'price-asc' | 'price-desc')}
              aria-label="Sort products"
              className="px-3 py-2 text-xs bg-white border border-zinc-200 rounded-lg text-zinc-700 focus:outline-none focus:border-zinc-900"
            >
              <option value="featured">Sort: Featured</option>
              <option value="price-asc">Price: Low to High</option>
              <option value="price-desc">Price: High to Low</option>
            </select>
          </div>
        </div>

        {/* Category Segmented Filter */}
        <div className="flex flex-wrap items-center justify-between gap-4 mb-8">
          <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-zinc-100 rounded-lg">
            {CATEGORIES.map((category) => (
              <button
                key={category}
                type="button"
                onClick={() => setSelectedCategory(category)}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  selectedCategory === category
                    ? 'bg-white text-zinc-900 shadow-xs'
                    : 'text-zinc-600 hover:text-zinc-900'
                }`}
              >
                {category}
              </button>
            ))}
          </div>
          <span className="text-xs font-mono-tabular text-zinc-500">
            Showing {filteredProducts.length} objects
          </span>
        </div>

        {loadingCatalog ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8">
            {[1, 2, 3, 4, 5, 6].map((idx) => (
              <div key={idx} className="border border-zinc-200 bg-white rounded-xl overflow-hidden">
                <div className="aspect-[4/3] bg-zinc-100 animate-pulse" />
                <div className="p-5 space-y-3">
                  <div className="h-3 w-24 bg-zinc-100 rounded animate-pulse" />
                  <div className="h-5 w-48 bg-zinc-100 rounded animate-pulse" />
                  <div className="h-4 w-20 bg-zinc-100 rounded animate-pulse" />
                </div>
              </div>
            ))}
          </div>
        ) : filteredProducts.length === 0 ? (
          <div className="border border-zinc-200 bg-white rounded-xl p-12 text-center">
            <p className="text-base font-medium text-zinc-900 mb-2">No objects match your filter</p>
            <p className="text-sm text-zinc-500 mb-5">
              Try clearing your search query or switching to All categories.
            </p>
            <button
              type="button"
              onClick={() => {
                setSelectedCategory('All');
                setSearchQuery('');
              }}
              className="px-4 py-2 bg-zinc-900 text-white text-xs font-medium rounded-lg cursor-pointer"
            >
              Reset Filters
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8">
            {filteredProducts.map((product) => {
              const inBag = cartQtyMap.get(product.id) || 0;
              const isOut = product.stock === 0;
              const isLow = product.stock > 0 && product.stock <= product.lowStockThreshold;
              const atLimit = inBag >= product.stock;

              return (
                <article
                  key={product.id}
                  className="group bg-white border border-zinc-200 rounded-xl overflow-hidden flex flex-col transition-transform duration-150 hover:-translate-y-0.5"
                >
                  <button
                    type="button"
                    onClick={() => onSelectProduct(product)}
                    className="aspect-[4/3] w-full bg-[#F4F4F5] overflow-hidden text-left cursor-pointer focus-visible:outline-2 focus-visible:outline-zinc-900"
                  >
                    <ProductVisual product={product} />
                  </button>

                  <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                    <div>
                      <div className="flex items-center gap-2 text-xs text-zinc-500 mb-1.5">
                        <span className="uppercase tracking-wider">{product.category}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-tabular">{product.sku}</span>
                        <span aria-hidden="true">·</span>
                        <span>{product.editionLabel}</span>
                      </div>

                      <button
                        type="button"
                        onClick={() => onSelectProduct(product)}
                        className="text-left text-base font-semibold text-zinc-900 hover:underline cursor-pointer block"
                      >
                        {product.name}
                      </button>
                    </div>

                    <div className="pt-3 border-t border-zinc-100 flex items-center justify-between gap-3">
                      <div>
                        <p className="font-mono-tabular text-[15px] font-semibold text-zinc-900">
                          {formatCurrency(product.priceCents)}
                        </p>
                        <p
                          className={`text-[11px] font-mono-tabular mt-0.5 ${
                            isOut
                              ? 'text-red-700'
                              : isLow
                              ? 'text-amber-700'
                              : 'text-zinc-500'
                          }`}
                        >
                          {isOut
                            ? 'Sold Out'
                            : isLow
                            ? `Low Stock · ${product.stock} left`
                            : `In Stock · ${product.stock}`}
                        </p>
                      </div>

                      <button
                        type="button"
                        disabled={isOut || atLimit}
                        onClick={() => onQuickAdd(product)}
                        className="px-4 py-2 text-xs font-medium bg-zinc-900 text-white rounded-lg hover:bg-zinc-800 disabled:bg-zinc-200 disabled:text-zinc-500 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        {isOut ? 'Sold Out' : atLimit ? 'Max in Bag' : 'Add to Bag'}
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* 3. Studio Craftsmanship & Material Standards */}
      <section id="collections" className="max-w-7xl mx-auto px-6 py-12">
        <div className="border-t border-zinc-200 pt-12">
          <div className="max-w-xl mb-8">
            <p className="text-xs text-zinc-500 mb-1">Material Standards</p>
            <h2 className="font-display text-3xl font-semibold text-zinc-900">
              Built to patina rather than wear out
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="p-6 bg-white border border-zinc-200 rounded-xl">
              <p className="font-mono-tabular text-xs text-zinc-400 mb-2">01. Metals</p>
              <h3 className="text-base font-semibold text-zinc-900 mb-2">
                Unlacquered Brass &amp; Billet Aluminum
              </h3>
              <p className="text-sm text-zinc-600 leading-relaxed">
                Machined from solid C36000 brass and 6061 aerospace aluminum without synthetic clear coats so surfaces deepen naturally over decades.
              </p>
            </div>
            <div className="p-6 bg-white border border-zinc-200 rounded-xl">
              <p className="font-mono-tabular text-xs text-zinc-400 mb-2">02. Clay</p>
              <h3 className="text-base font-semibold text-zinc-900 mb-2">
                High-Fired Shigaraki Stoneware
              </h3>
              <p className="text-sm text-zinc-600 leading-relaxed">
                Reduction-fired at 1,280°C in small kiln batches for vitrified density, tactile mineral grain, and watertight daily utility.
              </p>
            </div>
            <div className="p-6 bg-white border border-zinc-200 rounded-xl">
              <p className="font-mono-tabular text-xs text-zinc-400 mb-2">03. Timber</p>
              <h3 className="text-base font-semibold text-zinc-900 mb-2">
                Kiln-Dried Walnut &amp; Hinoki
              </h3>
              <p className="text-sm text-zinc-600 leading-relaxed">
                Joined with wedged mortise-and-tenon carpentry and hand-rubbed with cold-pressed tung oil for zero-VOC interior air quality.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 4. Quiet Footer */}
      <footer className="border-t border-zinc-200 bg-white mt-8">
        <div className="max-w-7xl mx-auto px-6 py-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-zinc-500">
          <div className="flex items-center gap-3">
            <span className="font-semibold text-zinc-900">KORO STUDIO</span>
            <span aria-hidden="true">·</span>
            <span>Kyoto &amp; Portland</span>
            <span aria-hidden="true">·</span>
            <span>© 2026</span>
          </div>
          <div className="flex items-center gap-6">
            <button type="button" onClick={scrollToCatalog} className="hover:text-zinc-900 cursor-pointer">
              Catalog
            </button>
            <button type="button" onClick={onNavigateOrders} className="hover:text-zinc-900 cursor-pointer">
              Order History
            </button>
            <button type="button" onClick={onNavigateAdmin} className="hover:text-zinc-900 cursor-pointer">
              Admin Operations
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
};
