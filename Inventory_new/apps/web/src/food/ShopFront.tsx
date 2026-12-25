// The second sign-in page of a Food & Dairy account (owner, 2026-12-25: "the second login page
// still needs improvement"): the sign-in form is the front of the customer's own shop. The company
// is on the signboard, its year on the tag, and a road runs past with a delivery on its way.
// What the form does is SignInPanel.tsx's, the same for every industry; books.css has the looks.

import type { CSSProperties, ReactNode } from 'react';
import { Icon } from '../components/Icon.tsx';
import { PurchaseArt, SaleArt } from './art.tsx';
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
  return (
    <div className="fd-shop">
      <div className="fd-sign">
        <span className={`name ${name.length > 32 ? 'long' : ''}`}>{name}</span>
        {onChange && (
          <button type="button" onClick={onChange} aria-label="Choose another company or year">
            <Icon d={SWAP} size={17} width={2} />
            Change
          </button>
        )}
      </div>
      <div className="fd-awning" aria-hidden="true">
        {Array.from({ length: STRIPES }, (_, i) => (
          <i key={i} style={{ '--i': i } as CSSProperties} />
        ))}
      </div>
      <div className="fd-front">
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
export const Counter = ({ children }: { children: ReactNode }) => (
  <div className="fd-counter">
    {children}
    <span className="goods">
      <SaleArt />
    </span>
  </div>
);

/** The road at the foot of the page and, while the company list is short, the van on it. */
export const Road = ({ companies }: { companies: number }) => (
  <div className="fd-road" aria-hidden="true">
    {companies <= 3 && (
      <span className={`van ${companies > 1 ? 'more' : ''}`}>
        <PurchaseArt />
      </span>
    )}
  </div>
);
