// The Owner Panel's Settings tab (2026-12-27): whom customers call, a notice to all of them, the
// business on the receipts, the Super Admin's own sign-in, and which version is running.

import { ownerMessages, splitPhone, whatsappNumber } from '@qi/core';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useState, type ReactNode } from 'react';
import { api, unwrap } from '../api.ts';
import { InkButton, LabeledField, OutlineButton } from '../components/ledger.tsx';
import { Waiting } from '../components/Logo.tsx';
import { PhoneInput } from '../components/PhoneInput.tsx';
import { toast } from '../components/Toast.tsx';
import {
  ICON,
  Notice,
  SmallButton,
  errorText,
  fieldsOf,
  useOwnerSettings,
  type OwnerSettings,
} from './OwnerParts.tsx';
import { SECTION, dateBox } from './OwnerViews.tsx';
import { DateBox } from './vouchers/shared.tsx';

function Card({ title, text, children }: { title: string; text: string; children: ReactNode }) {
  return (
    <section className="flex min-w-0 flex-col gap-3.5 border border-border bg-card p-5 max-sm:p-4">
      <div className="flex flex-col gap-1">
        <span className={SECTION}>{title}</span>
        <span className="text-sm leading-[1.5] text-muted-foreground">{text}</span>
      </div>
      {children}
    </section>
  );
}

/** One card's own boxes, saved with the rest of the settings as they are. */
function useCard<K extends keyof OwnerSettings>(saved: OwnerSettings, keys: K[]) {
  const qc = useQueryClient();
  const [typed, setTyped] = useState<Partial<Pick<OwnerSettings, K>>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const v = { ...saved, ...typed };
  const changed = keys.some((k) => v[k] !== saved[k]);
  const set = (k: K, value: OwnerSettings[K]) => {
    setTyped((t) => ({ ...t, [k]: value }));
    setErrors((e) => ({ ...e, [k]: '' }));
  };
  const save = async (done: string, over: Partial<OwnerSettings> = {}) => {
    setBusy(true);
    setErrors({});
    try {
      const r = await unwrap(api.api.owner.settings.$put({ json: { ...v, ...over } }));
      qc.setQueryData(['owner-settings'], { settings: r.settings });
      void qc.invalidateQueries({ queryKey: ['owner-log'] });
      void qc.invalidateQueries({ queryKey: ['account-setup'] });
      setTyped({});
      toast(done);
    } catch (x) {
      const f = fieldsOf(x);
      setErrors(f);
      if (!Object.values(f).some(Boolean)) toast(errorText(x), 'error');
    }
    setBusy(false);
  };
  return { v, set, errors, setErrors, busy, changed, save };
}

function SupportCard({ s }: { s: OwnerSettings }) {
  const c = useCard(s, ['supportName', 'supportPhone']);
  const typed = splitPhone(c.v.supportPhone).number;
  const save = () => {
    if (typed && !whatsappNumber(c.v.supportPhone))
      return c.setErrors({ supportPhone: ownerMessages.supportPhone });
    void c.save('Support contact saved', { supportPhone: typed ? c.v.supportPhone : '' });
  };
  return (
    <Card
      title="SUPPORT CONTACT"
      text="Whom your customers call or message. It shows on the sign-in page, in their My Account, and at the end of the messages you send. Anyone who opens the sign-in page can see it."
    >
      <LabeledField
        id="set-name"
        label="Name"
        placeholder="The name customers know"
        maxLength={80}
        value={c.v.supportName}
        onChange={(e) => c.set('supportName', e.target.value)}
      />
      <div className="flex flex-col gap-1.5">
        <label htmlFor="set-phone" className="ledger-label">
          Mobile (WhatsApp)
        </label>
        <PhoneInput
          id="set-phone"
          height="h-[46px]"
          value={c.v.supportPhone}
          error={!!c.errors.supportPhone}
          onChange={(v) => c.set('supportPhone', v)}
        />
        {c.errors.supportPhone && (
          <span className="text-[13px] text-destructive">{c.errors.supportPhone}</span>
        )}
      </div>
      <InkButton
        type="button"
        disabled={c.busy || !c.changed}
        onClick={save}
        className="mt-auto justify-center self-end disabled:cursor-default disabled:opacity-50 max-sm:w-full"
      >
        Save Contact
      </InkButton>
    </Card>
  );
}

