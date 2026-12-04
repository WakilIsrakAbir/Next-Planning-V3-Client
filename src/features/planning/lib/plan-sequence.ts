import { buildMergedItems, type Loose } from './order-plan-logic';

/**
 * Sequential workflow stages and common validation rules (2.1 - 2.4) for Departmental Planning:
 *   1. Knitting Plan -> 2. YD Plan (when order has YD items) -> 3. Dyeing Plan
 *   -> 4. Delivery Plan (Floor) -> 5. Delivery Plan (Lock)
 *
 * Finishing Plan is validated for same-department date/Plan Type consistency but sits outside the 5-stage chain.
 */

export type SequentialStage = 'knitting' | 'yd' | 'dyeing' | 'deliveryFloor' | 'deliveryLock';
export type PlanStage = SequentialStage | 'finishing';

export const SEQUENTIAL_STAGES: readonly SequentialStage[] = [
  'knitting',
  'yd',
  'dyeing',
  'deliveryFloor',
  'deliveryLock',
] as const;

export const STAGE_LABELS: Record<PlanStage, string> = {
  knitting: 'Knitting Plan',
  yd: 'YD Plan',
  dyeing: 'Dyeing Plan',
  deliveryFloor: 'Delivery Plan (Floor)',
  deliveryLock: 'Delivery Plan (Lock)',
  finishing: 'Finishing Plan',
};

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}/;

/** Normalizes any saved date or placeholder ('-', 'N/A') to YYYY-MM-DD, or '' when empty/invalid. */
export function toIsoDay(value: unknown): string {
  const s = String(value ?? '').trim();
  if (!s || s === '-' || s === 'N/A' || s === 'n/a' || s === 'null' || s === 'undefined') return '';
  if (!ISO_DATE_RE.test(s)) return '';
  return s.slice(0, 10);
}

/** Normalizes Plan Type to '', 'Tentative', or 'Confirm'. Empty/'Select'/'Pending'/'-' all mean Pending (''). */
export function normPlanType(value: unknown): '' | 'Tentative' | 'Confirm' {
  const s = String(value ?? '').trim().toLowerCase();
  if (s === 'confirm') return 'Confirm';
  if (s === 'tentative') return 'Tentative';
  return '';
}

/** Numeric rank for dependency comparisons: Pending (0) < Tentative (1) < Confirm (2). */
export function planTypeRank(value: unknown): 0 | 1 | 2 {
  const norm = normPlanType(value);
  if (norm === 'Confirm') return 2;
  if (norm === 'Tentative') return 1;
  return 0;
}

export function planTypeLabel(valueOrRank: unknown): 'Pending' | 'Tentative' | 'Confirm' {
  const r = typeof valueOrRank === 'number' ? valueOrRank : planTypeRank(valueOrRank);
  if (r === 2) return 'Confirm';
  if (r === 1) return 'Tentative';
  return 'Pending';
}

export function maxIsoDate(...dates: Array<string | undefined | null>): string {
  let max = '';
  for (const d of dates) {
    const iso = toIsoDay(d);
    if (iso && (!max || iso > max)) max = iso;
  }
  return max;
}

export function minIsoDate(...dates: Array<string | undefined | null>): string {
  let min = '';
  for (const d of dates) {
    const iso = toIsoDay(d);
    if (iso && (!min || iso < min)) min = iso;
  }
  return min;
}

/** Formats YYYY-MM-DD cleanly for error messages (DD-MMM-YYYY when valid, else raw). */
export function fmtMsgDate(iso: string): string {
  if (!iso || iso.length < 10) return iso;
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  if (!y || !m || !d || m < 1 || m > 12) return iso;
  return `${String(d).padStart(2, '0')}-${months[m - 1]}-${y}`;
}

/** Stage 2 (YD Plan) applies when the order has YD items (or saved YD plan rows). */
export function orderHasYdStage(order: Loose, planData: Loose): boolean {
  return Boolean(
    (Array.isArray(order?.ydItems) && order.ydItems.length > 0) ||
      (Array.isArray(planData?.yd) && planData.yd.length > 0)
  );
}

