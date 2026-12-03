import type { GuideAutoPlanEntry, GuideAutoPlanState } from '@/features/planning/guide/hooks/use-planning-guide';
import {
  DEFAULT_COLOR_KEY,
  addDaysIso,
  emptyGuideDates,
  normalizeColorKey,
  type GuideDates,
} from '@/features/planning/guide/lib/plan-guide';
import type { GroupKey } from '@/features/planning/order-page/lib/order-page-model';
import type { Loose } from '@/features/planning/lib/order-plan-logic';

const isBlank = (v: unknown): boolean => {
  if (v === undefined || v === null) return true;
  const s = String(v).trim();
  return s === '' || s === '-' || s === 'N/A' || s === 'Select';
};

function rowColorKey(row: Loose): string {
  return normalizeColorKey(
    row?.itemData?.Color ??
      row?.itemData?.Colour ??
      row?.itemData?.['Fab Color'] ??
      row?.Color ??
      row?.Colour
  );
}

/**
 * Finds the Check Point Auto Plan entry applying to one row of a department plan table.
 * For YD items without a Color field, aggregates the earliest YD Start and latest YD End across colors.
 */
export function resolveRowAutoPlanEntry(
  state: GuideAutoPlanState | null | undefined,
  dept: string,
  row: Loose
): GuideAutoPlanEntry | null {
  if (!state || !state.ready || state.list.length === 0) return null;
  const key = rowColorKey(row);
  if (key && state.byColor[key]) return state.byColor[key];
  if (state.byColor[DEFAULT_COLOR_KEY]) return state.byColor[DEFAULT_COLOR_KEY];

  if (dept === 'yd') {
    const withYd = state.list.filter((e) => e.autoPlan.ydStart || e.autoPlan.ydEnd);
    if (withYd.length === 0) return null;
    const starts = withYd.map((e) => e.autoPlan.ydStart).filter(Boolean).sort();
    const ends = withYd.map((e) => e.autoPlan.ydEnd).filter(Boolean).sort();
    const first = withYd[0];
    return {
      ...first,
      autoPlan: {
        ...emptyGuideDates(),
        ydStart: starts[0] || '',
        ydEnd: ends[ends.length - 1] || '',
      },
    };
  }
  return null;
}

/**
 * Returns true when Check Point has `YD Post = Yes` on this row's color (Rule 01.2 Knit-YD Post allows
 * Knitting Start Date to be earlier than Yarn Date by the configured negative offset days).
 */
export function isKnitRowBeforeYarnAllowed(
  state: GuideAutoPlanState | null | undefined,
  row: Loose
): boolean {
  const entry = resolveRowAutoPlanEntry(state, 'knitting', row);
  if (entry) return entry.knitRule === 'rule01_2_post';
  if (state?.ready && !rowColorKey(row) && state.list.length === 1) {
    return state.list[0].knitRule === 'rule01_2_post';
  }
  return false;
}

function findSavedRow(planData: Loose, dept: string, baseRow: Loose): Loose | null {
  const list = planData?.[dept];
  if (!Array.isArray(list) || list.length === 0) return null;
  const id = String(baseRow?.itemId || '');
  if (!id) return null;
  return list.find((it: Loose) => String(it?.itemId || '') === id) ?? null;
}

function isGroupPendingAndUntouched(
  dept: string,
  group: GroupKey,
  row: Loose,
  baseRow: Loose,
  planData: Loose
): boolean {
  const dbRow = findSavedRow(planData, dept, baseRow);
  const deptStatus = String(planData?.[`${dept}Status`] ?? '').trim();

  if (group === 'floor') {
    if (deptStatus === 'Completed') return false;
    if (dbRow && (!isBlank(dbRow.floorPlanType) || !isBlank(dbRow.floorStartDate) || !isBlank(dbRow.floorEndDate))) {
      return false;
    }
    if (!isBlank(baseRow.floorPlanType) || !isBlank(baseRow.floorStartDate) || !isBlank(baseRow.floorEndDate)) {
      return false;
    }
    return (
      row.floorPlanType === baseRow.floorPlanType &&
      row.floorStartDate === baseRow.floorStartDate &&
      row.floorEndDate === baseRow.floorEndDate
    );
  }

  // 'main' (yd, knitting, dyeing) or 'lock' (delivery)
  if (group === 'main' && ['Tentative', 'Confirm', 'Completed'].includes(deptStatus)) return false;
  if (group === 'lock' && deptStatus === 'Completed') return false;
  if (dbRow && (!isBlank(dbRow.planType) || !isBlank(dbRow.startDate) || !isBlank(dbRow.endDate))) {
    return false;
  }
  if (!isBlank(baseRow.planType) || !isBlank(baseRow.startDate) || !isBlank(baseRow.endDate)) {
    return false;
  }
  return (
    row.planType === baseRow.planType &&
    row.startDate === baseRow.startDate &&
    row.endDate === baseRow.endDate
  );
}

