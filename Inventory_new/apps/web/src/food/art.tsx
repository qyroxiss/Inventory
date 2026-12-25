// The Food & Dairy ink drawings, in the site's own colours (food.css, "Drawings"). Each stands on
// the bottom edge of its box, so it sits on a tile's double rule like goods on a shelf.
// Made from the approved design: design/food-dairy/source/art.mjs.

import type { ReactNode } from 'react';

export const Art = ({ box, children }: { box: string; children: ReactNode }) => (
  <svg viewBox={box} className="fd-art" aria-hidden="true">
    {children}
  </svg>
);

export const SaleArt = () => (
  <Art box="0 14 310 186">
    <g transform="translate(208 0)">
      <path
        d="M0 34l8-10 8 10 8-10 8 10 8-10 8 10 8-10 8 10 8-10 8 10 8-10 8 10v165H0z"
        className="k fp"
      />
      <path d="M14 56h44" className="k n" />
      <path d="M14 74h68M14 90h68M14 106h68M14 122h68" className="t n" />
      <path d="M14 138h68M14 143h68" className="k n" style={{ strokeWidth: 1.6 }} />
      <rect x="14" y="154" width="68" height="30" className="fg" />
      <path
        transform="translate(24 160) scale(0.92)"
        d="M0 0h12M0 5h12M2 0c8 0 8 10 0 10H0l8 9"
        className="w n"
      />
      <path d="M44 169h28" className="w n" />
    </g>
    <g transform="translate(4 0)">
      <path d="M0 106 12 76h40l12 30v93H0z" className="k fp" />
      <path d="M12 76V64h40v12" className="k fp" />
      <path d="M0 106h64M12 76l10 30M52 76 42 106" className="k n" />
      <path d="M0 138c12-9 20 8 32 0s20 8 32 0v61H0z" className="k fg" />
      <path d="M20 164c0-9 24-9 24 0l-3 22H23z" className="fp" />
    </g>
    <g transform="translate(88 0)">
      <path
        d="M8 62h84c8 6 10 12 10 22v104c0 7-4 11-11 11H9c-7 0-11-4-11-11V84c0-10 2-16 10-22z"
        className="k fp"
      />
      <path d="M4 92c14-7 26 6 46 0s32 6 46 0v94c0 5-3 8-8 8H12c-5 0-8-3-8-8z" className="ft" />
      <rect x="-2" y="112" width="104" height="58" className="k fr" />
      <path d="M4 118h92M4 164h92" className="l n" />
      <path d="M50 122c8 10 13 16 13 23a13 13 0 0 1-26 0c0-7 5-13 13-23z" className="fp" />
      <rect x="2" y="36" width="96" height="26" className="k fk" />
      <path
        d="M16 41v16M28 41v16M40 41v16M52 41v16M64 41v16M76 41v16M88 41v16"
        className="l n"
        opacity=".55"
      />
      <path d="M10 78v26" className="w n" opacity=".9" />
    </g>
  </Art>
);

export const PurchaseArt = () => (
  <Art box="0 0 224 122">
    <g>
      <rect x="30" y="8" width="44" height="36" className="k ft" />
      <path d="M46 8v16h12V8" className="k n" />
      <rect x="78" y="16" width="36" height="28" className="k ft" />
      <path d="M90 16v12h12V16" className="k n" />
    </g>
    <rect x="6" y="44" width="134" height="62" className="k fp" />
    <path d="M6 78h134v14H6z" className="fr" />
    <path d="M6 78h134M6 92h134" className="k n" />
    <path d="M140 52h34l30 30v24h-64z" className="k fg" />
    <path d="M150 60h20l20 20h-40z" className="k fp" />
    <path d="M204 96h10v10h-10" className="k ft" />
    <circle cx="42" cy="106" r="15" className="k fk" />
    <circle cx="42" cy="106" r="6" className="fp" />
    <circle cx="172" cy="106" r="15" className="k fk" />
    <circle cx="172" cy="106" r="6" className="fp" />
  </Art>
);

