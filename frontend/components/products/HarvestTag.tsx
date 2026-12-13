import Link from 'next/link';
import { formatDate, formatNumber } from '@/lib/utils/format';
import type { Harvest } from '@/types';

/** The signature element: a tag hung on the crate, carrying real data from the latest orchard batch. */
export function HarvestTag({ harvest, flat = false, title = 'Picked this week' }: { harvest: Harvest; flat?: boolean; title?: string }) {
  return (
    <aside className={`fb-harvest-tag ${flat ? 'is-flat' : ''}`} aria-label="Latest orchard harvest">
      <div className="tag-title">{title}</div>
      <Link href={`/products/${harvest.productSlug}`} className="fw-semibold text-decoration-underline">
        {harvest.productName}
      </Link>
      <dl>
        <dt>Picked</dt>
        <dd>{formatDate(harvest.harvestDate)}</dd>
        <dt>Block</dt>
        <dd>{harvest.orchardBlock}</dd>
        <dt>Batch</dt>
        <dd>{formatNumber(harvest.quantity)} kg, {harvest.grade}</dd>
        {harvest.brixLevel != null && (
          <>
            <dt>Sweetness</dt>
            <dd>{harvest.brixLevel}° Brix</dd>
          </>
        )}
      </dl>
    </aside>
  );
}

/** Terraced Himalayan hillside with apple trees — decorative. */
export function OrchardIllustration() {
  const tree = (x: number, y: number, s = 1) => (
    <g transform={`translate(${x} ${y}) scale(${s})`} key={`${x}-${y}`}>
      <rect x="-4" y="0" width="8" height="26" rx="3" fill="#6B4A2B" />
      <circle cx="0" cy="-8" r="24" fill="#3B8A4E" />
      <circle cx="-14" cy="2" r="16" fill="#2F7341" />
      <circle cx="14" cy="0" r="17" fill="#357D47" />
      <circle cx="-8" cy="-12" r="4" fill="#D63B33" />
      <circle cx="9" cy="-4" r="4" fill="#D63B33" />
      <circle cx="-2" cy="4" r="4" fill="#C2362F" />
      <circle cx="14" cy="-16" r="3.6" fill="#D63B33" />
    </g>
  );
  return (
    <svg viewBox="0 0 560 440" role="img" aria-label="Apple trees on terraced hills">
      <rect width="560" height="440" rx="28" fill="#E7F0E5" />
      <circle cx="430" cy="92" r="40" fill="#F6D77A" />
      <path d="M0 210 L110 110 L190 170 L290 70 L400 175 L470 120 L560 190 V440 H0 Z" fill="#C9DCC6" />
      <path d="M262 98 L290 70 L318 98 L304 92 L290 102 L276 92 Z" fill="#fff" />
      <path d="M0 260 C 120 220 240 250 340 230 C 430 212 500 222 560 236 V440 H0 Z" fill="#9FC48F" />
      <path d="M0 315 C 130 285 250 312 360 295 C 450 282 510 290 560 300 V440 H0 Z" fill="#7DB070" />
      <path d="M0 370 C 140 348 260 368 370 356 C 460 346 520 352 560 360 V440 H0 Z" fill="#5E9A57" />
      {[60, 150, 240, 330, 420, 505].map((x, i) => tree(x, 236 + (i % 2) * 6, 0.62))}
      {[30, 130, 230, 330, 430, 525].map((x, i) => tree(x, 290 + (i % 2) * 5, 0.8))}
      {[90, 210, 330, 450].map((x) => tree(x, 350, 1))}
      <g transform="translate(250 392)">
        <path d="M-46 0 H46 L40 34 H-40 Z" fill="#C89B62" />
        <path d="M-46 0 H46 L44 9 H-44 Z" fill="#B3854D" />
        <circle cx="-24" cy="-6" r="11" fill="#D63B33" />
        <circle cx="-2" cy="-9" r="11" fill="#C2362F" />
        <circle cx="20" cy="-6" r="11" fill="#D63B33" />
        <path d="M46 6 C 70 0 96 -8 118 -30" stroke="#8A6A3E" strokeWidth="1.6" fill="none" strokeDasharray="3 3" />
      </g>
    </svg>
  );
}
