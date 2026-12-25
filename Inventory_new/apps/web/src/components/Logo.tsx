// The logo: "Q Inventory", everywhere (owner, 2026-12-25). It is in the site's own heading style, the
// first word upright and the second in italics, as in "Sign In". Its Q is Qyroxis's own symbol, traced
// from the owner's files (design/brand/qyroxis), and its full stop is that symbol's blue dot. The
// letters are Instrument Serif, the heading font, kept as a drawing so they always sit right beside
// the Q. Its movement is in logo.css.

import { brand } from '@qi/core';
import { useLocation } from '@tanstack/react-router';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import './logo.css';

/** The Q, `size` units square, its top at `y` (0 is the line the letters stand on). */
const Q = ({ size, y }: { size: number; y: number }) => (
  <g transform={`translate(0 ${y}) scale(${size / 842})`}>
    <path
      className="logo-ring"
      fill="currentColor"
      fillRule="evenodd"
      d="M842 842H421A421 421 0 1 1 718 719ZM424 75A347 347 0 1 0 424 769A347 347 0 1 0 424 75Z"
    />
    <g className="logo-look">
      <circle cx="421" cy="421" r="248" className="logo-blue logo-dot" />
    </g>
  </g>
);

/** I n v e n t o r y, letter by letter. */
const LETTERS = [
  'M192 0L14 0Q0 0 0-10Q0-21 20-24L40-27Q62-30 71-37Q79-45 83-66L219-654Q224-675 219-682Q214-689 194-693L174-697Q161-700 161-708Q161-720 179-720L357-720Q371-720 371-710Q371-699 351-696L331-693Q309-690 301-682Q293-675 288-654L152-66Q148-45 153-38Q157-31 177-27L197-23Q210-20 210-12Q210 0 192 0',
  'M339-13L434-412Q439-434 436-446Q432-459 417-459Q399-459 378-432Q356-406 329-332Q325-319 315-319Q300-319 307-337Q329-406 354-445Q378-484 403-500Q428-516 449-516Q482-516 496-491Q510-467 497-411L472-303Q471-296 475-295Q479-294 482-300Q521-381 557-428Q593-476 625-496Q657-516 683-516Q720-516 737-486Q754-456 737-394L661-104Q654-76 660-62Q666-48 682-48Q702-48 722-74Q741-101 762-175Q765-186 775-186Q783-186 785-180Q786-174 784-166Q765-98 743-59Q721-21 699-6Q676 9 653 9Q617 9 599-21Q581-51 597-114L674-404Q685-443 678-458Q670-473 656-473Q634-473 606-445Q578-418 549-370Q520-323 492-263Q464-203 442-138Q419-73 405-11Q402 0 391 0L350 0Q336 0 339-13',
  'M958 9Q909 9 885-28Q861-65 876-123L953-412Q966-459 937-459Q916-459 896-429Q875-399 851-331Q847-319 837-319Q832-319 829-323Q826-328 828-335Q886-516 973-516Q1007-516 1019-488Q1031-460 1018-411L939-113Q928-71 938-48Q947-26 972-26Q1001-26 1034-54Q1066-82 1095-127Q1124-172 1142-226Q1160-280 1160-332Q1160-374 1151-398Q1142-423 1133-440Q1123-457 1123-477Q1123-516 1157-516Q1205-516 1205-410Q1205-334 1183-259Q1161-185 1125-124Q1089-64 1046-27Q1002 9 958 9',
  'M1348 9Q1295 9 1263-32Q1231-74 1231-150Q1231-216 1255-281Q1278-346 1316-399Q1354-452 1400-484Q1445-516 1488-516Q1535-516 1556-493Q1576-471 1576-433Q1576-388 1545-343Q1513-299 1457-264Q1400-229 1324-212Q1302-207 1301-187Q1300-180 1300-172Q1300-165 1300-158Q1300-101 1320-72Q1339-43 1373-43Q1411-43 1447-78Q1482-113 1506-177Q1509-186 1518-186Q1524-186 1526-181Q1527-176 1525-169Q1493-81 1448-36Q1402 9 1348 9M1311-250Q1309-243 1314-238Q1318-234 1325-236Q1387-253 1429-287Q1471-322 1493-365Q1514-408 1514-449Q1514-491 1481-491Q1452-491 1418-457Q1384-423 1355-368Q1326-313 1311-250',
  'M1620-13L1715-412Q1720-434 1717-446Q1713-459 1698-459Q1680-459 1659-432Q1637-406 1610-332Q1606-319 1596-319Q1581-319 1588-337Q1610-406 1635-445Q1659-484 1684-500Q1709-516 1730-516Q1763-516 1777-491Q1791-467 1778-411L1753-303Q1752-296 1756-295Q1760-294 1763-300Q1802-381 1838-428Q1874-476 1906-496Q1938-516 1964-516Q2001-516 2018-486Q2035-456 2018-394L1942-104Q1935-76 1941-62Q1947-48 1963-48Q1983-48 2003-74Q2022-101 2043-175Q2046-186 2056-186Q2064-186 2066-180Q2067-174 2065-166Q2046-98 2024-59Q2002-21 1980-6Q1957 9 1934 9Q1898 9 1880-21Q1862-51 1878-114L1955-404Q1966-443 1959-458Q1951-473 1937-473Q1915-473 1887-445Q1859-418 1830-370Q1801-323 1773-263Q1745-203 1723-138Q1700-73 1686-11Q1683 0 1672 0L1631 0Q1617 0 1620-13',
  'M2190 9Q2156 9 2137-18Q2118-45 2131-105L2214-467Q2217-482 2202-482L2164-482Q2150-482 2150-495Q2150-502 2155-506Q2160-510 2167-510L2203-510Q2226-510 2230-531L2254-638Q2257-649 2268-649L2309-649Q2323-649 2320-636L2295-525Q2292-510 2307-510L2364-510Q2381-510 2381-497Q2381-482 2360-482L2306-482Q2284-482 2279-461L2195-95Q2190-73 2197-60Q2203-48 2219-48Q2242-48 2262-74Q2281-100 2303-173Q2307-186 2316-186Q2323-186 2325-180Q2327-174 2322-158Q2303-90 2281-54Q2258-18 2235-4Q2212 9 2190 9',
  'M2508 9Q2446 9 2410-42Q2374-94 2374-182Q2374-247 2395-307Q2416-367 2451-414Q2485-461 2528-488Q2570-516 2613-516Q2675-516 2711-465Q2747-414 2747-325Q2747-260 2726-200Q2705-140 2671-93Q2636-46 2594-18Q2551 9 2508 9M2506-15Q2538-15 2569-46Q2599-77 2624-128Q2649-179 2664-241Q2679-304 2679-367Q2679-492 2614-492Q2583-492 2552-461Q2521-431 2497-380Q2472-329 2457-266Q2442-204 2442-141Q2442-15 2506-15',
  'M2873 0L2832 0Q2818 0 2821-13L2916-412Q2921-434 2918-446Q2914-459 2899-459Q2881-459 2860-432Q2838-406 2811-332Q2807-319 2797-319Q2782-319 2789-337Q2811-406 2836-445Q2860-484 2885-500Q2910-516 2931-516Q2964-516 2978-491Q2992-467 2979-411L2968-364Q2967-357 2971-356Q2975-355 2978-361Q3016-448 3047-482Q3078-516 3118-516Q3145-516 3159-501Q3172-487 3172-462Q3172-437 3160-422Q3148-407 3129-407Q3113-407 3106-415Q3099-423 3096-433Q3092-444 3088-452Q3084-460 3075-460Q3060-460 3036-422Q3012-384 2985-319Q2957-255 2932-175Q2906-95 2887-11Q2884 0 2873 0',
  'M3129 215Q3091 215 3070 196Q3049 176 3049 148Q3049 127 3060 117Q3071 106 3084 106Q3103 106 3111 116Q3119 126 3123 140Q3127 153 3136 163Q3144 173 3163 173Q3200 173 3236 144Q3272 114 3295 63Q3318 11 3315-53L3300-412Q3299-438 3291-448Q3283-459 3271-459Q3249-459 3229-432Q3209-406 3196-332Q3193-319 3183-319Q3169-319 3172-337Q3184-406 3206-445Q3227-484 3252-500Q3276-516 3297-516Q3328-516 3346-494Q3364-473 3366-421L3380-37Q3380-30 3385-28Q3389-27 3393-33Q3428-82 3457-134Q3485-187 3502-238Q3519-289 3519-332Q3519-374 3510-398Q3501-423 3492-440Q3482-457 3482-477Q3482-516 3516-516Q3564-516 3564-410Q3564-352 3544-283Q3524-215 3490-144Q3455-74 3411-10Q3366 54 3318 105Q3269 156 3221 186Q3172 215 3129 215',
];