/** Active sequential stages for this order. */
export function getActiveSequence(order: Loose, planData: Loose): SequentialStage[] {
  return orderHasYdStage(order, planData)
    ? ['knitting', 'yd', 'dyeing', 'deliveryFloor', 'deliveryLock']
    : ['knitting', 'dyeing', 'deliveryFloor', 'deliveryLock'];
}

export function getAdjacentStages(
  stage: PlanStage,
  order: Loose,
  planData: Loose
): { prev: SequentialStage | null; next: SequentialStage | null } {
  if (stage === 'finishing') return { prev: null, next: null };
  const seq = getActiveSequence(order, planData);
  const idx = seq.indexOf(stage);
  if (idx < 0) return { prev: null, next: null };
  return {
    prev: idx > 0 ? seq[idx - 1] : null,
    next: idx < seq.length - 1 ? seq[idx + 1] : null,
  };
}

export function deptOfStage(stage: PlanStage): string {
  if (stage === 'deliveryFloor' || stage === 'deliveryLock') return 'delivery';
  return stage;
}

export function stageOfDeptGroup(dept: string, group?: string): PlanStage {
  if (dept === 'delivery') return group === 'floor' ? 'deliveryFloor' : 'deliveryLock';
  if (dept === 'knitting' || dept === 'yd' || dept === 'dyeing' || dept === 'finishing') return dept;
  return 'finishing';
}

export function readStageFields(stage: PlanStage, row: Loose): {
  startDate: string;
  endDate: string;
  planType: '' | 'Tentative' | 'Confirm';
} {
  if (stage === 'deliveryFloor') {
    return {
      startDate: toIsoDay(row?.floorStartDate),
      endDate: toIsoDay(row?.floorEndDate),
      planType: normPlanType(row?.floorPlanType),
    };
  }
  return {
    startDate: toIsoDay(row?.startDate || row?.planStart),
    endDate: toIsoDay(row?.endDate || row?.planEnd),
    planType: normPlanType(row?.planType),
  };
}

export function extractRowColor(item: Loose): string {
  const raw =
    item?.itemData?.Color ??
    item?.itemData?.Colour ??
    item?.itemData?.['Fab Color'] ??
    item?.Color ??
    item?.Colour ??
    item?.['Fab Color'] ??
    '';
  return String(raw).trim().toLowerCase();
}

/** Exact color match when both have Color, plus `_<color>_` itemId fallback for Dyeing <-> Delivery. */
function sameColorOrDyeId(a: Loose, b: Loose, allowIdFallback: boolean): boolean {
  const cA = extractRowColor(a);
  const cB = extractRowColor(b);
  if (cA && cB && cA === cB) return true;
  if (allowIdFallback) {
    const idA = String(a?.itemId || '').toLowerCase();
    const idB = String(b?.itemId || '').toLowerCase();
    if (cA && idB.includes(`_${cA}_`)) return true;
    if (cB && idA.includes(`_${cB}_`)) return true;
  }
  return !cA && !cB;
}

/**
 * Resolves all active rows of a stage's department for upstream/downstream comparisons.
 * - For `deliveryFloor` when looking BACKWARD from `dyeing`, reads only saved/explicit `planData.delivery`
 *   (so client-only +7d auto-defaults never block unsaved upstream edits).
 * - For `knitting`, `yd`, `dyeing`, merges `order.<dept>Items` with `planData.<dept>` so unsaved Pending
 *   items are counted alongside saved items; falls back to `planData.<dept>` when `order.<dept>Items` is empty.
 */
function resolveStageRows(
  targetStage: SequentialStage,
  order: Loose,
  planData: Loose,
  sameDeptRows?: Loose[],
  currentStage?: PlanStage,
  forBackwardCheck = false
): Loose[] {
  const targetDept = deptOfStage(targetStage);
  if (sameDeptRows && currentStage && deptOfStage(currentStage) === targetDept) {
    return sameDeptRows;
  }
  if (targetDept === 'delivery') {
    if (forBackwardCheck) {
      return Array.isArray(planData?.delivery) ? planData.delivery : [];
    }
    const itemsKey = 'deliveryItems';
    if (Array.isArray(order?.[itemsKey]) && order[itemsKey].length > 0) {
      return buildMergedItems(order, planData, 'delivery');
    }
    return Array.isArray(planData?.delivery) ? planData.delivery : [];
  }
  const itemsKey = `${targetDept}Items`;
  if (Array.isArray(order?.[itemsKey]) && order[itemsKey].length > 0) {
    return buildMergedItems(order, planData, targetDept);
  }
  return Array.isArray(planData?.[targetDept]) ? planData[targetDept] : [];
}

