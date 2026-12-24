// The customer's industry in the Owner Panel (2026-12-24): it decides which screens open after
// the one login.

import { INDUSTRIES, type Industry } from '@qi/core';

export function IndustrySelect({
  id,
  value,
  onChange,
}: {
  id: string;
  value: Industry;
  onChange: (v: Industry) => void;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={id} className="ledger-label">
        Industry
      </label>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value as Industry)}
        className="h-[46px] w-full min-w-0 field-box bg-card px-3 text-lg text-foreground outline-none"
      >
        {INDUSTRIES.map((i) => (
          <option key={i.key} value={i.key}>
            {i.label}
          </option>
        ))}
      </select>
      <span className="text-[13px] text-muted-foreground">
        The customer sees this industry&apos;s screens after signing in.
      </span>
    </div>
  );
}
