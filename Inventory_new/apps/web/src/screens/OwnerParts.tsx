// Pieces the Owner Panel's tabs share (2026-12-27): the settings, running a change, small buttons
// with an icon, sending a message on WhatsApp, and typing a name to delete something.

import { whatsappLink, whatsappNumber, type ShareLanguage, type Support } from '@qi/core';
import { cn } from '@qi/ui/cn';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { ApiError, api, unwrap, type OkBody } from '../api.ts';
import { Dialog } from '../components/Dialog.tsx';
import { Icon } from '../components/Icon.tsx';
import { LabeledField, OutlineButton } from '../components/ledger.tsx';
import { toast } from '../components/Toast.tsx';

export type Account = OkBody<
  Awaited<ReturnType<(typeof api.api.owner.accounts)['$get']>>
>['accounts'][number];
export type OwnerSettings = OkBody<
  Awaited<ReturnType<(typeof api.api.owner.settings)['$get']>>
>['settings'];

/** Line icons (24×24), as components/Icon.tsx draws them. */
export const ICON = {
  home: 'M3 11l9-7 9 7M5.5 9.5V20h13V9.5M10 20v-6h4v6',
  people:
    'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7M2.5 20c0-3.8 2.9-6 6.5-6s6.5 2.2 6.5 6M16 4.3a3.5 3.5 0 0 1 0 6.4M18 14.5c2.2.8 3.5 2.7 3.5 5.5',
  tag: 'M4 4h8.5l7.5 7.5-8.5 8.5L4 12.5zM8.5 8.5h.01',
  rupee: 'M7 4h10M7 8.5h10M7 4c7 0 7 8.5 0 8.5h-.5L14 20',
  clock: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M12 7v5.5l3.5 2',
  gear: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 9.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5M9 19.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5',
  chat: 'M4 4.5h16v12h-9L6 20.5v-4H4zM8 9h8M8 12.5h5',
  copy: 'M9 8h11v13H9zM15 8V3H4v13h5',
  print: 'M7 9V3h10v6M7 17H4V9h16v8h-3M7 14h10v7H7z',
  bin: 'M4 7h16M9 7V4h6v3M6.5 7l1 13h9l1-13M10 11v5.5M14 11v5.5',
  pencil: 'M4 20l1-4.5L16 4.5l3.5 3.5L8.5 19zM14 6.5l3.5 3.5',
  receipt: 'M6 3h12v18l-2-1.5-2 1.5-2-1.5-2 1.5-2-1.5L6 21zM9 8h6M9 12h6',
  down: 'M12 4v11M7.5 11l4.5 4.5L16.5 11M5 19.5h14',
  phone:
    'M6.5 3.5h3l1.5 4.5-2 1.5c1 2.3 2.7 4 5 5l1.5-2 4.5 1.5v3c0 1.5-1 2.5-2.5 2.5C10 19 4.5 13.5 4 6c0-1.5 1-2.5 2.5-2.5z',
  person: 'M12 11.5a4 4 0 1 0 0-8 4 4 0 0 0 0 8M4.5 20.5c0-4 3.2-6.5 7.5-6.5s7.5 2.5 7.5 6.5',
  key: 'M8 15.5a4 4 0 1 0 0-8 4 4 0 0 0 0 8M12 11.5h9M17.5 11.5v3.5M21 11.5v2.5',
};

export const errorText = (e: unknown) =>
  e instanceof ApiError ? e.body.message : 'Something went wrong. Please try again.';
export const fieldsOf = (e: unknown) =>
  (e instanceof ApiError ? (e.body.fieldErrors ?? {}) : {}) as Record<string, string>;

export const useOwnerSettings = () =>
  useQuery({
    queryKey: ['owner-settings'],
    queryFn: () => unwrap(api.api.owner.settings.$get()),
  });
export const supportFrom = (s?: OwnerSettings): Support => ({
  name: s?.supportName ?? '',
  phone: s?.supportPhone ?? '',
});