function NoticeCard({ s }: { s: OwnerSettings }) {
  const c = useCard(s, ['notice', 'noticeTill']);
  return (
    <Card
      title="NOTICE TO ALL CUSTOMERS"
      text="A strip at the bottom of every customer's screen, such as a planned update. They can close it."
    >
      <div className="flex flex-col gap-1.5">
        <label htmlFor="set-notice" className="ledger-label">
          Notice
        </label>
        <textarea
          id="set-notice"
          rows={3}
          maxLength={300}
          placeholder="The app will be updated tonight at 11. Please save your work before that."
          value={c.v.notice}
          onChange={(e) => c.set('notice', e.target.value)}
          className="w-full resize-none field-box px-3 py-2 text-[15px] text-foreground outline-none"
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="set-notice-till" className="ledger-label">
          Last Day
        </label>
        <DateBox
          id="set-notice-till"
          value={c.v.noticeTill ?? ''}
          placeholder="Until you remove it"
          className={dateBox}
          onChange={(v) => c.set('noticeTill', v || null)}
        />
      </div>
      <div className="mt-auto flex justify-end gap-2.5 max-sm:flex-col-reverse">
        {s.notice && (
          <OutlineButton
            type="button"
            disabled={c.busy}
            onClick={() => void c.save('Notice removed', { notice: '', noticeTill: null })}
            className="justify-center"
          >
            Remove
          </OutlineButton>
        )}
        <InkButton
          type="button"
          disabled={c.busy || !c.changed || !c.v.notice.trim()}
          onClick={() => void c.save('Customers see the notice now')}
          className="justify-center disabled:cursor-default disabled:opacity-50"
        >
          Show Notice
        </InkButton>
      </div>
    </Card>
  );
}

function ReceiptsCard({ s }: { s: OwnerSettings }) {
  const c = useCard(s, ['businessName', 'businessAddress', 'businessGstin', 'upiId']);
  return (
    <Card
      title="YOUR BUSINESS"
      text="The heading of the payment receipts. The UPI ID goes into the renewal reminders."
    >
      <LabeledField
        id="set-business"
        label="Business Name"
        maxLength={120}
        value={c.v.businessName}
        onChange={(e) => c.set('businessName', e.target.value)}
      />
      <div className="flex flex-col gap-1.5">
        <label htmlFor="set-address" className="ledger-label">
          Address
        </label>
        <textarea
          id="set-address"
          rows={2}
          maxLength={400}
          value={c.v.businessAddress}
          onChange={(e) => c.set('businessAddress', e.target.value)}
          className="w-full resize-none field-box px-3 py-2 text-[15px] text-foreground outline-none"
        />
      </div>
      <div className="grid grid-cols-2 gap-3.5 max-sm:grid-cols-1">
        <LabeledField
          id="set-gstin"
          label="GSTIN"
          maxLength={15}
          value={c.v.businessGstin}
          onChange={(e) => c.set('businessGstin', e.target.value.toUpperCase())}
        />
        <LabeledField
          id="set-upi"
          label="UPI ID"
          placeholder="name@bank"
          autoCapitalize="none"
          maxLength={100}
          value={c.v.upiId}
          onChange={(e) => c.set('upiId', e.target.value)}
        />
      </div>
      <InkButton
        type="button"
        disabled={c.busy || !c.changed}
        onClick={() => void c.save('Business details saved')}
        className="mt-auto justify-center self-end disabled:cursor-default disabled:opacity-50 max-sm:w-full"
      >
        Save Business
      </InkButton>
    </Card>
  );
}

const Line = ({
  title,
  text,
  bad,
  children,
}: {
  title: string;
  text: string;
  bad?: boolean;
  children: ReactNode;
}) => (
  <div className="flex items-center gap-3 border-t border-border pt-3 max-sm:flex-col max-sm:items-stretch">
    <span className="flex min-w-0 flex-1 flex-col">
      <b className="font-semibold">{title}</b>
      <span className={`text-[13px] ${bad ? 'text-destructive' : 'text-muted-foreground'}`}>
        {text}
      </span>
    </span>
    {children}
  </div>
);

