import { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { ShoppingBag } from 'lucide-react';
import { AdminDashboardView } from './components/AdminDashboardView';
import { CartDrawer } from './components/CartDrawer';
import { CheckoutModal } from './components/CheckoutModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { OrderHistoryView } from './components/OrderHistoryView';
import { ProductDetailModal } from './components/ProductDetailModal';
import { StorefrontView } from './components/StorefrontView';
import { SEED_CATALOG } from './data/seedCatalog';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
  signInWithGoogle,
  signOutUser,
} from './lib/firebase';
import type { CartEntry, Product, UserPrivateProfile } from './types/store';
import { ADMIN_BOOTSTRAP_EMAIL } from './types/store';

type AppView = 'store' | 'orders' | 'admin';

const GUEST_CART_STORAGE_KEY = 'koro_guest_bag_v1';

function readGuestCart(): CartEntry[] {
  try {
    const raw = localStorage.getItem(GUEST_CART_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as CartEntry[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function StoreApp() {
  const [activeView, setActiveView] = useState<AppView>('store');
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);

  const [liveProducts, setLiveProducts] = useState<Product[]>([]);
  const [loadingCatalog, setLoadingCatalog] = useState(true);

  const [guestCart, setGuestCart] = useState<CartEntry[]>(() => readGuestCart());
  const [userCart, setUserCart] = useState<CartEntry[]>([]);
  const [savedProfile, setSavedProfile] = useState<UserPrivateProfile | null>(null);

  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [cartOpen, setCartOpen] = useState(false);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Auth listener & user profile bootstrap
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      setUser(currentUser);
      if (currentUser) {
        const isBootstrappedAdmin =
          Boolean(currentUser.emailVerified) &&
          currentUser.email === ADMIN_BOOTSTRAP_EMAIL;

        let adminDocExists = false;
        try {
          const adminSnap = await getDoc(doc(db, 'admins', currentUser.uid));
          adminDocExists = adminSnap.exists();
        } catch {
          adminDocExists = false;
        }
        setIsAdmin(isBootstrappedAdmin || adminDocExists);

        // Ensure public user profile exists
        try {
          const userRef = doc(db, 'users', currentUser.uid);
          const userSnap = await getDoc(userRef);
          if (!userSnap.exists()) {
            await setDoc(userRef, {
              uid: currentUser.uid,
              displayName: (currentUser.displayName || 'Studio Member').slice(0, 80),
              role: isBootstrappedAdmin || adminDocExists ? 'admin' : 'customer',
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        } catch {
          // Non-blocking on initial profile sync
        }

        // Load PII-isolated private profile
        try {
          const privSnap = await getDoc(
            doc(db, 'users', currentUser.uid, 'private', 'profile')
          );
          if (privSnap.exists()) {
            setSavedProfile(privSnap.data() as UserPrivateProfile);
          } else {
            setSavedProfile(null);
          }
        } catch {
          setSavedProfile(null);
        }

        // Merge guest cart into Firestore cart if any
        const pendingGuest = readGuestCart();
        if (pendingGuest.length > 0) {
          try {
            const batch = writeBatch(db);
            for (const entry of pendingGuest) {
              const cartRef = doc(db, 'users', currentUser.uid, 'cart', entry.productId);
              batch.set(cartRef, {
                productId: entry.productId,
                quantity: Math.min(99, Math.max(1, entry.quantity)),
                updatedAt: serverTimestamp(),
              });
            }
            await batch.commit();
            localStorage.removeItem(GUEST_CART_STORAGE_KEY);
            setGuestCart([]);
          } catch {
            // Keep guest cart if product missing
          }
        }
      } else {
        setIsAdmin(false);
        setUserCart([]);
        setSavedProfile(null);
      }
      setAuthReady(true);
    });

    return unsubscribe;
  }, []);

  // Real-time Firestore catalog listener
  useEffect(() => {
    const q = query(
      collection(db, 'products'),
      where('status', '==', 'active'),
      limit(60)
    );

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const items: Product[] = snapshot.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<Product, 'id'>),
        }));
        setLiveProducts(items);
        setLoadingCatalog(false);
      },
      (err) => {
        setLoadingCatalog(false);
        handleFirestoreError(err, OperationType.LIST, 'products');
      }
    );

    return unsubscribe;
  }, []);

  // Real-time user cart listener
  useEffect(() => {
    if (!authReady || !user) return;
    const path = `users/${user.uid}/cart`;
    const unsubscribe = onSnapshot(
      query(collection(db, 'users', user.uid, 'cart'), limit(50)),
      (snapshot) => {
        setUserCart(
          snapshot.docs.map((d) => d.data() as CartEntry)
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, path)
    );
    return unsubscribe;
  }, [authReady, user]);

  const isPreviewCatalog = !loadingCatalog && liveProducts.length === 0;
  const catalogProducts: Product[] = useMemo(() => {
    if (liveProducts.length > 0) return liveProducts;
    if (loadingCatalog) return [];
    return SEED_CATALOG;
  }, [liveProducts, loadingCatalog]);

  const productsById = useMemo(() => {
    const map = new Map<string, Product>();
    for (const p of catalogProducts) {
      map.set(p.id, p);
    }
    return map;
  }, [catalogProducts]);

  const activeCart = user ? userCart : guestCart;
  const bagCount = useMemo(
    () => activeCart.reduce((sum, item) => sum + item.quantity, 0),
    [activeCart]
  );

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    window.setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 3200);
  }, []);

  const handleSignIn = async () => {
    try {
      await signInWithGoogle();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Sign-in cancelled.');
    }
  };

  const handleAddToCart = async (product: Product, quantity = 1) => {
    if (product.stock <= 0) return;

    if (isPreviewCatalog) {
      // Guest preview mode before admin publishes live Firestore catalog
      setGuestCart((prev) => {
        const existing = prev.find((i) => i.productId === product.id);
        const nextQty = Math.min(product.stock, (existing?.quantity || 0) + quantity);
        const updated = existing
          ? prev.map((i) =>
              i.productId === product.id ? { ...i, quantity: nextQty } : i
            )
          : [...prev, { productId: product.id, quantity: nextQty }];
        localStorage.setItem(GUEST_CART_STORAGE_KEY, JSON.stringify(updated));
        return updated;
      });
      setCartOpen(true);
      return;
    }

    if (!user) {
      setGuestCart((prev) => {
        const existing = prev.find((i) => i.productId === product.id);
        const nextQty = Math.min(product.stock, (existing?.quantity || 0) + quantity);
        const updated = existing
          ? prev.map((i) =>
              i.productId === product.id ? { ...i, quantity: nextQty } : i
            )
          : [...prev, { productId: product.id, quantity: nextQty }];
        localStorage.setItem(GUEST_CART_STORAGE_KEY, JSON.stringify(updated));
        return updated;
      });
      setCartOpen(true);
      return;
    }

    const existing = userCart.find((i) => i.productId === product.id);
    const nextQty = Math.min(product.stock, (existing?.quantity || 0) + quantity);
    const cartPath = `users/${user.uid}/cart/${product.id}`;
    try {
      await setDoc(doc(db, 'users', user.uid, 'cart', product.id), {
        productId: product.id,
        quantity: nextQty,
        updatedAt: serverTimestamp(),
      });
      setCartOpen(true);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, cartPath);
    }
  };

  const handleUpdateCartQty = async (productId: string, quantity: number) => {
    if (quantity <= 0) {
      await handleRemoveFromCart(productId);
      return;
    }

    if (!user || isPreviewCatalog) {
      setGuestCart((prev) => {
        const updated = prev.map((i) =>
          i.productId === productId ? { ...i, quantity } : i
        );
        localStorage.setItem(GUEST_CART_STORAGE_KEY, JSON.stringify(updated));
        return updated;
      });
      return;
    }

    try {
      await setDoc(doc(db, 'users', user.uid, 'cart', productId), {
        productId,
        quantity,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}/cart/${productId}`);
    }
  };

  const handleRemoveFromCart = async (productId: string) => {
    if (!user || isPreviewCatalog) {
      setGuestCart((prev) => {
        const updated = prev.filter((i) => i.productId !== productId);
        localStorage.setItem(GUEST_CART_STORAGE_KEY, JSON.stringify(updated));
        return updated;
      });
      return;
    }

    try {
      await deleteDoc(doc(db, 'users', user.uid, 'cart', productId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `users/${user.uid}/cart/${productId}`);
    }
  };

  const handleClearCartAfterOrder = async () => {
    if (!user) {
      localStorage.removeItem(GUEST_CART_STORAGE_KEY);
      setGuestCart([]);
      return;
    }
    const batch = writeBatch(db);
    for (const entry of userCart) {
      batch.delete(doc(db, 'users', user.uid, 'cart', entry.productId));
    }
    await batch.commit();
  };

  const handleProceedToCheckout = () => {
    if (isPreviewCatalog) {
      showToast('Sign in as Admin and publish the studio catalog to process live checkouts.');
      setCartOpen(false);
      setActiveView('admin');
      return;
    }
    setCartOpen(false);
    setCheckoutOpen(true);
  };

  return (
    <div className="min-h-screen bg-[#FAFAFA] text-zinc-900">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-zinc-200">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single text element wordmark */}
          <button
            type="button"
            onClick={() => setActiveView('store')}
            className="font-display text-2xl font-bold tracking-tight text-zinc-900 whitespace-nowrap shrink-0 cursor-pointer"
          >
            KŌRŌ STUDIO
          </button>

          {/* Zone 2: 4-5 concise single-line text nav links */}
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-zinc-600">
            <button
              type="button"
              onClick={() => setActiveView('store')}
              className={`hover:text-zinc-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeView === 'store' ? 'text-zinc-900 underline' : ''
              }`}
            >
              Catalog
            </button>
            <button
              type="button"
              onClick={() => setActiveView('orders')}
              className={`hover:text-zinc-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeView === 'orders' ? 'text-zinc-900 underline' : ''
              }`}
            >
              Orders
            </button>
            <button
              type="button"
              onClick={() => setActiveView('admin')}
              className={`hover:text-zinc-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeView === 'admin' ? 'text-zinc-900 underline' : ''
              }`}
            >
              Admin
            </button>
            {user ? (
              <button
                type="button"
                onClick={() => signOutUser()}
                className="hover:text-zinc-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Sign Out
              </button>
            ) : (
              <button
                type="button"
                onClick={handleSignIn}
                className="hover:text-zinc-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Sign In
              </button>
            )}
          </nav>

          {/* Zone 3: 1 primary action */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => setCartOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-zinc-900 text-white rounded-lg hover:bg-zinc-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              <span className="font-mono-tabular">Bag ({bagCount})</span>
            </button>
          </div>
        </div>

        {/* Mobile single-row nav fallback */}
        <div className="md:hidden border-t border-zinc-100 px-6 py-2 flex items-center justify-between text-xs font-medium text-zinc-600">
          <button type="button" onClick={() => setActiveView('store')} className="whitespace-nowrap shrink-0">
            Catalog
          </button>
          <button type="button" onClick={() => setActiveView('orders')} className="whitespace-nowrap shrink-0">
            Orders
          </button>
          <button type="button" onClick={() => setActiveView('admin')} className="whitespace-nowrap shrink-0">
            Admin
          </button>
          {user ? (
            <button type="button" onClick={() => signOutUser()} className="whitespace-nowrap shrink-0">
              Sign Out
            </button>
          ) : (
            <button type="button" onClick={handleSignIn} className="whitespace-nowrap shrink-0">
              Sign In
            </button>
          )}
        </div>
      </header>

      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 max-w-sm bg-zinc-900 text-white text-xs px-4 py-3 rounded-lg shadow-lg">
          {toastMessage}
        </div>
      )}

      <main>
        {activeView === 'store' && (
          <StorefrontView
            products={catalogProducts}
            loadingCatalog={loadingCatalog}
            isPreviewCatalog={isPreviewCatalog}
            cartItems={activeCart}
            onSelectProduct={setSelectedProduct}
            onQuickAdd={(product) => handleAddToCart(product, 1)}
            onNavigateOrders={() => setActiveView('orders')}
            onNavigateAdmin={() => setActiveView('admin')}
          />
        )}

        {activeView === 'orders' && (
          <OrderHistoryView
            user={user}
            authReady={authReady}
            onSignIn={handleSignIn}
            onReturnToCatalog={() => setActiveView('store')}
          />
        )}

        {activeView === 'admin' && (
          <AdminDashboardView
            user={user}
            authReady={authReady}
            isAdmin={isAdmin}
            onSignIn={handleSignIn}
            onReturnToStore={() => setActiveView('store')}
          />
        )}
      </main>

      <ProductDetailModal
        product={selectedProduct}
        onClose={() => setSelectedProduct(null)}
        onAddToCart={handleAddToCart}
        cartQuantity={
          selectedProduct
            ? activeCart.find((i) => i.productId === selectedProduct.id)?.quantity || 0
            : 0
        }
      />

      <CartDrawer
        isOpen={cartOpen}
        onClose={() => setCartOpen(false)}
        cartItems={activeCart}
        productsById={productsById}
        onUpdateQty={handleUpdateCartQty}
        onRemoveItem={handleRemoveFromCart}
        onProceedToCheckout={handleProceedToCheckout}
      />

      <CheckoutModal
        isOpen={checkoutOpen}
        onClose={() => setCheckoutOpen(false)}
        user={user}
        onSignIn={handleSignIn}
        cartItems={activeCart}
        productsById={productsById}
        savedProfile={savedProfile}
        onOrderCompleted={(_orderId, orderNumber) => {
          showToast(`Order ${orderNumber} confirmed.`);
        }}
        onClearCartAfterOrder={handleClearCartAfterOrder}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <StoreApp />
    </ErrorBoundary>
  );
}
