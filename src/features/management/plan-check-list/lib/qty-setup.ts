import { type QtySetupTier } from '@/features/planning/guide/lib/plan-guide';
import { createCachedSettingStore, SETTING_CACHE_MAX_AGE_MS } from './setting-store';

export type { QtySetupTier };

export const QTY_SETUP_PATH = '/api/qty-setup';
export const QTY_SETUP_MAX_AGE_MS = SETTING_CACHE_MAX_AGE_MS;
export const MAX_QTY_TIERS = 50;
export const MAX_QTY_KG = 10_000_000;
export const MIN_OFFSET_DAYS = -365;
export const MAX_OFFSET_DAYS = 365;

export const QTY_SETUP_DAY_FIELDS = [
  'knitStart',
  'knitEnd',
  'knitYdPreStart',
  'knitYdPreEnd',
  'knitYdPostStart',
  'knitYdPostEnd',
  'ydPreStart',
  'ydPreEnd',
  'ydPostStart',
  'ydPostEnd',
  'floorStart',
  'floorEnd',
  'lockStart',
  'lockEnd',
] as const;

export type QtySetupDayField = (typeof QTY_SETUP_DAY_FIELDS)[number];

export const QTY_SETUP_DAY_LABELS: Record<QtySetupDayField, string> = {
  knitStart: 'Knit Start',
  knitEnd: 'Knit End',
  knitYdPreStart: 'Knit-YD Pre Start',
  knitYdPreEnd: 'Knit-YD Pre End',
  knitYdPostStart: 'Knit-YD Post Start',
  knitYdPostEnd: 'Knit-YD Post End',
  ydPreStart: 'YD Pre Start',
  ydPreEnd: 'YD Pre End',
  ydPostStart: 'YD Post Start',
  ydPostEnd: 'YD Post End',
  floorStart: 'Floor Start',
  floorEnd: 'Floor End',
  lockStart: 'Lock Start',
  lockEnd: 'Lock End',
};

export const QTY_SETUP_DEFAULTS: readonly Readonly<QtySetupTier>[] = Object.freeze([
  {
    id: 'qty_0_1500',
    fromKg: 0,
    toKg: 1500,
    knitStart: 4,
    knitEnd: 4,
    knitYdPreStart: 4,
    knitYdPreEnd: 5,
    knitYdPostStart: -2,
    knitYdPostEnd: 10,
    ydPreStart: 7,
    ydPreEnd: 7,
    ydPostStart: 8,
    ydPostEnd: 15,
    floorStart: 7,
    floorEnd: 7,
    lockStart: 12,
    lockEnd: 12,
  },
  {
    id: 'qty_1501_5000',
    fromKg: 1501,
    toKg: 5000,
    knitStart: 4,
    knitEnd: 7,
    knitYdPreStart: 4,
    knitYdPreEnd: 9,
    knitYdPostStart: -4,
    knitYdPostEnd: 15,
    ydPreStart: 7,
    ydPreEnd: 7,
    ydPostStart: 8,
    ydPostEnd: 18,
    floorStart: 7,
    floorEnd: 7,
    lockStart: 12,
    lockEnd: 12,
  },
  {
    id: 'qty_5001_12000',
    fromKg: 5001,
    toKg: 12000,
    knitStart: 4,
    knitEnd: 11,
    knitYdPreStart: 4,
    knitYdPreEnd: 15,
    knitYdPostStart: -6,
    knitYdPostEnd: 20,
    ydPreStart: 7,
    ydPreEnd: 7,
    ydPostStart: 8,
    ydPostEnd: 20,
    floorStart: 7,
    floorEnd: 7,
    lockStart: 12,
    lockEnd: 12,
  },
  {
    id: 'qty_12001_990000',
    fromKg: 12001,
    toKg: 990000,
    knitStart: 4,
    knitEnd: 15,
    knitYdPreStart: 4,
    knitYdPreEnd: 20,
    knitYdPostStart: -6,
    knitYdPostEnd: 30,
    ydPreStart: 7,
    ydPreEnd: 7,
    ydPostStart: 8,
    ydPostEnd: 25,
    floorStart: 7,
    floorEnd: 7,
    lockStart: 12,
    lockEnd: 12,
  },
]);

export interface QtySetupView {
  items: QtySetupTier[];
  version: number;
  updatedBy: string;
  updatedAt: string | null;
  defaults: QtySetupTier[];
  canEdit: boolean;
}

export class QtySetupError extends Error {
  status: number;
  code: string;
  constructor(message: string, status: number, code: string) {
    super(message);
    this.name = 'QtySetupError';
    this.status = status;
    this.code = code;
  }
}

function isQtySetupTierShape(value: unknown): value is QtySetupTier {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const v = value as Record<string, unknown>;
  return typeof v.fromKg === 'number' && typeof v.toKg === 'number' && typeof v.knitStart === 'number';
}