/** Runs a change, reads everything again, and says so; false when it failed (the toast says why). */
export function useOwnerRun() {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const refresh = () =>
    Promise.all(
      ['accounts', 'customer', 'dashboard', 'plans', 'payments', 'log'].map((k) =>
        qc.invalidateQueries({ queryKey: [`owner-${k}`] }),
      ),
    );
  const run = async (action: () => Promise<unknown>, done: string) => {
    setBusy(true);
    try {
      await action();
      await refresh();
      if (done) toast(done);
      return true;
    } catch (x) {
      toast(errorText(x), 'error');
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { busy, run };
}

/** A small button with a picture; on a phone the word stays, so nothing has to be guessed. */
export const SmallButton = ({
  icon,
  tone,
  className,
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { icon: string; tone?: 'bad' }) => (
  <button
    type="button"
    className={cn(
      'flex h-9 flex-none cursor-pointer items-center gap-1.5 border border-border bg-card px-2.5 text-[13px] font-semibold hover:border-foreground disabled:opacity-50 max-sm:h-11 max-sm:px-3',
      tone === 'bad' && 'text-destructive hover:border-destructive',
      className,
    )}
    {...rest}
  >
    <Icon d={icon} size={16} />
    {children}
  </button>
);

export const Notice = ({ children }: { children: ReactNode }) => (
  <p className="m-0 border-l-[3px] border-primary py-0.5 pl-3 text-[13px] leading-[1.5] text-muted-foreground">
    {children}
  </p>
);

export async function copyText(text: string, done: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast(done);
  } catch {
    toast('Copying is not allowed here. Select the text and copy it.', 'error');
  }
}

// ── A message to a customer, opened in WhatsApp ───────────────────────────────────

export type Share = {
  title: [string, string];
  /** Whom it goes to. */
  to: string;
  phone: string;
  make: (lang: ShareLanguage) => string;
  /** What was just done, said here instead of in a message box of its own. */
  done?: string;
  hint?: string;
};

const LANG_KEY = 'qi-owner-message-language';
const LANGS: [ShareLanguage, string][] = [
  ['en', 'English'],
  ['hi', 'Hinglish'],
];
const savedLang = (): ShareLanguage => {
  try {
    return localStorage.getItem(LANG_KEY) === 'hi' ? 'hi' : 'en';
  } catch {
    return 'en';
  }
};

/** Nothing is sent from here: WhatsApp opens with the message typed in, and Send is pressed there. */
export function ShareDialog({ share: s, onClose }: { share: Share; onClose: () => void }) {
  const [lang, setLang] = useState(savedLang);
  /** Typed over; null: as made for the language. */
  const [typed, setTyped] = useState<string | null>(null);
  const text = typed ?? s.make(lang);
  const known = whatsappNumber(s.phone);
  const choose = (l: ShareLanguage) => {
    setLang(l);
    setTyped(null);
    try {
      localStorage.setItem(LANG_KEY, l);
    } catch {
      /* private window: asked again next time */
    }
  };
  return (
    <Dialog open onClose={onClose} title={s.title} className="w-[560px]">
      <div className="flex max-h-[80vh] flex-col gap-3.5 overflow-y-auto px-[26px] pb-[22px] pt-3 max-sm:px-4">
        {s.done && (
          <p role="status" className="m-0 text-[15px] font-semibold text-primary-text">
            ✓ {s.done}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <span className="min-w-0 flex-1 text-[15px]">
            To <b className="font-semibold">{s.to}</b>{' '}
            <span className="whitespace-nowrap font-mono text-sm text-muted-foreground">
              {s.phone}
            </span>
          </span>
          <div role="group" aria-label="Language" className="flex border border-foreground">
            {LANGS.map(([k, label]) => (
              <button
                key={k}
                type="button"
                aria-pressed={lang === k}
                onClick={() => choose(k)}
                className={`h-9 cursor-pointer px-3.5 text-[13px] font-semibold max-sm:h-11 ${lang === k ? 'bg-foreground text-card' : ''}`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <textarea
          id="share-text"
          aria-label="Message"
          value={text}
          onChange={(e) => setTyped(e.target.value)}
          className="h-[280px] w-full resize-none field-box px-3.5 py-3 text-[15px] leading-[1.5] text-foreground outline-none"
        />
        <Notice>
          {s.hint ? `${s.hint} ` : ''}
          {known
            ? 'WhatsApp opens with this message. You press Send there.'
            : 'No mobile number is saved for this customer, so WhatsApp will ask whom to send it to.'}
        </Notice>
        <div className="flex justify-end gap-2.5 max-sm:flex-col-reverse">
          <OutlineButton type="button" onClick={onClose} className="justify-center">
            Close
          </OutlineButton>
          <OutlineButton
            type="button"
            onClick={() => void copyText(text, 'Message copied')}
            className="justify-center"
          >
            <Icon d={ICON.copy} />
            Copy
          </OutlineButton>
          <a
            href={whatsappLink(s.phone, text)}
            target="_blank"
            rel="noreferrer"
            className="flex h-12 items-center justify-center gap-2.5 bg-primary px-5 text-[15px] font-semibold text-primary-foreground"
          >
            <Icon d={ICON.chat} />
            Open WhatsApp
          </a>
        </div>
      </div>
    </Dialog>
  );
}

// ── Deleting for good ─────────────────────────────────────────────────────────────

const plain = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase();

/** What goes and what stays (`children`), and the name typed to be sure it is the right one. */
export function TypedDelete({
  id,
  title,
  name,
  label,
  keep,
  children,
  onCancel,
  onDelete,
}: {
  id: string;
  title: [string, string];
  name: string;
  label: string;
  /** The safe button: "Keep Account". */
  keep: string;
  children: ReactNode;
  onCancel: () => void;
  onDelete: (typed: string) => Promise<void>;
}) {
  const [typed, setTyped] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const right = plain(typed) === plain(name);
  const close = () => {
    if (!busy) onCancel();
  };
  const go = async () => {
    if (!right || busy) return;
    setBusy(true);
    setError('');
    try {
      await onDelete(typed);
    } catch (x) {
      setError(errorText(x));
      setBusy(false);
    }
  };
  return (
    <Dialog open onClose={close} title={title} className="w-[560px]">
      <form
        className="flex flex-col gap-4 px-[26px] pb-[26px] pt-[14px] max-sm:px-4"
        onSubmit={(e) => {
          e.preventDefault();
          void go();
        }}
      >
        {children}
        <LabeledField
          id={id}
          label={label}
          autoComplete="off"
          autoFocus
          placeholder={name}
          value={typed}
          error={error}
          onChange={(e) => {
            setTyped(e.target.value);
            setError('');
          }}
        />
        <div className="flex justify-end gap-2.5 max-sm:flex-col-reverse">
          <OutlineButton type="button" onClick={close} className="justify-center">
            {keep}
          </OutlineButton>
          <button
            type="submit"
            disabled={!right || busy}
            className="flex h-12 cursor-pointer items-center justify-center bg-destructive px-5 text-[15px] font-semibold text-card disabled:cursor-default disabled:opacity-40"
          >
            {busy ? 'Deleting…' : 'Delete for Good'}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
