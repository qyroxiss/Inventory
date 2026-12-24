// What the dashboard shows, whatever its layout: MDA's greeting, four figures with their trends,
// the last 7 days and the latest transactions (main.dart, dashboard_service.dart).

import { inr, trends, type Trend } from '@qi/core';
import { useQuery } from '@tanstack/react-query';
import { api, unwrap } from '../../api.ts';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** MDA's greeting by the hour (main.dart:785-790). */
const greeting = (h: number) =>
  h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';

export function useDashboard() {
  const me = useQuery({
    queryKey: ['book-me'],
    queryFn: () => unwrap(api.api.book.me.$get()),
    gcTime: 0,
  });
  const dash = useQuery({
    queryKey: ['dashboard'],
    queryFn: () => unwrap(api.api.dashboard.$get()),
  });
  const now = new Date();
  const d = dash.data;
  const tr = d ? trends(d) : null;
  const figures: [string, string, Trend | undefined][] = [
    ['Total Stock Value', d ? inr(d.stockValue) : '—', tr?.stock],
    ["Today's Sales", d ? inr(d.todaySales) : '—', tr?.sales],
    ['Pending Bills', d ? String(d.pendingBills) : '—', tr?.bills],
    ['Cash Balance', d ? inr(d.cashBalance) : '—', tr?.cash],
  ];
  const dd = String(now.getDate()).padStart(2, '0');
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  return {
    me: me.data,
    d,
    isError: dash.isError,
    refetch: () => void dash.refetch(),
    figures,
    greeting: greeting(now.getHours()),
    today: `${DAYS[now.getDay()]}, ${dd}/${mm}/${now.getFullYear()}`,
  };
}
