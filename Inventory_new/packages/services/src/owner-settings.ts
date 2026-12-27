// The Owner Panel's Settings (2026-12-27): whom customers call, the business on the receipts, and a
// notice to every customer. One row in the main folder.

import { indiaToday, ownerMessages, whatsappNumber, type Support } from '@qi/core';
import { schema, type Db } from '@qi/db';
import { UserError } from './errors.ts';

const { ownerSettings } = schema;

export type OwnerSettings = {
  supportName: string;
  supportPhone: string;
  businessName: string;
  businessAddress: string;
  businessGstin: string;
  upiId: string;
  notice: string;
  /** The notice's last day; null = until it is cleared. */
  noticeTill: string | null;
};

const EMPTY: OwnerSettings = {
  supportName: '',
  supportPhone: '',
  businessName: '',
  businessAddress: '',
  businessGstin: '',
  upiId: '',
  notice: '',
  noticeTill: null,
};

export async function getOwnerSettings(db: Db): Promise<OwnerSettings> {
  const [r] = await db
    .select({
      supportName: ownerSettings.supportName,
      supportPhone: ownerSettings.supportPhone,
      businessName: ownerSettings.businessName,
      businessAddress: ownerSettings.businessAddress,
      businessGstin: ownerSettings.businessGstin,
      upiId: ownerSettings.upiId,
      notice: ownerSettings.notice,
      noticeTill: ownerSettings.noticeTill,
    })
    .from(ownerSettings)
    .limit(1);
  return r ?? EMPTY;
}

export async function saveOwnerSettings(db: Db, v: OwnerSettings): Promise<OwnerSettings> {
  const t = (s: string) => s.trim();
  if (t(v.supportPhone) && !whatsappNumber(v.supportPhone))
    throw new UserError(ownerMessages.supportPhone, { supportPhone: ownerMessages.supportPhone });
  const settings: OwnerSettings = {
    supportName: t(v.supportName),
    supportPhone: t(v.supportPhone),
    businessName: t(v.businessName),
    businessAddress: t(v.businessAddress),
    businessGstin: t(v.businessGstin).toUpperCase(),
    upiId: t(v.upiId),
    notice: t(v.notice),
    noticeTill: t(v.notice) ? v.noticeTill : null,
  };
  await db
    .insert(ownerSettings)
    .values({ id: 1, ...settings })
    .onConflictDoUpdate({
      target: ownerSettings.id,
      set: { ...settings, updatedAt: new Date() },
    });
  return settings;
}

/** Whom to call, once there is a number. */
export const supportOf = (s: OwnerSettings): Support | null =>
  s.supportPhone ? { name: s.supportName, phone: s.supportPhone } : null;

export const noticeOf = (s: OwnerSettings, today = indiaToday()): string | null =>
  s.notice && (!s.noticeTill || s.noticeTill >= today) ? s.notice : null;
