'use client';

import React, { memo, useEffect, useSyncExternalStore } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  Copy,
  RefreshCw,
  RotateCcw,
  Save,
  X,
} from 'lucide-react';
import InlineSpinner from '@/components/ui/InlineSpinner';
import { formatKg } from '@/features/management/plan-check-list/lib/qty-setup';
import {
  usePlanningGuide,
  type GuideAutoPlanState,
  type GuideColorRowView,
  type GuideOrder,
  type SaveExtra,
} from '@/features/planning/guide/hooks/use-planning-guide';
import { PlanGuideError, type PlanGuide } from '@/features/planning/guide/lib/plan-guide-api';
import { cn } from '@/lib/cn';
import { formatDateDisplay } from '@/lib/date-utils';

export type { GuideAutoPlanState, GuideOrder, SaveExtra };
export const PLANNING_GUIDE_SECTION_KEY = 'guide';

export interface PlanningGuideCardProps {
  orderNo: string;
  order: GuideOrder | null;
  guide: unknown;
  hidden?: boolean;
  onToggleHidden?: (sectionKey: string) => void;
  onSaveExtraChange?: (extra: SaveExtra) => void;
  onGuideChange?: (guide: PlanGuide) => void;
  onAutoPlansChange?: (state: GuideAutoPlanState) => void;
  onToast?: (message: string, type?: 'success' | 'error') => void;
  pageSaving?: boolean;
}

const GUIDE_HIDE_KEY = 'orderPlan_hiddenSections';

function readHidden(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const raw = localStorage.getItem(GUIDE_HIDE_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.includes(PLANNING_GUIDE_SECTION_KEY);
  } catch {
    return false;
  }
}

const hiddenListeners = new Set<() => void>();

function subscribeHidden(listener: () => void): () => void {
  hiddenListeners.add(listener);
  return () => {
    hiddenListeners.delete(listener);
  };
}

function writeHidden(next: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    const raw = localStorage.getItem(GUIDE_HIDE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    const list = Array.isArray(parsed) ? parsed.filter((x) => x !== PLANNING_GUIDE_SECTION_KEY) : [];
    if (next) list.push(PLANNING_GUIDE_SECTION_KEY);
    localStorage.setItem(GUIDE_HIDE_KEY, JSON.stringify(list));
  } catch {
    // ignore storage failures
  }
  for (const listener of hiddenListeners) listener();
}

function formatSavedTime(iso: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  try {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Dhaka',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    })
      .format(d)
      .replace(',', '');
  } catch {
    return '';
  }
}

function ruleSummaryLabel(row: GuideColorRowView): string {
  const parts: string[] = [];
  if (row.ydRule === 'yd_post') parts.push('YD Post (Rule 05)');
  else if (row.ydRule === 'yd_pre') parts.push('YD Pre (Rule 05)');
  if (row.knitRule === 'rule01_2_post') parts.push('Knit-YD Post (Rule 01.2)');
  else if (row.knitRule === 'rule01_2_pre') parts.push('Knit-YD Pre (Rule 01.2)');
  else if (row.knitRule === 'rule01_1') parts.push('Knit (Rule 01.1)');
  if (row.lead.startDays > 0 || row.lead.endDays > 0) {
    parts.push(`Dye +${row.lead.startDays}/+${row.lead.endDays}d (Rule 02)`);
  }
  if (row.peachBrushApplied) {
    parts.push('Peach/Brush -> Floor/Lock');
  }
  return parts.join(' · ') || 'Waiting for Yarn Date & Qty Tier';
}

function AutoDateCell({
  colorKey,
  fieldKey,
  iso,
  warn,
  title,
}: {
  colorKey: string;
  fieldKey: string;
  iso: string;
  warn?: boolean;
  title?: string;
}) {
  return (
    <td
      data-auto-cell={`${colorKey}:${fieldKey}`}
      data-iso={iso}
      title={title || iso || 'Not set'}
      className={cn(
        'text-center font-mono text-[11px] whitespace-nowrap px-2 py-1.5',
        !iso && 'text-base-content/35',
        warn && 'text-warning font-bold bg-warning/10'
      )}
    >
      {iso ? formatDateDisplay(iso) : '—'}
    </td>
  );
}

