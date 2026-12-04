export type TrackingCriteria = 'Start' | 'End';

export const ALL_TRACKING_CRITERIA: readonly TrackingCriteria[] = ['Start', 'End'];

export function normalizeTrackingDeptKey(dept: string): string {
  const key = String(dept || 'knitting').trim().toLowerCase();
  return key === 'deliverylock' ? 'delivery' : key;
}

export function getTrackingProdBalColumns(dept: string): { col1: string; col2: string } {
  const key = normalizeTrackingDeptKey(dept);
  if (key === 'knitting') return { col1: 'Knit Prod.', col2: 'Knit Bal.' };
  if (key === 'dyeing') return { col1: 'Dyeing Prod.', col2: 'Dyeing Bal.' };
  if (key === 'delivery' || key === 'deliveryfloor') {
    return { col1: 'NetDeliveryQtyKgs', col2: 'Deli. Bal.' };
  }
  return { col1: '', col2: '' };
}

export function formatTrackingQty(value: unknown, emptyFallback = '—'): string {
  if (value === undefined || value === null || value === '') return emptyFallback;
  const num = Number(value);
  return Number.isNaN(num) ? emptyFallback : num.toFixed(2);
}

export function normalizeCriteriaSelection(selected: readonly TrackingCriteria[]): TrackingCriteria[] {
  const hasStart = selected.includes('Start');
  const hasEnd = selected.includes('End');
  if (hasStart && !hasEnd) return ['Start'];
  if (!hasStart && hasEnd) return ['End'];
  return ['Start', 'End'];
}

export function serializeCriteriaParam(selected: readonly TrackingCriteria[]): string {
  return normalizeCriteriaSelection(selected).join(',');
}
