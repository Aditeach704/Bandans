import { useEffect, useMemo, useState } from 'react';
import type {
  AppView,
  CartItem,
  LanguageCode,
  Order,
  Product,
  Review,
  ThemeMode,
  UserProfile,
  UserRole,
} from './types';
import { fetchMe, fetchProducts, fetchReviews, logoutSession } from './utils/api';
import { getCartCount, hydrateCart, setCartItemQuantity, upsertCartItem } from './utils/storeLogic';
import { Header } from './components/Header';
import { Footer } from './components/Footer';
import { HomeView } from './components/HomeView';
import { ProductModal } from './components/ProductModal';
import { CartDrawer } from './components/CartDrawer';
import { FaqView, StoryView } from './components/StoryFaqView';
import { TrackOrderView } from './components/TrackOrderView';
import { AuthView } from './components/AuthView';
import { UserDashboardView } from './components/UserDashboardView';
import { StaffDashboardView } from './components/StaffDashboardView';
import { AdminDashboardView } from './components/AdminDashboardView';

const CART_STORAGE_KEY = 'bandana_cart_v1';
const THEME_STORAGE_KEY = 'bandana_theme_v1';
const LANG_STORAGE_KEY = 'bandana_lang_v1';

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
    return raw === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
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

export default function App() {
  const [view, setView] = useState<AppView>('home');
  const [authInitialRole, setAuthInitialRole] = useState<UserRole>('customer');
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [theme, setTheme] = useState<ThemeMode>(readInitialTheme);
  const [lang, setLang] = useState<LanguageCode>(readInitialLang);
  const [products, setProducts] = useState<Product[]>([]);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [cart, setCart] = useState<CartItem[]>(readInitialCart);
  const [cartOpen, setCartOpen] = useState(false);
  const [cartInitialStep, setCartInitialStep] = useState<'bag' | 'checkout'>('bag');
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [trackedOrderId, setTrackedOrderId] = useState('');
  const [toast, setToast] = useState<{ message: string; isError?: boolean } | null>(null);

  const showToast = (message: string, isError = false) => {
    setToast({ message, isError });
    window.setTimeout(() => {
      setToast((curr) => (curr?.message === message ? null : curr));
    }, 3200);
  };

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
    let active = true;
    Promise.all([fetchProducts(), fetchMe(), fetchReviews().catch(() => [] as Review[])])
      .then(([list, me, revList]) => {
        if (!active) return;
        setProducts(list);
        setCurrentUser(me);
        setReviews(revList);
        setLoadError('');
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(err instanceof Error ? err.message : 'Unable to load the product catalogue.');
      })
      .finally(() => {
        if (active) {
          setLoading(false);
          setAuthChecked(true);
        }
      });
    return () => {
      active = false;
    };
  }, []);

  // Real-time customer reviews via Server-Sent Events
  useEffect(() => {
    let source: EventSource | null = null;
    try {
      source = new EventSource('/api/reviews/stream');
      source.addEventListener('review:created', (event) => {
        try {
          const payload = JSON.parse((event as MessageEvent).data) as { review?: Review };
          if (!payload.review) return;
          const incoming = payload.review;
          setReviews((prev) =>
            prev.some((r) => r.id === incoming.id) ? prev : [incoming, ...prev]
          );
        } catch {
          // Ignore malformed SSE payloads.
        }
      });
      source.addEventListener('review:deleted', (event) => {
        try {
          const payload = JSON.parse((event as MessageEvent).data) as { id?: string };
          if (!payload.id) return;
          setReviews((prev) => prev.filter((r) => r.id !== payload.id));
        } catch {
          // Ignore malformed SSE payloads.
        }
      });
    } catch {
      // EventSource unsupported or unavailable.
    }
    return () => {
      if (source) source.close();
    };
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
    } catch {
      // Ignore storage quota errors in restricted contexts.
    }
  }, [cart]);

  const hydratedCart = useMemo(() => hydrateCart(cart, products), [cart, products]);
  const cartCount = useMemo(() => getCartCount(cart), [cart]);

  const toggleTheme = () => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));

  const handleNavigate = (nextView: AppView) => {
    if (nextView === 'account' && !currentUser) {
      setAuthInitialRole('customer');
      setView('auth');
    } else if (
      nextView === 'staff' &&
      currentUser?.role !== 'staff' &&
      currentUser?.role !== 'admin'
    ) {
      setAuthInitialRole('staff');
      setView('auth');
    } else if (nextView === 'admin' && currentUser?.role !== 'admin') {
      setAuthInitialRole('admin');
      setView('auth');
    } else {
      if (nextView === 'auth') setAuthInitialRole('customer');
      setView(nextView);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenAdmin = () => {
    if (currentUser?.role === 'admin') {
      setView('admin');
    } else {
      setAuthInitialRole('admin');
      setView('auth');
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleAuthenticated = (
    user: UserProfile,
    target?: 'home' | 'account' | 'staff' | 'admin'
  ) => {
    setCurrentUser(user);
    const nextView =
      target || (user.role === 'admin' ? 'admin' : user.role === 'staff' ? 'staff' : 'home');
    setView(nextView);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleLogout = async () => {
    try {
      await logoutSession();
    } catch {
      // Clear local session state even if network request fails.
    }
    setCurrentUser(null);
    setAuthInitialRole('customer');
    setView('home');
    showToast('Signed out successfully.');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleAddToCart = (product: Product, quantity = 1, unitPrice?: number) => {
    setCart((prev) => upsertCartItem(prev, product.id, quantity, unitPrice));
    const suffix = unitPrice !== undefined ? ` (₹${unitPrice})` : '';
    const qtyText = quantity > 1 ? ` × ${quantity}` : '';
    showToast(`Added ${product.name}${qtyText}${suffix} to your bag.`);
  };

  const handleBuyNow = (product: Product, quantity = 1, unitPrice?: number) => {
    setCart((prev) => upsertCartItem(prev, product.id, quantity, unitPrice));
    setCartInitialStep('checkout');
    setCartOpen(true);
  };

  const handleUpdateQty = (productId: string, quantity: number, unitPrice?: number) => {
    setCart((prev) => setCartItemQuantity(prev, productId, quantity, unitPrice));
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
      className={`fixed bottom-5 right-5 z-50 rounded-sm border px-4 py-3 text-xs font-medium shadow-lg animate-rise-in ${
        toast.isError
          ? 'border-[#b3261e]/40 bg-[#fdf2f2] text-[#7a1b16]'
          : 'border-[var(--line-strong)] bg-[var(--bg-surface)] text-[var(--ink-primary)]'
      }`}
    >
      {toast.message}
    </div>
  ) : null;

  // Brief boot check so returning logged-in users don't see a flash of the login gate
  if (!authChecked) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg-page)] text-[var(--ink-primary)]">
        <div className="text-center space-y-2">
          <div className="font-display text-3xl font-semibold tracking-tight">Bandana's®</div>
          <p className="text-xs text-[var(--ink-muted)]">Loading storefront…</p>
        </div>
      </div>
    );
  }

  // Mandatory Auth-First Entry Gate: Sign Up first, then Login, Staff Login, Admin Login
  if (!currentUser) {
    return (
      <div className="min-h-screen bg-[var(--bg-page)] text-[var(--ink-primary)]">
        <AuthView
          standalone
          initialRole={authInitialRole}
          initialUserMode="signup"
          lang={lang}
          theme={theme}
          onChangeLang={setLang}
          onToggleTheme={toggleTheme}
          onAuthenticated={handleAuthenticated}
          onNotify={showToast}
        />
        {toastNode}
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg-page)] text-[var(--ink-primary)]">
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
            onAddToCart={handleAddToCart}
            onSelectProduct={(product) => setSelectedProduct(product)}
            onNavigateStory={() => handleNavigate('story')}
            onNavigateManage={handleOpenAdmin}
            onReviewDeleted={handleReviewDeleted}
            onNotify={showToast}
          />
        )}
        {view === 'story' && <StoryView onExplore={() => handleNavigate('home')} />}
        {view === 'track' && <TrackOrderView initialOrderId={trackedOrderId} />}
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
        {view === 'account' && (
          <UserDashboardView
            user={currentUser}
            onUserUpdated={setCurrentUser}
            onLogout={handleLogout}
            onExplore={() => handleNavigate('home')}
            onTrackOrder={handleTrackOrder}
            onNotify={showToast}
          />
        )}
        {view === 'staff' && (currentUser.role === 'staff' || currentUser.role === 'admin') && (
          <StaffDashboardView
            user={currentUser}
            onUserUpdated={setCurrentUser}
            onLogout={handleLogout}
            onNotify={showToast}
          />
        )}
        {view === 'admin' && currentUser.role === 'admin' && (
          <AdminDashboardView
            user={currentUser}
            products={products}
            onProductsChange={setProducts}
            onUserUpdated={setCurrentUser}
            onNavigateStore={() => handleNavigate('home')}
            onLogout={handleLogout}
            onNotify={showToast}
          />
        )}
      </main>

      <Footer onNavigate={handleNavigate} currentUser={currentUser} lang={lang} />

      <ProductModal
        product={selectedProduct}
        reviews={reviews}
        currentUser={currentUser}
        lang={lang}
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
        currentUser={currentUser}
        lang={lang}
        onClose={() => {
          setCartOpen(false);
          setCartInitialStep('bag');
        }}
        onUpdateQty={handleUpdateQty}
        onClearCart={handleClearCart}
        onOrderPlaced={handleOrderPlaced}
        onTrackOrder={handleTrackOrder}
      />

      {toastNode}
    </div>
  );
}
