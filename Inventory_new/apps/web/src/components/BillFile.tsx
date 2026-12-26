// The button that picks a supplier's bill from the computer or phone (owner, 2026-12-26): in
// Ledger Creation for the sample, on Purchase for each bill. A file can also be dropped on it.

import { useRef, useState, type ReactNode, type Ref } from 'react';
import { BILL_FILES } from '../lib/bill-file.ts';
import { Icon } from './Icon.tsx';

/** A page with writing on it and an arrow going in. */
const BILL_IN = 'M6 3h9l4 4v14H6zM15 3v4h4M12.5 10.5v6M9.8 14l2.7 2.7 2.7-2.7';

export function BillFileButton({
  onFile,
  busy = false,
  disabled = false,
  children,
  title,
  className = '',
  ref,
}: {
  onFile: (file: File) => void;
  busy?: boolean;
  disabled?: boolean;
  children: ReactNode;
  title: string;
  className?: string;
  ref?: Ref<HTMLButtonElement>;
}) {
  const box = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const off = busy || disabled;
  return (
    <>
      <input
        ref={box}
        type="file"
        // Photos are offered too, so that choosing one gets an answer instead of a greyed-out file.
        accept={`${BILL_FILES},.xls,image/*`}
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          // The same file can be chosen again.
          e.target.value = '';
          if (file) onFile(file);
        }}
      />
      <button
        ref={ref}
        type="button"
        disabled={off}
        title={title}
        onClick={() => box.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(!off);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          const file = e.dataTransfer.files[0];
          if (file && !off) onFile(file);
        }}
        className={`flex flex-none cursor-pointer items-center justify-center gap-2 whitespace-nowrap border-[1.5px] border-foreground px-3 text-[15px] font-semibold hover:bg-accent disabled:cursor-wait disabled:opacity-70 ${over ? 'bg-accent' : 'bg-card'} ${className}`}
      >
        <Icon d={BILL_IN} size={19} width={1.8} />
        {busy ? 'Reading…' : children}
      </button>
    </>
  );
}