function LoginCard({
  twoStep,
  onTwoStep,
}: {
  twoStep: boolean | undefined;
  onTwoStep: () => void;
}) {
  const navigate = useNavigate();
  return (
    <Card
      title="YOUR SIGN-IN"
      text="This login opens every customer's data, so it needs the strongest protection."
    >
      <Line title="Password" text="Change it from My Account.">
        <SmallButton
          icon={ICON.key}
          onClick={() => void navigate({ to: '/account' })}
          className="justify-center"
        >
          Change Password
        </SmallButton>
      </Line>
      <Line
        title={`Two-Step Login: ${twoStep ? 'On' : 'Off'}`}
        text={
          twoStep
            ? 'Signing in also asks for the code on your phone.'
            : 'Off: your password alone opens everything.'
        }
        bad={twoStep === false}
      >
        <SmallButton icon={ICON.phone} onClick={onTwoStep} className="justify-center">
          {twoStep ? 'Turn Off' : 'Turn On'}
        </SmallButton>
      </Line>
    </Card>
  );
}

const stamp = (iso: string) =>
  iso
    ? new Date(iso)
        .toLocaleString('en-IN', {
          timeZone: 'Asia/Kolkata',
          day: '2-digit',
          month: '2-digit',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        })
        .replace(/\//g, '-')
    : '—';

/** The site's files and the server are updated in two steps, so each says its own version. */
function VersionCard() {
  const site = useQuery({
    queryKey: ['site-version'],
    queryFn: async () => {
      const r = await fetch('/version.json', { cache: 'no-store' }).catch(() => null);
      const v = r?.ok ? ((await r.json().catch(() => null)) as unknown) : null;
      return (v ?? { version: '', builtAt: '' }) as { version: string; builtAt: string };
    },
    staleTime: 0,
  });
  const server = useQuery({
    queryKey: ['owner-version'],
    queryFn: () => unwrap(api.api.owner.version.$get()),
    staleTime: 0,
  });
  const a = site.data?.version ?? '';
  const b = server.data?.version ?? '';
  const differ = !!a && !!b && a !== b;
  const row = (label: string, version: string, when: string) => (
    <div className="flex items-baseline justify-between gap-4 border-t border-border pt-2.5 text-[15px]">
      <span>{label}</span>
      <span className="text-right font-mono text-sm">
        <b className="font-semibold">{version || 'not known'}</b>
        <span className="block text-xs text-muted-foreground">{when}</span>
      </span>
    </div>
  );
  return (
    <Card title="VERSION" text="Which version is running, to see whether an update went live.">
      {row('Website', a, site.data?.builtAt ? `built ${stamp(site.data.builtAt)}` : '')}
      {row('Server', b, server.data?.startedAt ? `started ${stamp(server.data.startedAt)}` : '')}
      {differ && (
        <p className="m-0 border-l-[3px] border-destructive pl-3 text-sm leading-[1.5] text-destructive">
          The website is newer than the server. Finish the update by restarting the app on the
          server: <span className="font-mono">pm2 restart inventory</span>
        </p>
      )}
      {!differ && a && b && <Notice>Both are on the same version.</Notice>}
    </Card>
  );
}

export function SettingsView({
  twoStep,
  onTwoStep,
}: {
  twoStep: boolean | undefined;
  onTwoStep: () => void;
}) {
  const q = useOwnerSettings();
  if (q.isPending) return <Waiting className="py-6" />;
  if (q.isError) return <p className="m-0 py-6 text-destructive">{q.error.message}</p>;
  const { settings: s } = q.data;
  return (
    <div className="min-h-0 flex-1 overflow-y-auto pb-2">
      <div className="grid grid-cols-3 items-stretch gap-4 max-xl:grid-cols-2 max-lg:grid-cols-1">
        <SupportCard s={s} />
        <NoticeCard s={s} />
        <ReceiptsCard s={s} />
        <LoginCard twoStep={twoStep} onTwoStep={onTwoStep} />
        <VersionCard />
      </div>
    </div>
  );
}
