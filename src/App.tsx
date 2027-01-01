import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { SEED_PRODUCTS } from './data/seedCatalog';
import type {
  AppView,
  CartItem,
  Coupon,
  CustomerNotification,
  FestivalBanner,
  LanguageCode,
  Order,
  Product,
  Review,
  ThemeMode,
  UserProfile,
  UserRole,
} from './types';
import {
  DEFAULT_FESTIVAL_BANNER,
  fetchCoupons,
  fetchFestivalBanner,
  fetchMe,
  fetchMyCustomerNotifications,
  fetchProducts,
  logoutSession,
  markCustomerNotificationsRead,
  openSafeEventSource,
  updateMyWishlist,
} from './utils/api';
import {
  formatDukandarQuantity,
  getCartCount,
  hydrateCart,
  isDukandarRole,
  normalizeCartForRole,
  setCartItemQuantity,
  upsertCartItem,
} from './utils/storeLogic';
import { Header } from './components/Header';
import { Footer } from './components/Footer';
import { HomeView } from './components/HomeView';
import { ProductModal } from './components/ProductModal';
import { CartDrawer } from './components/CartDrawer';
import { InvoiceModal } from './components/InvoiceModal';
const StoryView = lazy(() =>
  import('./components/StoryFaqView').then((m) => ({ default: m.StoryView }))
);
const FaqView = lazy(() =>
  import('./components/StoryFaqView').then((m) => ({ default: m.FaqView }))
);
const TrackOrderView = lazy(() =>
  import('./components/TrackOrderView').then((m) => ({ default: m.TrackOrderView }))
);
const AuthView = lazy(() =>
  import('./components/AuthView').then((m) => ({ default: m.AuthView }))
);
const UserDashboardView = lazy(() =>
  import('./components/UserDashboardView').then((m) => ({ default: m.UserDashboardView }))
);
const StaffDashboardView = lazy(() =>
  import('./components/StaffDashboardView').then((m) => ({ default: m.StaffDashboardView }))
);
const AdminDashboardView = lazy(() =>
  import('./components/AdminDashboardView').then((m) => ({ default: m.AdminDashboardView }))
);
import { OfflineIndicator } from './components/InstallAppControls';
import { GeminiAssistantWidget } from './components/GeminiAssistantWidget';

const CART_STORAGE_KEY = 'bandana_cart_v1';
const THEME_STORAGE_KEY = 'bandana_theme_v2';
const LANG_STORAGE_KEY = 'bandana_lang_v1';
const WISHLIST_STORAGE_KEY = 'bandana_wishlist_v1';
const RECENT_STORAGE_KEY = 'bandana_recent_v1';