/**
 * Finds the symmetric matching rows in `targetStage` corresponding to `sourceItem` in `sourceStage`.
 */
export function matchAdjacentStageRows(
  sourceStage: PlanStage,
  sourceItem: Loose,
  sourceRowIndex: number,
  targetStage: SequentialStage,
  order: Loose,
  planData: Loose,
  sameDeptRows?: Loose[],
  forBackwardCheck = false
): Loose[] {
  // Delivery Floor <-> Delivery Lock: 1-to-1 same row
  if (
    (sourceStage === 'deliveryFloor' && targetStage === 'deliveryLock') ||
    (sourceStage === 'deliveryLock' && targetStage === 'deliveryFloor')
  ) {
    if (sameDeptRows && sameDeptRows[sourceRowIndex]) return [sameDeptRows[sourceRowIndex]];
    const rows = Array.isArray(planData?.delivery) ? planData.delivery : [];
    const byId = sourceItem?.itemId ? rows.find((r: Loose) => r?.itemId === sourceItem.itemId) : undefined;
    return [byId || rows[sourceRowIndex] || sourceItem].filter(Boolean);
  }

  const targetRows = resolveStageRows(targetStage, order, planData, sameDeptRows, sourceStage, forBackwardCheck);
  if (targetRows.length === 0) return [];

  // YD <-> Knitting / Dyeing: match by color if both sides carry color, else order-level (all active rows).
  if (sourceStage === 'yd' || targetStage === 'yd') {
    const srcColor = extractRowColor(sourceItem);
    if (srcColor) {
      const byColor = targetRows.filter((r: Loose) => extractRowColor(r) === srcColor);
      if (byColor.length > 0) return byColor;
    }
    return targetRows;
  }

  // Dyeing <-> Delivery Floor: color + itemId `_<color>_` fallback
  if (sourceStage === 'deliveryFloor' || targetStage === 'deliveryFloor') {
    return targetRows.filter((r: Loose) => sameColorOrDyeId(sourceItem, r, true));
  }

  // Knitting <-> Dyeing: match by color
  return targetRows.filter((r: Loose) => sameColorOrDyeId(sourceItem, r, false));
}

export interface StageBounds {
  prevStage: SequentialStage | null;
  nextStage: SequentialStage | null;
  prevLabel: string;
  nextLabel: string;
  prevMatchedCount: number;
  prevStartMissing: boolean;
  prevEndMissing: boolean;
  prevMinStart: string;
  prevMinEnd: string;
  prevPlanRank: 0 | 1 | 2;
  nextMaxStart: string;
  nextMaxEnd: string;
  nextPlanRank: 0 | 1 | 2;
  /** HTML <input type="date"> min/max bounds for Rule 2.2 calendar restriction. */
  ownStartMin: string;
  ownStartMax: string;
  ownEndMin: string;
  ownEndMax: string;
}

