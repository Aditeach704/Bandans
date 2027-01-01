import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Bell,
  Check,
  CheckCircle2,
  Clock,
  Heart,
  MapPin,
  Search,
  Sparkles,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import type {
  FestivalBanner,
  LanguageCode,
  Product,
  ProductCategory,
  Review,
  UserProfile,
} from '../types';
import {
  BULK_SHORTCUTS,
  DELIVERY_PROMISE,
  filterProducts,
  formatDukandarUnitShort,
  formatDukandarUnitWord,
  formatINR,
  formatProductPriceDisplay,
  getAllowedPrices,
  getCategoryLabel,
  getDukandarPackConfig,
  getDukandarPrice,
  getDukandarQuickQuantities,
  isDukandarRole,
  LOW_STOCK_THRESHOLD,
} from '../utils/storeLogic';
import { TRANSLATIONS } from '../utils/i18n';
import { deleteReview } from '../utils/api';
import { checkPinDelivery, EXPRESS_48H_PINS, type PinCheckResult } from '../utils/operationsLogic';
import { ProductArtwork } from './ProductArtwork';

const HERO_IMG = '/src/assets/images/hero_incense_ritual_1798201653836.jpg';
const DHUNO_IMG = '/src/assets/images/editorial_dhuno_brass_1798201654224.jpg';
const STICKS_IMG = '/src/assets/images/editorial_craft_sticks_1798201653505.jpg';
const DHOOP_IMG = '/src/assets/images/editorial_dhoop_puja_1798201654592.jpg';

type CatalogFilter = ProductCategory | 'all' | 'favorites';
const CATEGORIES: CatalogFilter[] = ['all', 'agarbatti', 'dhoop', 'dhuno', 'puja', 'favorites'];