function datesForDeptGroup(autoPlan: GuideDates, dept: string, group: GroupKey): { start: string; end: string } {
  if (dept === 'yd') return { start: autoPlan.ydStart, end: autoPlan.ydEnd };
  if (dept === 'knitting') return { start: autoPlan.knitStart, end: autoPlan.knitEnd };
  if (dept === 'dyeing') return { start: autoPlan.dyeStart, end: autoPlan.dyeEnd };
  if (dept === 'delivery' && group === 'floor') return { start: autoPlan.floorStart, end: autoPlan.floorEnd };
  if (dept === 'delivery' && group === 'lock') return { start: autoPlan.lockStart, end: autoPlan.lockEnd };
  return { start: '', end: '' };
}

/**
 * Pre-populates Pending rows in YD Plan, Knitting Plan, Dyeing Plan, Delivery Plan (Floor), and Delivery Plan
 * (Lock) with computed Auto Plan dates while leaving `Plan Type` at `Select` ('').
 * Returns `rows` unchanged by reference when nothing changes so memoized sections avoid extra renders.
 */
export function overlayAutoPlanOnRows(input: {
  dept: string;
  groups: readonly GroupKey[];
  rows: Loose[];
  base?: Partial<Record<GroupKey, Loose[]>>;
  planData: Loose;
  autoPlanState: GuideAutoPlanState | null | undefined;
}): Loose[] {
  const { dept, groups, rows, base, planData, autoPlanState } = input;
  if (!autoPlanState || !autoPlanState.ready || rows.length === 0) return rows;
  if (dept !== 'yd' && dept !== 'knitting' && dept !== 'dyeing' && dept !== 'delivery') return rows;

  let changed = false;
  const next = rows.map((row, idx) => {
    const entry = resolveRowAutoPlanEntry(autoPlanState, dept, row);
    if (!entry) return row;

    let patched: Loose | null = null;
    const ensurePatched = () => {
      if (!patched) patched = { ...row };
      return patched;
    };

    for (const group of groups) {
      const baseRow = base?.[group]?.[idx] ?? row;
      if (!isGroupPendingAndUntouched(dept, group, row, baseRow, planData)) continue;
      const { start, end } = datesForDeptGroup(entry.autoPlan, dept, group);
      if (!start && !end) continue;

      if (group === 'floor') {
        if (start && row.floorStartDate !== start) {
          ensurePatched().floorStartDate = start;
        }
        if (end && row.floorEndDate !== end) {
          ensurePatched().floorEndDate = end;
        }
      } else {
        if (start && row.startDate !== start) {
          ensurePatched().startDate = start;
        }
        if (end && row.endDate !== end) {
          ensurePatched().endDate = end;
        }
        if (dept === 'knitting' && isBlank(row.yarnDate) && entry.yarnDate && row.yarnDate !== entry.yarnDate) {
          ensurePatched().yarnDate = entry.yarnDate;
        }
        if (dept === 'yd') {
          if (start && isBlank(row.floorStartDate)) {
            const fs = addDaysIso(start, -4);
            if (fs && row.floorStartDate !== fs) ensurePatched().floorStartDate = fs;
          }
          if (end && isBlank(row.floorEndDate)) {
            const fe = addDaysIso(end, -4);
            if (fe && row.floorEndDate !== fe) ensurePatched().floorEndDate = fe;
          }
        }
      }
    }

    if (patched) {
      changed = true;
      return patched;
    }
    return row;
  });

  return changed ? next : rows;
}