export function getStageBounds(input: {
  stage: PlanStage;
  item: Loose;
  rowIndex: number;
  sameDeptRows?: Loose[];
  order: Loose;
  planData: Loose;
  isKnitBeforeYarnAllowed?: boolean;
}): StageBounds {
  const { stage, item, rowIndex, sameDeptRows, order, planData, isKnitBeforeYarnAllowed } = input;
  const { prev: prevStage, next: nextStage } = getAdjacentStages(stage, order, planData);
  const prevLabel = prevStage ? STAGE_LABELS[prevStage] : '';
  const nextLabel = nextStage ? STAGE_LABELS[nextStage] : '';

  let prevMatchedCount = 0;
  let prevStartMissing = false;
  let prevEndMissing = false;
  let prevMinStart = '';
  let prevMinEnd = '';
  let prevPlanRank: 0 | 1 | 2 = 0;

  if (prevStage) {
    const prevRows = matchAdjacentStageRows(stage, item, rowIndex, prevStage, order, planData, sameDeptRows, false);
    prevMatchedCount = prevRows.length;
    if (prevRows.length === 0) {
      prevStartMissing = true;
      prevEndMissing = true;
      prevPlanRank = 0;
    } else {
      let minRank: 0 | 1 | 2 = 2;
      const starts: string[] = [];
      const ends: string[] = [];
      for (const r of prevRows) {
        const f = readStageFields(prevStage, r);
        if (!f.startDate) prevStartMissing = true;
        else starts.push(f.startDate);
        if (!f.endDate) prevEndMissing = true;
        else ends.push(f.endDate);
        const rank = planTypeRank(f.planType);
        if (rank < minRank) minRank = rank;
      }
      prevMinStart = maxIsoDate(...starts);
      prevMinEnd = maxIsoDate(...ends);
      prevPlanRank = minRank;
    }
  }

  let nextMaxStart = '';
  let nextMaxEnd = '';
  let nextPlanRank: 0 | 1 | 2 = 0;

  if (nextStage) {
    const nextRows = matchAdjacentStageRows(stage, item, rowIndex, nextStage, order, planData, sameDeptRows, true);
    const starts: string[] = [];
    const ends: string[] = [];
    let maxRank: 0 | 1 | 2 = 0;
    for (const r of nextRows) {
      const f = readStageFields(nextStage, r);
      if (f.startDate) starts.push(f.startDate);
      if (f.endDate) ends.push(f.endDate);
      const rank = planTypeRank(f.planType);
      if (rank > maxRank) maxRank = rank;
    }
    nextMaxStart = minIsoDate(...starts);
    nextMaxEnd = minIsoDate(...ends);
    nextPlanRank = maxRank;
  }

  const own = readStageFields(stage, item);
  const yarnIso = stage === 'knitting' && !isKnitBeforeYarnAllowed ? toIsoDay(item?.yarnDate) : '';

  const ownStartMin = maxIsoDate(yarnIso, prevMinStart);
  const ownStartMax = nextMaxStart;
  const ownEndMin = maxIsoDate(own.startDate, prevMinEnd);
  const ownEndMax = nextMaxEnd;

  return {
    prevStage,
    nextStage,
    prevLabel,
    nextLabel,
    prevMatchedCount,
    prevStartMissing,
    prevEndMissing,
    prevMinStart,
    prevMinEnd,
    prevPlanRank,
    nextMaxStart,
    nextMaxEnd,
    nextPlanRank,
    ownStartMin,
    ownStartMax,
    ownEndMin,
    ownEndMax,
  };
}

export interface ValidationOutcome {
  valid: boolean;
  message?: string;
}

const ok = (): ValidationOutcome => ({ valid: true });
const fail = (message: string): ValidationOutcome => ({ valid: false, message });

function legacyBlankPrevMessage(prevStage: SequentialStage, stage: PlanStage, forSave: boolean): string {
  if (prevStage === 'knitting' && stage === 'dyeing') {
    return forSave
      ? 'Save failed: Knitting Plan type selection is mandatory before inputting Dyeing plan!'
      : 'Cannot set Dyeing plan because Knitting plan is blank!';
  }
  if (prevStage === 'dyeing' && (stage === 'deliveryFloor' || stage === 'deliveryLock')) {
    return forSave
      ? 'Save failed: Cannot input Delivery. Dyeing plan is missing!'
      : `Cannot set ${STAGE_LABELS[stage]} because Dyeing Plan is missing!`;
  }
  const p = STAGE_LABELS[prevStage];
  const c = STAGE_LABELS[stage];
  return forSave
    ? `Save failed: ${p} must be planned before ${c}!`
    : `Cannot set ${c} because ${p} is blank!`;
}

