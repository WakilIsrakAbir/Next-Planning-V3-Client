import type { TrackingCriteria } from '@/features/tracking/tracking/lib/tracking-criteria';

export type JsonObject = Record<string, unknown>;
export type DateField = 'plan' | 'actual';
export type TrackingResult = 'Pass' | 'Fail' | '—';

export interface PlanItem {
  itemData?: JsonObject;
  startDate?: string;
  endDate?: string;
  floorStartDate?: string;
  floorEndDate?: string;
  floorPlanType?: string;
  [key: string]: unknown;
}

export interface ActualInfo {
  actualStart?: string;
  actualEnd?: string;
  failReason?: string;
  remarks?: string;
  relatedDept?: string;
  startFailReason?: string;
  startRelatedDept?: string;
  endFailReason?: string;
  endRelatedDept?: string;
}

export interface PlanDoc {
  orderNo: string;
  buyer?: string;
  unit?: string;
  processName?: string;
  extProd?: string | number;
  extBal?: string | number;
  [key: string]: unknown;
}

export interface OrderInfo {
  buyer?: string;
  ydStart?: string;
  ydEnd?: string;
  knitStart?: string;
  knitEnd?: string;
  dyeStart?: string;
  dyeEnd?: string;
  deliStart?: string;
  deliEnd?: string;
  [key: string]: unknown;
}

export interface TrackingRow {
  orderNo: string;
  buyer: string;
  unit: string;
  processName: string;
  extProd: string | number;
  extBal: string | number;
  planStart: string;
  planEnd: string;
  actualStart: string;
  actualEnd: string;
  startFailReason: string;
  startRelatedDept: string;
  endFailReason: string;
  endRelatedDept: string;
}

export interface TrackingResultRow {
  orderNo: string;
  buyer: string;
  unit: string;
  processName: string;
  extProd: string | number;
  extBal: string | number;
  criteria: TrackingCriteria;
  planDate: string;
  actualDate: string;
  result: TrackingResult;
  failReason: string;
  relatedDept: string;
}

export interface TrackingDataset {
  rows: TrackingRow[];
  buyers: string[];
  /** Unit filter options (only filled for Dyeing / Delivery / Delivery (Floor) / Delivery (Lock)). */
  units: string[];
}

/** Pass / Fail summary of the previewed criteria rows. */
export interface TrackingMetrics {
  total: number;
  startPass: number;
  startPassPct: string;
  startFail: number;
  startFailPct: string;
  endPass: number;
  endPassPct: string;
  endFail: number;
  endFailPct: string;
}
