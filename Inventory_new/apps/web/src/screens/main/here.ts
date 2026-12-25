import { useLocation } from '@tanstack/react-router';
import { findItem, findSection } from './nav.ts';

/** The menu section and screen the address is in. Read from the address itself, not route
 *  params: Group Master and Sub Group Master are their own routes (not the generic
 *  /app/$screen), so they never fill a `screen` param and the menu stayed on "Dashboard". */
export function useHere() {
  const segments = useLocation()
    .pathname.replace(/^\/app\/?/, '')
    .split('/')
    .filter(Boolean);
  const screen = segments[0] === 'section' ? undefined : segments[0];
  const screenSlug = screen && (findItem(screen)?.slug ?? screen);
  const sectionSlug = segments[0] === 'section' ? segments[1] : undefined;
  const section = sectionSlug
    ? findSection(sectionSlug)?.label
    : screenSlug
      ? findItem(screenSlug)?.section
      : 'Dashboard';
  return { screenSlug, section };
}
