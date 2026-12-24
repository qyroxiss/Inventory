// One login, each industry its own screens (2026-12-24). The industry is set on the customer's
// account in the Owner Panel and arrives with /api/account, which the router reads before any
// book screen opens, so the right look is there from the first draw.
//
// A screen that looks different for an industry is a pair: byIndustry(theUsualOne, itsOwn).
// Both use the same hooks for the figures and the saving; only the layout differs.

import { DEFAULT_INDUSTRY, type Industry } from '@qi/core';
import { useQuery } from '@tanstack/react-query';
import type { ComponentType } from 'react';
import { api, unwrap } from './api.ts';

export const INDUSTRY_KEY = ['industry'] as const;

export function useIndustry(): Industry {
  const q = useQuery({
    queryKey: INDUSTRY_KEY,
    queryFn: async () => (await unwrap(api.api.account.$get())).industry,
    staleTime: Infinity,
  });
  return q.data ?? DEFAULT_INDUSTRY;
}

export const byIndustry = (usual: ComponentType, food: ComponentType) =>
  function ByIndustry() {
    const Look = useIndustry() === 'food' ? food : usual;
    return <Look />;
  };
