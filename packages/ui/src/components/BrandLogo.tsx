interface BrandLogoProps {
  variant?: 'full' | 'monogram';
  className?: string;
}

/**
 * Muestra el logo oficial de D'Yazlin Variedades (imagen original subida)
 * o un monograma vectorial dorado DY nítido para barras compactas y tickets.
 */
export function BrandLogo({ variant = 'monogram', className = '' }: BrandLogoProps) {
  if (variant === 'full') {
    return (
      <img
        src="./logo-dyazlin.jpg"
        alt="D'Yazlin Variedades"
        className={`rounded-2xl object-cover shadow-md ring-1 ring-[#C5A059]/40 ${className}`}
      />
    );
  }

  return (
    <div
      className={`flex items-center justify-center rounded-xl border border-[#C5A059]/60 bg-[#FAF8F5] shadow-xs ${className}`}
    >
      <svg viewBox="0 0 64 64" className="h-full w-full p-1" aria-label="DY">
        <defs>
          <linearGradient id="dyGold" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#E6CC8F" />
            <stop offset="50%" stopColor="#C5A059" />
            <stop offset="100%" stopColor="#9B7630" />
          </linearGradient>
        </defs>
        <text
          x="10"
          y="42"
          fontFamily="Cormorant Garamond, Georgia, serif"
          fontWeight="700"
          fontSize="30"
          fill="url(#dyGold)"
        >
          D
        </text>
        <text
          x="31"
          y="49"
          fontFamily="Cormorant Garamond, Georgia, serif"
          fontWeight="700"
          fontSize="30"
          fill="url(#dyGold)"
        >
          Y
        </text>
        <path
          d="M27 16 C35 12, 41 22, 34 29 C28 34, 21 27, 26 21"
          fill="none"
          stroke="url(#dyGold)"
          strokeWidth="2.1"
          strokeLinecap="round"
        />
      </svg>
    </div>
  );
}