export function validateStageDateChange(input: {
  stage: PlanStage;
  field: 'startDate' | 'endDate';
  newValue: string;
  item: Loose;
  rowIndex: number;
  sameDeptRows?: Loose[];
  order: Loose;
  planData: Loose;
  isKnitBeforeYarnAllowed?: boolean;
}): ValidationOutcome {
  const { stage, field, item, rowIndex, sameDeptRows, order, planData, isKnitBeforeYarnAllowed } = input;
  const iso = toIsoDay(input.newValue);
  const bounds = getStageBounds({ stage, item, rowIndex, sameDeptRows, order, planData, isKnitBeforeYarnAllowed });
  const own = readStageFields(stage, item);
  const currLabel = STAGE_LABELS[stage];

  // Clearing a date
  if (!iso) {
    if (bounds.nextStage) {
      const boundDate = field === 'startDate' ? bounds.nextMaxStart : bounds.nextMaxEnd;
      const label = field === 'startDate' ? 'Start Date' : 'End Date';
      if (boundDate) {
        return fail(`Cannot clear ${currLabel} ${label} because ${bounds.nextLabel} already has a ${label} (${fmtMsgDate(boundDate)}).`);
      }
      if (bounds.nextPlanRank >= 1 && planTypeRank(own.planType) >= 1) {
        return fail(`${bounds.nextLabel} Plan Type is ${planTypeLabel(bounds.nextPlanRank)}. Cannot clear ${currLabel} dates.`);
      }
    }
    return ok();
  }

  // Same-department Start vs End
  if (field === 'startDate' && own.endDate && iso > own.endDate) {
    return fail('Start Date cannot be greater than End Date!');
  }
  if (field === 'endDate' && own.startDate && iso < own.startDate) {
    return fail('End Date cannot be earlier than Start Date!');
  }

  // Knitting Yarn Date
  if (stage === 'knitting' && field === 'startDate' && !isKnitBeforeYarnAllowed) {
    const yarnIso = toIsoDay(item?.yarnDate);
    if (yarnIso && iso < yarnIso) {
      return fail('Knitting Start Date cannot be less than Yarn Date!');
    }
  }

  // Forward Rule 2.1: must not be earlier than preceding department's corresponding date
  if (bounds.prevStage) {
    if (field === 'startDate') {
      if (bounds.prevStartMissing || !bounds.prevMinStart) {
        return fail(legacyBlankPrevMessage(bounds.prevStage, stage, false));
      }
      if (iso < bounds.prevMinStart) {
        if (bounds.prevStage === 'knitting' && stage === 'dyeing') {
          return fail('Dyeing Start Date cannot be less than Knitting Start Date!');
        }
        return fail(`${currLabel} Start Date cannot be earlier than ${bounds.prevLabel} Start Date (${fmtMsgDate(bounds.prevMinStart)})!`);
      }
    } else {
      if (bounds.prevEndMissing || !bounds.prevMinEnd) {
        return fail(legacyBlankPrevMessage(bounds.prevStage, stage, false));
      }
      if (iso < bounds.prevMinEnd) {
        if (bounds.prevStage === 'knitting' && stage === 'dyeing') {
          return fail('Dyeing End Date cannot be less than Knitting End Date!');
        }
        return fail(`${currLabel} End Date cannot be earlier than ${bounds.prevLabel} End Date (${fmtMsgDate(bounds.prevMinEnd)})!`);
      }
    }
  }

  // Backward Rule 2.4.1: preceding dates cannot be moved later than subsequent dates
  if (bounds.nextStage) {
    if (field === 'startDate' && bounds.nextMaxStart && iso > bounds.nextMaxStart) {
      return fail(`${currLabel} Start Date cannot be later than ${bounds.nextLabel} Start Date (${fmtMsgDate(bounds.nextMaxStart)})!`);
    }
    if (field === 'endDate' && bounds.nextMaxEnd && iso > bounds.nextMaxEnd) {
      return fail(`${currLabel} End Date cannot be later than ${bounds.nextLabel} End Date (${fmtMsgDate(bounds.nextMaxEnd)})!`);
    }
  }

  return ok();
}