function isQtySetupView(data: unknown): data is QtySetupView {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return false;
  const d = data as Record<string, unknown>;
  return (
    Array.isArray(d.items) &&
    d.items.every(isQtySetupTierShape) &&
    typeof d.version === 'number' &&
    Array.isArray(d.defaults)
  );
}

const store = createCachedSettingStore<QtySetupView, { items: QtySetupTier[]; version: number }>({
  label: 'Qty Setup',
  endpoint: QTY_SETUP_PATH,
  maxAgeMs: QTY_SETUP_MAX_AGE_MS,
  createError: (message, status, code) => new QtySetupError(message, status, code),
  isView: isQtySetupView,
});

export function getCachedQtySetup(): QtySetupView | null {
  return store.getCached();
}

export function subscribeQtySetup(listener: () => void): () => void {
  return store.subscribe(listener);
}

export function loadQtySetup(options: { fresh?: boolean } = {}): Promise<QtySetupView> {
  return store.load(options);
}

export async function saveQtySetup(items: QtySetupTier[], version: number): Promise<QtySetupView> {
  return store.save({ items, version });
}

export function qtySetupErrorText(error: unknown, fallback = 'Could not load Qty Setup.'): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

export function useQtySetup(): { setup: QtySetupView | null; error: string } {
  const { data, error } = store.useShared();
  return { setup: data, error };
}

export function cloneQtySetupTiers(tiers: readonly QtySetupTier[]): QtySetupTier[] {
  return tiers.map((t) => ({ ...t }));
}

export function qtySetupEqual(a: readonly QtySetupTier[], b: readonly QtySetupTier[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const x = a[i];
    const y = b[i];
    if (x.fromKg !== y.fromKg || x.toKg !== y.toKg) return false;
    for (const f of QTY_SETUP_DAY_FIELDS) {
      if (x[f] !== y[f]) return false;
    }
  }
  return true;
}

export function formatKg(kg: number): string {
  return kg.toLocaleString('en-US');
}

export function validateQtySetupTiersClient(
  tiers: readonly QtySetupTier[]
): { ok: true; sorted: QtySetupTier[] } | { ok: false; badRows: Set<number>; message: string } {
  const badRows = new Set<number>();
  if (tiers.length < 1) {
    return { ok: false, badRows, message: 'Qty Setup must have at least 1 quantity tier.' };
  }
  if (tiers.length > MAX_QTY_TIERS) {
    return { ok: false, badRows, message: `Qty Setup can have at most ${MAX_QTY_TIERS} quantity tiers.` };
  }

  let firstMessage = '';
  const recordErr = (rowIndex: number, msg: string) => {
    badRows.add(rowIndex);
    if (!firstMessage) firstMessage = msg;
  };

  for (let i = 0; i < tiers.length; i++) {
    const t = tiers[i];
    const row = i + 1;
    if (!Number.isInteger(t.fromKg) || t.fromKg < 0 || t.fromKg > MAX_QTY_KG) {
      recordErr(i, `Row ${row}: From (kg) must be a whole number from 0 to ${MAX_QTY_KG}.`);
      continue;
    }
    if (!Number.isInteger(t.toKg) || t.toKg < 0 || t.toKg > MAX_QTY_KG) {
      recordErr(i, `Row ${row}: To (kg) must be a whole number from 0 to ${MAX_QTY_KG}.`);
      continue;
    }
    if (t.fromKg > t.toKg) {
      recordErr(i, `Row ${row} (${t.fromKg}–${t.toKg} kg): From (kg) cannot be greater than To (kg).`);
      continue;
    }
    const label = `Row ${row} (${t.fromKg}–${t.toKg} kg)`;
    for (const field of QTY_SETUP_DAY_FIELDS) {
      const val = t[field];
      if (!Number.isInteger(val) || val < MIN_OFFSET_DAYS || val > MAX_OFFSET_DAYS) {
        recordErr(i, `${label}: ${QTY_SETUP_DAY_LABELS[field]} must be a whole number from ${MIN_OFFSET_DAYS} to ${MAX_OFFSET_DAYS}.`);
        break;
      }
    }
  }

  if (!firstMessage) {
    for (let i = 0; i < tiers.length; i++) {
      for (let j = i + 1; j < tiers.length; j++) {
        const a = tiers[i];
        const b = tiers[j];
        if (a.fromKg <= b.toKg && b.fromKg <= a.toKg) {
          badRows.add(i);
          badRows.add(j);
          if (!firstMessage) {
            firstMessage = `Row ${j + 1} (${b.fromKg}–${b.toKg} kg): Quantity range overlaps with Row ${i + 1} (${a.fromKg}–${a.toKg} kg).`;
          }
        }
      }
    }
  }

  if (firstMessage) {
    return { ok: false, badRows, message: firstMessage };
  }

  const sorted = cloneQtySetupTiers(tiers).sort((a, b) => a.fromKg - b.fromKg || a.toKg - b.toKg);
  return { ok: true, sorted };
}