export const ReceiptArt = () => (
  <Art box="0 0 160 104">
    <g transform="translate(46 30) rotate(-14)">
      <rect width="82" height="44" className="k fg" />
      <rect x="6" y="6" width="70" height="32" className="l n" />
      <circle cx="41" cy="22" r="11" className="fp" />
      <path
        transform="translate(37 15.5) scale(0.68)"
        d="M0 0h12M0 5h12M2 0c8 0 8 10 0 10H0l8 9"
        className="g n"
      />
    </g>
    <g transform="translate(56 58) rotate(0)">
      <rect width="82" height="44" className="k fg" />
      <rect x="6" y="6" width="70" height="32" className="l n" />
      <circle cx="41" cy="22" r="11" className="fp" />
      <path
        transform="translate(37 15.5) scale(0.68)"
        d="M0 0h12M0 5h12M2 0c8 0 8 10 0 10H0l8 9"
        className="g n"
      />
    </g>
    <g className="k ft">
      <path d="M8 92h36v11H8z" />
      <path d="M8 81h36v11H8z" />
      <path d="M8 70h36v11H8z" />
      <path d="M8 59h36v11H8z" />
      <path d="M8 48h36v11H8z" />
    </g>
    <g transform="translate(120 4)">
      <rect width="34" height="34" className="fg" />
      <path d="M24 10 11 23M11 13v10h10" className="w n" />
    </g>
  </Art>
);

export const PaymentArt = () => (
  <Art box="0 0 160 104">
    <g transform="translate(40 10) rotate(-7)">
      <rect width="82" height="44" className="k fg" />
      <rect x="6" y="6" width="70" height="32" className="l n" />
      <circle cx="41" cy="22" r="11" className="fp" />
      <path
        transform="translate(37 15.5) scale(0.68)"
        d="M0 0h12M0 5h12M2 0c8 0 8 10 0 10H0l8 9"
        className="g n"
      />
    </g>
    <path d="M20 40h104c5 0 8 3 8 8v55H12V48c0-5 3-8 8-8z" className="k ft" />
    <path d="M12 54h120" className="k n" />
    <path d="M96 66h40v20H96a10 10 0 0 1 0-20z" className="k fp" />
    <circle cx="100" cy="76" r="3.500" className="fk" />
    <g transform="translate(120 0)">
      <rect width="34" height="34" className="fr" />
      <path d="M11 24 24 11M14 11h10v10" className="w n" />
    </g>
  </Art>
);

export const JournalArt = () => (
  <Art box="0 0 160 112">
    <rect x="30" y="8" width="82" height="103" className="k fr" />
    <path d="M44 8v103" className="k n" />
    <path d="M37 22v0M37 40v0M37 58v0M37 76v0M37 94v0" className="w n" style={{ strokeWidth: 5 }} />
    <rect x="56" y="24" width="44" height="30" className="k fp" />
    <path d="M63 34h30M63 43h20" className="t n" />
    <path d="M112 66c12 0 12 14 4 20" className="k n" />
    <g transform="rotate(16 134 60)">
      <path d="M128 14h12v72l-6 14-6-14z" className="k fg" />
      <path d="M128 26h12M128 86h12" className="k n" />
    </g>
  </Art>
);

export const PartyArt = () => (
  <Art box="0 0 176 116">
    <rect x="22" y="40" width="124" height="75" className="k fp" />
    <rect x="96" y="58" width="38" height="57" className="k fk" />
    <circle cx="126" cy="88" r="2.600" className="fp" />
    <rect x="32" y="58" width="54" height="38" className="k ft" />
    <circle cx="59" cy="72" r="8" className="k fp" />
    <path d="M44 96c0-18 30-18 30 0z" className="k fg" />
    <path d="M26 96h66" className="k n" />
    <path d="M15 14h23v22a11.500 9 0 0 1-23 0z" className="k fg" />
    <path d="M38 14h23v22a11.500 9 0 0 1-23 0z" className="k fp" />
    <path d="M61 14h23v22a11.500 9 0 0 1-23 0z" className="k fg" />
    <path d="M84 14h23v22a11.500 9 0 0 1-23 0z" className="k fp" />
    <path d="M107 14h23v22a11.500 9 0 0 1-23 0z" className="k fg" />
    <path d="M130 14h23v22a11.500 9 0 0 1-23 0z" className="k fp" />
    <path d="M12 5h144v9H12z" className="k fk" />
    <g transform="translate(138 78)">
      <rect width="34" height="34" className="fr" />
      <path d="M17 9v16M9 17h16" className="w n" />
    </g>
  </Art>
);