function readInitialStringArray(key: string): string[] {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function readInitialCart(): CartItem[] {
  try {
    const raw = window.localStorage.getItem(CART_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function readInitialTheme(): ThemeMode {
  try {
    const raw = window.localStorage.getItem(THEME_STORAGE_KEY);
    return raw === 'light' ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
}

function readInitialLang(): LanguageCode {
  try {
    const raw = window.localStorage.getItem(LANG_STORAGE_KEY);
    if (raw === 'bn' || raw === 'hi' || raw === 'en') return raw;
    return 'en';
  } catch {
    return 'en';
  }
}

function resolveRouteFromPath(pathname: string): {
  view: AppView;
  lockedRole?: 'staff' | 'admin';
  initialRole?: UserRole;
} {
  const clean = pathname.replace(/\/+$/, '') || '/';
  if (clean === '/staff-login') return { view: 'auth', lockedRole: 'staff' };
  if (clean === '/admin-login') return { view: 'auth', lockedRole: 'admin' };
  if (clean === '/dukan-login') return { view: 'auth', initialRole: 'dukandar' };
  return { view: 'home' };
}

function pushPath(pathname: string) {
  if (window.location.pathname !== pathname) {
    window.history.pushState({}, '', pathname);
  }
}

export default function App() {
  const initialRoute = resolveRouteFromPath(window.location.pathname);
  const [view, setView] = useState<AppView>(initialRoute.view);
  const [lockedAuthRole, setLockedAuthRole] = useState<'staff' | 'admin' | undefined>(
    initialRoute.lockedRole
  );
  const [authInitialRole, setAuthInitialRole] = useState<UserRole>(
    initialRoute.lockedRole || initialRoute.initialRole || 'customer'
  );
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [theme, setTheme] = useState<ThemeMode>(readInitialTheme);
  const [lang, setLang] = useState<LanguageCode>(readInitialLang);
  const [products, setProducts] = useState<Product[]>(() => SEED_PRODUCTS.map((p) => ({ ...p })));
  const [reviews, setReviews] = useState<Review[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [cart, setCart] = useState<CartItem[]>(readInitialCart);
  const [cartOpen, setCartOpen] = useState(false);
  const [cartInitialStep, setCartInitialStep] = useState<'bag' | 'checkout'>('bag');
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [trackedOrderId, setTrackedOrderId] = useState('');
  const [invoiceOrder, setInvoiceOrder] = useState<Order | null>(null);
  const [wishlist, setWishlist] = useState<string[]>(() => readInitialStringArray(WISHLIST_STORAGE_KEY));
  const [recentlyViewed, setRecentlyViewed] = useState<string[]>(() => readInitialStringArray(RECENT_STORAGE_KEY));
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [festivalBanner, setFestivalBanner] = useState<FestivalBanner>(DEFAULT_FESTIVAL_BANNER);
  const [customerNotifications, setCustomerNotifications] = useState<CustomerNotification[]>([]);
  const [toast, setToast] = useState<{ message: string; isError?: boolean } | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = (message: string, isError = false) => {
    setToast({ message, isError });
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 3000);
  };

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!cartOpen && !selectedProduct && !invoiceOrder) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [cartOpen, selectedProduct, invoiceOrder]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage quota errors in restricted contexts.
    }
  }, [theme]);

  useEffect(() => {
    document.documentElement.lang = lang;
    try {
      window.localStorage.setItem(LANG_STORAGE_KEY, lang);
    } catch {
      // Ignore storage quota errors in restricted contexts.
    }
  }, [lang]);

  useEffect(() => {
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', theme === 'dark' ? '#200410' : '#ffffff');
    }
  }, [theme]);

  useEffect(() => {
    let active = true;
    fetchProducts()
      .then((list) => {
        if (!active) return;
        if (Array.isArray(list) && list.length > 0) {
          setProducts(list);
        }
        setLoadError('');
      })
      .catch(() => {
        // Keep starter catalog displayed immediately if Firestore is unreachable.
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    fetchMe()
      .then((me) => {
        if (!active) return;
        setCurrentUser(me);
        if (me?.wishlist && Array.isArray(me.wishlist)) {
          setWishlist((prev) => Array.from(new Set([...me.wishlist!, ...prev])));
        }
        const route = resolveRouteFromPath(window.location.pathname);
        if (route.lockedRole === 'admin' && me?.role === 'admin') {
          setView('admin');
          setLockedAuthRole(undefined);
        } else if (route.lockedRole === 'staff' && (me?.role === 'staff' || me?.role === 'admin')) {
          setView('staff');
          setLockedAuthRole(undefined);
        }
      })
      .finally(() => {
        if (active) setAuthChecked(true);
      });

    fetchCoupons()
      .then((couponList) => {
        if (active && Array.isArray(couponList)) setCoupons(couponList);
      })
      .catch(() => {});

    fetchFestivalBanner()
      .then((bannerData) => {
        if (active && bannerData) setFestivalBanner(bannerData);
      })
      .catch(() => {});
    const onPopState = () => {
      const route = resolveRouteFromPath(window.location.pathname);
      setView(route.view);
      setLockedAuthRole(route.lockedRole);
      setAuthInitialRole(route.lockedRole || route.initialRole || 'customer');
    };
    window.addEventListener('popstate', onPopState);
    return () => {
      active = false;
      window.removeEventListener('popstate', onPopState);
    };
  }, []);

  // Real-time customer reviews via Server-Sent Events (probes Content-Type first)
  useEffect(() => {
    return openSafeEventSource('/api/reviews/stream', {
      'review:created': (event) => {
        try {
          const payload = JSON.parse(event.data) as { review?: Review };
          if (!payload.review) return;
          const incoming = payload.review;
          setReviews((prev) => {
            if (prev.some((r) => r.id === incoming.id)) return prev;
            return [incoming, ...prev].sort((a, b) =>
              (b.createdAt || '').localeCompare(a.createdAt || '')
            );
          });
        } catch {
          // Ignore malformed SSE payloads.
        }
      },
      'review:deleted': (event) => {
        try {
          const payload = JSON.parse(event.data) as { id?: string };
          if (!payload.id) return;
          setReviews((prev) => prev.filter((r) => r.id !== payload.id));
        } catch {
          // Ignore malformed SSE payloads.
        }
      },
    });
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
    } catch {
      // Ignore storage quota errors in restricted contexts.
    }
  }, [cart]);

  useEffect(() => {
    try {
      window.localStorage.setItem(WISHLIST_STORAGE_KEY, JSON.stringify(wishlist));
    } catch {
      // Ignore storage quota errors in restricted contexts.
    }
  }, [wishlist]);

  useEffect(() => {
    try {
      window.localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(recentlyViewed));
    } catch {
      // Ignore storage quota errors in restricted contexts.
    }
  }, [recentlyViewed]);

  // Load & stream live customer order status alerts (Packed / Out for delivery / Delivered)
  useEffect(() => {
    if (!currentUser) {
      setCustomerNotifications([]);
      return;
    }
    let initialLoaded = false;
    const seenIds = new Set<string>();
    fetchMyCustomerNotifications()
      .then((list) => {
        list.forEach((n) => seenIds.add(n.id));
        setCustomerNotifications(list);
        initialLoaded = true;
      })
      .catch(() => {
        initialLoaded = true;
      });

    return openSafeEventSource('/api/customer/notifications/stream', {
      'customer_notification:created': (event) => {
        try {
          const payload = JSON.parse(event.data) as { notification?: CustomerNotification };
          const incoming = payload.notification;
          if (!incoming) return;
          const isNew = initialLoaded && !seenIds.has(incoming.id) && !incoming.read;
          seenIds.add(incoming.id);
          setCustomerNotifications((prev) =>
            prev.some((n) => n.id === incoming.id) ? prev : [incoming, ...prev]
          );
          if (isNew) {
            showToast(incoming.message);
          }
        } catch {
          // Ignore malformed event.
        }
      },
    });
  }, [currentUser?.id]);

  const hydratedCart = useMemo(
    () => hydrateCart(cart, products, currentUser?.role),
    [cart, products, currentUser?.role]
  );

  useEffect(() => {
    if (products.length === 0) return;
    setCart((prev) => {
      const next = normalizeCartForRole(prev, products, currentUser?.role);
      const changed =
        next.length !== prev.length ||
        next.some((item, idx) => item.quantity !== prev[idx]?.quantity);
      return changed ? next : prev;
    });
  }, [currentUser?.role, products]);
  const cartCount = useMemo(() => getCartCount(cart), [cart]);

  const toggleTheme = () => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));

  const handleNavigate = (nextView: AppView) => {
    if (nextView === 'account' && !currentUser) {
      setCartInitialStep('bag');
      setCartOpen(true);
      return;
    }
    if (
      nextView === 'staff' &&
      currentUser?.role !== 'staff' &&
      currentUser?.role !== 'admin'
    ) {
      setLockedAuthRole('staff');
      setAuthInitialRole('staff');
      setView('auth');
      pushPath('/staff-login');
    } else if (nextView === 'admin' && currentUser?.role !== 'admin') {
      setLockedAuthRole('admin');
      setAuthInitialRole('admin');
      setView('auth');
      pushPath('/admin-login');
    } else {
      setLockedAuthRole(undefined);
      if (nextView === 'auth') setAuthInitialRole('customer');
      setView(nextView);
      if (window.location.pathname === '/staff-login' || window.location.pathname === '/admin-login') {
        pushPath('/');
      }
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenAdmin = () => {
    if (currentUser?.role === 'admin') {
      setLockedAuthRole(undefined);
      setView('admin');
      pushPath('/');
    } else {
      setLockedAuthRole('admin');
      setAuthInitialRole('admin');
      setView('auth');
      pushPath('/admin-login');
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleAuthenticated = (
    user: UserProfile,
    target?: 'home' | 'account' | 'staff' | 'admin'
  ) => {
    setCurrentUser(user);
    setLockedAuthRole(undefined);
    const nextView =
      target || (user.role === 'admin' ? 'admin' : user.role === 'staff' ? 'staff' : 'home');
    setView(nextView);
    pushPath('/');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleLogout = async () => {
    try {
      await logoutSession();
    } catch {
      // Clear local session state even if network request fails.
    }
    setCurrentUser(null);
    setLockedAuthRole(undefined);
    setAuthInitialRole('customer');
    setView('home');
    pushPath('/');
    showToast('Signed out successfully.');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleAddToCart = (product: Product, quantity = 1, unitPrice?: number) => {
    setCart((prev) => upsertCartItem(prev, product.id, quantity, unitPrice, product, currentUser?.role));
    const isDukan = isDukandarRole(currentUser?.role);
    const suffix = unitPrice !== undefined && !isDukan ? ` (₹${unitPrice})` : '';
    const qtyText = isDukan
      ? ` — ${formatDukandarQuantity(quantity, product)}`
      : quantity > 1
      ? ` × ${quantity}`
      : '';
    showToast(`Added ${product.name}${qtyText}${suffix} to your bag.`);
  };

  const handleBuyNow = (product: Product, quantity = 1, unitPrice?: number) => {
    setCart((prev) => upsertCartItem(prev, product.id, quantity, unitPrice, product, currentUser?.role));
    setCartInitialStep('checkout');
    setCartOpen(true);
  };

  const handleReorderOrder = (order: Order) => {
    const productMap = new Map(products.map((p) => [p.id, p]));
    let addedCount = 0;
    setCart((prev) => {
      let next = prev;
      for (const item of order.items) {
        if (item.isFreeGift || item.productId.startsWith('gift::')) continue;
        const [rawId, priceSuffix] = item.productId.split('::');
        const prod = productMap.get(rawId);
        if (!prod) continue;
        const rawVariant = priceSuffix
          ? Number(priceSuffix)
          : item.baseUnitPrice ?? item.unitPrice ?? prod.price;
        const allowed = Array.isArray(prod.priceOptions) && prod.priceOptions.length > 0
          ? prod.priceOptions
          : [prod.price];
        const unitPrice = allowed.includes(rawVariant) ? rawVariant : allowed[0];
        next = upsertCartItem(next, prod.id, item.quantity, unitPrice, prod, currentUser?.role);
        addedCount += item.quantity;
      }
      return next;
    });
    if (addedCount > 0) {
      setCartInitialStep('bag');
      setCartOpen(true);
      showToast(`Reordered ${addedCount} item(s) from ${order.id}.`);
    } else {
      showToast('Items from that order are no longer in the catalog.', true);
    }
  };

  const handleUpdateQty = (productId: string, quantity: number, unitPrice?: number) => {
    const product = products.find((p) => p.id === productId);
    setCart((prev) => setCartItemQuantity(prev, productId, quantity, unitPrice, product, currentUser?.role));
  };

  const handleClearCart = () => setCart([]);

  const handleOrderPlaced = (order: Order) => {
    setTrackedOrderId(order.id);
    showToast(`Order ${order.id} confirmed.`);
  };

  const handleTrackOrder = (orderId: string) => {
    setTrackedOrderId(orderId);
    handleNavigate('track');
  };

  const handleSelectProduct = (product: Product) => {
    setSelectedProduct(product);
    setRecentlyViewed((prev) => [product.id, ...prev.filter((id) => id !== product.id)].slice(0, 6));
  };

  const handleToggleWishlist = (productId: string) => {
    const exists = wishlist.includes(productId);
    const next = exists ? wishlist.filter((id) => id !== productId) : [productId, ...wishlist];
    setWishlist(next);
    showToast(exists ? 'Removed from favorites.' : 'Saved to favorites.');
    if (currentUser) {
      updateMyWishlist(next)
        .then((updated) => setCurrentUser(updated))
        .catch(() => {
          // Keep local wishlist even if sync temporarily fails.
        });
    }
  };

  const handleMarkCustomerAlertsRead = async () => {
    try {
      await markCustomerNotificationsRead();
      setCustomerNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
      showToast('Order updates marked as read.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not mark updates read.', true);
    }
  };

  const handleReviewAdded = (review: Review) => {
    setReviews((prev) => (prev.some((r) => r.id === review.id) ? prev : [review, ...prev]));
  };

  const handleReviewDeleted = (reviewId: string) => {
    setReviews((prev) => prev.filter((r) => r.id !== reviewId));
  };

  const toastNode = toast ? (
    <div
      role="status"
      aria-live="polite"
      className={`fixed bottom-20 right-5 z-50 rounded-sm border px-4 py-3 text-xs font-medium shadow-lg animate-rise-in ${
        toast.isError
          ? 'border-[#b3261e]/40 bg-[#fdf2f2] text-[#7a1b16]'
          : 'border-[var(--line-strong)] bg-[var(--bg-surface)] text-[var(--ink-primary)]'
      }`}
    >
      {toast.message}
    </div>
  ) : null;

  // Only wait for auth check on dedicated /staff-login or /admin-login routes;
  // render the storefront immediately with all 9 core products.
  if (!authChecked && view === 'auth' && lockedAuthRole) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg-page)] text-[var(--ink-primary)]">
        <div className="text-center space-y-2">
          <div className="font-display text-3xl font-semibold tracking-tight">Bandana's®</div>
          <p className="text-xs text-[var(--ink-muted)]">Checking session…</p>
        </div>
      </div>
    );
  }

  // Dedicated /staff-login and /admin-login routes (only shown on those URLs)
  if (view === 'auth' && lockedAuthRole) {
    return (
      <div className="min-h-screen bg-[var(--bg-page)] text-[var(--ink-primary)]">
        <Suspense
          fallback={
            <div className="flex min-h-screen items-center justify-center text-xs text-[var(--ink-muted)]">
              Loading sign-in…
            </div>
          }
        >
          <AuthView
            key={lockedAuthRole}
            standalone
            initialRole={lockedAuthRole}
            lockedRole={lockedAuthRole}
            lang={lang}
            theme={theme}
            onChangeLang={setLang}
            onToggleTheme={toggleTheme}
            onBackHome={() => {
              setLockedAuthRole(undefined);
              setView('home');
              pushPath('/');
            }}
            onAuthenticated={handleAuthenticated}
            onNotify={showToast}
          />
        </Suspense>
        <GeminiAssistantWidget lang={lang} products={products} />
        {toastNode}
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg-page)] text-[var(--ink-primary)]">
      <div className={`flex min-h-screen flex-col ${invoiceOrder ? 'print:hidden' : ''}`}>
        <Header
          activeView={view}
          cartCount={cartCount}
          currentUser={currentUser}
          lang={lang}
          theme={theme}
          onChangeLang={setLang}
          onToggleTheme={toggleTheme}
          onNavigate={handleNavigate}
          onOpenCart={() => {
            setCartInitialStep('bag');
            setCartOpen(true);
          }}
        />

        <main className="flex-1">
          {view === 'home' && (
            <HomeView
              products={products}
              reviews={reviews}
              currentUser={currentUser}
              lang={lang}
              loading={loading}
              loadError={loadError}
              wishlist={wishlist}
              recentlyViewed={recentlyViewed}
              festivalBanner={festivalBanner}
              onToggleWishlist={handleToggleWishlist}
              onAddToCart={handleAddToCart}
              onSelectProduct={handleSelectProduct}
              onNavigateStory={() => handleNavigate('story')}
              onNavigateManage={handleOpenAdmin}
              onReviewDeleted={handleReviewDeleted}
              onNotify={showToast}
            />
          )}
          <Suspense
            fallback={
              <div className="mx-auto max-w-6xl px-5 py-20 text-center text-sm text-[var(--ink-muted)]">
                Loading…
              </div>
            }
          >
            {view === 'story' && <StoryView onExplore={() => handleNavigate('home')} />}
            {view === 'track' && (
              <TrackOrderView
                initialOrderId={trackedOrderId}
                currentUser={currentUser}
                onOpenInvoice={setInvoiceOrder}
                onNotify={showToast}
              />
            )}
            {view === 'faq' && (
              <FaqView
                onTrackOrder={() => handleNavigate('track')}
                onOpenManage={handleOpenAdmin}
              />
            )}
            {view === 'auth' && (
              <AuthView
                key={authInitialRole}
                initialRole={authInitialRole}
                lang={lang}
                theme={theme}
                onChangeLang={setLang}
                onToggleTheme={toggleTheme}
                onAuthenticated={handleAuthenticated}
                onNotify={showToast}
              />
            )}
            {view === 'account' && currentUser && (
              <UserDashboardView
                user={currentUser}
                products={products}
                wishlist={wishlist}
                notifications={customerNotifications}
                onMarkNotificationsRead={handleMarkCustomerAlertsRead}
                onToggleWishlist={handleToggleWishlist}
                onSelectProduct={handleSelectProduct}
                onAddToCart={handleAddToCart}
                onReorderOrder={handleReorderOrder}
                onOpenInvoice={setInvoiceOrder}
                onUserUpdated={setCurrentUser}
                onLogout={handleLogout}
                onExplore={() => handleNavigate('home')}
                onTrackOrder={handleTrackOrder}
                onNotify={showToast}
              />
            )}
            {view === 'staff' &&
              currentUser &&
              (currentUser.role === 'staff' || currentUser.role === 'admin') && (
                <StaffDashboardView
                  user={currentUser}
                  onOpenInvoice={setInvoiceOrder}
                  onUserUpdated={setCurrentUser}
                  onLogout={handleLogout}
                  onNotify={showToast}
                />
              )}
            {view === 'admin' && currentUser?.role === 'admin' && (
              <AdminDashboardView
                user={currentUser}
                products={products}
                coupons={coupons}
                festivalBanner={festivalBanner}
                onFestivalBannerChange={setFestivalBanner}
                onCouponsChange={setCoupons}
                onProductsChange={setProducts}
                onOpenInvoice={setInvoiceOrder}
                onUserUpdated={setCurrentUser}
                onNavigateStore={() => handleNavigate('home')}
                onLogout={handleLogout}
                onNotify={showToast}
              />
            )}
          </Suspense>
        </main>

        <Footer onNavigate={handleNavigate} currentUser={currentUser} lang={lang} />
      </div>

      <ProductModal
        product={selectedProduct}
        allProducts={products}
        reviews={reviews}
        currentUser={currentUser}
        lang={lang}
        wishlist={wishlist}
        onToggleWishlist={handleToggleWishlist}
        onSelectProduct={handleSelectProduct}
        onClose={() => setSelectedProduct(null)}
        onAddToCart={handleAddToCart}
        onBuyNow={handleBuyNow}
        onOpenManagePhoto={handleOpenAdmin}
        onReviewAdded={handleReviewAdded}
        onReviewDeleted={handleReviewDeleted}
        onNotify={showToast}
      />

      <CartDrawer
        open={cartOpen}
        initialStep={cartInitialStep}
        lines={hydratedCart}
        allProducts={products}
        coupons={coupons}
        currentUser={currentUser}
        lang={lang}
        onAddToCart={handleAddToCart}
        onClose={() => {
          setCartOpen(false);
          setCartInitialStep('bag');
        }}
        onUpdateQty={handleUpdateQty}
        onClearCart={handleClearCart}
        onAuthenticated={(user) => {
          setCurrentUser(user);
          if (user.wishlist && user.wishlist.length > 0) {
            setWishlist((prev) => Array.from(new Set([...user.wishlist!, ...prev])));
          }
          showToast(`Welcome, ${user.name}!`);
        }}
        onOrderPlaced={(order, updatedUser) => {
          if (updatedUser) setCurrentUser(updatedUser);
          handleOrderPlaced(order);
        }}
        onOpenInvoice={setInvoiceOrder}
        onTrackOrder={handleTrackOrder}
      />

      <InvoiceModal order={invoiceOrder} onClose={() => setInvoiceOrder(null)} />

      <OfflineIndicator />

      <GeminiAssistantWidget
        lang={lang}
        products={products}
        hidden={Boolean(cartOpen || selectedProduct || invoiceOrder)}
      />

      <div className="print:hidden">{toastNode}</div>
    </div>
  );
}
