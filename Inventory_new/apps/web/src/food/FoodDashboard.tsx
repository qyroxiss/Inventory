// The Food & Dairy dashboard (approved design, 2026-12-24: design/food-dairy): the same greeting,
// figures, quick actions, week and latest transactions as the usual one, with a picture tile for
// each quick action and a plain-word line under every name. One screen on a laptop, no scrolling;
// a phone gets one column.

import { compact, inr } from '@qi/core';
import { Link } from '@tanstack/react-router';
import type { ComponentType } from 'react';
import { useAccess } from '../access.tsx';
import { Icon } from '../components/Icon.tsx';
import { ICONS, QUICK_ACTIONS, slug } from '../screens/main/nav.ts';
import { useDashboard } from '../screens/main/useDashboard.ts';
import { JournalArt, PartyArt, PaymentArt, PurchaseArt, ReceiptArt, SaleArt } from './art.tsx';
import { FIGURE_HELP, TILE_HELP } from './words.ts';

type Action = (typeof QUICK_ACTIONS)[number]['label'];
const ART: Record<Action, ComponentType> = {
  'New Sale': SaleArt,
  'New Purchase': PurchaseArt,
  Receipt: ReceiptArt,
  Payment: PaymentArt,
  'Journal Entry': JournalArt,
  'New Party': PartyArt,
};
/** New Sale leads, then the app's own order. */
const TILES = [...QUICK_ACTIONS].sort(
  (a, b) => Number(b.label === 'New Sale') - Number(a.label === 'New Sale'),
);

/** A name with its last word in italics, as the site's headings have. */
const Name = ({ text }: { text: string }) => {
  const words = text.split(' ');
  const last = words.pop();
  return (
    <b>
      {words.length ? (
        <>
          {words.join(' ')} <i>{last}</i>
        </>
      ) : (
        last
      )}
    </b>
  );
};

