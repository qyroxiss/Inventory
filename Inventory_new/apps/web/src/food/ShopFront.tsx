// The second sign-in page (owner, 2026-12-25: "the second login page still needs improvement"): the
// sign-in form is the front of the customer's own shop. The company is on the signboard, its year on
// the tag, and a road runs past with a delivery on its way. Over the door is what that trade has
// there: a striped awning for Food & Dairy, a roller shutter for Tyre (trade/trade.tsx). What the
// form does is SignInPanel.tsx's; books.css has the looks.

import type { CSSProperties, ReactNode } from 'react';
import { Icon } from '../components/Icon.tsx';
import { useTrade } from '../trade/trade.tsx';
import './books.css';

const SWAP = 'M7 4 3 8l4 4M3 8h14M17 12l4 4-4 4M21 16H7';
/** An odd number, so the awning is green at both ends. */
const STRIPES = 11;

export function ShopFront({
  name,
  year,
  dates,
  onChange,
  children,
}: {
  name: string;
  /** '2026-2027' for the tag; '' when the company has none yet. No company, no tag. */
  year?: string;
  dates?: string;
  /** Phones and tablets, where the other companies are below the shop. */
  onChange?: () => void;
  children: ReactNode;
}) {
  const { front } = useTrade();
  return (
    <div className={`fd-shop ${front}`}>
      <div className="fd-sign">
        <span className={`name ${name.length > 32 ? 'long' : ''}`}>{name}</span>
        {onChange && (
          <button type="button" onClick={onChange} aria-label="Choose another company or year">
            <Icon d={SWAP} size={17} width={2} />
            Change
          </button>
        )}
      </div>
      {front === 'awning' ? (
        <div className="fd-awning" aria-hidden="true">
          {Array.from({ length: STRIPES }, (_, i) => (
            <i key={i} style={{ '--i': i } as CSSProperties} />
          ))}
        </div>
      ) : (
        <div className="fd-shutter" aria-hidden="true" />
      )}
      <div className="fd-front">
        {front === 'shutter' && (
          // Down over the door as the page opens, then it rolls up into its box.
          <span className="fd-roll" aria-hidden="true">
            <i />
          </span>
        )}
        {year !== undefined && (
          <span className="fd-tag" title={dates}>
            {year ? (
              <>
                <small>FY</small> {year}
              </>
            ) : (
              'No year yet'
            )}
          </span>
        )}
        {children}
      </div>
    </div>
  );
}

/** The goods standing on the Sign In button, as on a shop's counter. */
export function Counter({ children }: { children: ReactNode }) {
  const Goods = useTrade().art['New Sale'];
  return (
    <div className="fd-counter">
      {children}
      <span className="goods">
        <Goods />
      </span>
    </div>
  );
}

/** The road at the foot of the page and, while the company list is short, the van on it. */
export function Road({ companies }: { companies: number }) {
  const Van = useTrade().art['New Purchase'];
  return (
    <div className="fd-road" aria-hidden="true">
      {companies <= 3 && (
        <span className={`van ${companies > 1 ? 'more' : ''}`}>
          <Van />
        </span>
      )}
    </div>
  );
}
