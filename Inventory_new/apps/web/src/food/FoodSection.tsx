// A section's page: the same cards as the section opened from the menu.
// Back on every screen comes here.

import { useParams } from '@tanstack/react-router';
import { useAccess } from '../access.tsx';
import { SECTION_ICONS, findSection } from '../screens/main/nav.ts';
import { useTrade } from '../trade/trade.tsx';
import { SectionCards, sectionCount } from './FoodFrame.tsx';

export function FoodSection() {
  const { section } = useParams({ strict: false }) as { section: string };
  const access = useAccess();
  const { help } = useTrade();
  const s = findSection(section);
  if (!s) return <h1 className="m-0 font-serif text-[42px] font-normal">No such section</h1>;
  // Role Permissions: only the pages this user may open.
  const groups = s.groups
    .map((g) => ({ ...g, items: g.items.filter((l) => access.view(l)) }))
    .filter((g) => g.items.length);

  return (
    <div className="flex flex-col gap-6">
      <div className="fd-section-head flex flex-wrap items-end justify-between gap-x-5 gap-y-2 border-b-2 border-foreground pb-4">
        <div>
          <span className="ledger-label">Navigation&nbsp;&nbsp;›&nbsp;&nbsp;{s.label}</span>
          <h1 className="m-0 my-1.5 font-serif text-[46px] font-normal leading-none max-md:text-[34px]">
            {s.label}
          </h1>
          <p className="m-0 text-[15px] text-muted-foreground">{help[s.label]}</p>
        </div>
        <span className="font-mono text-[12.5px] text-muted-foreground">
          {sectionCount(groups)}
        </span>
      </div>
      <SectionCards groups={groups} icon={SECTION_ICONS[s.index]!} label={s.label} />
    </div>
  );
}
