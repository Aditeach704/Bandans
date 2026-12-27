import { useEffect, useState } from 'react';
import type { Product } from '../types';
import { getCategoryLabel, getProductPalette } from '../utils/storeLogic';

interface ProductArtworkProps {
  product: Product;
  className?: string;
  compact?: boolean;
}

function MotifGlyph({
  motif,
  color,
}: {
  motif: 'smoke' | 'sticks' | 'cones' | 'lotus' | 'flame';
  color: string;
}) {
  if (motif === 'smoke') {
    return (
      <svg viewBox="0 0 80 80" fill="none" className="w-16 h-16" aria-hidden="true">
        <path
          d="M26 54h28l-3 11H29l-3-11Z"
          stroke={color}
          strokeWidth="1.25"
          strokeLinejoin="round"
        />
        <path d="M22 54h36" stroke={color} strokeWidth="1.25" strokeLinecap="round" />
        <path
          d="M40 48c0-6-8-9-8-16s8-9 8-18"
          stroke={color}
          strokeWidth="1.25"
          strokeLinecap="round"
          opacity="0.9"
        />
        <path
          d="M48 45c0-5-5-7-5-12s5-7 5-13"
          stroke={color}
          strokeWidth="1"
          strokeLinecap="round"
          opacity="0.55"
        />
        <path
          d="M32 45c0-4 4-6 4-10s-4-6-4-11"
          stroke={color}
          strokeWidth="1"
          strokeLinecap="round"
          opacity="0.45"
        />
      </svg>
    );
  }
  if (motif === 'sticks') {
    return (
      <svg viewBox="0 0 80 80" fill="none" className="w-16 h-16" aria-hidden="true">
        <path d="M24 62L52 18" stroke={color} strokeWidth="1.4" strokeLinecap="round" />
        <path d="M34 64L56 24" stroke={color} strokeWidth="1.1" strokeLinecap="round" opacity="0.7" />
        <path d="M18 56L44 20" stroke={color} strokeWidth="1.1" strokeLinecap="round" opacity="0.55" />
        <circle cx="53.5" cy="15.5" r="2.2" fill={color} />
        <path d="M29 52l9 4" stroke={color} strokeWidth="1.2" strokeLinecap="round" opacity="0.8" />
        <path d="M24 66h34" stroke={color} strokeWidth="1" strokeLinecap="round" opacity="0.4" />
      </svg>
    );
  }
  if (motif === 'cones') {
    return (
      <svg viewBox="0 0 80 80" fill="none" className="w-16 h-16" aria-hidden="true">
        <path
          d="M40 24L53 56H27L40 24Z"
          stroke={color}
          strokeWidth="1.3"
          strokeLinejoin="round"
        />
        <path
          d="M40 20c0-3 4-5 4-8"
          stroke={color}
          strokeWidth="1.1"
          strokeLinecap="round"
          opacity="0.75"
        />
        <path d="M20 60h40" stroke={color} strokeWidth="1.2" strokeLinecap="round" />
        <path d="M24 56l4-10" stroke={color} strokeWidth="0.9" opacity="0.45" />
        <path d="M56 56l-4-10" stroke={color} strokeWidth="0.9" opacity="0.45" />
      </svg>
    );
  }
  if (motif === 'flame') {
    return (
      <svg viewBox="0 0 80 80" fill="none" className="w-16 h-16" aria-hidden="true">
        <path
          d="M40 16c6 9 11 15 11 22a11 11 0 1 1-22 0c0-7 5-13 11-22Z"
          stroke={color}
          strokeWidth="1.3"
          strokeLinejoin="round"
        />
        <path
          d="M40 31c2.5 4 4.5 6.5 4.5 9.5a4.5 4.5 0 0 1-9 0c0-3 2-5.5 4.5-9.5Z"
          stroke={color}
          strokeWidth="1"
          opacity="0.7"
        />
        <path
          d="M20 55h40c-3 7-11 10-20 10s-17-3-20-10Z"
          stroke={color}
          strokeWidth="1.25"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 80 80" fill="none" className="w-16 h-16" aria-hidden="true">
      <path
        d="M40 18c6 10 8 20 0 32-8-12-6-22 0-32Z"
        stroke={color}
        strokeWidth="1.3"
        strokeLinejoin="round"
      />
      <path
        d="M40 50c-12-2-20-10-22-22 10 2 18 9 22 22Z"
        stroke={color}
        strokeWidth="1.15"
        strokeLinejoin="round"
        opacity="0.82"
      />
      <path
        d="M40 50c12-2 20-10 22-22-10 2-18 9-22 22Z"
        stroke={color}
        strokeWidth="1.15"
        strokeLinejoin="round"
        opacity="0.82"
      />
      <path d="M22 57h36" stroke={color} strokeWidth="1.1" strokeLinecap="round" opacity="0.6" />
      <path d="M30 62h20" stroke={color} strokeWidth="1" strokeLinecap="round" opacity="0.4" />
    </svg>
  );
}

export function ProductArtwork({ product, className = '', compact = false }: ProductArtworkProps) {
  const [imgError, setImgError] = useState(false);
  useEffect(() => {
    setImgError(false);
  }, [product.image]);
  const palette = getProductPalette(product.id, product.category);
  const showPhoto = Boolean(product.image) && !imgError;

  if (showPhoto) {
    return (
      <div
        className={`relative overflow-hidden flex items-center justify-center border-b border-[var(--line)] bg-[var(--bg-media)] ${
          compact ? 'p-1' : 'p-2.5'
        } ${className}`}
      >
        <img
          src={product.image}
          alt={`${product.name} — ${getCategoryLabel(product.category)}`}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setImgError(true)}
          className="h-full w-full object-contain rounded-[2px] transition-transform duration-300 ease-out group-hover:scale-[1.03]"
        />
      </div>
    );
  }

  return (
    <div
      className={`relative overflow-hidden flex items-center justify-center border-b border-[var(--line)] ${className}`}
      style={{
        background: `radial-gradient(circle at 50% 38%, ${palette.bgFrom} 0%, ${palette.bgTo} 85%)`,
      }}
    >
      {/* Subtle heritage apothecary sleeve frame */}
      {!compact && (
        <div
          className="pointer-events-none absolute inset-4 border border-[#d9b875]/25 flex flex-col items-center justify-between py-4 px-3 text-center"
          aria-hidden="true"
        >
          <span className="text-[11px] tracking-[0.12em] photo-overlay-gold opacity-85">
            Bandana's® · 1994
          </span>
          <MotifGlyph motif={palette.motif} color={palette.accent} />
          <span className="text-[11px] tracking-[0.06em] photo-overlay-sub opacity-80">
            {getCategoryLabel(product.category)}
          </span>
        </div>
      )}
      {compact && <MotifGlyph motif={palette.motif} color={palette.accent} />}
    </div>
  );
}