export function validateStagePlanTypeChange(input: {
  stage: PlanStage;
  newType: string;
  item: Loose;
  rowIndex: number;
  sameDeptRows?: Loose[];
  order: Loose;
  planData: Loose;
}): ValidationOutcome {
  const { stage, item, rowIndex, sameDeptRows, order, planData } = input;
  const target = normPlanType(input.newType);
  const targetRank = planTypeRank(target);
  const bounds = getStageBounds({ stage, item, rowIndex, sameDeptRows, order, planData });
  const own = readStageFields(stage, item);
  const currLabel = STAGE_LABELS[stage];

  // Backward Rule 2.4.2 & 2.4.3 apply even when downgrading to '' (Pending) or 'Tentative'
  if (bounds.nextStage) {
    if (bounds.nextPlanRank === 2 && targetRank < 2) {
      return fail(
        `${bounds.nextLabel} Plan Type is Confirm. ${currLabel} Plan Type cannot be changed to ${planTypeLabel(targetRank)}.`
      );
    }
    if (bounds.nextPlanRank === 1 && targetRank === 0) {
      return fail(
        `${bounds.nextLabel} Plan Type is Tentative. ${currLabel} Plan Type cannot be changed to Pending.`
      );
    }
  }

  if (targetRank === 0) return ok();

  // Require both dates before setting Tentative / Confirm
  if (!own.startDate || !own.endDate) {
    return fail('Start and End dates are required to set Plan Type.');
  }

  if (stage === 'knitting' && target === 'Confirm' && !toIsoDay(item?.yarnDate)) {
    return fail("Without Yarn Date input, Knitting Plan Type cannot be 'Confirm'!");
  }

  if (stage === 'dyeing' && target === 'Confirm' && order?.finalConfirmation === 'No') {
    return fail("Cannot confirm Dyeing because Final Confirmation is 'No'.");
  }

  // Forward Rule 2.3.1 & 2.3.2
  if (bounds.prevStage) {
    if (bounds.prevPlanRank === 0) {
      if (bounds.prevStage === 'knitting' && stage === 'dyeing') {
        return fail('Cannot set Dyeing plan because Knitting plan is blank!');
      }
      return fail(`${bounds.prevLabel} Plan Type is Pending. Cannot change ${currLabel} Plan Type to ${target}.`);
    }
    if (bounds.prevPlanRank === 1 && target === 'Confirm') {
      if (bounds.prevStage === 'knitting' && stage === 'dyeing') {
        return fail('Cannot confirm Dyeing when Knitting is Tentative.');
      }
      if (bounds.prevStage === 'dyeing' && (stage === 'deliveryFloor' || stage === 'deliveryLock')) {
        return fail(`Cannot confirm ${currLabel} when Dyeing is Tentative.`);
      }
      return fail(`${bounds.prevLabel} Plan Type is Tentative. Cannot change ${currLabel} Plan Type to Confirm.`);
    }
  }

  return ok();
}

/**
 * Full save validation of one stage for one row (checks own dates/type + 2.1 + 2.3 + 2.4).
 */
