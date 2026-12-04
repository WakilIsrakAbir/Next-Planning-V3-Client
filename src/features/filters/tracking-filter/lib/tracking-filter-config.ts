import { normalizeTrackingDeptKey } from '@/features/tracking/tracking/lib/tracking-criteria';
import type { DateField } from '@/features/filters/tracking-filter/types';

export const PVATF_CONFIGS: Record<string, { title: string }> = {
  yd: { title: 'YD Plan Tracking Filter' },
  knitting: { title: 'Knitting Plan Tracking Filter' },
  dyeing: { title: 'Dyeing Plan Tracking Filter' },
  delivery: { title: 'Delivery Plan Tracking Filter' },
  deliveryfloor: { title: 'Delivery Plan (Floor) Tracking Filter' },
  deliverylock: { title: 'Delivery Plan (Lock) Tracking Filter' },
};

export const DATE_FIELD_LABELS: Record<DateField, string> = {
  plan: 'Plan Date',
  actual: 'Actual Date',
};

/** Departments that show the Unit filter (`dyeing`, `delivery`, `deliveryfloor`, `deliverylock`). */
export function isUnitProcessDept(deptKey: string): boolean {
  const normalized = normalizeTrackingDeptKey(deptKey);
  return normalized === 'dyeing' || normalized === 'delivery' || normalized === 'deliveryfloor';
}
