import type { TrackingCriteria } from '@/features/tracking/tracking/lib/tracking-criteria';

// Editable actual-tracking fields per order (saved as `actualData`).
export interface TrackingEdit {
  actualStart: string;
  actualEnd: string;
  startFailReason: string;
  startRelatedDept: string;
  endFailReason: string;
  endRelatedDept: string;
}

// One row of /api/orders/tracking/:dept (`view=criteria` returns one row per Start / End milestone).
export interface TrackingOrder {
  rowId?: string;
  orderNo: string;
  buyer?: string;
  extProd?: string | number | null;
  extBal?: string | number | null;
  criteria?: TrackingCriteria;
  planDate?: string;
  actualDate?: string;
  planStart?: string;
  planEnd?: string;
  actualStart?: string;
  actualEnd?: string;
  startFailReason?: string;
  startRelatedDept?: string;
  endFailReason?: string;
  endRelatedDept?: string;
  failReason?: string;
  relatedDept?: string;
}
