// Super Admin, step 1 (2026-12-02): the Owner Panel's Activity (every change made from it) and
// two-step login for the Super Admin's own account (an authenticator app's code after the
// password, with backup codes for a lost phone).

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Waiting } from '../components/Logo.tsx';
import QRCode from 'qrcode';
import { useEffect, useState } from 'react';
import { api, unwrap, type OkBody } from '../api.ts';
import { Dialog } from '../components/Dialog.tsx';
import { LabeledField } from '../components/ledger.tsx';
import { toast } from '../components/Toast.tsx';
import {
  AccountError,
  disableTwoFactor,
  enableTwoFactor,
  verifyTwoFactor,
} from '../lib/account.ts';

const btn =
  'flex h-11 cursor-pointer items-center border-[1.5px] border-foreground px-5 text-[15px] font-semibold disabled:opacity-60';
const btnMain =
  'flex h-11 cursor-pointer items-center bg-primary px-5 text-[15px] font-semibold text-primary-foreground disabled:opacity-60';

const stamp = (iso: string) =>
  new Date(iso)
    .toLocaleString('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })
    .replace(/\//g, '-');

/** Dates are kept as 2027-03-31 in the record and read as 31-03-2027. */
const readable = (details: string) => details.replace(/\b(\d{4})-(\d\d)-(\d\d)\b/g, '$3-$2-$1');

type LogRow = OkBody<Awaited<ReturnType<(typeof api.api.owner.log)['$get']>>>['log'][number];

/** Changes, newest first; one customer's own list leaves the account out. */
export function ActivityRows({ rows, whose = true }: { rows: LogRow[]; whose?: boolean }) {
  const cols = whose
    ? 'sm:grid-cols-[160px_190px_minmax(0,1fr)_minmax(0,1.6fr)]'
    : 'sm:grid-cols-[160px_190px_minmax(0,1fr)]';
  const row = `grid ${cols} grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-0.5`;
  return (
    <>
      <div
        className={`${row} border-b-2 border-foreground px-2.5 pb-2.5 font-mono text-xs uppercase tracking-[0.06em] text-muted-foreground max-sm:hidden`}
      >
        <span>When</span>
        <span>What</span>
        {whose && <span>Account</span>}
        <span>Details</span>
      </div>
      {rows.map((r) => (
        <div
          key={r.id}
          role="listitem"
          className={`${row} min-h-[44px] items-center border-b border-border px-2.5 py-2 text-sm max-sm:border-t-0`}
        >
          <span className="font-mono text-xs text-muted-foreground max-sm:order-2 max-sm:text-right">
            {stamp(r.at)}
          </span>
          <span className="font-semibold max-sm:order-1">{r.action}</span>
          {whose && (
            <span className="truncate font-mono text-xs max-sm:order-3 max-sm:col-span-2">
              {r.accountEmail || '—'}
            </span>
          )}
          <span
            title={readable(r.details)}
            className="min-w-0 truncate text-muted-foreground max-sm:order-4 max-sm:col-span-2 max-sm:whitespace-normal max-sm:break-words"
          >
            {readable(r.details)}
          </span>
        </div>
      ))}
    </>
  );
}

/** Every change made from the Owner Panel. */
export function ActivityView() {
  const q = useQuery({
    queryKey: ['owner-log'],
    queryFn: () => unwrap(api.api.owner.log.$get()),
    staleTime: 0,
  });
  const [find, setFind] = useState('');
  const f = find.trim().toLowerCase();
  const rows = (q.data?.log ?? []).filter(
    (r) =>
      !f ||
      [r.action, r.accountEmail, readable(r.details)].some((v) => v.toLowerCase().includes(f)),
  );
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <input
        aria-label="Search activity"
        value={find}
        onChange={(e) => setFind(e.target.value)}
        placeholder="Search what was done, an email or details…"
        className="h-[42px] w-96 max-w-full field-box px-3 text-[15px] outline-none max-sm:w-full"
      />
      <div role="list" className="min-h-0 flex-1 overflow-y-auto">
        {q.isPending && <Waiting className="px-2.5 py-6" />}
        {q.isError && <p className="m-0 px-2.5 py-6 text-destructive">{q.error.message}</p>}
        {q.isSuccess && rows.length === 0 && (
          <p className="m-0 px-2.5 py-6 text-[15px] text-muted-foreground">
            {f ? 'Nothing matches the search.' : 'Nothing recorded yet.'}
          </p>
        )}
        {rows.length > 0 && <ActivityRows rows={rows} />}
      </div>
    </div>
  );
}

/** Turning two-step login on (password → scan the QR code → first code) or off (password). */
export function TwoStepDialog({
  open,
  enabled,
  onClose,
}: {
  open: boolean;
  enabled: boolean;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [password, setPassword] = useState('');
  const [setup, setSetup] = useState<{ qr: string; key: string; backupCodes: string[] } | null>(
    null,
  );
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open) return;
    setPassword('');
    setSetup(null);
    setCode('');
    setError('');
  }, [open]);

  const fail = (e: unknown) =>
    setError(e instanceof AccountError || e instanceof Error ? e.message : String(e));
  const done = async (on: boolean) => {
    await unwrap(api.api.owner.log['two-factor'].$post({ json: { enabled: on } })).catch(
      () => undefined,
    );
    await queryClient.invalidateQueries({ queryKey: ['owner-accounts'] });
    toast(on ? 'Two-step login is on' : 'Two-step login is off');
    onClose();
  };

  const start = async () => {
    setBusy(true);
    setError('');
    try {
      const r = await enableTwoFactor(password);
      const key = new URL(r.totpURI).searchParams.get('secret') ?? '';
      setSetup({
        qr: await QRCode.toDataURL(r.totpURI, { margin: 1, width: 220 }),
        key,
        backupCodes: r.backupCodes,
      });
    } catch (e) {
      fail(e);
    }
    setBusy(false);
  };
  const confirm = async () => {
    setBusy(true);
    setError('');
    try {
      await verifyTwoFactor(code, false, false);
      await done(true);
    } catch (e) {
      fail(e);
    }
    setBusy(false);
  };
  const turnOff = async () => {
    setBusy(true);
    setError('');
    try {
      await disableTwoFactor(password);
      await done(false);
    } catch (e) {
      fail(e);
    }
    setBusy(false);
  };

  const passwordBox = (
    <LabeledField
      id="tf-pass"
      label="Your Password"
      type="password"
      autoComplete="current-password"
      autoFocus
      value={password}
      onChange={(e) => {
        setPassword(e.target.value);
        setError('');
      }}
    />
  );

  return (
    <Dialog open={open} onClose={onClose} title={['Two-Step', 'Login']} className="w-[560px]">
      <div className="flex flex-col gap-4 px-[26px] pb-[22px] pt-3">
        {enabled ? (
          <>
            <p className="m-0 text-[15px]">
              Two-step login is <b>on</b>: signing in asks for the code from your authenticator app
              after the password. To turn it off, enter your password.
            </p>
            {passwordBox}
          </>
        ) : !setup ? (
          <>
            <p className="m-0 text-[15px]">
              After your password, signing in will also ask for a 6-digit code from an authenticator
              app on your phone (Google Authenticator, Microsoft Authenticator). Someone who learns
              your password still can&apos;t get in.
            </p>
            {passwordBox}
          </>
        ) : (
          <>
            <ol className="m-0 flex flex-col gap-2 pl-5 text-[15px]">
              <li>Open the authenticator app and scan this code (or type the key).</li>
              <li>
                Write down the backup codes and keep them safe: each works once if the phone is
                lost.
              </li>
              <li>Enter the 6-digit code the app shows now.</li>
            </ol>
            <div className="flex flex-wrap items-start gap-4">
              <img
                src={setup.qr}
                alt="QR code for the authenticator app"
                className="size-[180px] border border-border bg-white p-1"
              />
              <div className="flex min-w-0 flex-1 flex-col gap-2">
                <span className="text-xs font-semibold text-muted-foreground">Key</span>
                <code className="break-all font-mono text-[13px]">{setup.key}</code>
                <span className="text-xs font-semibold text-muted-foreground">Backup codes</span>
                <div className="grid grid-cols-2 gap-x-3 font-mono text-[13px]">
                  {setup.backupCodes.map((c) => (
                    <span key={c}>{c}</span>
                  ))}
                </div>
              </div>
            </div>
            <LabeledField
              id="tf-code"
              label="Code from the app"
              inputMode="numeric"
              autoComplete="one-time-code"
              autoFocus
              value={code}
              onChange={(e) => {
                setCode(e.target.value);
                setError('');
              }}
            />
          </>
        )}
        {error && <p className="m-0 text-sm font-semibold text-destructive">{error}</p>}
        <div className="flex justify-end gap-2.5">
          <button type="button" onClick={onClose} className={btn}>
            Cancel
          </button>
          {enabled ? (
            <button
              type="button"
              disabled={busy || !password}
              onClick={() => void turnOff()}
              className={btnMain}
            >
              Turn Off
            </button>
          ) : !setup ? (
            <button
              type="button"
              disabled={busy || !password}
              onClick={() => void start()}
              className={btnMain}
            >
              Continue
            </button>
          ) : (
            <button
              type="button"
              disabled={busy || code.trim().length < 6}
              onClick={() => void confirm()}
              className={btnMain}
            >
              Turn On
            </button>
          )}
        </div>
      </div>
    </Dialog>
  );
}