export function FoodDashboard() {
  const access = useAccess();
  const { me, d, figures, greeting, today, isError, refetch } = useDashboard();
  const tiles = TILES.filter((a) => access.view(a.screen));

  return (
    <div className="flex h-full min-h-[560px] flex-col gap-5 max-lg:h-auto max-lg:min-h-0 max-lg:gap-4">
      <div className="flex flex-none flex-wrap items-end justify-between gap-x-5 gap-y-1.5">
        <div>
          <h1 className="m-0 mb-1.5 font-serif text-[40px] font-normal leading-none max-md:text-[34px]">
            {greeting}, <span className="italic">{me?.userName}</span>
          </h1>
          <p className="m-0 text-[15px] text-muted-foreground">
            Here's what's happening in your business today.
          </p>
        </div>
        <span className="ledger-label">{today}</span>
      </div>

      <dl className="fd-figures m-0 flex-none">
        {figures.map(([title, value, t], i) => (
          <div key={title} className="min-w-0">
            <dt>
              <span className="ledger-label block truncate">{title}</span>
              <span className="block text-sm leading-tight text-muted-foreground">
                {FIGURE_HELP[i]}
              </span>
            </dt>
            <dd className="m-0 mt-[7px] flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
              <span className="font-serif text-[34px] leading-none max-sm:text-[28px]">
                {value}
              </span>
              {t && (
                <span
                  className={`font-mono text-[13px] ${t.up ? 'text-primary-text' : 'text-destructive'}`}
                >
                  {t.up ? '▲' : '▼'} {t.text}
                </span>
              )}
            </dd>
          </div>
        ))}
      </dl>

      {isError && (
        <p className="m-0 flex-none text-[15px] text-muted-foreground">
          Could not read the dashboard figures.{' '}
          <button type="button" onClick={refetch} className="fd-link text-foreground">
            Try again
          </button>
        </p>
      )}

      <div className="flex min-h-0 flex-1 gap-6 max-lg:flex-none max-lg:flex-col max-lg:gap-4">
        {tiles.length > 0 && (
          <section
            aria-label="Quick Actions"
            className={`fd-tiles min-w-0 flex-[1.62_1_0] ${tiles.length < TILES.length ? 'some' : ''}`}
          >
            {tiles.map((a) => {
              const Art = ART[a.label];
              const size =
                a.label === 'New Sale' ? 'fd-big' : a.label === 'New Purchase' ? 'fd-second' : '';
              return (
                <Link
                  key={a.label}
                  to="/app/$screen"
                  params={{ screen: slug(a.screen) }}
                  className={`fd-tile ${size}`}
                >
                  <Name text={a.label} />
                  <span className="hp">{TILE_HELP[a.label]}</span>
                  {a.label === 'New Sale' && (
                    <span aria-hidden="true" className="ar">
                      →
                    </span>
                  )}
                  <span className="pic">
                    <Art />
                  </span>
                </Link>
              );
            })}
          </section>
        )}

        <div className="flex min-w-0 flex-[1_1_0] flex-col gap-[18px] max-lg:flex-none max-lg:gap-4">
          <section className="flex min-h-[172px] flex-1 flex-col border border-border bg-card px-5 pb-2.5 pt-3.5 max-lg:min-h-[240px] max-lg:px-3.5">
            <div className="flex flex-none items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="m-0 font-serif text-2xl font-normal leading-none">
                  Sales — Last 7 Days
                </h2>
                <span className="text-[13px] text-muted-foreground">in Indian Rupees (₹)</span>
              </div>
              <span className="flex-none border border-border px-2 py-[3px] font-mono text-xs">
                This Week
              </span>
            </div>
            <WeekBars values={d?.weekValues ?? []} labels={d?.weekLabels ?? []} />
          </section>

          {/* As tall as its rows; on a short screen the rows scroll and the page doesn't. */}
          <section className="flex min-h-0 flex-[0_1_auto] flex-col border border-border bg-card px-5 pb-1 pt-3.5 max-lg:px-3.5">
            <div className="flex flex-none items-baseline justify-between border-b-2 border-foreground pb-[7px]">
              <h2 className="m-0 font-serif text-2xl font-normal leading-none">
                Recent Transactions
              </h2>
              {access.view('Day Book') && (
                <Link
                  to="/app/$screen"
                  params={{ screen: 'day-book' }}
                  className="text-sm text-primary-text hover:underline"
                >
                  View all →
                </Link>
              )}
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto">
              {d?.recent.map((r, i) => {
                const tone =
                  r.isIn === null ? '' : r.isIn ? 'text-primary-text' : 'text-destructive';
                return (
                  <div
                    key={i}
                    className="grid min-h-[46px] grid-cols-[26px_minmax(0,1fr)_auto] items-center gap-3 border-b border-border last:border-b-0"
                  >
                    <span
                      aria-hidden="true"
                      className={`grid size-[26px] place-items-center border border-current ${tone || 'text-muted-foreground'}`}
                    >
                      {r.isIn === null ? (
                        '•'
                      ) : (
                        <Icon d={r.isIn ? ICONS.moneyIn : ICONS.moneyOut} size={14} width={2.2} />
                      )}
                    </span>
                    <span className="min-w-0 leading-[1.3]">
                      <b className="block text-[14.5px] font-semibold">{r.type}</b>
                      <span className="block truncate text-[13px] text-muted-foreground">
                        {r.party}
                      </span>
                    </span>
                    <span className="text-right font-mono leading-[1.3]">
                      <span className={`block text-[14.5px] font-medium ${tone}`}>
                        {r.isIn === null ? '' : r.isIn ? '+' : '−'}
                        {inr(r.amount)}
                      </span>
                      <span className="text-xs text-muted-foreground">{r.when}</span>
                    </span>
                  </div>
                );
              })}
              {d && d.recent.length === 0 && (
                <p className="m-0 py-5 text-[15px] text-muted-foreground">No transactions yet.</p>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

/** The 7-day bars, today in green, each with MDA's short figure (₹32K → "32K"). */
function WeekBars({ values, labels }: { values: number[]; labels: string[] }) {
  const max = Math.max(...values, 0) || 1;
  return (
    <>
      <div className="mt-1.5 grid min-h-0 flex-1 grid-cols-7 items-end gap-3 border-b-[1.5px] border-foreground bg-[repeating-linear-gradient(to_top,var(--border)_0_1px,transparent_1px_30px)] max-sm:gap-2">
        {values.map((v, i) => (
          <div
            key={i}
            title={`${labels[i]}: ${inr(v)}`}
            className="flex h-full min-h-0 flex-col items-center justify-end gap-[3px]"
          >
            <span
              className={`bg-card px-0.5 font-mono text-xs leading-tight ${i === 6 ? 'text-primary-text' : 'text-muted-foreground'}`}
            >
              {compact(v)}
            </span>
            <div
              className="w-full max-w-[38px]"
              style={{
                height: `max(2px, ${Math.round((v / max) * 100)}%)`,
                background:
                  i === 6
                    ? 'var(--primary)'
                    : 'color-mix(in srgb, var(--border) 78%, var(--field-border))',
              }}
            />
          </div>
        ))}
      </div>
      <div className="grid flex-none grid-cols-7 gap-3 pt-[5px] text-center font-mono text-xs text-muted-foreground max-sm:gap-2">
        {labels.map((l, i) => (
          <span key={i} className={i === 6 ? 'font-semibold text-foreground' : ''}>
            {l}
          </span>
        ))}
      </div>
    </>
  );
}