interface HomeViewProps {
  products: Product[];
  reviews: Review[];
  currentUser: UserProfile | null;
  lang: LanguageCode;
  loading: boolean;
  loadError: string;
  wishlist: string[];
  recentlyViewed: string[];
  festivalBanner?: FestivalBanner;
  onToggleWishlist: (productId: string) => void;
  onAddToCart: (product: Product, quantity: number, unitPrice: number) => void;
  onSelectProduct: (product: Product) => void;
  onNavigateStory: () => void;
  onNavigateManage: () => void;
  onReviewDeleted: (id: string) => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export function HomeView({
  products,
  reviews,
  currentUser,
  lang,
  loading,
  loadError,
  wishlist,
  recentlyViewed,
  festivalBanner,
  onToggleWishlist,
  onAddToCart,
  onSelectProduct,
  onNavigateStory,
  onNavigateManage,
  onReviewDeleted,
  onNotify,
}: HomeViewProps) {
  const t = TRANSLATIONS[lang];
  const isDukandar = isDukandarRole(currentUser?.role);
  const [category, setCategory] = useState<CatalogFilter>('all');
  const [query, setQuery] = useState('');
  const [addedId, setAddedId] = useState<string | null>(null);
  const [selectedPrices, setSelectedPrices] = useState<Record<string, number>>({});
  const [pinInput, setPinInput] = useState('');
  const [pinResult, setPinResult] = useState<PinCheckResult | null>(null);
  const [showPinList, setShowPinList] = useState(false);
  const catalogRef = useRef<HTMLElement>(null);
  const addedTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (addedTimerRef.current !== null) {
        window.clearTimeout(addedTimerRef.current);
      }
    };
  }, []);

  const safeProducts = Array.isArray(products) ? products : [];
  const safeReviews = Array.isArray(reviews) ? reviews : [];

  const recentProducts = useMemo(() => {
    const map = new Map(safeProducts.map((p) => [p.id, p]));
    return recentlyViewed
      .map((id) => map.get(id))
      .filter((p): p is Product => Boolean(p))
      .slice(0, 6);
  }, [safeProducts, recentlyViewed]);

  const wishlistSet = useMemo(() => new Set(wishlist), [wishlist]);

  const filtered = useMemo(() => {
    if (category === 'favorites') {
      return filterProducts(
        safeProducts.filter((p) => wishlistSet.has(p.id)),
        'all',
        query
      );
    }
    return filterProducts(safeProducts, category, query);
  }, [safeProducts, category, query, wishlistSet]);

  const ratingByProduct = useMemo(() => {
    const map = new Map<string, { sum: number; count: number }>();
    for (const r of safeReviews) {
      const prev = map.get(r.productId) || { sum: 0, count: 0 };
      prev.sum += r.rating;
      prev.count += 1;
      map.set(r.productId, prev);
    }
    return map;
  }, [safeReviews]);

  const scrollToCatalog = (nextCategory?: CatalogFilter) => {
    if (nextCategory) setCategory(nextCategory);
    catalogRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const getChosenPrice = (product: Product): number => {
    const allowed = getAllowedPrices(product);
    const chosen = selectedPrices[product.id];
    return chosen !== undefined && allowed.includes(chosen) ? chosen : allowed[0];
  };

  const handleQuickAdd = (product: Product, qty = 1) => {
    const chosenPrice = getChosenPrice(product);
    onAddToCart(product, qty, chosenPrice);
    setAddedId(`${product.id}-${qty}`);
    if (addedTimerRef.current !== null) {
      window.clearTimeout(addedTimerRef.current);
    }
    addedTimerRef.current = window.setTimeout(() => {
      setAddedId((curr) => (curr === `${product.id}-${qty}` ? null : curr));
      addedTimerRef.current = null;
    }, 950);
  };

  const handleDeleteReview = async (reviewId: string) => {
    try {
      await deleteReview(reviewId);
      onReviewDeleted(reviewId);
      onNotify('Review deleted.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not delete review.', true);
    }
  };

  const missingPhotosCount = safeProducts.filter((p) => !p.image).length;

  return (
    <div className="space-y-20 pb-20">
      {/* Festival Announcement Banner (#8) */}
      {festivalBanner?.enabled && (
        <section className="border-b border-[#e3c27a]/30 bg-[#1a130b] text-[#f5efe6]">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-5 py-3.5">
            <div className="min-w-0 space-y-0.5">
              <div className="flex flex-wrap items-center gap-2">
                {festivalBanner.badge && (
                  <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-[#e3c27a]">
                    <Sparkles className="h-3 w-3" />
                    {festivalBanner.badge}
                  </span>
                )}
                {festivalBanner.couponCode && (
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(festivalBanner.couponCode).catch(() => {});
                      onNotify(`Copied promo code ${festivalBanner.couponCode}.`);
                    }}
                    className="rounded-sm border border-dashed border-[#e3c27a]/60 px-2 py-0.5 font-mono text-[10px] font-semibold text-[#e3c27a] cursor-pointer hover:bg-[#e3c27a]/10"
                  >
                    CODE: {festivalBanner.couponCode}
                  </button>
                )}
              </div>
              <div className="font-display text-base sm:text-lg font-medium leading-snug">
                {festivalBanner.title}
              </div>
              {festivalBanner.subtitle && (
                <p className="text-xs text-[#f5efe6]/75">{festivalBanner.subtitle}</p>
              )}
            </div>
            <button
              type="button"
              onClick={() => scrollToCatalog('all')}
              className="rounded-sm bg-[#e3c27a] px-4 py-2 text-xs font-semibold text-[#16110b] hover:opacity-90 cursor-pointer whitespace-nowrap"
            >
              {festivalBanner.ctaLabel || 'Shop Now'}
            </button>
          </div>
        </section>
      )}

      {/* 1. Storefront Hero */}
      <section className="border-b border-[var(--line)]">
        <div className="mx-auto max-w-6xl px-5 py-12 md:py-20">
          <div className="grid items-stretch gap-10 lg:grid-cols-12">
            <div className="flex flex-col justify-center space-y-6 lg:col-span-6">
              <div
                className="text-xs font-medium tracking-[0.06em] text-[var(--accent-gold)] animate-hero-reveal"
                style={{ animationDelay: '0ms' }}
              >
                {t.hero.eyebrow}
              </div>
              <h1
                className="font-display font-semibold leading-[1.04] tracking-tight text-[var(--ink-primary)] animate-hero-reveal"
                style={{ fontSize: 'clamp(2.5rem, 4.5vw, 4.1rem)', textWrap: 'balance', animationDelay: '60ms' }}
              >
                {t.hero.title}
              </h1>
              <p
                className="max-w-lg text-base leading-relaxed text-[var(--ink-secondary)] animate-hero-reveal"
                style={{ animationDelay: '120ms' }}
              >
                {t.hero.subtitle}
              </p>
              <div
                className="flex flex-wrap items-center gap-5 pt-1 animate-hero-reveal"
                style={{ animationDelay: '170ms' }}
              >
                <button
                  type="button"
                  onClick={() => scrollToCatalog('all')}
                  className="gold-button group inline-flex items-center gap-2 rounded-sm px-6 py-3 text-sm font-semibold cursor-pointer whitespace-nowrap"
                >
                  <span>{t.hero.exploreCta}</span>
                  <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={onNavigateStory}
                  className="nav-link text-sm font-medium text-[var(--accent)] cursor-pointer whitespace-nowrap"
                >
                  {t.hero.storyCta}
                </button>
              </div>
              <div
                className="pt-2 text-xs text-[var(--ink-muted)] animate-hero-reveal"
                style={{ animationDelay: '220ms' }}
              >
                {t.hero.metaLine}
              </div>

              {/* 48-Hour PIN Code Delivery Checker (#6) */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  setPinResult(checkPinDelivery(pinInput));
                }}
                className="max-w-md pt-2 space-y-2 animate-hero-reveal"
                style={{ animationDelay: '270ms' }}
              >
                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <MapPin
                      className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--ink-muted)]"
                      aria-hidden="true"
                    />
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      value={pinInput}
                      onChange={(e) => {
                        const clean = e.target.value.replace(/\D/g, '').slice(0, 6);
                        setPinInput(clean);
                        if (clean.length < 6) setPinResult(null);
                      }}
                      placeholder="Check 6-digit PIN for 48-hr delivery"
                      aria-label="Check PIN code delivery availability"
                      className="field-input w-full rounded-sm py-2 pl-9 pr-3 text-xs tabular-nums"
                    />
                  </div>
                  <button
                    type="submit"
                    className="outline-button rounded-sm px-4 py-2 text-xs font-semibold cursor-pointer whitespace-nowrap"
                  >
                    Check
                  </button>
                </div>
                {pinResult && (
                  <p
                    role="status"
                    className={`text-xs flex items-start gap-1.5 animate-rise-in ${
                      pinResult.serviceable
                        ? 'text-[var(--success)]'
                        : pinResult.valid
                        ? 'text-[var(--accent-gold)]'
                        : 'text-[var(--danger)]'
                    }`}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                    <span>
                      <strong>{pinResult.etaLabel}:</strong> {pinResult.message}
                    </span>
                  </p>
                )}
                <div className="text-[11px] text-[var(--ink-muted)] flex flex-wrap items-center gap-2">
                  <span>48-hr express: 15 km around Bhadreswar ({EXPRESS_48H_PINS.length} PINs)</span>
                  <button
                    type="button"
                    onClick={() => setShowPinList((s) => !s)}
                    className="text-[var(--accent)] underline underline-offset-2 cursor-pointer"
                  >
                    {showPinList ? 'Hide PIN list' : 'View PIN list'}
                  </button>
                </div>
                {showPinList && (
                  <div className="rounded-sm border border-[var(--line)] bg-[var(--bg-surface)] p-3 text-[11px] text-[var(--ink-secondary)] max-h-44 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1">
                    {EXPRESS_48H_PINS.map((entry) => (
                      <button
                        key={entry.pin}
                        type="button"
                        onClick={() => {
                          setPinInput(entry.pin);
                          setPinResult(checkPinDelivery(entry.pin));
                        }}
                        className="text-left hover:text-[var(--accent)] cursor-pointer truncate"
                      >
                        <span className="font-mono text-[var(--ink-primary)]">{entry.pin}</span>{' '}
                        — {entry.area}
                      </button>
                    ))}
                  </div>
                )}
              </form>
            </div>

            <div className="lg:col-span-6 animate-modal-pop" style={{ animationDelay: '100ms' }}>
              <div className="group relative h-full min-h-[300px] lg:min-h-[430px] overflow-hidden rounded-md border border-[var(--line)] bg-[#230a15] shadow-md">
                <img
                  src={HERO_IMG}
                  alt="Lit agarbatti incense stick in a hammered brass holder beside a glowing diya oil lamp"
                  fetchPriority="high"
                  decoding="async"
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.03]"
                />
                <div
                  className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#16050c]/85 via-transparent to-transparent"
                  aria-hidden="true"
                />
                <div className="absolute bottom-5 left-5 right-5 flex items-end justify-between gap-4 text-xs">
                  <div>
                    <div className="font-display text-2xl font-medium photo-overlay-ink">
                      {t.hero.cardTitle}
                    </div>
                    <div className="photo-overlay-sub">{t.hero.cardSub}</div>
                  </div>
                  <div className="tabular-nums font-medium photo-overlay-gold">{t.hero.since}</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Featured Collection Grid */}
      <section ref={catalogRef} id="collection" className="mx-auto max-w-6xl px-5 scroll-mt-24">
        <div className="gold-divider-sheen flex flex-col gap-5 border-b border-[var(--line)] pb-6 md:flex-row md:items-end md:justify-between">
          <div className="space-y-2">
            <h2 className="font-display text-3xl md:text-4xl font-semibold text-[var(--ink-primary)]">
              {t.catalog.title}
            </h2>
            <p className="text-sm text-[var(--ink-secondary)]">
              {t.catalog.subtitle}
              {missingPhotosCount > 0 && currentUser?.role === 'admin' && (
                <>
                  {' '}
                  <button
                    type="button"
                    onClick={onNavigateManage}
                    className="text-[var(--accent)] underline underline-offset-4 cursor-pointer"
                  >
                    Upload remaining photos ({missingPhotosCount})
                  </button>
                </>
              )}
            </p>
          </div>

          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--ink-muted)]"
              aria-hidden="true"
            />
            <label htmlFor="catalog-search" className="sr-only">
              {t.catalog.searchPlaceholder}
            </label>
            <input
              id="catalog-search"
              type="text"
              role="searchbox"
              enterKeyHint="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t.catalog.searchPlaceholder}
              className="field-input rounded-sm py-2 pl-9 pr-8 text-sm sm:w-64"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer p-0.5"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        {/* Category Filter Tabs */}
        <div
          role="tablist"
          aria-label="Filter products by category"
          className="mt-6 flex flex-wrap items-center gap-2"
        >
          {CATEGORIES.map((cat) => {
            const active = category === cat;
            const label =
              cat === 'favorites'
                ? `Favorites (${wishlist.length})`
                : t.catalog.categories[cat];
            return (
              <button
                key={cat}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setCategory(cat)}
                className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-sm whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  active
                    ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                    : 'border border-[var(--line)] bg-[var(--bg-surface)] text-[var(--ink-secondary)] hover:border-[var(--accent)] hover:text-[var(--ink-primary)]'
                }`}
              >
                {cat === 'favorites' && (
                  <Heart className={`h-3.5 w-3.5 ${active || wishlist.length > 0 ? 'fill-current' : ''}`} aria-hidden="true" />
                )}
                <span>{label}</span>
              </button>
            );
          })}
          <span className="ml-auto inline-flex items-center gap-1.5 text-xs tabular-nums text-[var(--ink-muted)]">
            <Clock className="h-3.5 w-3.5 text-[var(--accent-gold)]" aria-hidden="true" />
            <span>{DELIVERY_PROMISE}</span>
            <span className="opacity-50">·</span>
            <span>
              {filtered.length} {filtered.length === 1 ? t.catalog.item : t.catalog.items}
            </span>
          </span>
        </div>

        {/* Product Grid */}
        {loading ? (
          <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div
                key={idx}
                className="h-80 rounded-md border border-[var(--line)] bg-[var(--bg-subtle)] animate-pulse"
              />
            ))}
          </div>
        ) : loadError ? (
          <div className="mt-8 rounded-md border border-[var(--danger-line)] bg-[var(--danger-bg)] p-8 text-center text-sm text-[var(--danger)]">
            {loadError}
          </div>
        ) : filtered.length === 0 ? (
          <div className="mt-8 rounded-md border border-[var(--line)] bg-[var(--bg-surface)] p-12 text-center space-y-4">
            <p className="font-display text-2xl text-[var(--ink-primary)]">{t.catalog.noMatches}</p>
            <p className="text-sm text-[var(--ink-muted)]">{t.catalog.noMatchesSub}</p>
            <button
              type="button"
              onClick={() => {
                setCategory('all');
                setQuery('');
              }}
              className="outline-button rounded-sm px-5 py-2 text-xs font-medium cursor-pointer"
            >
              {t.catalog.showAll}
            </button>
          </div>
        ) : (
          <div className="mt-8 grid gap-7 sm:grid-cols-2 lg:grid-cols-3">
            {filtered.map((product, index) => {
              const priceOptions = getAllowedPrices(product);
              const hasVariants = priceOptions.length > 1;
              const chosenPrice = getChosenPrice(product);
              const ratingMeta = ratingByProduct.get(product.id);
              const avgRating = ratingMeta ? (ratingMeta.sum / ratingMeta.count).toFixed(1) : null;
              const isLowStock = product.stock > 0 && product.stock <= LOW_STOCK_THRESHOLD;
              const isSaved = wishlistSet.has(product.id);

              return (
                <article
                  key={product.id}
                  style={{ animationDelay: `${Math.min(index, 8) * 45}ms` }}
                  className="surface-card group flex flex-col rounded-md overflow-hidden animate-card-enter"
                >
                  <div className="relative overflow-hidden">
                    <button
                      type="button"
                      onClick={() => onSelectProduct(product)}
                      aria-label={`View details for ${product.name}`}
                      className="block w-full aspect-[4/3] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
                    >
                      <ProductArtwork
                        product={product}
                        className="h-full w-full transition-transform duration-500 ease-out group-hover:scale-[1.03]"
                      />
                    </button>
                    <button
                      type="button"
                      onClick={() => onToggleWishlist(product.id)}
                      aria-label={isSaved ? `Remove ${product.name} from favorites` : `Save ${product.name} to favorites`}
                      aria-pressed={isSaved}
                      className={`absolute right-3 top-3 inline-flex h-8 w-8 items-center justify-center rounded-sm border cursor-pointer transition-[transform,background-color,border-color,color] duration-200 hover:scale-105 ${
                        isSaved
                          ? 'border-[var(--accent-gold)] bg-[var(--accent-gold)] text-[#1a0710]'
                          : 'border-white/30 bg-black/60 text-white hover:border-[var(--accent-gold)] hover:text-[var(--accent-gold)]'
                      }`}
                    >
                      <Heart
                        key={isSaved ? 'saved' : 'unsaved'}
                        className={`h-4 w-4 ${isSaved ? 'fill-current animate-heart-pop' : ''}`}
                        aria-hidden="true"
                      />
                    </button>
                  </div>

                  <div className="flex flex-1 flex-col p-5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="text-[var(--ink-muted)]">
                        {getCategoryLabel(product.category)} · {product.pack || t.catalog.perPiece}
                      </span>
                      <span
                        className={`font-medium tabular-nums ${
                          product.stock <= 0
                            ? 'text-[var(--danger)]'
                            : isLowStock
                            ? 'text-[var(--warning)]'
                            : 'text-[var(--success)]'
                        }`}
                      >
                        {product.stock <= 0
                          ? t.catalog.soldOut
                          : isLowStock
                          ? `${t.catalog.lowStock} (${product.stock})`
                          : t.catalog.inStock}
                      </span>
                    </div>

                    <div className="mt-2 flex items-baseline justify-between gap-3">
                      <h3 className="font-display text-2xl font-semibold leading-tight text-[var(--ink-primary)]">
                        <button
                          type="button"
                          onClick={() => onSelectProduct(product)}
                          className="text-left hover:text-[var(--accent)] transition-colors cursor-pointer"
                        >
                          {product.name}
                        </button>
                      </h3>
                      <div className="text-right shrink-0">
                        <span className="tabular-nums text-base font-bold text-[var(--accent)]">
                          {formatProductPriceDisplay(product, currentUser?.role)}
                        </span>
                        {isDukandar && (
                          <div className="text-[11px] tabular-nums text-[var(--ink-muted)]">
                            <span className="font-semibold text-[var(--accent-gold)]">
                              USP / {formatDukandarUnitShort(product)}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>

                    {avgRating && (
                      <div className="mt-1.5 inline-flex items-center gap-1 text-xs text-[var(--accent-gold)] tabular-nums">
                        <Star className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                        <span className="font-semibold">{avgRating}</span>
                        <span className="text-[var(--ink-muted)]">({ratingMeta?.count})</span>
                      </div>
                    )}

                    <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-[var(--ink-secondary)]">
                      {product.description}
                    </p>
                    {isDukandar && product.dukandarFreeGift && (
                      <p className="mt-1.5 rounded-sm border border-[var(--success-line)] bg-[var(--success-bg)] px-2 py-1 text-[11px] font-semibold text-[var(--success)]">
                        Free: {product.dukandarFreeGift.qtyPerFullPack} × {product.dukandarFreeGift.name} on every 1 full {formatDukandarUnitWord(1, product)}
                      </p>
                    )}

                    {hasVariants && (
                      <div
                        className="mt-3.5 flex flex-wrap items-center gap-1.5"
                        role="group"
                        aria-label={`Select price for ${product.name}`}
                      >
                        {priceOptions.map((opt) => {
                          const selected = opt === chosenPrice;
                          return (
                            <button
                              key={opt}
                              type="button"
                              onClick={() =>
                                setSelectedPrices((prev) => ({ ...prev, [product.id]: opt }))
                              }
                              aria-pressed={selected}
                              className={`px-2.5 py-1 text-xs tabular-nums rounded-sm cursor-pointer transition-colors ${
                                selected
                                  ? 'bg-[var(--accent)] text-[var(--accent-fg)] font-semibold'
                                  : 'border border-[var(--line-strong)] text-[var(--ink-secondary)] hover:border-[var(--accent)]'
                              }`}
                            >
                              {formatINR(isDukandar ? getDukandarPrice(opt, product) : opt)}
                            </button>
                          );
                        })}
                      </div>
                    )}

                    <div className="mt-auto pt-5 space-y-2">
                      {product.stock > 0 ? (
                        <>
                          {(() => {
                            const dukanCfg = isDukandar ? getDukandarPackConfig(product) : null;
                            const quickQtys = isDukandar
                              ? getDukandarQuickQuantities(product)
                              : BULK_SHORTCUTS;
                            const defaultAddQty = 1;
                            const unitShort = dukanCfg
                              ? dukanCfg.unit === 'dozen'
                                ? 'doz'
                                : `pk (${dukanCfg.packSize})`
                              : '';
                            return (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleQuickAdd(product, defaultAddQty)}
                                  className={`w-full inline-flex items-center justify-center gap-2 rounded-sm px-4 py-2.5 text-xs font-semibold tracking-wide cursor-pointer transition-colors whitespace-nowrap ${
                                    addedId === `${product.id}-${defaultAddQty}`
                                      ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                                      : 'outline-button'
                                  }`}
                                >
                                  {addedId === `${product.id}-${defaultAddQty}` ? (
                                    <>
                                      <Check className="h-3.5 w-3.5 animate-check-pop" aria-hidden="true" />
                                      <span className="animate-fade-in">{t.catalog.added}</span>
                                    </>
                                  ) : (
                                    <span>
                                      {isDukandar
                                        ? `${t.catalog.addToBag} · 1 ${unitShort} · ${formatINR(
                                            getDukandarPrice(chosenPrice, product)
                                          )}`
                                        : hasVariants
                                        ? `${t.catalog.addToBag} · ${formatINR(chosenPrice)}`
                                        : t.catalog.addToBag}
                                    </span>
                                  )}
                                </button>
                                <div className="grid grid-cols-3 gap-1.5">
                                  {quickQtys.map((qty) => (
                                    <button
                                      key={qty}
                                      type="button"
                                      onClick={() => handleQuickAdd(product, qty)}
                                      className={`rounded-sm border px-2 py-1.5 text-[11px] font-medium tabular-nums cursor-pointer transition-colors ${
                                        addedId === `${product.id}-${qty}`
                                          ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-fg)]'
                                          : 'border-[var(--line)] bg-[var(--bg-subtle)] text-[var(--ink-secondary)] hover:border-[var(--accent)] hover:text-[var(--ink-primary)]'
                                      }`}
                                    >
                                      {addedId === `${product.id}-${qty}`
                                        ? 'Added'
                                        : isDukandar
                                        ? `+${qty} ${dukanCfg?.unit === 'dozen' ? 'doz' : 'pk'}`
                                        : `+${qty}`}
                                    </button>
                                  ))}
                                </div>
                              </>
                            );
                          })()}
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onSelectProduct(product)}
                          className="outline-button w-full inline-flex items-center justify-center gap-1.5 rounded-sm px-4 py-2.5 text-xs font-semibold cursor-pointer"
                        >
                          <Bell className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Notify me when back</span>
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {/* Recently Viewed Strip */}
        {recentProducts.length > 0 && (
          <div className="mt-14 border-t border-[var(--line)] pt-8 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-2xl font-semibold text-[var(--ink-primary)]">
                Recently Viewed
              </h3>
              <span className="text-xs text-[var(--ink-muted)] tabular-nums">
                {recentProducts.length} item{recentProducts.length === 1 ? '' : 's'}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
              {recentProducts.map((rp) => (
                <button
                  key={rp.id}
                  type="button"
                  onClick={() => onSelectProduct(rp)}
                  className="surface-card rounded-sm overflow-hidden text-left cursor-pointer group"
                >
                  <div className="aspect-[4/3] w-full overflow-hidden">
                    <ProductArtwork product={rp} className="h-full w-full" compact />
                  </div>
                  <div className="p-2.5 space-y-0.5">
                    <div className="text-xs font-medium text-[var(--ink-primary)] truncate group-hover:text-[var(--accent)]">
                      {rp.name}
                    </div>
                    <div className="text-[11px] font-semibold tabular-nums text-[var(--accent-gold)]">
                      {formatProductPriceDisplay(rp, currentUser?.role)}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* 3. Live Real-Time Customer Reviews Section */}
      <section className="mx-auto max-w-6xl px-5">
        <div className="surface-card rounded-md p-6 md:p-8 space-y-6">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between border-b border-[var(--line)] pb-5">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--success)]">
                <span className="h-2 w-2 rounded-full bg-[var(--success)] animate-pulse" />
                <span>{t.reviews.liveBadge}</span>
              </div>
              <h2 className="font-display text-3xl font-semibold text-[var(--ink-primary)]">
                {t.reviews.liveTitle}
              </h2>
              <p className="text-sm text-[var(--ink-muted)]">{t.reviews.liveSub}</p>
            </div>
            <button
              type="button"
              onClick={() => {
                if (safeProducts[0]) onSelectProduct(safeProducts[0]);
              }}
              className="outline-button rounded-sm px-4 py-2 text-xs font-semibold cursor-pointer self-start sm:self-auto"
            >
              {t.reviews.writeReview}
            </button>
          </div>

          {safeReviews.length === 0 ? (
            <p className="text-sm text-[var(--ink-muted)] py-6 text-center">
              {t.reviews.noReviewsYet}
            </p>
          ) : (
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {safeReviews.slice(0, 6).map((rev) => {
                const canDelete =
                  currentUser && (currentUser.id === rev.userId || currentUser.role === 'admin');
                return (
                  <div
                    key={rev.id}
                    className="surface-subtle rounded-md p-5 flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <div className="inline-flex items-center gap-0.5 text-[var(--accent-gold)]">
                          {Array.from({ length: 5 }).map((_, idx) => (
                            <Star
                              key={idx}
                              className={`h-3.5 w-3.5 ${
                                idx < rev.rating ? 'fill-current' : 'opacity-25'
                              }`}
                            />
                          ))}
                        </div>
                        <span className="text-[11px] text-[var(--ink-muted)] tabular-nums">
                          {new Date(rev.createdAt).toLocaleDateString('en-IN')}
                        </span>
                      </div>
                      <p className="text-sm leading-relaxed text-[var(--ink-secondary)]">
                        “{rev.comment}”
                      </p>
                      {rev.photo && (
                        <img
                          src={rev.photo}
                          alt={`Customer review photo by ${rev.userName}`}
                          loading="lazy"
                          decoding="async"
                          className="mt-2 h-24 w-24 rounded-sm border border-[var(--line)] object-cover"
                        />
                      )}
                    </div>
                    <div className="flex items-center justify-between gap-2 border-t border-[var(--line)] pt-3 text-xs">
                      <div className="min-w-0">
                        <div className="font-semibold text-[var(--ink-primary)] truncate">
                          {rev.userName}
                        </div>
                        <div className="text-[var(--ink-muted)] truncate flex items-center gap-1">
                          <span>{rev.productName || rev.productId}</span>
                          {rev.verifiedBuyer && (
                            <span className="inline-flex items-center gap-0.5 text-[var(--success)]">
                              <CheckCircle2 className="h-3 w-3" />
                              <span>{t.reviews.verifiedBuyer}</span>
                            </span>
                          )}
                        </div>
                      </div>
                      {canDelete && (
                        <button
                          type="button"
                          onClick={() => handleDeleteReview(rev.id)}
                          aria-label={t.reviews.deleteReview}
                          className="text-[var(--ink-muted)] hover:text-[var(--danger)] cursor-pointer p-1"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* 4. Browse by Ritual Spotlights */}
      <section className="mx-auto max-w-6xl px-5">
        <div className="grid gap-6 md:grid-cols-3">
          {[
            {
              title: t.catalog.categories.agarbatti,
              img: STICKS_IMG,
              alt: 'Hand-rolled masala agarbatti incense sticks',
              cat: 'agarbatti' as ProductCategory,
            },
            {
              title: t.catalog.categories.dhuno,
              img: DHUNO_IMG,
              alt: 'Golden dhuno resin smoking in brass burner',
              cat: 'dhuno' as ProductCategory,
            },
            {
              title: t.catalog.categories.dhoop,
              img: DHOOP_IMG,
              alt: 'Dhoop cones on brass plate beside diya',
              cat: 'dhoop' as ProductCategory,
            },
          ].map((tile) => (
            <button
              key={tile.cat}
              type="button"
              onClick={() => scrollToCatalog(tile.cat)}
              className="group relative aspect-[4/3] overflow-hidden rounded-md border border-[var(--line)] text-left cursor-pointer"
            >
              <img
                src={tile.img}
                alt={tile.alt}
                loading="lazy"
                decoding="async"
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.04]"
              />
              <div
                className="absolute inset-0 bg-gradient-to-t from-[#12040a]/88 via-[#12040a]/25 to-transparent"
                aria-hidden="true"
              />
              <div className="absolute bottom-5 left-5 right-5 flex items-end justify-between gap-2">
                <div className="font-display text-2xl font-medium photo-overlay-ink">
                  {tile.title}
                </div>
                <ArrowRight
                  className="h-4 w-4 photo-overlay-gold transition-transform duration-200 group-hover:translate-x-1 shrink-0"
                  aria-hidden="true"
                />
              </div>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
