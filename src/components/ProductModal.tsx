import { useEffect, useState } from 'react';
import { CheckCircle2, Minus, Plus, Star, Trash2, Upload, X } from 'lucide-react';
import type { LanguageCode, Product, Review, UserProfile } from '../types';
import {
  calculateLinePricing,
  formatINR,
  getAllowedPrices,
  getCategoryLabel,
  getDukandarPrice,
  isDukandarRole,
  MAX_QTY_PER_ITEM,
} from '../utils/storeLogic';
import { TRANSLATIONS } from '../utils/i18n';
import { deleteReview, submitReview } from '../utils/api';
import { ProductArtwork } from './ProductArtwork';

interface ProductModalProps {
  product: Product | null;
  reviews: Review[];
  currentUser: UserProfile | null;
  lang: LanguageCode;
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
  reviews,
  currentUser,
  lang,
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
  const [submittingRev, setSubmittingRev] = useState(false);

  useEffect(() => {
    setQuantity(1);
    setComment('');
    setRating(5);
    if (product) {
      setSelectedPrice(getAllowedPrices(product)[0]);
    }
  }, [product]);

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
  const pricing = calculateLinePricing(effectiveUnitPrice, quantity);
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
      });
      onReviewAdded(review);
      setComment('');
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

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="pdp-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm animate-fade-in"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-4xl max-h-[92vh] overflow-y-auto rounded-md border border-[var(--line)] bg-[var(--bg-surface)] shadow-2xl animate-rise-in"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close product details"
          className="absolute right-4 top-4 z-10 inline-flex h-9 w-9 items-center justify-center rounded-sm bg-[var(--bg-surface)] text-[var(--ink-primary)] border border-[var(--line-strong)] hover:border-[var(--accent)] cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="grid md:grid-cols-12">
          <div className="md:col-span-6 bg-[var(--bg-media)]">
            <ProductArtwork product={product} className="h-full min-h-[260px] w-full aspect-[4/3]" />
          </div>

          <div className="flex flex-col p-6 md:col-span-6 md:p-8 space-y-4">
            <div className="flex items-center gap-2 text-xs font-medium text-[var(--accent-gold)]">
              <span>
                {getCategoryLabel(product.category)} · {t.catalog.perPiece} ·{' '}
                {product.stock > 0 ? `${product.stock} in stock` : t.catalog.soldOut}
              </span>
              {avgRating && (
                <span className="inline-flex items-center gap-1 tabular-nums">
                  <Star className="h-3.5 w-3.5 fill-current" /> {avgRating}
                </span>
              )}
            </div>

            <h2 id="pdp-title" className="font-display text-3xl md:text-4xl font-semibold text-[var(--ink-primary)]">
              {product.name}
            </h2>

            <div className="flex items-baseline gap-2.5 tabular-nums flex-wrap">
              <span className="text-2xl font-bold text-[var(--accent)]">
                {formatINR(pricing.unitPrice)}
              </span>
              {isDukandar && (
                <>
                  <span className="text-sm line-through text-[var(--ink-muted)]">
                    MRP {formatINR(basePrice)}
                  </span>
                  <span className="text-xs font-semibold text-[var(--accent-gold)]">
                    Dukan USP
                  </span>
                </>
              )}
              <span className="text-xs text-[var(--ink-muted)]">/ pc</span>
            </div>

            <p className="text-sm leading-relaxed text-[var(--ink-secondary)]">
              {product.description}
            </p>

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

            <div className="pt-2 flex flex-wrap items-center gap-3">
              <div className="inline-flex items-center rounded-sm border border-[var(--line-strong)]">
                <button
                  type="button"
                  aria-label="Decrease quantity"
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  className="px-3 py-2.5 text-[var(--accent)] cursor-pointer"
                >
                  <Minus className="h-3.5 w-3.5" />
                </button>
                <input
                  type="number"
                  min={1}
                  max={MAX_QTY_PER_ITEM}
                  value={quantity}
                  onChange={(e) =>
                    setQuantity(Math.min(MAX_QTY_PER_ITEM, Math.max(1, Number(e.target.value) || 1)))
                  }
                  aria-label="Quantity"
                  className="w-14 bg-transparent text-center text-sm tabular-nums text-[var(--ink-primary)] focus:outline-none"
                />
                <button
                  type="button"
                  aria-label="Increase quantity"
                  onClick={() => setQuantity((q) => Math.min(MAX_QTY_PER_ITEM, q + 1))}
                  className="px-3 py-2.5 text-[var(--accent)] cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>

              <button
                type="button"
                disabled={product.stock <= 0}
                onClick={() => {
                  onAddToCart(product, quantity, basePrice);
                  onClose();
                }}
                className="outline-button flex-1 rounded-sm px-4 py-3 text-xs font-semibold tracking-wide cursor-pointer tabular-nums"
              >
                {t.catalog.addToBag} · {formatINR(pricing.lineTotal)}
              </button>

              {onBuyNow && (
                <button
                  type="button"
                  disabled={product.stock <= 0}
                  onClick={() => {
                    onBuyNow(product, quantity, basePrice);
                    onClose();
                  }}
                  className="gold-button w-full sm:w-auto rounded-sm px-5 py-3 text-xs font-semibold tracking-wide cursor-pointer"
                >
                  Buy now
                </button>
              )}
            </div>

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
                    className="cursor-pointer text-[var(--accent-gold)] p-0.5"
                  >
                    <Star className={`h-5 w-5 ${n <= rating ? 'fill-current' : 'opacity-30'}`} />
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
                disabled={submittingRev}
                className="gold-button rounded-sm px-5 py-2.5 text-xs font-semibold cursor-pointer whitespace-nowrap"
              >
                {t.reviews.submitReview}
              </button>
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