/** "Inventory" and its full stop, 3689 units wide. */
const Name = ({ firm = false }: { firm?: boolean }) => (
  <>
    {/* At menu size the thin strokes would fade, so there they are a hair thicker. */}
    <g
      fill="currentColor"
      stroke={firm ? 'currentColor' : undefined}
      strokeWidth="18"
      strokeLinejoin="round"
    >
      {LETTERS.map((d, i) => (
        <path key={i} d={d} className="logo-letter" style={{ '--i': i } as CSSProperties} />
      ))}
    </g>
    <circle cx="3629" cy="-58" r="60" className="logo-blue logo-stop" />
  </>
);

/** The industry under the name, as wide as it. A short one keeps its letters together, with a rule
 *  on each side to fill the line. */
const Industry = ({ name }: { name: string }) =>
  name.length > 7 ? (
    <text x="8" y="551" textLength="3681" className="logo-industry">
      {name}
    </text>
  ) : (
    <>
      <path
        d={`M8 412H${1848 - name.length * 215 - 190}M${1848 + name.length * 215 + 190} 412H3689`}
        className="logo-rule"
      />
      <text
        x={1848 - name.length * 215}
        y="551"
        textLength={name.length * 430}
        className="logo-industry"
      >
        {name}
      </text>
    </>
  );

