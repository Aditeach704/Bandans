import { useEffect, useMemo, useState } from 'react';
import { Bell, Camera, CheckCircle2, Clock, Heart, Minus, Plus, Star, Trash2, Upload, X } from 'lucide-react';
import type { LanguageCode, Product, Review, UserProfile } from '../types';
import {
  BULK_SHORTCUTS,
  calculateLinePricing,
  DELIVERY_PROMISE,
  formatDukandarQuantity,
  formatDukandarUnitShort,
  formatINR,
  formatProductPriceDisplay,
  getAllowedPrices,
  getCategoryLabel,
  getDukandarGiftCount,
  getDukandarPackConfig,
  getDukandarPrice,
  getDukandarQuickQuantities,
  getRelatedProducts,
  isDukandarRole,
  MAX_QTY_PER_ITEM,
} from '../utils/storeLogic';
import { TRANSLATIONS } from '../utils/i18n';
import { compressReviewPhoto, deleteReview, submitReview, submitStockAlert } from '../utils/api';
import { ProductArtwork } from './ProductArtwork';

interface ProductModalProps {
  product: Product | null;
  allProducts: Product[];
  reviews: Review[];
  currentUser: UserProfile | null;
  lang: LanguageCode;
  wishlist: string[];
  onToggleWishlist: (productId: string) => void;
  onSelectProduct: (product: Product) => void;
  onClose: () => void;
  onAddToCart: (product: Product, quantity: number, unitPrice: number) => void;
  onBuyNow?: (product: Product, quantity: number, unitPrice: number) => void;
  onOpenManagePhoto: () => void;
  onReviewAdded: (review: Review) => void;
  onReviewDeleted: (id: string) => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export function ProductModal({
  product,
  allProducts,
  reviews,
  currentUser,
  lang,
  wishlist,
  onToggleWishlist,
  onSelectProduct,
  onClose,
  onAddToCart,
  onBuyNow,
  onOpenManagePhoto,
  onReviewAdded,
  onReviewDeleted,
  onNotify,
}: ProductModalProps) {
  const t = TRANSLATIONS[lang];
  const [quantity, setQuantity] = useState(1);
  const [selectedPrice, setSelectedPrice] = useState<number>(0);

  // Review form state
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [reviewPhoto, setReviewPhoto] = useState('');
  const [photoBusy, setPhotoBusy] = useState(false);
  const [submittingRev, setSubmittingRev] = useState(false);

  // Out-of-stock alert form
  const [alertContact, setAlertContact] = useState('');
  const [alertBusy, setAlertBusy] = useState(false);
  const [alertSaved, setAlertSaved] = useState(false);

  useEffect(() => {
    setQuantity(1);
    setComment('');
    setReviewPhoto('');
    setRating(5);
    setAlertSaved(false);
    setAlertContact(currentUser?.phone || currentUser?.email || '');
    if (product) {
      setSelectedPrice(getAllowedPrices(product)[0]);
    }
  }, [product, currentUser?.phone, currentUser?.email]);

  const related = useMemo(
    () => (product ? getRelatedProducts(product, allProducts, 4) : []),
    [product, allProducts]
  );

  useEffect(() => {
    if (!product) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [product, onClose]);

  if (!product) return null;

  const isDukandar = isDukandarRole(currentUser?.role);
  const priceOptions = getAllowedPrices(product);
  const basePrice = priceOptions.includes(selectedPrice) ? selectedPrice : priceOptions[0];
  const effectiveUnitPrice = isDukandar ? getDukandarPrice(basePrice, product) : basePrice;
  const retailPricing = calculateLinePricing(effectiveUnitPrice, quantity);
  const pricing = isDukandar
    ? {
        ...retailPricing,
        unitPrice: effectiveUnitPrice,
        lineTotal: Math.round(effectiveUnitPrice * quantity * 100) / 100,
      }
    : retailPricing;
  const productReviews = reviews.filter((r) => r.productId === product.id);
  const avgRating =
    productReviews.length > 0
      ? (productReviews.reduce((s, r) => s + r.rating, 0) / productReviews.length).toFixed(1)
      : null;

  const handlePostReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) {
      onNotify('Please sign in to post a review.', true);
      return;
    }
    setSubmittingRev(true);
    try {
      const review = await submitReview({
        productId: product.id,
        rating,
        comment: comment.trim(),
        ...(reviewPhoto ? { photo: reviewPhoto } : {}),
      });
      onReviewAdded(review);
      setComment('');
      setReviewPhoto('');
      setRating(5);
      onNotify('Thank you! Your review is live.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not post review.', true);
    } finally {
      setSubmittingRev(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteReview(id);
      onReviewDeleted(id);
      onNotify('Review removed.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not delete review.', true);
    }
  };

  const handleStockAlertSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!product) return;
    setAlertBusy(true);
    try {
      await submitStockAlert({
        productId: product.id,
        productName: product.name,
        contact: alertContact,
      });
      setAlertSaved(true);
      onNotify(`We will notify you when ${product.name} is back in stock.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not save stock alert.', true);
    } finally {
      setAlertBusy(false);
    }
  };

  const isSaved = wishlist.includes(product.id);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="pdp-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm animate-fade-in"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-4xl max-h-[92vh] overflow-y-auto rounded-md border border-[var(--line)] bg-[var(--bg-surface)] shadow-2xl animate-modal-pop"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="absolute right-4 top-4 z-10 flex items-center gap-2">
          <button
            type="button"
            onClick={() => onToggleWishlist(product.id)}
            aria-label={isSaved ? 'Remove from favorites' : 'Save to favorites'}
            aria-pressed={isSaved}
            className={`inline-flex h-9 w-9 items-center justify-center rounded-sm border cursor-pointer transition-[transform,background-color,border-color,color] duration-200 hover:scale-105 ${
              isSaved
                ? 'border-[var(--accent-gold)] bg-[var(--accent-gold)] text-[#1a0710]'
                : 'border-[var(--line-strong)] bg-[var(--bg-surface)] text-[var(--ink-primary)] hover:border-[var(--accent)]'
            }`}
          >
            <Heart
              key={isSaved ? 'saved' : 'unsaved'}
              className={`h-4 w-4 ${isSaved ? 'fill-current animate-heart-pop' : ''}`}
            />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close product details"
            className="inline-flex h-9 w-9 items-center justify-center rounded-sm bg-[var(--bg-surface)] text-[var(--ink-primary)] border border-[var(--line-strong)] hover:border-[var(--accent)] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid md:grid-cols-12">
          <div className="md:col-span-6 bg-[var(--bg-media)]">
            <ProductArtwork product={product} className="h-full min-h-[260px] w-full aspect-[4/3]" />
          </div>

          <div className="flex flex-col p-6 md:col-span-6 md:p-8 space-y-4">
            <div className="flex flex-wrap items-center gap-2 pr-20 text-xs font-medium text-[var(--accent-gold)]">
              <span>
                {getCategoryLabel(product.category)} · {product.pack || t.catalog.perPiece} ·{' '}
                {product.stock > 0 ? `${product.stock} in stock` : t.catalog.soldOut}
              </span>
              {avgRating && (
                <span className="inline-flex items-center gap-1 tabular-nums">
                  <Star className="h-3.5 w-3.5 fill-current" /> {avgRating}
                </span>
              )}
            </div>

            <h2 id="pdp-title" className="pr-16 font-display text-3xl md:text-4xl font-semibold text-[var(--ink-primary)]">
              {product.name}
            </h2>

            <div className="flex items-baseline gap-2.5 tabular-nums flex-wrap">
              <span className="text-2xl font-bold text-[var(--accent)]">
                {formatINR(pricing.unitPrice)}
              </span>
              {isDukandar && (
                <span className="text-xs font-semibold text-[var(--accent-gold)]">
                  Dukan USP
                </span>
              )}
              <span className="text-xs text-[var(--ink-muted)]">
                / {isDukandar ? formatDukandarUnitShort(product) : 'pc'}
              </span>
            </div>

            <div className="inline-flex items-center gap-2 text-xs text-[var(--success)] font-medium">
              <Clock className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{DELIVERY_PROMISE} · Free shipping (₹0) · Cash on Delivery</span>
            </div>

            <p className="text-sm leading-relaxed text-[var(--ink-secondary)]">
              {product.description}
            </p>
            {isDukandar && product.dukandarFreeGift && (
              <div className="rounded-sm border border-[var(--success-line)] bg-[var(--success-bg)] p-3 text-xs text-[var(--success)] space-y-0.5">
                <div className="font-semibold">
                  Dukandar Offer: {product.dukandarFreeGift.qtyPerFullPack} FREE {product.dukandarFreeGift.name} per 1 full dozen
                </div>
                <div>
                  {getDukandarGiftCount(product, quantity) > 0
                    ? `Your order qualifies for ${getDukandarGiftCount(product, quantity)} FREE ${product.dukandarFreeGift.name} (added automatically at ₹0).`
                    : 'Offer applies only on full 1 dozen+ (half dozen does not include the free gift).'}
                </div>
              </div>
            )}

            {priceOptions.length > 1 && (
              <div className="space-y-1.5">
                <div className="text-xs font-medium text-[var(--ink-secondary)]">
                  Select pack price ({t.catalog.perPiece})
                </div>
                <div className="flex flex-wrap gap-2">
                  {priceOptions.map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setSelectedPrice(opt)}
                      aria-pressed={opt === basePrice}
                      className={`px-3 py-1.5 text-xs tabular-nums rounded-sm cursor-pointer transition-colors ${
                        opt === basePrice
                          ? 'bg-[var(--accent)] text-[var(--accent-fg)] font-semibold'
                          : 'border border-[var(--line-strong)] text-[var(--ink-secondary)] hover:border-[var(--accent)]'
                      }`}
                    >
                      {formatINR(isDukandar ? getDukandarPrice(opt, product) : opt)}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {product.stock > 0 ? (
              (() => {
                const dukanCfg = isDukandar ? getDukandarPackConfig(product) : null;
                const step = dukanCfg ? dukanCfg.stepQty : 1;
                const minQty = dukanCfg ? dukanCfg.minQty : 1;
                const shortcuts = isDukandar
                  ? getDukandarQuickQuantities(product)
                  : BULK_SHORTCUTS;
                return (
              <div className="space-y-3 pt-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-medium text-[var(--ink-muted)]">
                    {isDukandar
                      ? dukanCfg?.unit === 'dozen'
                        ? 'Select dozen:'
                        : `Select pack (${dukanCfg?.packSize} pcs/pack):`
                      : 'Bulk qty:'}
                  </span>
                  {shortcuts.map((qty) => (
                    <button
                      key={qty}
                      type="button"
                      onClick={() => setQuantity(qty)}
                      className={`rounded-sm border px-2.5 py-1 text-xs font-medium tabular-nums cursor-pointer transition-colors ${
                        quantity === qty
                          ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-fg)]'
                          : 'border-[var(--line-strong)] text-[var(--ink-secondary)] hover:border-[var(--accent)]'
                      }`}
                    >
                      {isDukandar
                        ? `${qty} ${dukanCfg?.unit === 'dozen' ? 'doz' : qty === 1 ? 'pack' : 'packs'}`
                        : `${qty} pcs`}
                    </button>
                  ))}
                </div>
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-3">
                    <div className="inline-flex items-center rounded-sm border border-[var(--line-strong)]">
                      <button
                        type="button"
                        aria-label="Decrease quantity"
                        onClick={() =>
                          setQuantity((q) => Math.max(minQty, Math.round((q - step) * 2) / 2))
                        }
                        className="px-3 py-2 text-[var(--accent)] cursor-pointer"
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <input
                        type="number"
                        min={minQty}
                        step={step}
                        max={MAX_QTY_PER_ITEM}
                        value={quantity}
                        onChange={(e) => {
                          const raw = Number(e.target.value);
                          const clean = Number.isFinite(raw) ? raw : minQty;
                          const snapped =
                            dukanCfg && dukanCfg.allowHalf
                              ? Math.round(clean * 2) / 2
                              : Math.floor(clean);
                          setQuantity(Math.min(MAX_QTY_PER_ITEM, Math.max(minQty, snapped)));
                        }}
                        aria-label="Quantity"
                        className="w-16 bg-transparent text-center text-sm tabular-nums text-[var(--ink-primary)] focus:outline-none"
                      />
                      <button
                        type="button"
                        aria-label="Increase quantity"
                        onClick={() =>
                          setQuantity((q) =>
                            Math.min(MAX_QTY_PER_ITEM, Math.round((q + step) * 2) / 2)
                          )
                        }
                        className="px-3 py-2 text-[var(--accent)] cursor-pointer"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    {isDukandar && (
                      <span className="text-xs font-medium text-[var(--ink-secondary)] tabular-nums">
                        = {formatDukandarQuantity(quantity, product)}
                      </span>
                    )}
                  </div>

                  <div className={`grid gap-2.5 ${onBuyNow ? 'grid-cols-2' : 'grid-cols-1'}`}>
                    <button
                      type="button"
                      onClick={() => {
                        onAddToCart(product, quantity, basePrice);
                        onClose();
                      }}
                      className="outline-button whitespace-nowrap rounded-sm px-4 py-3 text-xs font-semibold tracking-wide cursor-pointer tabular-nums"
                    >
                      {t.catalog.addToBag} · {formatINR(pricing.lineTotal)}
                    </button>

                    {onBuyNow && (
                      <button
                        type="button"
                        onClick={() => {
                          onBuyNow(product, quantity, basePrice);
                          onClose();
                        }}
                        className="gold-button whitespace-nowrap rounded-sm px-5 py-3 text-xs font-semibold tracking-wide cursor-pointer"
                      >
                        Buy now
                      </button>
                    )}
                  </div>
                </div>
              </div>
                );
              })()
            ) : (
              <div className="surface-subtle rounded-sm border border-[var(--line)] p-4 space-y-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-[var(--accent-gold)]">
                  <Bell className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Out of stock — Get notified when it returns</span>
                </div>
                {alertSaved ? (
                  <p className="text-xs text-[var(--success)] font-medium">
                    Alert saved! Our team will reach out as soon as {product.name} is restocked.
                  </p>
                ) : (
                  <form onSubmit={handleStockAlertSubmit} className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      required
                      minLength={5}
                      value={alertContact}
                      onChange={(e) => setAlertContact(e.target.value)}
                      placeholder="10-digit phone or email"
                      className="field-input flex-1 rounded-sm px-3 py-2 text-xs"
                    />
                    <button
                      type="submit"
                      disabled={alertBusy}
                      className="gold-button rounded-sm px-4 py-2 text-xs font-semibold cursor-pointer whitespace-nowrap"
                    >
                      {alertBusy ? 'Saving…' : 'Notify me'}
                    </button>
                  </form>
                )}
              </div>
            )}

            {currentUser?.role === 'admin' && (
              <div className="pt-3 border-t border-[var(--line)] flex justify-end">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenManagePhoto();
                  }}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--accent)] hover:underline cursor-pointer"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>{product.image ? 'Replace photo' : 'Upload photo'}</span>
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Related Items */}
        {related.length > 0 && (
          <div className="border-t border-[var(--line)] p-6 md:p-8 space-y-4">
            <h3 className="font-display text-2xl font-semibold text-[var(--ink-primary)]">
              Related Items
            </h3>
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              {related.map((rel) => (
                <button
                  key={rel.id}
                  type="button"
                  onClick={() => onSelectProduct(rel)}
                  className="surface-card rounded-sm overflow-hidden text-left cursor-pointer group"
                >
                  <div className="aspect-[4/3] w-full overflow-hidden">
                    <ProductArtwork product={rel} className="h-full w-full" compact />
                  </div>
                  <div className="p-2.5 space-y-0.5">
                    <div className="text-xs font-medium text-[var(--ink-primary)] truncate group-hover:text-[var(--accent)]">
                      {rel.name}
                    </div>
                    <div className="text-[11px] font-semibold tabular-nums text-[var(--accent-gold)]">
                      {formatProductPriceDisplay(rel, currentUser?.role)}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Real-Time Customer Reviews Inside Modal */}
        <div className="border-t border-[var(--line)] bg-[var(--bg-subtle)] p-6 md:p-8 space-y-6">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-2xl font-semibold text-[var(--ink-primary)]">
              {t.reviews.sectionTitle} ({productReviews.length})
            </h3>
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--success)]">
              <span className="h-2 w-2 rounded-full bg-[var(--success)] animate-pulse" />
              {t.reviews.liveBadge}
            </span>
          </div>

          <form onSubmit={handlePostReview} className="surface-card rounded-md p-4 space-y-3">
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-xs font-medium text-[var(--ink-secondary)]">
                {t.reviews.ratingLabel}:
              </span>
              <div className="inline-flex items-center gap-1">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setRating(n)}
                    aria-label={`${n} stars`}
                    className="cursor-pointer text-[var(--accent-gold)] p-0.5 transition-transform duration-150 hover:scale-125 active:scale-95"
                  >
                    <Star className={`h-5 w-5 transition-opacity ${n <= rating ? 'fill-current' : 'opacity-30'}`} />
                  </button>
                ))}
              </div>
            </div>
            <div className="flex flex-col sm:flex-row gap-2.5">
              <input
                type="text"
                required
                minLength={4}
                maxLength={500}
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder={t.reviews.commentPlaceholder}
                className="field-input flex-1 rounded-sm px-3.5 py-2.5 text-sm"
              />
              <button
                type="submit"
                disabled={submittingRev || photoBusy}
                className="gold-button rounded-sm px-5 py-2.5 text-xs font-semibold cursor-pointer whitespace-nowrap"
              >
                {t.reviews.submitReview}
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-sm border border-[var(--line)] px-3 py-1.5 text-[11px] font-medium text-[var(--ink-secondary)] hover:border-[var(--accent)] hover:text-[var(--ink-primary)]">
                <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{photoBusy ? 'Compressing…' : reviewPhoto ? 'Change Photo' : 'Attach Photo (optional)'}</span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    setPhotoBusy(true);
                    try {
                      const compressed = await compressReviewPhoto(file);
                      setReviewPhoto(compressed);
                    } catch (err) {
                      onNotify(err instanceof Error ? err.message : 'Could not attach photo.', true);
                    } finally {
                      setPhotoBusy(false);
                      e.target.value = '';
                    }
                  }}
                />
              </label>
              {reviewPhoto && (
                <div className="relative inline-flex items-center">
                  <img
                    src={reviewPhoto}
                    alt="Selected review photo preview"
                    className="h-12 w-12 rounded-sm border border-[var(--line)] object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => setReviewPhoto('')}
                    aria-label="Remove review photo"
                    className="ml-1.5 rounded-sm p-1 text-[var(--ink-muted)] hover:text-[var(--danger)] cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </div>
          </form>

          {productReviews.length === 0 ? (
            <p className="text-sm text-[var(--ink-muted)]">{t.reviews.noReviewsYet}</p>
          ) : (
            <div className="space-y-3">
              {productReviews.map((rev) => {
                const canDelete =
                  currentUser && (currentUser.id === rev.userId || currentUser.role === 'admin');
                return (
                  <div key={rev.id} className="surface-card rounded-sm p-4 flex justify-between gap-4">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-semibold text-[var(--ink-primary)]">{rev.userName}</span>
                        <span className="inline-flex text-[var(--accent-gold)]">
                          {Array.from({ length: 5 }).map((_, i) => (
                            <Star
                              key={i}
                              className={`h-3 w-3 ${i < rev.rating ? 'fill-current' : 'opacity-25'}`}
                            />
                          ))}
                        </span>
                        {rev.verifiedBuyer && (
                          <span className="inline-flex items-center gap-0.5 text-[var(--success)] font-medium">
                            <CheckCircle2 className="h-3 w-3" /> {t.reviews.verifiedBuyer}
                          </span>
                        )}
                        <span className="text-[var(--ink-muted)] tabular-nums">
                          {new Date(rev.createdAt).toLocaleDateString('en-IN')}
                        </span>
                      </div>
                      <p className="text-sm text-[var(--ink-secondary)]">{rev.comment}</p>
                      {rev.photo && (
                        <img
                          src={rev.photo}
                          alt={`Photo attached by ${rev.userName}`}
                          className="mt-2 h-28 w-28 rounded-sm border border-[var(--line)] object-cover"
                        />
                      )}
                    </div>
                    {canDelete && (
                      <button
                        type="button"
                        onClick={() => handleDelete(rev.id)}
                        aria-label={t.reviews.deleteReview}
                        className="text-[var(--ink-muted)] hover:text-[var(--danger)] cursor-pointer self-start p-1"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