export function validateStageRowForSave(input: {
  stage: PlanStage;
  item: Loose;
  rowIndex: number;
  sameDeptRows?: Loose[];
  order: Loose;
  planData: Loose;
  isKnitBeforeYarnAllowed?: boolean;
}): ValidationOutcome {
  const { stage, item, rowIndex, sameDeptRows, order, planData, isKnitBeforeYarnAllowed } = input;
  const own = readStageFields(stage, item);
  const bounds = getStageBounds({ stage, item, rowIndex, sameDeptRows, order, planData, isKnitBeforeYarnAllowed });
  const currLabel = STAGE_LABELS[stage];
  const hasAnyInput = Boolean(own.startDate || own.endDate || own.planType);

  // Backward checks even if row fields are empty when succeeding stage already has data/status
  if (bounds.nextStage) {
    if (bounds.nextPlanRank === 2 && planTypeRank(own.planType) < 2) {
      return fail(
        `Save failed: ${bounds.nextLabel} Plan Type is Confirm. ${currLabel} Plan Type cannot be ${planTypeLabel(own.planType)}.`
      );
    }
    if (bounds.nextPlanRank === 1 && planTypeRank(own.planType) === 0) {
      return fail(`Save failed: ${bounds.nextLabel} Plan Type is Tentative. ${currLabel} Plan Type cannot be Pending.`);
    }
    if (bounds.nextMaxStart && !own.startDate) {
      return fail(`Save failed: ${currLabel} Start Date is required because ${bounds.nextLabel} already has a plan.`);
    }
    if (bounds.nextMaxEnd && !own.endDate) {
      return fail(`Save failed: ${currLabel} End Date is required because ${bounds.nextLabel} already has a plan.`);
    }
  }

  if (!hasAnyInput) return ok();

  // Same-department checks
  if (own.startDate && own.endDate && own.endDate < own.startDate) {
    return fail('Save failed: End date cant be less than start date.');
  }
  if (own.planType && (!own.startDate || !own.endDate)) {
    return fail('Save failed: Plan Type selected without Start and End dates.');
  }
  if (stage === 'knitting') {
    const yarnIso = toIsoDay(item?.yarnDate);
    if (own.planType === 'Confirm' && !yarnIso) {
      return fail("Save failed: Without Yarn Date input, Knitting Plan Type cannot be 'Confirm'!");
    }
    if (!isKnitBeforeYarnAllowed && own.startDate && yarnIso && own.startDate < yarnIso) {
      return fail('Save failed: Knitting Planning Start Date cannot be less than Yarn Date!');
    }
  }
  if (stage === 'dyeing' && own.planType === 'Confirm' && order?.finalConfirmation === 'No') {
    return fail("Save failed: Cannot confirm Dyeing because Final Confirmation is 'No'.");
  }

  // Forward checks (Rule 2.1 + 2.3)
  if (bounds.prevStage) {
    if (own.startDate) {
      if (bounds.prevStartMissing || !bounds.prevMinStart) {
        return fail(legacyBlankPrevMessage(bounds.prevStage, stage, true));
      }
      if (own.startDate < bounds.prevMinStart) {
        if (bounds.prevStage === 'knitting' && stage === 'dyeing') {
          return fail('Save failed: Dyeing Start Date cannot be before Knitting Start Date!');
        }
        if (bounds.prevStage === 'dyeing' && stage === 'deliveryLock') {
          return fail('Save failed: Delivery Start Date cannot be before Dyeing Start Date!');
        }
        return fail(`Save failed: ${currLabel} Start Date cannot be earlier than ${bounds.prevLabel} Start Date!`);
      }
    }
    if (own.endDate) {
      if (bounds.prevEndMissing || !bounds.prevMinEnd) {
        return fail(legacyBlankPrevMessage(bounds.prevStage, stage, true));
      }
      if (own.endDate < bounds.prevMinEnd) {
        if (bounds.prevStage === 'knitting' && stage === 'dyeing') {
          return fail('Save failed: Dyeing End Date cannot be before Knitting End Date!');
        }
        if (bounds.prevStage === 'dyeing' && stage === 'deliveryLock') {
          return fail('Save failed: Delivery End Date cannot be before Dyeing End Date!');
        }
        return fail(`Save failed: ${currLabel} End Date cannot be earlier than ${bounds.prevLabel} End Date!`);
      }
    }
    if (own.planType || ((stage === 'dyeing' || stage === 'deliveryFloor' || stage === 'deliveryLock') && (own.startDate || own.endDate))) {
      if (bounds.prevPlanRank === 0) {
        if (bounds.prevStage === 'knitting' && stage === 'dyeing') {
          return fail('Save failed: Knitting Plan type selection is mandatory before inputting Dyeing plan!');
        }
        if (bounds.prevStage === 'dyeing' && (stage === 'deliveryFloor' || stage === 'deliveryLock')) {
          return fail('Save failed: Dyeing Plan type selection is mandatory before inputting Delivery plan!');
        }
        return fail(`Save failed: ${bounds.prevLabel} Plan Type is Pending. ${currLabel} Plan Type cannot be ${own.planType || 'set'}.`);
      }
      if (bounds.prevPlanRank === 1 && own.planType === 'Confirm') {
        return fail(`Save failed: ${bounds.prevLabel} Plan Type is Tentative. ${currLabel} Plan Type cannot be Confirm.`);
      }
    }
  }

  // Backward date comparison (Rule 2.4.1)
  if (bounds.nextStage) {
    if (own.startDate && bounds.nextMaxStart && own.startDate > bounds.nextMaxStart) {
      return fail(`Save failed: ${currLabel} Start Date cannot be later than ${bounds.nextLabel} Start Date!`);
    }
    if (own.endDate && bounds.nextMaxEnd && own.endDate > bounds.nextMaxEnd) {
      return fail(`Save failed: ${currLabel} End Date cannot be later than ${bounds.nextLabel} End Date!`);
    }
  }

  return ok();
}