/** The Q by itself, a little drawing for a line of text. */
export const QMark = ({ className = '' }: { className?: string }) => (
  <svg
    viewBox="0 0 842 842"
    aria-hidden="true"
    className={`flex-none overflow-visible ${className}`}
  >
    <Q size={842} y={0} />
  </svg>
);

/** The name in a line of small text, such as the bottom bar: the Q, then "Inventory". */
export const BrandLine = () => (
  <span className="inline-flex items-center gap-1.5" title={brand.appName}>
    <QMark className="size-3.5" />
    Inventory
  </span>
);

/** The waiting sign: the Q with its dot bouncing. */
export const Waiting = ({ className = '' }: { className?: string }) => (
  <p
    className={`logo-waiting m-0 flex items-center gap-2.5 text-[15px] text-muted-foreground ${className}`}
  >
    <QMark className="size-6 text-foreground" />
    Loading…
  </p>
);

/** The short logo, for the menu and the top bars. With an industry, that is a second line and the Q
 *  stands as tall as both. Give it a height; the width follows. It moves when the app opens and when it
 *  is pointed at; when another page opens, the dot only gives a small bob. */
export function Logo({ industry, className = '' }: { industry?: string; className?: string }) {
  const page = useLocation({ select: (l) => l.pathname });
  const [shown, setShown] = useState(page);
  // A new n draws the logo afresh, which plays its movement.
  const [move, setMove] = useState({ n: 0, kind: 'logo-moving' });
  if (shown !== page) {
    setShown(page);
    setMove({ n: move.n + 1, kind: 'logo-bobbing' });
  }
  const drawing = {
    role: 'img',
    className: `${move.kind} pointer-events-none block w-auto overflow-visible ${className}`,
  };
  return (
    <span
      className="block w-fit flex-none"
      onMouseEnter={() => setMove((m) => ({ n: m.n + 1, kind: 'logo-moving' }))}
    >
      {industry ? (
        <svg
          {...drawing}
          key={move.n}
          viewBox="0 -735 5299 1290"
          aria-label={`${brand.appName}, ${industry}`}
          style={{ '--hop-x': '-4594px', '--hop-y': '-32px' } as CSSProperties}
        >
          <Q size={1290} y={-735} />
          <g transform="translate(1610 0)">
            <Name firm />
            <Industry name={industry.toUpperCase()} />
          </g>
        </svg>
      ) : (
        <svg
          {...drawing}
          key={move.n}
          viewBox="0 -835 4909 1050"
          aria-label={brand.appName}
          style={{ '--hop-x': '-4359px', '--hop-y': '-287px' } as CSSProperties}
        >
          <Q size={980} y={-835} />
          <g transform="translate(1220 0)">
            <Name firm />
          </g>
        </svg>
      )}
    </span>
  );
}