function PlanningGuideCard({
  orderNo,
  order,
  guide: propGuide,
  hidden: controlledHidden,
  onToggleHidden,
  onSaveExtraChange,
  onGuideChange,
  onAutoPlansChange,
  onToast,
  pageSaving = false,
}: PlanningGuideCardProps) {
  const localHidden = useSyncExternalStore(subscribeHidden, readHidden, () => false);
  const isHidden = controlledHidden !== undefined ? controlledHidden : localHidden;
  const toggleHidden = () => {
    if (onToggleHidden) {
      onToggleHidden(PLANNING_GUIDE_SECTION_KEY);
    } else {
      writeHidden(!localHidden);
    }
  };

  const g = usePlanningGuide({ orderNo, order, guide: propGuide, onGuideChange });

  useEffect(() => {
    onSaveExtraChange?.(g.extra);
  }, [g.extra, onSaveExtraChange]);

  useEffect(() => {
    onAutoPlansChange?.(g.autoPlanState);
  }, [g.autoPlanState, onAutoPlansChange]);

  const busy = g.saving || g.reloading || pageSaving;

  const handleDiscard = () => {
    if (g.dirty && typeof window !== 'undefined' && !window.confirm('Discard the unsaved changes in Planning Guide?')) {
      return;
    }
    g.discard();
  };

  const handleReload = () => {
    if (
      g.dirty &&
      typeof window !== 'undefined' &&
      !window.confirm('Discard your unsaved changes and load the latest Planning Guide?')
    ) {
      return;
    }
    void g.reload();
  };

  const handleSave = async () => {
    try {
      await g.save();
      onToast?.(`Planning Guide saved for Order #${orderNo}.`, 'success');
    } catch (err) {
      if (err instanceof PlanGuideError && err.code === 'INPUTS_CHANGED') return;
      const msg = err instanceof Error && err.message ? err.message : 'Could not save Check Point Guide.';
      onToast?.(msg, 'error');
    }
  };

  const savedByText = g.stored
    ? `Saved by ${g.stored.updatedBy || 'system'}${formatSavedTime(g.stored.updatedAt) ? `, ${formatSavedTime(g.stored.updatedAt)}` : ''}`
    : 'Not saved yet';

  const configErrText = [g.listError, g.qtyError].filter(Boolean).join(' ');

  return (
    <section
      data-planning-guide={orderNo}
      className="card bg-base-100 border border-base-300 shadow-sm overflow-hidden"
    >
      {/* Header */}
      <div className="px-4 py-3 bg-base-200/50 border-b border-base-300 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={toggleHidden}
            aria-expanded={!isHidden}
            className="btn btn-ghost btn-xs btn-square"
            title={isHidden ? 'Expand Check Point & Auto Plan' : 'Collapse Check Point & Auto Plan'}
          >
            {isHidden ? <ChevronRight className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </button>
          <ClipboardCheck className="h-4 w-4 text-primary shrink-0" />
          <h3 className="font-extrabold text-sm tracking-tight">Check Point &amp; Auto Plan</h3>

          <span className="badge badge-sm badge-ghost font-mono font-bold">Booking {orderNo}</span>
          {g.bookingQtyKg !== null ? (
            <span className="badge badge-sm badge-outline font-mono" data-testid="guide-booking-qty">
              Qty: {formatKg(g.bookingQtyKg)} kg
            </span>
          ) : (
            <span className="badge badge-sm badge-warning/80 font-semibold" data-testid="guide-booking-qty">
              Booking Qty missing
            </span>
          )}
          {g.matchedTier ? (
            <span className="badge badge-sm badge-info badge-outline font-mono" data-testid="guide-qty-tier">
              Tier: {formatKg(g.matchedTier.fromKg)}–{formatKg(g.matchedTier.toKg)} kg
            </span>
          ) : g.bookingQtyKg !== null && g.configReady ? (
            <span className="badge badge-sm badge-warning font-semibold" data-testid="guide-qty-tier">
              No Qty Setup tier for {formatKg(g.bookingQtyKg)} kg
            </span>
          ) : null}

          <span className="badge badge-sm badge-ghost font-semibold" data-pill="yes-count" data-testid="guide-yes-count">
            {g.totalYesCount} Yes
          </span>
          {g.dirty && (
            <span className="badge badge-sm badge-warning font-bold" data-pill="unsaved">
              Unsaved
            </span>
          )}
          <span className="text-[11px] text-base-content/60" data-testid="guide-saved-by">
            {savedByText}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          <button
            type="button"
            data-action="reload-guide"
            onClick={handleReload}
            disabled={busy}
            className="btn btn-ghost btn-xs gap-1"
          >
            <RefreshCw className={cn('h-3.5 w-3.5', g.reloading && 'animate-spin')} /> Reload
          </button>
          {g.dirty && (
            <button
              type="button"
              data-action="discard-guide"
              onClick={handleDiscard}
              disabled={busy}
              className="btn btn-ghost btn-xs gap-1"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Discard
            </button>
          )}
          <button
            type="button"
            data-action="save-guide"
            onClick={() => void handleSave()}
            disabled={busy || !g.ready}
            className="btn btn-primary btn-xs font-bold gap-1"
          >
            {g.saving ? (
              <>
                <InlineSpinner size={10} /> Saving…
              </>
            ) : (
              <>
                <Save className="h-3.5 w-3.5" /> Save Check Point
              </>
            )}
          </button>
          <button
            type="button"
            data-action="toggle-guide"
            onClick={toggleHidden}
            aria-label={`${isHidden ? 'Unhide' : 'Hide'} Check Point & Auto Plan`}
            aria-expanded={!isHidden}
            aria-controls={isHidden ? undefined : 'plan-guide-body'}
            className="btn btn-ghost btn-xs"
          >
            {isHidden ? 'Unhide' : 'Hide'}
          </button>
        </div>
      </div>

      {!isHidden && (
        <div id="plan-guide-body" className="p-4 space-y-4">
          {g.notice && (
            <div
              role="alert"
              className={cn(
                'rounded-lg border px-3 py-2 text-xs font-semibold flex flex-wrap items-center gap-2',
                g.notice.kind === 'error'
                  ? 'bg-error/10 border-error/40 text-error'
                  : 'bg-warning/15 border-warning/40 text-warning-content dark:text-warning'
              )}
            >
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span className="flex-1 min-w-0">{g.notice.text}</span>
              {g.notice.kind === 'conflict' && (
                <button
                  type="button"
                  onClick={() => void g.reload()}
                  disabled={busy}
                  className="btn btn-xs"
                >
                  <RefreshCw className="h-3 w-3" /> Reload
                </button>
              )}
              <button
                type="button"
                onClick={g.dismissNotice}
                className="btn btn-ghost btn-xs btn-square"
                aria-label="Close guide notice"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {configErrText && !g.configReady && (
            <div
              role="alert"
              className="rounded-lg border border-warning/40 bg-warning/15 px-3 py-2 text-xs font-semibold flex items-center gap-2 text-base-content"
            >
              <AlertTriangle className="h-4 w-4 shrink-0 text-warning" />
              <span className="flex-1">{configErrText}</span>
              <button
                type="button"
                onClick={g.retryConfig}
                disabled={g.retryingConfig}
                className="btn btn-xs gap-1"
              >
                <RefreshCw className={cn('h-3 w-3', g.retryingConfig && 'animate-spin')} /> Retry
              </button>
            </div>
          )}

          {!g.ready ? (
            <div className="py-6 text-center text-xs text-base-content/60">Loading order&apos;s Check Point data…</div>
          ) : (
            <>
              {/* 1. Color-wise Check Point Matrix */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-extrabold uppercase tracking-wider text-base-content/70">
                      Check Point
                    </span>
                    <span className="text-[11px] text-base-content/50">
                      ({g.colorRows.length} {g.colorRows.length === 1 ? 'color' : 'colors'})
                    </span>
                  </div>
                  {g.colorRows.length > 1 && (
                    <button
                      type="button"
                      data-action="copy-first-color"
                      onClick={g.copyFirstRowToAll}
                      disabled={busy}
                      className="btn btn-ghost btn-xs gap-1"
                    >
                      <Copy className="h-3 w-3" /> Copy 1st Row to All
                    </button>
                  )}
                </div>

                <div className="overflow-x-auto border border-base-300 rounded-lg">
                  <table className="table table-xs w-full" data-testid="check-point-table" data-guide-table>
                    <thead className="bg-base-200/70 text-[11px]">
                      <tr>
                        <th className="min-w-28">Color</th>
                        <th className="min-w-36">Yarn Date</th>
                        {g.columns.map((col) => (
                          <th key={col.id} data-criterion={col.id} title={col.roleHint} className="text-center min-w-24">
                            <div className="font-bold">{col.name}</div>
                            <div className="text-[10px] font-normal text-base-content/60">
                              +{col.startDays}/+{col.endDays}d
                              {col.status !== 'active' && (
                                <span className="ml-1 badge badge-ghost badge-xs">{col.status}</span>
                              )}
                            </div>
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {g.colorRows.map((row) => (
                        <tr key={row.colorKey} data-color-row={row.colorKey}>
                          <td className="font-bold text-xs whitespace-nowrap">{row.color}</td>
                          <td>
                            <input
                              type="date"
                              value={row.yarnDate}
                              onChange={(e) => g.setColorYarnDate(row.colorKey, e.target.value)}
                              disabled={busy}
                              aria-label={`Yarn Date, ${row.color}`}
                              className="input input-bordered input-xs font-mono text-xs w-36"
                            />
                            {row.rawYarnDate && (
                              <span className="block text-[10px] text-warning mt-0.5">
                                General Info: {row.rawYarnDate}
                              </span>
                            )}
                          </td>
                          {g.columns.map((col) => {
                            const cell = row.cells[col.id] ?? { yes: false, disabled: false };
                            return (
                              <td key={`${row.colorKey}-${col.id}`} className="text-center">
                                <select
                                  value={cell.yes ? 'Yes' : 'No'}
                                  onChange={(e) => g.setColorYes(row.colorKey, col.id, e.target.value === 'Yes')}
                                  disabled={busy || cell.disabled}
                                  aria-label={`${col.name}, ${row.color}`}
                                  className={cn(
                                    'select select-bordered select-xs text-xs font-semibold w-20',
                                    cell.yes && 'border-success text-success bg-success/10 font-bold'
                                  )}
                                >
                                  <option value="No">No</option>
                                  <option value="Yes">Yes</option>
                                </select>
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="px-3 py-1.5 rounded bg-base-200/40 border border-base-300 text-[11px] text-base-content/70">
                  <strong>Check Point Setup Note:</strong> When multiple criteria are Yes, Dyeing uses the largest Start
                  days and largest End days separately. When all Dyeing criteria are No (Rule 02), Dyeing adds{' '}
                  <strong>+{g.allNoDays}/+{g.allNoDays}d</strong> for both Start &amp; End.{' '}
                  <strong>Peach/Brush</strong> applies to Delivery Floor &amp; Lock only.
                </div>
              </div>

              {/* 2. Auto Plan By Setup & Check Point */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-extrabold uppercase tracking-wider text-base-content/70">
                    Auto Plan By Setup &amp; Check Point
                  </span>
                  {g.hasChangedSinceSaved && (
                    <span className="badge badge-sm badge-warning gap-1 font-semibold">
                      <AlertTriangle className="h-3 w-3" /> Setup / Booking Qty updated since last save
                    </span>
                  )}
                </div>

                <div className="overflow-x-auto border border-base-300 rounded-lg">
                  <table className="table table-xs w-full" data-testid="auto-plan-table">
                    <thead className="bg-base-200/70 text-[11px]">
                      <tr>
                        <th rowSpan={2} className="align-bottom min-w-28">
                          Color
                        </th>
                        <th colSpan={2} className="text-center border-l border-base-300">
                          <div>YD</div>
                          <div className="text-[10px] font-semibold text-primary/80">Rule 05</div>
                        </th>
                        <th colSpan={2} className="text-center border-l border-base-300">
                          <div>Knit</div>
                          <div className="text-[10px] font-semibold text-primary/80">Rule 01.1 / 01.2</div>
                        </th>
                        <th colSpan={2} className="text-center border-l border-base-300">
                          <div>Dye</div>
                          <div className="text-[10px] font-semibold text-primary/80">Rule 02</div>
                        </th>
                        <th colSpan={2} className="text-center border-l border-base-300">
                          <div>Floor</div>
                          <div className="text-[10px] font-semibold text-primary/80">Rule 03</div>
                        </th>
                        <th colSpan={2} className="text-center border-l border-base-300">
                          <div>Lock</div>
                          <div className="text-[10px] font-semibold text-primary/80">Rule 04</div>
                        </th>
                      </tr>
                      <tr>
                        <th className="text-center border-l border-base-300">Start</th>
                        <th className="text-center">End</th>
                        <th className="text-center border-l border-base-300">Start</th>
                        <th className="text-center">End</th>
                        <th className="text-center border-l border-base-300">Start</th>
                        <th className="text-center">End</th>
                        <th className="text-center border-l border-base-300">Start</th>
                        <th className="text-center">End</th>
                        <th className="text-center border-l border-base-300">Start</th>
                        <th className="text-center">End</th>
                      </tr>
                    </thead>
                    <tbody>
                      {g.colorRows.map((row) => (
                        <tr key={`auto-${row.colorKey}`} data-auto-row={row.colorKey}>
                          <td>
                            <div className="font-bold text-xs whitespace-nowrap">{row.color}</div>
                            <div
                              className="text-[10px] text-base-content/60"
                              title={row.leadTooltip || undefined}
                            >
                              {ruleSummaryLabel(row)}
                            </div>
                          </td>
                          <AutoDateCell colorKey={row.colorKey} fieldKey="ydStart" iso={row.autoPlan.ydStart} />
                          <AutoDateCell colorKey={row.colorKey} fieldKey="ydEnd" iso={row.autoPlan.ydEnd} />
                          <AutoDateCell
                            colorKey={row.colorKey}
                            fieldKey="knitStart"
                            iso={row.autoPlan.knitStart}
                            warn={row.knitBeforeYarn}
                            title={
                              row.knitBeforeYarn
                                ? `${row.autoPlan.knitStart} (Knit-YD Post before Yarn Date)`
                                : row.autoPlan.knitStart
                            }
                          />
                          <AutoDateCell colorKey={row.colorKey} fieldKey="knitEnd" iso={row.autoPlan.knitEnd} />
                          <AutoDateCell
                            colorKey={row.colorKey}
                            fieldKey="dyeStart"
                            iso={row.autoPlan.dyeStart}
                            title={row.leadTooltip ? `${row.autoPlan.dyeStart} (${row.leadTooltip})` : row.autoPlan.dyeStart}
                          />
                          <AutoDateCell colorKey={row.colorKey} fieldKey="dyeEnd" iso={row.autoPlan.dyeEnd} />
                          <AutoDateCell
                            colorKey={row.colorKey}
                            fieldKey="floorStart"
                            iso={row.autoPlan.floorStart}
                            title={
                              row.peachBrushApplied
                                ? `${row.autoPlan.floorStart} (includes Peach/Brush)`
                                : row.autoPlan.floorStart
                            }
                          />
                          <AutoDateCell colorKey={row.colorKey} fieldKey="floorEnd" iso={row.autoPlan.floorEnd} />
                          <AutoDateCell
                            colorKey={row.colorKey}
                            fieldKey="lockStart"
                            iso={row.autoPlan.lockStart}
                            title={
                              row.peachBrushApplied
                                ? `${row.autoPlan.lockStart} (includes Peach/Brush)`
                                : row.autoPlan.lockStart
                            }
                          />
                          <AutoDateCell colorKey={row.colorKey} fieldKey="lockEnd" iso={row.autoPlan.lockEnd} />
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="px-3 py-2 rounded bg-warning/15 border border-warning/40 text-[11px] text-base-content flex items-start gap-2">
                  <CheckCircle2 className="h-3.5 w-3.5 text-warning shrink-0 mt-0.5" />
                  <span>
                    <strong>Pending Booking Auto-Fill:</strong> YD Plan, Knitting Plan, Dyeing Plan, Delivery Plan
                    (Floor), and Delivery Plan (Lock) auto-fill from Auto Plan By Setup &amp; Check Point with{' '}
                    <strong>Plan Type</strong> kept at <em>Select</em> — choose <em>Tentative</em> or <em>Confirm</em>{' '}
                    and save manually.
                  </span>
                </div>

                <details className="text-[11px] text-base-content/70 bg-base-200/30 rounded border border-base-300 px-3 py-1.5">
                  <summary className="cursor-pointer font-semibold select-none">
                    Auto Plan Rules Reference (Rules 01.1 – 05)
                  </summary>
                  <ul className="mt-1.5 space-y-0.5 list-disc list-inside">
                    <li>
                      <strong>Rule 01.1 (Knit):</strong> Knit Start = Yarn Date + Qty Setup Knit Start; Knit End = Knit
                      Start + Qty Setup Knit End.
                    </li>
                    <li>
                      <strong>Rule 01.2 (Knit-YD Pre / Post):</strong> If YD Pre or YD Post is Yes, Knit Start = Yarn
                      Date + Qty Setup Knit-YD Pre/Post Start (YD Post wins if both Yes); Knit End = Knit Start +
                      Knit-YD Pre/Post End.
                    </li>
                    <li>
                      <strong>Rule 02 (Dyeing):</strong> Dye Start/End = Knit Start/End + max Check Point Start/End
                      (excluding Peach/Brush); if all Dyeing Check Points are No, adds{' '}
                      <strong>+{g.allNoDays}/+{g.allNoDays}d</strong> for both Start &amp; End.
                    </li>
                    <li>
                      <strong>Rule 03 &amp; 04 (Floor &amp; Lock):</strong> Floor/Lock = Dye Start/End + Qty Setup
                      Floor/Lock (+ Peach/Brush days if Peach/Brush is Yes).
                    </li>
                    <li>
                      <strong>Rule 05 (YD):</strong> If YD Pre or YD Post is Yes, YD Start = Yarn Date + YD Pre/Post
                      Start; YD End = YD Start + YD Pre/Post End.
                    </li>
                  </ul>
                </details>
              </div>
            </>
          )}
        </div>
      )}
    </section>
  );
}

export default memo(PlanningGuideCard);
