// The Tyre look's ink drawings (owner, 2026-12-26: "Same family, tyre character"): the same ink,
// colours and boxes as Food & Dairy's (food/art.tsx), so a tile or a sign-in page takes either.
// Money and the account book look the same in every trade, so those three are food/art.tsx's own.

import { Art } from '../food/art.tsx';

/** A tyre on its alloy wheel, seen from the front. Drawn at radius 64; `r` makes it another size. */
const Wheel = ({ x, y, r = 64 }: { x: number; y: number; r?: number }) => (
  <g transform={`translate(${x} ${y}) scale(${r / 64})`}>
    <circle r="64" className="k fk" />
    {/* Its edge, or it would run into what it leans on. */}
    <circle r="65.500" className="l n" />
    <circle r="59.500" className="tread n" />
    <circle r="49" className="l n" />
    <circle r="40" className="k ft" />
    <circle r="33" className="fk" />
    {[0, 72, 144, 216, 288].map((a) => (
      <path key={a} transform={`rotate(${a})`} d="M-5-6-9-35H9L5-6z" className="k fp" />
    ))}
    <circle r="11" className="k fr" />
    <circle r="3.500" className="fp" />
  </g>
);

/** The same tyre small, without the wheel's detail: it would only blur. */
const Tyre = ({ x, y, r }: { x: number; y: number; r: number }) => (
  <g transform={`translate(${x} ${y})`}>
    <circle r={r} className="k fk" />
    <circle r={r * 0.68} className="l n" opacity=".6" />
    <circle r={r * 0.42} className="k ft" />
    <circle r={r * 0.13} className="fk" />
  </g>
);

/** Tyres lying in a pile, `n` high, standing on `y`. */
const Pile = ({ x, y, n }: { x: number; y: number; n: number }) => (
  <g transform={`translate(${x} ${y})`}>
    {Array.from({ length: n }, (_, i) => (
      <g key={i} transform={`translate(0 ${-29 * (i + 1)})`}>
        <rect width="92" height="29" rx="12" className="k fk" />
        <path d="M14 20l7-11M28 20l7-11M42 20l7-11M56 20l7-11M70 20l7-11" className="l n" />
        {i > 0 && <path d="M9 29h74" className="l n" />}
      </g>
    ))}
    <g transform={`translate(46 ${-29 * n + 1})`}>
      <ellipse rx="42" ry="11" className="k fk" />
      <ellipse rx="22" ry="5.500" className="k ft" />
    </g>
  </g>
);

export const TyreSaleArt = () => (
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
    <Pile x={2} y={199} n={4} />
    <Wheel x={136} y={134} />
  </Art>
);

export const TyrePurchaseArt = () => (
  <Art box="0 0 224 122">
    <Tyre x={40} y={24} r={17} />
    <Tyre x={74} y={24} r={17} />
    <Tyre x={108} y={24} r={17} />
    <Tyre x={23} y={56} r={17} />
    <Tyre x={57} y={56} r={17} />
    <Tyre x={91} y={56} r={17} />
    <Tyre x={123} y={56} r={17} />
    <rect x="6" y="66" width="134" height="40" className="k fp" />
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

export const TyrePartyArt = () => (
  <Art box="0 0 176 116">
    <rect x="22" y="36" width="124" height="79" className="k fp" />
    {/* The workshop's door, its shutter rolled half up, and a tyre inside. */}
    <rect x="88" y="52" width="50" height="63" className="k fk" />
    <rect x="88" y="52" width="50" height="22" className="k ft" />
    <path d="M88 59.300h50M88 66.600h50" className="k n" style={{ strokeWidth: 1.4 }} />
    <Tyre x={110} y={99} r={15} />
    <rect x="32" y="52" width="46" height="44" className="k ft" />
    <circle cx="55" cy="69" r="8" className="k fp" />
    <path d="M40 96c0-20 30-20 30 0z" className="k fg" />
    <path d="M27 96h56" className="k n" />
    <rect x="12" y="6" width="144" height="32" className="k fg" />
    <Tyre x={32} y={22} r={11} />
    <path d="M54 17h72M54 27h48" className="w n" />
    <g transform="translate(138 78)">
      <rect width="34" height="34" className="fr" />
      <path d="M17 9v16M9 17h16" className="w n" />
    </g>
  </Art>
);