/** Goods that go into the Q as the sign-in page opens: a box, a milk carton and a tyre. */
const GOODS = [
  <>
    <path d="M-42-22h84v62h-84z" className="k t" />
    <path d="M-48-40h96v20h-96z" className="k t" />
    <path d="M-9-40H9v34L0-13l-9 7z" className="k r" />
  </>,
  <>
    <path d="M-28-14-16-40h32l12 26v58h-56z" className="k p" />
    <path d="M-16-52h32v12h-32zM-28-14h56" className="k p" />
    <path d="M-28 10c10-8 18 7 28 0s18 7 28 0v34h-56z" className="k g" />
  </>,
  <>
    <circle r="46" className="i" />
    <circle r="41" className="tread" />
    <circle r="25" className="k p" />
    <circle r="8" className="i" />
  </>,
];

/** How far the dot leans towards the pointer, in the Q's own units (the ring is 99 away from it). */
const LEAN = 58;

/** The big logo for the sign-in page. As the page opens, goods drop into the Q and its dot grows with
 *  each, like stock being counted in; the name rises letter by letter, and a drop hops from the Q to
 *  become the full stop. After that the dot leans a little towards the pointer. */
export function LogoHero({ className = '' }: { className?: string }) {
  const svg = useRef<SVGSVGElement>(null);
  useEffect(() => {
    const lean = (x: number, y: number) => {
      svg.current?.style.setProperty('--look-x', `${x}px`);
      svg.current?.style.setProperty('--look-y', `${y}px`);
    };
    const follow = (e: PointerEvent) => {
      const ring = svg.current?.querySelector('.logo-ring')?.getBoundingClientRect();
      if (!ring || e.pointerType === 'touch') return;
      const x = e.clientX - (ring.left + ring.width / 2);
      const y = e.clientY - (ring.top + ring.height / 2);
      // Fully over once the pointer is outside the Q, less while it is inside.
      const far = LEAN / Math.max(Math.hypot(x, y), ring.width / 2);
      lean(x * far, y * far);
    };
    const rest = () => lean(0, 0);
    window.addEventListener('pointermove', follow);
    document.documentElement.addEventListener('pointerleave', rest);
    return () => {
      window.removeEventListener('pointermove', follow);
      document.documentElement.removeEventListener('pointerleave', rest);
    };
  }, []);
  return (
    <svg
      ref={svg}
      viewBox="0 0 3689 3160"
      preserveAspectRatio="xMinYMax meet"
      role="img"
      aria-label={brand.appName}
      className={`logo-hero overflow-visible ${className}`}
      style={{ '--hop-x': '-2704px', '--hop-y': '-1717px', '--hop-up': '700px' } as CSSProperties}
    >
      <Q size={1850} y={0} />
      <g transform="translate(925 925) scale(9)" aria-hidden="true">
        {GOODS.map((art, i) => (
          <g key={i} className="logo-goods" style={{ '--i': i } as CSSProperties}>
            {art}
          </g>
        ))}
      </g>
      <g transform="translate(0 2700)">
        <Name />
      </g>
      <text x="8" y="3145" textLength="3681" className="logo-industry logo-what">
        STOCK · SALES · PURCHASE · ACCOUNTS · GST
      </text>
    </svg>
  );
}
