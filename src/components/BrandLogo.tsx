interface BrandLogoProps {
  compact?: boolean;
}

export function BrandLogo({ compact = false }: BrandLogoProps) {
  return (
    <span className="inline-flex items-center gap-3 whitespace-nowrap shrink-0 select-none">
      <svg
        width={compact ? 30 : 34}
        height={compact ? 30 : 34}
        viewBox="0 0 40 40"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <defs>
          <linearGradient id="samaraGoldGrad" x1="4" y1="4" x2="36" y2="36" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#F3DC94" />
            <stop offset="52%" stopColor="#D4AF37" />
            <stop offset="100%" stopColor="#9A761A" />
          </linearGradient>
          <linearGradient id="samaraPurpleGrad" x1="6" y1="34" x2="34" y2="6" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#3B1A6E" />
            <stop offset="100%" stopColor="#7C3AED" />
          </linearGradient>
        </defs>
        <rect
          x="1.5"
          y="1.5"
          width="37"
          height="37"
          rx="10"
          fill="#120D1D"
          stroke="url(#samaraGoldGrad)"
          strokeWidth="1.4"
        />
        <path
          d="M20 7.5L31.5 20L20 32.5L8.5 20L20 7.5Z"
          fill="url(#samaraPurpleGrad)"
          fillOpacity="0.45"
          stroke="url(#samaraGoldGrad)"
          strokeWidth="1"
        />
        <path
          d="M24.2 14.8C23.1 13.7 21.5 13.2 19.7 13.3C17.1 13.5 15.6 14.9 15.6 16.6C15.6 18.4 17.3 19.2 20.1 19.8C23.2 20.5 25.1 21.6 25.1 24C25.1 26.5 22.8 28.2 19.6 28.2C17.3 28.2 15.5 27.4 14.2 26"
          stroke="url(#samaraGoldGrad)"
          strokeWidth="2.15"
          strokeLinecap="round"
        />
        <circle cx="26.8" cy="12.2" r="1.5" fill="#F3DC94" />
      </svg>
      <span className="font-display text-lg font-semibold tracking-tight text-[#F6F2FA]">
        Samara <span className="text-[#E5C76B]">IA</span> Marketing
      </span>
    </span>
  );
}
