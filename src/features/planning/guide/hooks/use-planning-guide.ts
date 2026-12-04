import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { usePlanCheckList } from '@/features/management/plan-check-list/lib/plan-check-list';
import { useQtySetup } from '@/features/management/plan-check-list/lib/qty-setup';
import {
  DEFAULT_ALL_NO_DAYS,
  DEFAULT_COLOR_KEY,
  TNA_KEYS,
  collectOrderColors,
  computeColorAutoPlan,
  isIsoDay,
  isPeachBrushCheck,
  isYdPostCheck,
  isYdPreCheck,
  matchQtySetupTier,
  normalizeColorKey,
  resolveOrderBookingQtyKg,
  toIsoDay,
  type AutoPlanKnitRule,
  type AutoPlanYdRule,
  type GuideDates,
  type GuideLead,
  type PlanCheck,
  type QtySetupTier,
  type TnaKey,
} from '@/features/planning/guide/lib/plan-guide';
import {
  PlanGuideError,
  fetchLatestGuideInputs,
  isNewerGuide,
  readPlanGuide,
  savePlanGuide,
  storeGuideInDetailCache,
  type ColorGuideSaveRow,
  type PlanGuide,
  type PlanGuideSaveBody,
} from '@/features/planning/guide/lib/plan-guide-api';
import {
  PlanCheckListError,
  loadPlanCheckList,
  planCheckListErrorText,
} from '@/features/management/plan-check-list/lib/plan-check-list';
import {
  QtySetupError,
  loadQtySetup,
  qtySetupErrorText,
} from '@/features/management/plan-check-list/lib/qty-setup';
import { useUnsavedChanges } from '@/hooks/use-unsaved-changes';

/*
 * State, rules, and saves of the order page's Check Point & Auto Plan Guide.
 * - Loads shared Plan Check List criteria + Qty Setup tiers.
 * - Builds one editable Check Point row per Color of the Booking (with Yarn Date + Yes/No per criterion).
 * - Computes live Auto Plan (YD, Knit, Dye, Floor, Lock) for every Color via Rules 01.1–05.
 * - Exposes the live computed Auto Plans cleanly so OrderPlanningScreen can auto-fill Pending bookings.
 */

export const PLANNING_GUIDE_LABEL = 'Planning Guide';
export const PLANNING_GUIDE_SOURCE_ID = 'planning-guide';

export interface SaveExtra {
  key: 'guide';
  label: string;
  isDirty: boolean;
  save: () => Promise<void>;
}

export type GuideOrder = Partial<Record<TnaKey, unknown>> & {
  orderNo?: unknown;
  requiredQtyKgs?: unknown;
  knittingItems?: unknown[];
  dyeingItems?: unknown[];
  finishingItems?: unknown[];
  deliveryItems?: unknown[];
  ydItems?: unknown[];
};

export interface UsePlanningGuideOptions {
  orderNo: string;
  order: GuideOrder | null;
  guide: unknown;
  onGuideChange?: (guide: PlanGuide) => void;
}

export type GuideCriterionStatus = 'active' | 'inactive' | 'removed';

export interface GuideCriterion {
  id: string;
  name: string;
  startDays: number;
  endDays: number;
  status: GuideCriterionStatus;
  roleHint?: string;
}

export interface GuideColorCell {
  yes: boolean;
  disabled: boolean;
}

export interface GuideColorRowView {
  colorKey: string;
  color: string;
  yarnDate: string;
  rawYarnDate: string;
  yesIds: string[];
  autoPlan: GuideDates;
  lead: GuideLead;
  peachBrushApplied: boolean;
  knitRule: AutoPlanKnitRule;
  ydRule: AutoPlanYdRule;
  leadTooltip: string;
  knitBeforeYarn: boolean;
  changedFromSaved: boolean;
  yesCount: number;
  cells: Record<string, GuideColorCell>;
}

export interface GuideNotice {
  kind: 'error' | 'conflict' | 'changed';
  text: string;
}

export interface GuideAutoPlanEntry {
  colorKey: string;
  color: string;
  yarnDate: string;
  yesIds: string[];
  autoPlan: GuideDates;
  lead: GuideLead;
  peachBrushApplied: boolean;
  knitRule: AutoPlanKnitRule;
  ydRule: AutoPlanYdRule;
}

