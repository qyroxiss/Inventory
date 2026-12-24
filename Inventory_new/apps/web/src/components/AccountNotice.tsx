// Super Admin (2026-12-02): a strip at the foot of every screen.
// - The Super Admin viewing a customer: whose account it is, and Exit back to the Owner Panel.
// - A customer in the last 7 days before the account ends: the warning (Close hides it for
//   today on this device).

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocation, useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { api } from '../api.ts';

const DISMISS_KEY = 'qi-expiry-warning-closed';
const today = () => new Date().toISOString().slice(0, 10);

function dismissedToday() {
  try {
    return localStorage.getItem(DISMISS_KEY) === today();
  } catch {
    return false;
  }
}

export function AccountNotice() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [closed, setClosed] = useState(dismissedToday);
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
        className="fixed bottom-3 right-3 z-40 flex max-w-[calc(100%-24px)] items-center gap-3 border-[1.5px] border-foreground bg-foreground py-1.5 pl-4 pr-1.5 text-[14px] text-card shadow-lg print:hidden"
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
        className="fixed bottom-3 left-1/2 z-40 flex w-[640px] max-w-[calc(100%-24px)] -translate-x-1/2 items-center gap-3 border-[1.5px] border-destructive bg-destructive-bg py-2 pl-4 pr-1.5 text-[14px] text-destructive shadow-lg print:hidden"
      >
        <span className="min-w-0 flex-1">{d.warning}</span>
        <button
          type="button"
          onClick={() => {
            try {
              localStorage.setItem(DISMISS_KEY, today());
            } catch {
              /* private window: closes for now only */
            }
            setClosed(true);
          }}
          className="flex h-9 flex-none cursor-pointer items-center px-3 font-semibold underline"
        >
          Close
        </button>
      </div>
    );
  }
  return null;
}
