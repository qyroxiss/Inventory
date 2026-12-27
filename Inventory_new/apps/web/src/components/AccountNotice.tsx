// Super Admin (2026-12-02): a strip at the foot of every screen. It has a row of its own below the
// page (data-notice makes h-app-screen that much shorter), so it never covers a page's buttons.
// - The Super Admin viewing a customer: whose account it is, and Exit back to the Owner Panel.
// - A customer in the last 7 days before the account ends: the warning (Close hides it for
//   today on this device), with a chat to the Super Admin (2026-12-27).
// - A notice from the Super Admin to every customer (2026-12-27); Close hides that notice.

import { whatsappLink } from '@qi/core';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocation, useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { api } from '../api.ts';

const DISMISS_KEY = 'qi-expiry-warning-closed';
const STRIP =
  'sticky bottom-0 z-40 flex min-h-[var(--notice-h)] items-center gap-3 border-t-[1.5px] py-1 pl-6 pr-3 text-[14px] leading-snug max-sm:pl-4 max-sm:pr-2 max-sm:text-[13px] print:hidden';
const today = () => new Date().toISOString().slice(0, 10);

const NOTICE_KEY = 'qi-notice-closed';

const kept = (key: string) => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
const keep = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* private window: closed for now only */
  }
};
const CLOSE = 'flex h-9 flex-none cursor-pointer items-center px-3 font-semibold underline';

export function AccountNotice() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [closed, setClosed] = useState(() => kept(DISMISS_KEY) === today());
  const [read, setRead] = useState(() => kept(NOTICE_KEY));
  const q = useQuery({
    queryKey: ['account-notice'],
    queryFn: async () => {
      const r = await api.api.account.$get();
      if (!r.ok) return null;
      return r.json();
    },
    enabled: pathname !== '/signin',
    staleTime: 60_000,
  });
  const d = pathname === '/signin' ? null : q.data;
  if (!d) return null;

  if (d.viewing) {
    const exit = async () => {
      await api.api.owner.view.end.$post().catch(() => undefined);
      qc.clear();
      await navigate({ to: '/owner' });
    };
    return (
      <div
        role="status"
        data-notice
        className={`${STRIP} border-foreground bg-foreground text-card`}
      >
        <span className="min-w-0 flex-1 truncate">
          Viewing as customer: <b>{d.viewing.name}</b>{' '}
          <span className="font-mono text-xs opacity-80 max-sm:hidden">({d.viewing.email})</span>
        </span>
        <button
          type="button"
          onClick={() => void exit()}
          className="flex h-9 flex-none cursor-pointer items-center border border-card px-4 font-semibold"
        >
          Exit
        </button>
      </div>
    );
  }

  if (d.warning && !closed) {
    return (
      <div
        role="alert"
        data-notice
        className={`${STRIP} border-destructive bg-destructive-bg text-destructive`}
      >
        <span className="min-w-0 flex-1">{d.warning}</span>
        {d.support && (
          <a
            href={whatsappLink(d.support.phone, 'Hello, I want to renew my Q Inventory account.')}
            target="_blank"
            rel="noreferrer"
            className="flex h-9 flex-none items-center border border-destructive px-3 font-semibold"
          >
            Renew
          </a>
        )}
        <button
          type="button"
          onClick={() => {
            keep(DISMISS_KEY, today());
            setClosed(true);
          }}
          className={CLOSE}
        >
          Close
        </button>
      </div>
    );
  }

  const notice = d.notice;
  if (notice && read !== notice) {
    return (
      <div
        role="status"
        data-notice
        className={`${STRIP} border-foreground bg-foreground text-card`}
      >
        <span className="min-w-0 flex-1">{notice}</span>
        <button
          type="button"
          onClick={() => {
            keep(NOTICE_KEY, notice);
            setRead(notice);
          }}
          className={CLOSE}
        >
          Close
        </button>
      </div>
    );
  }
  return null;
}