export interface GuideAutoPlanState {
  orderNo: string;
  ready: boolean;
  bookingQtyKg: number | null;
  tier: QtySetupTier | null;
  byColor: Record<string, GuideAutoPlanEntry>;
  list: GuideAutoPlanEntry[];
}

export interface PlanningGuide {
  ready: boolean;
  configReady: boolean;
  allNoDays: number;
  listError: string;
  qtyError: string;
  retryingConfig: boolean;
  retryConfig: () => void;
  bookingQtyKg: number | null;
  matchedTier: QtySetupTier | null;
  qtyTiers: readonly QtySetupTier[];
  columns: GuideCriterion[];
  colorRows: GuideColorRowView[];
  totalYesCount: number;
  hasChangedSinceSaved: boolean;
  stored: PlanGuide | null;
  dirty: boolean;
  saving: boolean;
  reloading: boolean;
  notice: GuideNotice | null;
  setColorYarnDate: (colorKey: string, value: string) => void;
  setColorYes: (colorKey: string, id: string, yes: boolean) => void;
  copyFirstRowToAll: () => void;
  discard: () => void;
  save: () => Promise<PlanGuide>;
  reload: () => Promise<void>;
  dismissNotice: () => void;
  extra: SaveExtra;
  autoPlanState: GuideAutoPlanState;
}

interface ColorDraftRow {
  colorKey: string;
  color: string;
  yarnDate: string;
  yesIds: string[];
}

interface GuideDraft {
  rows: ColorDraftRow[];
  base: PlanGuide | null;
}

interface LatestOrderOverride {
  basis: string;
  order: GuideOrder;
}

interface GuideState {
  orderNo: string;
  local: PlanGuide | null;
  draft: GuideDraft | null;
  latestOrder: LatestOrderOverride | null;
  saving: boolean;
  reloading: boolean;
  notice: GuideNotice | null;
}

interface GuideInputs {
  orderNo: string;
  order: GuideOrder | null;
  propGuide: PlanGuide | null;
  listItems: readonly PlanCheck[] | null;
  listAllNoDays: number | null;
  qtyTiers: readonly QtySetupTier[] | null;
}

interface SaveRun {
  forOrder: string;
  sent: ColorDraftRow[];
  promise: Promise<PlanGuide>;
}

const initialState = (orderNo: string): GuideState => ({
  orderNo,
  local: null,
  draft: null,
  latestOrder: null,
  saving: false,
  reloading: false,
  notice: null,
});

const orderYesIds = (yesIds: readonly string[], checks: readonly PlanCheck[] | null): string[] => {
  const unique = Array.from(new Set(yesIds.filter(Boolean)));
  if (!checks) return unique;
  const rank = new Map(checks.map((check, i) => [check.id, i]));
  return [...unique].sort((a, b) => (rank.get(a) ?? Number.MAX_SAFE_INTEGER) - (rank.get(b) ?? Number.MAX_SAFE_INTEGER));
};

function orderBasisSignature(order: GuideOrder | null): string {
  if (!order) return '';
  const colors = collectOrderColors(order)
    .map((c) => c.colorKey)
    .join(',');
  return [
    String(order.requiredQtyKgs ?? ''),
    ...TNA_KEYS.map((k) => String(order[k] ?? '')),
    colors,
  ].join('\x1f');
}

function defaultYarnDateForColor(order: GuideOrder | null, colorKey: string): string {
  if (!order) return '';
  const top = toIsoDay(order.yarnDate);
  if (top) return top;
  const arrays = [order.knittingItems, order.ydItems, order.dyeingItems, order.deliveryItems];
  for (const arr of arrays) {
    if (!Array.isArray(arr)) continue;
    for (const raw of arr) {
      if (!raw || typeof raw !== 'object') continue;
      const item = raw as Record<string, unknown>;
      const c = normalizeColorKey(item.Color ?? item.Colour ?? item['Fab Color']);
      if (colorKey === DEFAULT_COLOR_KEY || c === colorKey) {
        const y = toIsoDay(item.yarnDate ?? item.YarnDate);
        if (y) return y;
      }
    }
  }
  return '';
}

function rawYarnText(order: GuideOrder | null): string {
  if (!order) return '';
  const val = order.yarnDate;
  if (val === undefined || val === null) return '';
  const s = String(val).trim();
  return s !== '' && toIsoDay(val) === '' ? s : '';
}

