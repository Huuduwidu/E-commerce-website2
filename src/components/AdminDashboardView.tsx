import React, { useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  AlertTriangle,
  Archive,
  ClipboardList,
  Database,
  Layers,
  LayoutDashboard,
  Plus,
  RefreshCw,
  ShieldAlert,
  X,
} from 'lucide-react';
import { SEED_CATALOG } from '../data/seedCatalog';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import type {
  InventoryLog,
  OrderRecord,
  OrderStatus,
  Product,
  ProductCategory,
  ProductStatus,
} from '../types/store';
import { BLUEPRINT_LIMITS, formatCurrency, formatTimestamp } from '../types/store';

interface AdminDashboardViewProps {
  user: User | null;
  authReady: boolean;
  isAdmin: boolean;
  onSignIn: () => Promise<void>;
  onReturnToStore: () => void;
}

type AdminTab = 'overview' | 'inventory' | 'orders' | 'ledger';

const ORDER_STATUSES: OrderStatus[] = [
  'confirmed',
  'processing',
  'shipped',
  'delivered',
  'cancelled',
];

export const AdminDashboardView: React.FC<AdminDashboardViewProps> = ({
  user,
  authReady,
  isAdmin,
  onSignIn,
  onReturnToStore,
}) => {
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [products, setProducts] = useState<Product[]>([]);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [logs, setLogs] = useState<InventoryLog[]>([]);
  const [loading, setLoading] = useState(true);

  const [inventorySearch, setInventorySearch] = useState('');
  const [lowStockOnly, setLowStockOnly] = useState(false);
  const [orderStatusFilter, setOrderStatusFilter] = useState<'all' | OrderStatus>('all');
  const [seeding, setSeeding] = useState(false);
  const [actionMessage, setActionMessage] = useState<string | null>(null);

  // Add / Edit Product Modal State
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [formSku, setFormSku] = useState('');
  const [formName, setFormName] = useState('');
  const [formCategory, setFormCategory] = useState<ProductCategory>('Objects');
  const [formPriceDollars, setFormPriceDollars] = useState('240.00');
  const [formStock, setFormStock] = useState('10');
  const [formThreshold, setFormThreshold] = useState('4');
  const [formEdition, setFormEdition] = useState('Atelier Edition');
  const [formDimensions, setFormDimensions] = useState('200 mm × 200 mm');
  const [formMaterial, setFormMaterial] = useState('Brushed Brass');
  const [formDescription, setFormDescription] = useState('');
  const [formStatus, setFormStatus] = useState<ProductStatus>('active');
  const [formImageUrl, setFormImageUrl] = useState('svg:brass_shelf');
  const [savingProduct, setSavingProduct] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!authReady || !user || !isAdmin) {
      setLoading(false);
      return;
    }

    setLoading(true);
    const unsubProducts = onSnapshot(
      query(collection(db, 'products'), limit(100)),
      (snap) => {
        setProducts(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<Product, 'id'>),
          }))
        );
        setLoading(false);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'products')
    );

    const unsubOrders = onSnapshot(
      query(collection(db, 'orders'), orderBy('createdAt', 'desc'), limit(100)),
      (snap) => {
        setOrders(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<OrderRecord, 'id'>),
          }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'orders')
    );

    const unsubLogs = onSnapshot(
      query(collection(db, 'inventory_logs'), orderBy('createdAt', 'desc'), limit(100)),
      (snap) => {
        setLogs(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<InventoryLog, 'id'>),
          }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'inventory_logs')
    );

    return () => {
      unsubProducts();
      unsubOrders();
      unsubLogs();
    };
  }, [authReady, user, isAdmin]);

  const metrics = useMemo(() => {
    const validOrders = orders.filter((o) => o.status !== 'cancelled');
    const totalRevenueCents = validOrders.reduce((sum, o) => sum + o.totalCents, 0);
    const activeOrdersCount = orders.filter(
      (o) => o.status === 'confirmed' || o.status === 'processing' || o.status === 'shipped'
    ).length;
    const totalUnits = products.reduce((sum, p) => sum + p.stock, 0);
    const lowStockItems = products.filter(
      (p) => p.status === 'active' && p.stock <= p.lowStockThreshold
    );
    return {
      totalRevenueCents,
      activeOrdersCount,
      totalUnits,
      lowStockItems,
    };
  }, [orders, products]);

  const filteredProducts = useMemo(() => {
    const q = inventorySearch.trim().toLowerCase();
    return products.filter((p) => {
      if (lowStockOnly && p.stock > p.lowStockThreshold) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
      );
    });
  }, [products, inventorySearch, lowStockOnly]);

  const filteredOrders = useMemo(() => {
    if (orderStatusFilter === 'all') return orders;
    return orders.filter((o) => o.status === orderStatusFilter);
  }, [orders, orderStatusFilter]);

  const handleSeedCatalog = async () => {
    if (!user) return;
    setSeeding(true);
    setActionMessage(null);
    try {
      const batch = writeBatch(db);
      for (const item of SEED_CATALOG) {
        const ref = doc(db, 'products', item.id);
        batch.set(ref, {
          ...item,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        const logRef = doc(collection(db, 'inventory_logs'));
        batch.set(logRef, {
          productId: item.id,
          productName: item.name,
          sku: item.sku,
          delta: item.stock,
          previousStock: 0,
          newStock: item.stock,
          reason: 'initial_seed',
          actorId: user.uid,
          referenceId: 'studio_seed',
          createdAt: serverTimestamp(),
        });
      }
      await batch.commit();
      setActionMessage('Published 8 studio products to live Firestore inventory.');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'products');
    } finally {
      setSeeding(false);
    }
  };

  const handleAdjustStock = async (product: Product, delta: number) => {
    if (!user) return;
    const targetStock = product.stock + delta;
    if (targetStock < 0) return;

    try {
      await runTransaction(db, async (tx) => {
        const pRef = doc(db, 'products', product.id);
        const snap = await tx.get(pRef);
        if (!snap.exists()) return;
        const current = (snap.data() as Product).stock;
        const next = Math.max(0, current + delta);
        tx.update(pRef, {
          stock: next,
          updatedAt: serverTimestamp(),
        });
        const logRef = doc(collection(db, 'inventory_logs'));
        tx.set(logRef, {
          productId: product.id,
          productName: product.name,
          sku: product.sku,
          delta: next - current,
          previousStock: current,
          newStock: next,
          reason: delta > 0 ? 'admin_restock' : 'admin_adjustment',
          actorId: user.uid,
          referenceId: 'admin_console',
          createdAt: serverTimestamp(),
        });
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `products/${product.id}`);
    }
  };

  const handleToggleProductStatus = async (product: Product) => {
    const nextStatus: ProductStatus = product.status === 'active' ? 'archived' : 'active';
    try {
      await updateDoc(doc(db, 'products', product.id), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `products/${product.id}`);
    }
  };

  const handleOrderStatusChange = async (orderId: string, nextStatus: OrderStatus) => {
    try {
      await updateDoc(doc(db, 'orders', orderId), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `orders/${orderId}`);
    }
  };

  const openNewProductModal = () => {
    setEditingProduct(null);
    setFormSku(`KORO-OBJ-${String(products.length + 1).padStart(2, '0')}`);
    setFormName('');
    setFormCategory('Objects');
    setFormPriceDollars('280.00');
    setFormStock('10');
    setFormThreshold('4');
    setFormEdition('Atelier Edition');
    setFormDimensions('240 mm × 180 mm');
    setFormMaterial('Brushed Brass, Stone');
    setFormDescription('');
    setFormStatus('active');
    setFormImageUrl('svg:brass_shelf');
    setFormError(null);
    setEditorOpen(true);
  };

  const openEditProductModal = (product: Product) => {
    setEditingProduct(product);
    setFormSku(product.sku);
    setFormName(product.name);
    setFormCategory(product.category);
    setFormPriceDollars((product.priceCents / 100).toFixed(2));
    setFormStock(String(product.stock));
    setFormThreshold(String(product.lowStockThreshold));
    setFormEdition(product.editionLabel);
    setFormDimensions(product.dimensions);
    setFormMaterial(product.material);
    setFormDescription(product.description);
    setFormStatus(product.status);
    setFormImageUrl(product.imageUrl);
    setFormError(null);
    setEditorOpen(true);
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setFormError(null);

    const sku = formSku.trim().toUpperCase().slice(0, BLUEPRINT_LIMITS.skuMax);
    const name = formName.trim().slice(0, BLUEPRINT_LIMITS.nameMax);
    const priceCents = Math.round(Number.parseFloat(formPriceDollars) * 100);
    const stock = Number.parseInt(formStock, 10);
    const lowStockThreshold = Number.parseInt(formThreshold, 10);

    if (!BLUEPRINT_LIMITS.skuPattern.test(sku) || sku.length < BLUEPRINT_LIMITS.skuMin) {
      setFormError('SKU must contain uppercase letters, numbers, or hyphens only.');
      return;
    }
    if (name.length < BLUEPRINT_LIMITS.nameMin) {
      setFormError('Product name must be at least 2 characters.');
      return;
    }
    if (!Number.isInteger(priceCents) || priceCents < 100) {
      setFormError('Price must be at least $1.00.');
      return;
    }
    if (!Number.isInteger(stock) || stock < 0) {
      setFormError('Stock must be 0 or greater.');
      return;
    }
    if (formDescription.trim().length < BLUEPRINT_LIMITS.descriptionMin) {
      setFormError('Description must be at least 4 characters.');
      return;
    }

    setSavingProduct(true);
    try {
      const payload = {
        sku,
        name,
        category: formCategory,
        priceCents,
        stock,
        lowStockThreshold: Math.max(0, lowStockThreshold || 0),
        status: formStatus,
        editionLabel: formEdition.trim().slice(0, BLUEPRINT_LIMITS.editionMax) || 'In Stock',
        description: formDescription.trim().slice(0, BLUEPRINT_LIMITS.descriptionMax),
        dimensions: formDimensions.trim().slice(0, BLUEPRINT_LIMITS.dimensionsMax),
        material: formMaterial.trim().slice(0, BLUEPRINT_LIMITS.materialMax),
        imageUrl: formImageUrl.trim().slice(0, 300) || 'svg:brass_shelf',
        ...(formImageUrl.startsWith('svg:')
          ? { schematicKey: formImageUrl.replace('svg:', '') }
          : {}),
      };

      if (editingProduct) {
        const previousStock = editingProduct.stock;
        await runTransaction(db, async (tx) => {
          const pRef = doc(db, 'products', editingProduct.id);
          tx.update(pRef, {
            name: payload.name,
            category: payload.category,
            priceCents: payload.priceCents,
            stock: payload.stock,
            lowStockThreshold: payload.lowStockThreshold,
            status: payload.status,
            editionLabel: payload.editionLabel,
            description: payload.description,
            dimensions: payload.dimensions,
            material: payload.material,
            imageUrl: payload.imageUrl,
            ...(payload.schematicKey ? { schematicKey: payload.schematicKey } : {}),
            updatedAt: serverTimestamp(),
          });
          if (payload.stock !== previousStock) {
            const logRef = doc(collection(db, 'inventory_logs'));
            tx.set(logRef, {
              productId: editingProduct.id,
              productName: payload.name,
              sku: editingProduct.sku,
              delta: payload.stock - previousStock,
              previousStock,
              newStock: payload.stock,
              reason: payload.stock > previousStock ? 'admin_restock' : 'admin_adjustment',
              actorId: user.uid,
              referenceId: 'product_editor',
              createdAt: serverTimestamp(),
            });
          }
        });
      } else {
        const slug = `${sku.toLowerCase()}-${Date.now().toString(36)}`;
        await runTransaction(db, async (tx) => {
          const pRef = doc(db, 'products', slug);
          tx.set(pRef, {
            ...payload,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          const logRef = doc(collection(db, 'inventory_logs'));
          tx.set(logRef, {
            productId: slug,
            productName: payload.name,
            sku: payload.sku,
            delta: payload.stock,
            previousStock: 0,
            newStock: payload.stock,
            reason: 'initial_seed',
            actorId: user.uid,
            referenceId: 'new_product',
            createdAt: serverTimestamp(),
          });
        });
      }

      setEditorOpen(false);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'products');
    } finally {
      setSavingProduct(false);
    }
  };

  if (!authReady) {
    return (
      <div className="max-w-5xl mx-auto px-6 py-20 text-center text-sm text-zinc-500">
        Verifying administrator credentials...
      </div>
    );
  }

  if (!user || !isAdmin) {
    return (
      <section className="max-w-xl mx-auto px-6 py-20 text-center">
        <ShieldAlert className="w-10 h-10 text-zinc-700 mx-auto mb-4" />
        <h1 className="font-display text-3xl font-semibold text-zinc-900 mb-3">
          Operations Console Access
        </h1>
        <p className="text-sm text-zinc-600 mb-6">
          {!user
            ? 'Sign in with an authorized administrator Google account to manage live inventory, SKUs, and customer fulfillment.'
            : `Signed in as ${user.email}. This account does not have administrator privileges in the store RBAC allowlist.`}
        </p>
        <div className="flex items-center justify-center gap-3">
          {!user && (
            <button
              type="button"
              onClick={() => onSignIn()}
              className="px-5 py-2.5 bg-zinc-900 text-white text-sm font-medium rounded-lg hover:bg-zinc-800 cursor-pointer"
            >
              Sign In as Admin
            </button>
          )}
          <button
            type="button"
            onClick={onReturnToStore}
            className="px-5 py-2.5 border border-zinc-300 text-zinc-800 text-sm font-medium rounded-lg hover:bg-zinc-100 cursor-pointer"
          >
            Return to Storefront
          </button>
        </div>
      </section>
    );
  }

  const breadcrumbLabel: Record<AdminTab, string> = {
    overview: 'Overview',
    inventory: 'Inventory Management',
    orders: 'Order Fulfillment',
    ledger: 'Audit Ledger',
  };

  return (
    <div className="max-w-7xl mx-auto px-6 py-8">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Sidebar Navigation (240px equivalent) */}
        <aside className="lg:col-span-3 bg-white border border-zinc-200 rounded-xl p-4 space-y-1">
          <div className="px-3 py-2 mb-2 border-b border-zinc-100">
            <p className="text-xs font-medium text-zinc-500">Operations Console</p>
            <p className="text-sm font-semibold text-zinc-900 truncate">{user.email}</p>
          </div>

          <button
            type="button"
            onClick={() => setActiveTab('overview')}
            className={`w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'overview'
                ? 'bg-zinc-900 text-white'
                : 'text-zinc-700 hover:bg-zinc-100'
            }`}
          >
            <LayoutDashboard className="w-4 h-4" />
            Overview
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('inventory')}
            className={`w-full flex items-center justify-between px-3 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'inventory'
                ? 'bg-zinc-900 text-white'
                : 'text-zinc-700 hover:bg-zinc-100'
            }`}
          >
            <span className="flex items-center gap-2.5">
              <Layers className="w-4 h-4" />
              Real-Time Inventory
            </span>
            {metrics.lowStockItems.length > 0 && (
              <span className="font-mono-tabular text-[11px] opacity-80">
                {metrics.lowStockItems.length} low
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('orders')}
            className={`w-full flex items-center justify-between px-3 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'orders'
                ? 'bg-zinc-900 text-white'
                : 'text-zinc-700 hover:bg-zinc-100'
            }`}
          >
            <span className="flex items-center gap-2.5">
              <ClipboardList className="w-4 h-4" />
              Orders Fulfillment
            </span>
            <span className="font-mono-tabular text-[11px] opacity-80">{orders.length}</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('ledger')}
            className={`w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'ledger'
                ? 'bg-zinc-900 text-white'
                : 'text-zinc-700 hover:bg-zinc-100'
            }`}
          >
            <Database className="w-4 h-4" />
            Inventory Audit Ledger
          </button>
        </aside>

        {/* Main Operations Viewport */}
        <div className="lg:col-span-9 space-y-6">
          {/* Top Breadcrumbs + Primary Actions */}
          <div className="bg-white border border-zinc-200 rounded-xl px-6 py-4 flex flex-wrap items-center justify-between gap-4">
            <div className="text-xs text-zinc-500 flex items-center gap-2">
              <span>Admin</span>
              <span aria-hidden="true">/</span>
              <span className="font-semibold text-zinc-900">{breadcrumbLabel[activeTab]}</span>
            </div>

            <div className="flex items-center gap-3">
              {products.length === 0 && (
                <button
                  type="button"
                  disabled={seeding}
                  onClick={handleSeedCatalog}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-teal-700 text-white text-xs font-medium rounded-lg hover:bg-teal-800 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${seeding ? 'animate-spin' : ''}`} />
                  {seeding ? 'Publishing...' : 'Initialize 8-Item Studio Catalog'}
                </button>
              )}
              <button
                type="button"
                onClick={openNewProductModal}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-zinc-900 text-white text-xs font-medium rounded-lg hover:bg-zinc-800 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Product
              </button>
            </div>
          </div>

          {actionMessage && (
            <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-900 flex items-center justify-between">
              <span>{actionMessage}</span>
              <button
                type="button"
                onClick={() => setActionMessage(null)}
                className="text-emerald-700 hover:underline cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* Overview Tab */}
          {activeTab === 'overview' && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <div className="bg-white border border-zinc-200 rounded-xl p-5">
                  <p className="text-xs text-zinc-500 mb-1">Gross Revenue</p>
                  <p className="font-mono-tabular text-2xl font-semibold text-zinc-900">
                    {formatCurrency(metrics.totalRevenueCents)}
                  </p>
                </div>
                <div className="bg-white border border-zinc-200 rounded-xl p-5">
                  <p className="text-xs text-zinc-500 mb-1">Open Orders</p>
                  <p className="font-mono-tabular text-2xl font-semibold text-zinc-900">
                    {metrics.activeOrdersCount}
                  </p>
                </div>
                <div className="bg-white border border-zinc-200 rounded-xl p-5">
                  <p className="text-xs text-zinc-500 mb-1">Units On Hand</p>
                  <p className="font-mono-tabular text-2xl font-semibold text-zinc-900">
                    {metrics.totalUnits}
                  </p>
                </div>
                <div className="bg-white border border-zinc-200 rounded-xl p-5">
                  <p className="text-xs text-zinc-500 mb-1">Low-Stock Alerts</p>
                  <p
                    className={`font-mono-tabular text-2xl font-semibold ${
                      metrics.lowStockItems.length > 0 ? 'text-amber-700' : 'text-emerald-700'
                    }`}
                  >
                    {metrics.lowStockItems.length}
                  </p>
                </div>
              </div>

              {metrics.lowStockItems.length > 0 && (
                <div className="bg-white border border-amber-200 rounded-xl p-6">
                  <div className="flex items-center gap-2 text-amber-800 mb-3">
                    <AlertTriangle className="w-4 h-4" />
                    <h2 className="text-sm font-semibold">Low-Stock Replenishment Queue</h2>
                  </div>
                  <div className="divide-y divide-zinc-100">
                    {metrics.lowStockItems.map((item) => (
                      <div
                        key={item.id}
                        className="py-3 flex flex-wrap items-center justify-between gap-4 text-xs"
                      >
                        <div>
                          <span className="font-medium text-zinc-900">{item.name}</span>
                          <span className="text-zinc-400 mx-2">·</span>
                          <span className="font-mono-tabular text-zinc-500">{item.sku}</span>
                        </div>
                        <div className="flex items-center gap-3">
                          <span className="font-mono-tabular text-amber-700 font-medium">
                            {item.stock} remaining (threshold {item.lowStockThreshold})
                          </span>
                          <button
                            type="button"
                            onClick={() => handleAdjustStock(item, 10)}
                            className="px-3 py-1.5 bg-zinc-900 text-white rounded-md hover:bg-zinc-800 whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            Restock +10
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="bg-white border border-zinc-200 rounded-xl overflow-hidden">
                <div className="px-6 py-4 border-b border-zinc-200 flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-zinc-900">Recent Customer Orders</h2>
                  <button
                    type="button"
                    onClick={() => setActiveTab('orders')}
                    className="text-xs text-zinc-600 hover:text-zinc-900 cursor-pointer"
                  >
                    Manage All Orders
                  </button>
                </div>
                {orders.length === 0 ? (
                  <p className="p-6 text-xs text-zinc-500">
                    No customer orders recorded yet.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-zinc-50 text-zinc-500 border-b border-zinc-200">
                        <tr>
                          <th className="py-2.5 px-4 font-medium">Order</th>
                          <th className="py-2.5 px-4 font-medium">Customer</th>
                          <th className="py-2.5 px-4 font-medium text-right">Total</th>
                          <th className="py-2.5 px-4 font-medium">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-zinc-100">
                        {orders.slice(0, 5).map((order) => (
                          <tr key={order.id} className="hover:bg-zinc-50">
                            <td className="py-2.5 px-4 font-mono-tabular font-medium text-zinc-900">
                              {order.orderNumber}
                            </td>
                            <td className="py-2.5 px-4 text-zinc-700">{order.customerName}</td>
                            <td className="py-2.5 px-4 font-mono-tabular text-right text-zinc-900">
                              {formatCurrency(order.totalCents)}
                            </td>
                            <td className="py-2.5 px-4 capitalize text-zinc-700">{order.status}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Inventory Tab */}
          {activeTab === 'inventory' && (
            <div className="bg-white border border-zinc-200 rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-zinc-200 flex flex-wrap items-center justify-between gap-3">
                <input
                  type="search"
                  value={inventorySearch}
                  onChange={(e) => setInventorySearch(e.target.value)}
                  placeholder="Filter by SKU, name, or category..."
                  className="px-3 py-2 text-xs border border-zinc-200 rounded-lg w-64 focus:outline-none focus:border-zinc-900"
                />
                <label className="inline-flex items-center gap-2 text-xs text-zinc-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={lowStockOnly}
                    onChange={(e) => setLowStockOnly(e.target.checked)}
                    className="rounded border-zinc-300"
                  />
                  Show low-stock &amp; sold-out only
                </label>
              </div>

              {loading ? (
                <div className="p-8 text-xs text-zinc-500">Loading real-time inventory...</div>
              ) : filteredProducts.length === 0 ? (
                <div className="p-10 text-center">
                  <p className="text-sm font-medium text-zinc-900 mb-2">
                    No inventory items found
                  </p>
                  <p className="text-xs text-zinc-500 mb-4">
                    Initialize the 8-item studio catalog or add a new SKU to begin tracking.
                  </p>
                  <button
                    type="button"
                    onClick={handleSeedCatalog}
                    disabled={seeding}
                    className="px-4 py-2 bg-zinc-900 text-white text-xs font-medium rounded-lg cursor-pointer"
                  >
                    Initialize Studio Catalog
                  </button>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-zinc-50 text-zinc-500 border-b border-zinc-200">
                      <tr>
                        <th className="py-3 px-4 font-medium">SKU</th>
                        <th className="py-3 px-4 font-medium">Product</th>
                        <th className="py-3 px-4 font-medium">Category</th>
                        <th className="py-3 px-4 font-medium text-right">Price</th>
                        <th className="py-3 px-4 font-medium text-right">Live Stock</th>
                        <th className="py-3 px-4 font-medium">State</th>
                        <th className="py-3 px-4 font-medium text-right">Controls</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100">
                      {filteredProducts.map((product) => {
                        const isOut = product.stock === 0;
                        const isLow =
                          product.stock > 0 && product.stock <= product.lowStockThreshold;
                        return (
                          <tr key={product.id} className="hover:bg-zinc-50">
                            <td className="py-3 px-4 font-mono-tabular text-zinc-600">
                              {product.sku}
                            </td>
                            <td className="py-3 px-4 font-medium text-zinc-900">{product.name}</td>
                            <td className="py-3 px-4 text-zinc-600">{product.category}</td>
                            <td className="py-3 px-4 font-mono-tabular text-right text-zinc-900">
                              {formatCurrency(product.priceCents)}
                            </td>
                            <td className="py-3 px-4 font-mono-tabular text-right font-semibold text-zinc-900">
                              {product.stock}
                            </td>
                            <td className="py-3 px-4">
                              <span
                                className={`font-medium ${
                                  product.status === 'archived'
                                    ? 'text-zinc-400'
                                    : isOut
                                    ? 'text-red-700'
                                    : isLow
                                    ? 'text-amber-700'
                                    : 'text-emerald-700'
                                }`}
                              >
                                {product.status === 'archived'
                                  ? 'Archived'
                                  : isOut
                                  ? 'Sold Out'
                                  : isLow
                                  ? 'Low Stock'
                                  : 'Nominal'}
                              </span>
                            </td>
                            <td className="py-3 px-4 text-right">
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={product.stock === 0}
                                  onClick={() => handleAdjustStock(product, -1)}
                                  className="px-2 py-1 border border-zinc-200 rounded hover:bg-zinc-100 disabled:opacity-40 font-mono-tabular cursor-pointer"
                                >
                                  -1
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleAdjustStock(product, 1)}
                                  className="px-2 py-1 border border-zinc-200 rounded hover:bg-zinc-100 font-mono-tabular cursor-pointer"
                                >
                                  +1
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleAdjustStock(product, 5)}
                                  className="px-2 py-1 bg-zinc-900 text-white rounded hover:bg-zinc-800 font-mono-tabular cursor-pointer"
                                >
                                  +5
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openEditProductModal(product)}
                                  className="px-2.5 py-1 border border-zinc-200 rounded hover:bg-zinc-100 text-zinc-700 cursor-pointer"
                                >
                                  Edit
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleToggleProductStatus(product)}
                                  title={
                                    product.status === 'active'
                                      ? 'Archive Product'
                                      : 'Restore Product'
                                  }
                                  className="p-1 border border-zinc-200 rounded hover:bg-zinc-100 text-zinc-600 cursor-pointer"
                                >
                                  <Archive className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* Orders Fulfillment Tab */}
          {activeTab === 'orders' && (
            <div className="bg-white border border-zinc-200 rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-zinc-200 flex flex-wrap items-center justify-between gap-3">
                <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-zinc-100 rounded-lg">
                  {(['all', ...ORDER_STATUSES] as const).map((status) => (
                    <button
                      key={status}
                      type="button"
                      onClick={() => setOrderStatusFilter(status)}
                      className={`px-3 py-1 text-xs font-medium capitalize rounded-md whitespace-nowrap shrink-0 cursor-pointer ${
                        orderStatusFilter === status
                          ? 'bg-white text-zinc-900 shadow-xs'
                          : 'text-zinc-600 hover:text-zinc-900'
                      }`}
                    >
                      {status}
                    </button>
                  ))}
                </div>
              </div>

              {filteredOrders.length === 0 ? (
                <div className="p-10 text-center text-xs text-zinc-500">
                  No orders in this status bucket.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-zinc-50 text-zinc-500 border-b border-zinc-200">
                      <tr>
                        <th className="py-3 px-4 font-medium">Order #</th>
                        <th className="py-3 px-4 font-medium">Customer</th>
                        <th className="py-3 px-4 font-medium">Destination</th>
                        <th className="py-3 px-4 font-medium">Payment</th>
                        <th className="py-3 px-4 font-medium text-right">Items</th>
                        <th className="py-3 px-4 font-medium text-right">Total</th>
                        <th className="py-3 px-4 font-medium">Fulfillment</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100">
                      {filteredOrders.map((order) => (
                        <tr key={order.id} className="hover:bg-zinc-50">
                          <td className="py-3 px-4 font-mono-tabular font-semibold text-zinc-900">
                            {order.orderNumber}
                          </td>
                          <td className="py-3 px-4">
                            <p className="font-medium text-zinc-900">{order.customerName}</p>
                            <p className="text-zinc-500">{order.customerEmail}</p>
                          </td>
                          <td className="py-3 px-4 text-zinc-600">
                            {order.shippingCity}, {order.shippingPostal}
                          </td>
                          <td className="py-3 px-4 font-mono-tabular text-zinc-600">
                            {order.paymentBrand} ···· {order.paymentLast4}
                          </td>
                          <td className="py-3 px-4 font-mono-tabular text-right">
                            {order.itemCount}
                          </td>
                          <td className="py-3 px-4 font-mono-tabular text-right font-semibold text-zinc-900">
                            {formatCurrency(order.totalCents)}
                          </td>
                          <td className="py-3 px-4">
                            <select
                              value={order.status}
                              onChange={(e) =>
                                handleOrderStatusChange(order.id, e.target.value as OrderStatus)
                              }
                              aria-label={`Update status for ${order.orderNumber}`}
                              className="px-2.5 py-1.5 border border-zinc-300 rounded-md bg-white text-xs text-zinc-900 focus:outline-none focus:border-zinc-900"
                            >
                              {ORDER_STATUSES.map((s) => (
                                <option key={s} value={s}>
                                  {s.charAt(0).toUpperCase() + s.slice(1)}
                                </option>
                              ))}
                            </select>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* Inventory Audit Ledger Tab */}
          {activeTab === 'ledger' && (
            <div className="bg-white border border-zinc-200 rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-zinc-200 flex items-center justify-between">
                <h2 className="text-sm font-semibold text-zinc-900">
                  Append-Only Stock Movements
                </h2>
                <span className="font-mono-tabular text-xs text-zinc-500">
                  Last {logs.length} events
                </span>
              </div>

              {logs.length === 0 ? (
                <div className="p-10 text-center text-xs text-zinc-500">
                  No stock movements logged yet.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-zinc-50 text-zinc-500 border-b border-zinc-200">
                      <tr>
                        <th className="py-3 px-4 font-medium">Timestamp</th>
                        <th className="py-3 px-4 font-medium">SKU</th>
                        <th className="py-3 px-4 font-medium">Product</th>
                        <th className="py-3 px-4 font-medium">Reason</th>
                        <th className="py-3 px-4 font-medium text-right">Delta</th>
                        <th className="py-3 px-4 font-medium text-right">Balance</th>
                        <th className="py-3 px-4 font-medium">Reference</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100">
                      {logs.map((entry) => (
                        <tr key={entry.id} className="hover:bg-zinc-50">
                          <td className="py-3 px-4 text-zinc-500 whitespace-nowrap">
                            {formatTimestamp(entry.createdAt)}
                          </td>
                          <td className="py-3 px-4 font-mono-tabular text-zinc-700">
                            {entry.sku}
                          </td>
                          <td className="py-3 px-4 font-medium text-zinc-900">
                            {entry.productName}
                          </td>
                          <td className="py-3 px-4 text-zinc-600 capitalize">
                            {entry.reason.replace('_', ' ')}
                          </td>
                          <td
                            className={`py-3 px-4 font-mono-tabular text-right font-semibold ${
                              entry.delta >= 0 ? 'text-emerald-700' : 'text-red-700'
                            }`}
                          >
                            {entry.delta > 0 ? `+${entry.delta}` : entry.delta}
                          </td>
                          <td className="py-3 px-4 font-mono-tabular text-right text-zinc-700">
                            {entry.previousStock} → {entry.newStock}
                          </td>
                          <td className="py-3 px-4 font-mono-tabular text-zinc-500">
                            {entry.referenceId}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Add / Edit Product Modal */}
      {editorOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-label={editingProduct ? 'Edit Product' : 'Add Product'}
        >
          <div className="bg-white border border-zinc-200 rounded-xl max-w-xl w-full max-h-[90vh] overflow-y-auto">
            <div className="px-6 py-4 border-b border-zinc-200 flex items-center justify-between">
              <h3 className="font-display text-2xl font-semibold text-zinc-900">
                {editingProduct ? `Edit ${editingProduct.name}` : 'Create Catalog Product'}
              </h3>
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                className="p-2 text-zinc-500 hover:text-zinc-900 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveProduct} className="p-6 space-y-4">
              {formError && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800">
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs text-zinc-600 mb-1">SKU</label>
                  <input
                    type="text"
                    required
                    disabled={Boolean(editingProduct)}
                    value={formSku}
                    onChange={(e) => setFormSku(e.target.value.toUpperCase())}
                    className="w-full px-3 py-2 text-sm font-mono-tabular border border-zinc-300 rounded-lg disabled:bg-zinc-100"
                  />
                </div>
                <div>
                  <label className="block text-xs text-zinc-600 mb-1">Category</label>
                  <select
                    value={formCategory}
                    onChange={(e) => setFormCategory(e.target.value as ProductCategory)}
                    className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-lg bg-white"
                  >
                    <option value="Lighting">Lighting</option>
                    <option value="Ceramics">Ceramics</option>
                    <option value="Furniture">Furniture</option>
                    <option value="Objects">Objects</option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs text-zinc-600 mb-1">Product Name</label>
                  <input
                    type="text"
                    required
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs text-zinc-600 mb-1">Price (USD)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="1"
                    required
                    value={formPriceDollars}
                    onChange={(e) => setFormPriceDollars(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono-tabular border border-zinc-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs text-zinc-600 mb-1">Stock Units</label>
                  <input
                    type="number"
                    min="0"
                    required
                    value={formStock}
                    onChange={(e) => setFormStock(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono-tabular border border-zinc-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs text-zinc-600 mb-1">Low-Stock Threshold</label>
                  <input
                    type="number"
                    min="0"
                    required
                    value={formThreshold}
                    onChange={(e) => setFormThreshold(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono-tabular border border-zinc-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs text-zinc-600 mb-1">Edition Label</label>
                  <input
                    type="text"
                    required
                    value={formEdition}
                    onChange={(e) => setFormEdition(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs text-zinc-600 mb-1">Dimensions</label>
                  <input
                    type="text"
                    required
                    value={formDimensions}
                    onChange={(e) => setFormDimensions(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs text-zinc-600 mb-1">Materials</label>
                  <input
                    type="text"
                    required
                    value={formMaterial}
                    onChange={(e) => setFormMaterial(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-lg"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs text-zinc-600 mb-1">
                    Visual Asset Path or Schematic (`svg:brass_shelf`, `svg:acoustic_panel`, `svg:linear_sconce`)
                  </label>
                  <input
                    type="text"
                    required
                    value={formImageUrl}
                    onChange={(e) => setFormImageUrl(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono-tabular border border-zinc-300 rounded-lg"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs text-zinc-600 mb-1">Description</label>
                  <textarea
                    rows={3}
                    required
                    value={formDescription}
                    onChange={(e) => setFormDescription(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="pt-3 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setEditorOpen(false)}
                  className="px-4 py-2 text-xs font-medium border border-zinc-300 rounded-lg text-zinc-700 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingProduct}
                  className="px-5 py-2 text-xs font-medium bg-zinc-900 text-white rounded-lg hover:bg-zinc-800 cursor-pointer"
                >
                  {savingProduct ? 'Saving...' : editingProduct ? 'Save Changes' : 'Create Product'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