function resolveColorEntries(order: GuideOrder | null, base: PlanGuide | null) {
  const fromOrder = collectOrderColors(order);
  if (
    base &&
    base.colorGuides.length > 0 &&
    fromOrder.length === 1 &&
    fromOrder[0].colorKey === DEFAULT_COLOR_KEY &&
    base.colorGuides[0].colorKey !== DEFAULT_COLOR_KEY
  ) {
    return base.colorGuides.map((cg) => ({ colorKey: cg.colorKey, color: cg.color }));
  }
  return fromOrder;
}

function baselineRowsOf(base: PlanGuide | null, inputs: GuideInputs): ColorDraftRow[] {
  if (!inputs.order) return [];
  const entries = resolveColorEntries(inputs.order, base);
  const checks = inputs.listItems ?? base?.checks ?? [];
  if (base && base.colorGuides.length > 0) {
    const byKey = new Map(base.colorGuides.map((cg) => [cg.colorKey, cg]));
    return entries.map(({ colorKey, color }) => {
      const saved = byKey.get(colorKey);
      if (saved) {
        return {
          colorKey,
          color,
          yarnDate: saved.yarnDate,
          yesIds: orderYesIds(saved.yesIds, checks),
        };
      }
      return {
        colorKey,
        color,
        yarnDate: defaultYarnDateForColor(inputs.order, colorKey),
        yesIds: [],
      };
    });
  }
  if (base) {
    const legacyYes = orderYesIds(base.yesIds, checks);
    const legacyYd = toIsoDay(base.dates.ydStart);
    return entries.map(({ colorKey, color }) => ({
      colorKey,
      color,
      yarnDate: legacyYd || defaultYarnDateForColor(inputs.order, colorKey),
      yesIds: [...legacyYes],
    }));
  }
  return entries.map(({ colorKey, color }) => ({
    colorKey,
    color,
    yarnDate: defaultYarnDateForColor(inputs.order, colorKey),
    yesIds: [],
  }));
}

function sameColorRows(a: readonly ColorDraftRow[], b: readonly ColorDraftRow[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const ra = a[i];
    const rb = b[i];
    if (ra.colorKey !== rb.colorKey || ra.yarnDate !== rb.yarnDate) return false;
    if (ra.yesIds.length !== rb.yesIds.length) return false;
    for (let j = 0; j < ra.yesIds.length; j++) {
      if (ra.yesIds[j] !== rb.yesIds[j]) return false;
    }
  }
  return true;
}

function mergeDraftWithInputs(draft: GuideDraft, base: PlanGuide | null, inputs: GuideInputs): ColorDraftRow[] {
  const baseline = baselineRowsOf(base, inputs);
  const byKey = new Map(draft.rows.map((r) => [r.colorKey, r]));
  const checks = inputs.listItems ?? base?.checks ?? [];
  return baseline.map((row) => {
    const edited = byKey.get(row.colorKey);
    return edited
      ? { colorKey: row.colorKey, color: row.color, yarnDate: edited.yarnDate, yesIds: orderYesIds(edited.yesIds, checks) }
      : row;
  });
}

function derive(state: GuideState, inputs: GuideInputs) {
  const newest = isNewerGuide(inputs.propGuide, state.local) ? inputs.propGuide : (state.local ?? inputs.propGuide);
  const draft = state.draft;
  const base = draft ? draft.base : newest;
  const baseline = baselineRowsOf(base, inputs);
  const shown = draft ? mergeDraftWithInputs(draft, base, inputs) : baseline;
  const dirty = !!draft && !sameColorRows(shown, baseline);
  const leadChecks = inputs.listItems ?? base?.checks ?? [];
  return { newest, base, shown, baseline, dirty, leadChecks };
}

function buildLeadTooltip(
  checks: readonly PlanCheck[],
  yesIds: readonly string[],
  lead: GuideLead,
  peachBrushApplied: boolean
): string {
  const yes = new Set(yesIds);
  const parts: string[] = [];
  const dyeChecks = checks.filter((c) => !!c && c.active === true && yes.has(c.id) && !isPeachBrushCheck(c));
  if (dyeChecks.length > 0 && (lead.startDays > 0 || lead.endDays > 0)) {
    const desc = dyeChecks.map((c) => `${c.name} +${Math.max(0, Math.trunc(c.startDays))}/+${Math.max(0, Math.trunc(c.endDays))}`).join(', ');
    parts.push(`Dyeing: ${desc} -> Start +${lead.startDays}d (${lead.startFrom.join(', ')}), End +${lead.endDays}d (${lead.endFrom.join(', ')})`);
  } else if (dyeChecks.length === 0 && (lead.startDays > 0 || lead.endDays > 0)) {
    parts.push(`Dyeing: All Check Points No (Rule 02) -> Start +${lead.startDays}d, End +${lead.endDays}d`);
  }
  if (peachBrushApplied) {
    const pb = checks.find((c) => c.active === true && yes.has(c.id) && isPeachBrushCheck(c));
    if (pb) {
      parts.push(`Delivery Floor & Lock: Peach/Brush +${pb.startDays}/+${pb.endDays}d`);
    }
  }
  return parts.join(' | ');
}

function datesDiffer(a: GuideDates, b: GuideDates): boolean {
  return (
    a.ydStart !== b.ydStart ||
    a.ydEnd !== b.ydEnd ||
    a.knitStart !== b.knitStart ||
    a.knitEnd !== b.knitEnd ||
    a.dyeStart !== b.dyeStart ||
    a.dyeEnd !== b.dyeEnd ||
    a.floorStart !== b.floorStart ||
    a.floorEnd !== b.floorEnd ||
    a.lockStart !== b.lockStart ||
    a.lockEnd !== b.lockEnd
  );
}

const errorText = (err: unknown, fallback: string): string => (err instanceof Error && err.message ? err.message : fallback);

const withReloadButton = (message: string): string =>
  message.replace('Reload the page to see the latest values.', 'Click Reload to see the latest values.');

const configReadError = (err: unknown): PlanGuideError => {
  if (err instanceof PlanCheckListError) return new PlanGuideError(err.message, err.status, err.code);
  if (err instanceof QtySetupError) return new PlanGuideError(err.message, err.status, err.code);
  return new PlanGuideError(planCheckListErrorText(err, qtySetupErrorText(err)), 0, '');
};

export function usePlanningGuide({ orderNo, order, guide, onGuideChange }: UsePlanningGuideOptions): PlanningGuide {
  const { list, error: loadListError } = usePlanCheckList();
  const { setup: qtySetup, error: loadQtyError } = useQtySetup();
  const [retryingConfig, setRetryingConfig] = useState(false);
  const [retryListError, setRetryListError] = useState('');
  const [retryQtyError, setRetryQtyError] = useState('');
  const [rawState, setState] = useState<GuideState>(() => initialState(orderNo));
  const state = rawState.orderNo === orderNo ? rawState : initialState(orderNo);

  const propGuide = useMemo(() => {
    const read = readPlanGuide(guide);
    return read && (read.orderNo === '' || read.orderNo === orderNo) ? read : null;
  }, [guide, orderNo]);

  const orderOk =
    !!order && (order.orderNo === undefined || order.orderNo === null || String(order.orderNo).trim() === String(orderNo).trim());
  const pageOrder = orderOk ? order : null;
  const pageBasis = orderBasisSignature(pageOrder);
  const effectiveOrder =
    pageOrder && state.latestOrder && state.latestOrder.basis === pageBasis ? state.latestOrder.order : pageOrder;

  const inputs: GuideInputs = {
    orderNo,
    order: effectiveOrder,
    propGuide,
    listItems: list ? list.items : null,
    listAllNoDays: list ? list.allNoDays : null,
    qtyTiers: qtySetup ? qtySetup.items : null,
  };

  const latest = useRef<{
    inputs: GuideInputs;
    state: GuideState;
    pageOrder: GuideOrder | null;
    pageBasis: string;
    onGuideChange?: (g: PlanGuide) => void;
  } | null>(null);
  useLayoutEffect(() => {
    latest.current = { inputs, state, pageOrder, pageBasis, onGuideChange };
  });

  const inFlight = useRef<SaveRun | null>(null);
  const lastSaved = useRef<PlanGuide | null>(null);

  const update = useCallback((change: (s: GuideState) => GuideState) => {
    const current = latest.current?.inputs.orderNo;
    if (current === undefined) return;
    setState((prev) => change(prev.orderNo === current ? prev : initialState(current)));
  }, []);

  const editRows = useCallback(
    (change: (rows: ColorDraftRow[], now: GuideInputs, base: PlanGuide | null) => ColorDraftRow[]) => {
      const snap = latest.current;
      if (!snap || !snap.inputs.order) return;
      update((s) => {
        const d = derive(s, snap.inputs);
        const nextRows = change(d.shown, snap.inputs, d.base);
        const draft = sameColorRows(nextRows, d.baseline) ? null : { rows: nextRows, base: d.base };
        return { ...s, draft };
      });
    },
    [update]
  );

  const setColorYarnDate = useCallback(
    (colorKey: string, value: string) => {
      const clean = isIsoDay(value) ? value : '';
      editRows((rows) => rows.map((r) => (r.colorKey === colorKey ? { ...r, yarnDate: clean } : r)));
    },
    [editRows]
  );

  const setColorYes = useCallback(
    (colorKey: string, criterionId: string, yes: boolean) => {
      editRows((rows, now) => {
        const checks = now.listItems ?? [];
        return rows.map((r) => {
          if (r.colorKey !== colorKey) return r;
          const others = r.yesIds.filter((id) => id !== criterionId);
          const yesIds = orderYesIds(yes ? [...others, criterionId] : others, checks);
          return { ...r, yesIds };
        });
      });
    },
    [editRows]
  );

  const copyFirstRowToAll = useCallback(() => {
    editRows((rows, now, base) => {
      if (rows.length <= 1) return rows;
      const first = rows[0];
      const checks = now.listItems ?? base?.checks ?? [];
      const activeIds = new Set(checks.filter((c) => c.active === true).map((c) => c.id));
      const storedByColor = new Map<string, Set<string>>();
      for (const cg of base?.colorGuides ?? []) {
        storedByColor.set(cg.colorKey, new Set(cg.yesIds));
      }
      const firstActiveYes = first.yesIds.filter((id) => activeIds.has(id));
      return rows.map((r, index) => {
        if (index === 0) return r;
        const allowedStored = storedByColor.get(r.colorKey) ?? new Set<string>();
        const keptInactive = r.yesIds.filter((id) => !activeIds.has(id) && allowedStored.has(id));
        return {
          ...r,
          yarnDate: first.yarnDate,
          yesIds: orderYesIds([...firstActiveYes, ...keptInactive], checks),
        };
      });
    });
  }, [editRows]);

  const discard = useCallback(
    () => update((s) => ({ ...s, draft: null, notice: s.notice?.kind === 'conflict' ? s.notice : null })),
    [update]
  );

  const dismissNotice = useCallback(() => update((s) => ({ ...s, notice: null })), [update]);

  const save = useCallback(
    function saveGuide(): Promise<PlanGuide> {
      const snap = latest.current;
      if (!snap || !snap.inputs.order) {
        return Promise.reject(new PlanGuideError('The order is still loading. Try again in a moment.', 0, 'NOT_READY'));
      }
      const running = inFlight.current;
      if (running) {
        return running.promise.then((saved) => {
          const now = latest.current;
          if (!now || now.inputs.orderNo !== running.forOrder) return saved;
          return sameColorRows(derive(now.state, now.inputs).shown, running.sent) ? saved : saveGuide();
        });
      }

      const forOrder = snap.inputs.orderNo;
      const usedOrder = snap.inputs.order;
      const d = derive(snap.state, snap.inputs);
      const mine = lastSaved.current;
      const base = mine && mine.orderNo === forOrder && isNewerGuide(mine, d.base) ? mine : d.base;
      const sentDraft = snap.state.draft;
      const sentRows = d.shown.map((r) => ({
        ...r,
        yesIds: orderYesIds(r.yesIds, snap.inputs.listItems),
      }));

      const usedQty = resolveOrderBookingQtyKg(usedOrder);
      const usedTier = matchQtySetupTier(snap.inputs.qtyTiers, usedQty);
      const usedLeadChecks = d.leadChecks;
      const usedAllNoDays = snap.inputs.listAllNoDays ?? d.base?.allNoDays ?? DEFAULT_ALL_NO_DAYS;

      update((s) => ({ ...s, saving: true, notice: null }));

      const send = async (): Promise<PlanGuide> => {
        const [now, nowList, nowQty] = await Promise.all([
          fetchLatestGuideInputs(forOrder),
          loadPlanCheckList({ fresh: true }).catch((err: unknown) => {
            throw configReadError(err);
          }),
          loadQtySetup({ fresh: true }).catch((err: unknown) => {
            throw configReadError(err);
          }),
        ]);
        const freshQty = resolveOrderBookingQtyKg(now.order);
        const freshTier = matchQtySetupTier(nowQty.items, freshQty);
        const setupChanged = sentRows.some((r) => {
          const oldPlan = computeColorAutoPlan({
            yarnDate: r.yarnDate,
            yesIds: r.yesIds,
            checks: usedLeadChecks,
            tier: usedTier,
            allNoDays: usedAllNoDays,
          });
          const newPlan = computeColorAutoPlan({
            yarnDate: r.yarnDate,
            yesIds: r.yesIds,
            checks: nowList.items,
            tier: freshTier,
            allNoDays: nowList.allNoDays,
          });
          return datesDiffer(oldPlan.autoPlan, newPlan.autoPlan);
        });

        if (setupChanged) {
          const text =
            'The Booking Qty, Qty Setup, or Plan Check List changed after this page loaded. Check the updated Auto Plan and save again.';
          const cur = latest.current;
          if (cur && cur.inputs.orderNo === forOrder) {
            update((s) => ({
              ...s,
              latestOrder: { basis: cur.pageBasis, order: now.order },
              saving: false,
              notice: { kind: 'changed', text },
            }));
          }
          throw new PlanGuideError(text, 0, 'INPUTS_CHANGED');
        }

        const colorGuides: ColorGuideSaveRow[] = sentRows.map((r) => ({
          colorKey: r.colorKey,
          color: r.color,
          yarnDate: r.yarnDate,
          yesIds: r.yesIds,
        }));
        const body: PlanGuideSaveBody = { colorGuides };
        if (base) body.version = base.version;
        return savePlanGuide(forOrder, body);
      };

      const run = send().then(
        (saved) => {
          inFlight.current = null;
          if (latest.current?.inputs.orderNo !== forOrder) return saved;
          lastSaved.current = saved;
          storeGuideInDetailCache(forOrder, saved);
          update((s) => {
            const local = isNewerGuide(s.local, saved) ? s.local : saved;
            const draft = s.draft && s.draft !== sentDraft ? { ...s.draft, base: saved } : null;
            return { ...s, local, draft, saving: false };
          });
          latest.current?.onGuideChange?.(saved);
          return saved;
        },
        (err: unknown) => {
          inFlight.current = null;
          const failed =
            err instanceof PlanGuideError ? err : new PlanGuideError(errorText(err, 'Could not save the Planning Guide.'), 0, '');
          const error =
            failed.code === 'CONFLICT' ? new PlanGuideError(withReloadButton(failed.message), failed.status, failed.code) : failed;
          if (latest.current?.inputs.orderNo === forOrder && error.code !== 'INPUTS_CHANGED') {
            update((s) => ({
              ...s,
              saving: false,
              notice: { kind: error.code === 'CONFLICT' ? 'conflict' : 'error', text: error.message },
            }));
          }
          throw error;
        }
      );

      inFlight.current = { forOrder, sent: sentRows, promise: run };
      return run;
    },
    [update]
  );

  const reload = useCallback(async (): Promise<void> => {
    const snap = latest.current;
    if (!snap) return;
    const forOrder = snap.inputs.orderNo;
    update((s) => ({ ...s, reloading: true }));
    try {
      const [now] = await Promise.all([
        fetchLatestGuideInputs(forOrder),
        loadPlanCheckList({ fresh: true }).catch(() => null),
        loadQtySetup({ fresh: true }).catch(() => null),
      ]);
      const cur = latest.current;
      if (!cur || cur.inputs.orderNo !== forOrder) return;
      const fresh = now.guide;
      if (fresh) storeGuideInDetailCache(forOrder, fresh);
      update((s) => ({
        ...s,
        local: isNewerGuide(s.local, fresh) ? s.local : (fresh ?? s.local),
        draft: null,
        latestOrder: { basis: cur.pageBasis, order: now.order },
        reloading: false,
        notice: null,
      }));
      if (fresh) cur.onGuideChange?.(fresh);
    } catch (err) {
      if (latest.current?.inputs.orderNo !== forOrder) return;
      const text = `Could not load the latest Check Point Guide: ${errorText(err, 'unknown error')}`;
      update((s) => ({
        ...s,
        reloading: false,
        notice: { kind: s.notice?.kind === 'conflict' ? 'conflict' : 'error', text },
      }));
    }
  }, [update]);

  const retryConfig = useCallback(() => {
    setRetryingConfig(true);
    Promise.all([
      loadPlanCheckList({ fresh: true }).then(
        () => setRetryListError(''),
        (err: unknown) => setRetryListError(planCheckListErrorText(err))
      ),
      loadQtySetup({ fresh: true }).then(
        () => setRetryQtyError(''),
        (err: unknown) => setRetryQtyError(qtySetupErrorText(err))
      ),
    ]).finally(() => setRetryingConfig(false));
  }, []);

  const saveForExtra = useCallback(async () => {
    await save();
  }, [save]);

  /* ---------- Computed View & Auto Plan ---------- */
  const { newest, base, shown, dirty, leadChecks } = derive(state, inputs);
  const bookingQtyKg = resolveOrderBookingQtyKg(inputs.order);
  const matchedTier = matchQtySetupTier(inputs.qtyTiers, bookingQtyKg);

  // Build Check Point columns: all Active criteria + any Inactive/Removed criteria still Yes on any color
  const columns: GuideCriterion[] = useMemo(() => {
    if (!inputs.listItems) return [];
    const cols: GuideCriterion[] = [];
    const firstById = new Map<string, PlanCheck>();
    for (const item of inputs.listItems) {
      if (item && !firstById.has(item.id)) firstById.set(item.id, item);
    }
    const roleHintOf = (c: Pick<PlanCheck, 'id' | 'name'>): string | undefined => {
      if (isYdPreCheck(c)) return 'Triggers Rule 05 YD Pre & Rule 01.2 Knit-YD Pre';
      if (isYdPostCheck(c)) return 'Triggers Rule 05 YD Post & Rule 01.2 Knit-YD Post (before Yarn Date)';
      if (isPeachBrushCheck(c)) return 'Delivery Floor & Lock only (+days); excluded from Dyeing lead';
      return undefined;
    };
    const listed = new Set<string>();
    for (const item of firstById.values()) {
      if (item.active !== true) continue;
      listed.add(item.id);
      cols.push({
        id: item.id,
        name: item.name,
        startDays: Math.max(0, Math.trunc(item.startDays)),
        endDays: Math.max(0, Math.trunc(item.endDays)),
        status: 'active',
        roleHint: roleHintOf(item),
      });
    }
    const usedHidden = new Set<string>();
    for (const r of shown) for (const id of r.yesIds) if (!listed.has(id)) usedHidden.add(id);
    for (const cg of base?.colorGuides ?? []) for (const id of cg.yesIds) if (!listed.has(id)) usedHidden.add(id);
    if (!base?.colorGuides?.length && base?.yesIds) {
      for (const id of base.yesIds) if (!listed.has(id)) usedHidden.add(id);
    }
    for (const id of usedHidden) {
      const inList = firstById.get(id);
      const snapshot = base?.checks.find((c) => c.id === id);
      const src = inList ?? snapshot;
      cols.push({
        id,
        name: src?.name || id,
        startDays: Math.max(0, Math.trunc(src?.startDays ?? 0)),
        endDays: Math.max(0, Math.trunc(src?.endDays ?? 0)),
        status: inList ? 'inactive' : 'removed',
        roleHint: src ? roleHintOf(src) : undefined,
      });
    }
    return cols;
  }, [inputs.listItems, shown, base]);

  const savedColorMap = useMemo(() => {
    const map = new Map<string, { yesIds: Set<string>; autoPlan: GuideDates }>();
    for (const cg of base?.colorGuides ?? []) {
      map.set(cg.colorKey, { yesIds: new Set(cg.yesIds), autoPlan: cg.autoPlan });
    }
    return map;
  }, [base]);

  const legacyBaseYes = useMemo(
    () => (base && base.colorGuides.length === 0 ? new Set(base.yesIds) : null),
    [base]
  );

  const rawYarn = rawYarnText(inputs.order);
  const effectiveAllNoDays = inputs.listAllNoDays ?? base?.allNoDays ?? DEFAULT_ALL_NO_DAYS;

  const colorRows: GuideColorRowView[] = useMemo(() => {
    return shown.map((row) => {
      const calc = computeColorAutoPlan({
        yarnDate: row.yarnDate,
        yesIds: row.yesIds,
        checks: leadChecks,
        tier: matchedTier,
        allNoDays: effectiveAllNoDays,
      });
      const yesSet = new Set(row.yesIds);
      const savedEntry = savedColorMap.get(row.colorKey);
      const allowedHidden = savedEntry?.yesIds ?? legacyBaseYes ?? new Set<string>();
      const cells: Record<string, GuideColorCell> = {};
      for (const col of columns) {
        const isYes = yesSet.has(col.id);
        const canSelectYes = col.status === 'active' || allowedHidden.has(col.id);
        cells[col.id] = { yes: isYes, disabled: !isYes && !canSelectYes };
      }
      const changedFromSaved =
        !!savedEntry && !!matchedTier && !!row.yarnDate && datesDiffer(savedEntry.autoPlan, calc.autoPlan);
      const knitBeforeYarn =
        isIsoDay(calc.autoPlan.knitStart) && isIsoDay(row.yarnDate) && calc.autoPlan.knitStart < row.yarnDate;
      return {
        colorKey: row.colorKey,
        color: row.color,
        yarnDate: row.yarnDate,
        rawYarnDate: row.yarnDate ? '' : rawYarn,
        yesIds: row.yesIds,
        autoPlan: calc.autoPlan,
        lead: calc.lead,
        peachBrushApplied: calc.peachBrushApplied,
        knitRule: calc.knitRule,
        ydRule: calc.ydRule,
        leadTooltip: buildLeadTooltip(leadChecks, row.yesIds, calc.lead, calc.peachBrushApplied),
        knitBeforeYarn,
        changedFromSaved,
        yesCount: row.yesIds.length,
        cells,
      };
    });
  }, [shown, leadChecks, matchedTier, effectiveAllNoDays, savedColorMap, legacyBaseYes, columns, rawYarn]);

  // Serialize Auto Plan entries to keep autoPlanState referentially stable when dates don't change.
  const autoPlanSignature = useMemo(
    () =>
      JSON.stringify({
        orderNo,
        ready: !!inputs.order && !!list && !!qtySetup,
        bookingQtyKg,
        tierId: matchedTier?.id || '',
        allNoDays: effectiveAllNoDays,
        rows: colorRows.map((r) => [r.colorKey, r.yarnDate, r.autoPlan, r.knitRule, r.ydRule, r.peachBrushApplied]),
      }),
    [orderNo, inputs.order, list, qtySetup, bookingQtyKg, matchedTier?.id, effectiveAllNoDays, colorRows]
  );

  const autoPlanState: GuideAutoPlanState = useMemo(() => {
    const entries: GuideAutoPlanEntry[] = colorRows.map((r) => ({
      colorKey: r.colorKey,
      color: r.color,
      yarnDate: r.yarnDate,
      yesIds: r.yesIds,
      autoPlan: r.autoPlan,
      lead: r.lead,
      peachBrushApplied: r.peachBrushApplied,
      knitRule: r.knitRule,
      ydRule: r.ydRule,
    }));
    const byColor: Record<string, GuideAutoPlanEntry> = {};
    for (const entry of entries) byColor[entry.colorKey] = entry;
    return {
      orderNo,
      ready: !!inputs.order && !!list && !!qtySetup,
      bookingQtyKg,
      tier: matchedTier,
      byColor,
      list: entries,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoPlanSignature]);

  const totalYesCount = colorRows.reduce((sum, r) => sum + r.yesCount, 0);
  const hasChangedSinceSaved = colorRows.some((r) => r.changedFromSaved);
  const isDirty = dirty === true;

  const extra = useMemo<SaveExtra>(
    () => ({ key: 'guide', label: PLANNING_GUIDE_LABEL, isDirty, save: saveForExtra }),
    [isDirty, saveForExtra]
  );

  useUnsavedChanges(PLANNING_GUIDE_SOURCE_ID, isDirty ? [PLANNING_GUIDE_LABEL] : []);

  return {
    ready: !!inputs.order,
    configReady: !!list && !!qtySetup,
    allNoDays: effectiveAllNoDays,
    listError: list ? '' : retryListError || loadListError,
    qtyError: qtySetup ? '' : retryQtyError || loadQtyError,
    retryingConfig,
    retryConfig,
    bookingQtyKg,
    matchedTier,
    qtyTiers: inputs.qtyTiers ?? [],
    columns,
    colorRows,
    totalYesCount,
    hasChangedSinceSaved,
    stored: newest,
    dirty,
    saving: state.saving,
    reloading: state.reloading,
    notice: state.notice,
    setColorYarnDate,
    setColorYes,
    copyFirstRowToAll,
    discard,
    save,
    reload,
    dismissNotice,
    extra,
    autoPlanState,
  };
}
