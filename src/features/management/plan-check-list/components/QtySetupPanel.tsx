'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import InlineSpinner from '@/components/ui/InlineSpinner';
import LoadingSpinner from '@/components/ui/LoadingSpinner';
import {
  MAX_QTY_TIERS,
  QTY_SETUP_DAY_FIELDS,
  QtySetupError,
  formatKg,
  loadQtySetup,
  qtySetupEqual,
  qtySetupErrorText,
  saveQtySetup,
  validateQtySetupTiersClient,
  type QtySetupDayField,
  type QtySetupTier,
  type QtySetupView,
} from '@/features/management/plan-check-list/lib/qty-setup';
import { registerUnsavedChanges } from '@/lib/unsaved-changes';
import { cn } from '@/lib/cn';

type DraftTier = {
  key: string;
  id: string;
  fromKg: string;
  toKg: string;
} & Record<QtySetupDayField, string>;

type Notice = {
  kind: 'error' | 'conflict';
  text: string;
  badRows?: Set<number>;
};

const DAY_COLUMNS: ReadonlyArray<{
  group: string;
  rule: string;
  startField: QtySetupDayField;
  endField: QtySetupDayField;
  hint?: string;
}> = [
  { group: 'Knit', rule: 'Rule 01.1', startField: 'knitStart', endField: 'knitEnd' },
  { group: 'Knit-YD Pre', rule: 'Rule 01.2', startField: 'knitYdPreStart', endField: 'knitYdPreEnd' },
  {
    group: 'Knit-YD Post',
    rule: 'Rule 01.2',
    startField: 'knitYdPostStart',
    endField: 'knitYdPostEnd',
    hint: 'Negative Start = days before Yarn Date',
  },
  { group: 'YD Pre', rule: 'Rule 05', startField: 'ydPreStart', endField: 'ydPreEnd' },
  { group: 'YD Post', rule: 'Rule 05', startField: 'ydPostStart', endField: 'ydPostEnd' },
  { group: 'Floor', rule: 'Rule 03', startField: 'floorStart', endField: 'floorEnd' },
  { group: 'Lock', rule: 'Rule 04', startField: 'lockStart', endField: 'lockEnd' },
];

function toDraftTier(tier: QtySetupTier, key: string): DraftTier {
  const row = {
    key,
    id: tier.id,
    fromKg: String(tier.fromKg),
    toKg: String(tier.toKg),
  } as DraftTier;
  for (const field of QTY_SETUP_DAY_FIELDS) {
    row[field] = String(tier[field]);
  }
  return row;
}

function parseWholeNumber(text: string): number {
  const trimmed = text.trim();
  if (!trimmed || !/^-?\d+$/.test(trimmed)) return Number.NaN;
  return Number(trimmed);
}

function draftToTiers(rows: DraftTier[]): QtySetupTier[] {
  return rows.map((row) => {
    const out = {
      id: row.id,
      fromKg: parseWholeNumber(row.fromKg),
      toKg: parseWholeNumber(row.toKg),
    } as QtySetupTier;
    for (const field of QTY_SETUP_DAY_FIELDS) {
      out[field] = parseWholeNumber(row[field]);
    }
    return out;
  });
}

function savedByText(setup: QtySetupView): string {
  const who = setup.updatedBy || 'system';
  if (!setup.updatedAt) return `Last saved by ${who}`;
  const d = new Date(setup.updatedAt);
  if (Number.isNaN(d.getTime())) return `Last saved by ${who}`;
  try {
    const formatted = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Dhaka',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(d);
    return `Last saved by ${who} (${formatted})`;
  } catch {
    return `Last saved by ${who}`;
  }
}

export interface QtySetupPanelProps {
  onDirtyChange?: (dirty: boolean) => void;
}

export default function QtySetupPanel({ onDirtyChange }: QtySetupPanelProps) {
  const keySeq = useRef(0);
  const nextKey = () => `qty-row-${++keySeq.current}`;

  const [setup, setSetup] = useState<QtySetupView | null>(null);
  const [rows, setRows] = useState<DraftTier[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [toast, setToast] = useState('');

  const applyView = useCallback((view: QtySetupView) => {
    setSetup(view);
    setRows(view.items.map((item) => toDraftTier(item, nextKey())));
    setNotice(null);
  }, []);

  const load = useCallback(
    async (fresh = false) => {
      setLoading(true);
      try {
        const view = await loadQtySetup({ fresh });
        applyView(view);
      } catch (err) {
        setNotice({ kind: 'error', text: qtySetupErrorText(err) });
      } finally {
        setLoading(false);
      }
    },
    [applyView]
  );

  useEffect(() => {
    let alive = true;
    void loadQtySetup({ fresh: false })
      .then((view) => {
        if (!alive) return;
        applyView(view);
      })
      .catch((err) => {
        if (!alive) return;
        setNotice({ kind: 'error', text: qtySetupErrorText(err) });
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [applyView]);

  const parsedDraft = useMemo(() => draftToTiers(rows), [rows]);

  const dirty = useMemo(() => {
    if (!setup) return false;
    return !qtySetupEqual(parsedDraft, setup.items);
  }, [parsedDraft, setup]);

  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);

  const dirtyRef = useRef(dirty);
  useEffect(() => {
    dirtyRef.current = dirty;
  }, [dirty]);

  useEffect(() => {
    return registerUnsavedChanges('qty-setup', () => (dirtyRef.current ? ['Qty Setup'] : []));
  }, []);

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(''), 3000);
    return () => clearTimeout(id);
  }, [toast]);

  const canEdit = Boolean(setup?.canEdit);
  const busy = loading || saving;
  const editable = canEdit && !busy;

  const updateCell = (key: string, field: keyof Omit<DraftTier, 'key' | 'id'>, value: string) => {
    setRows((prev) => prev.map((row) => (row.key === key ? { ...row, [field]: value } : row)));
    if (notice) setNotice(null);
  };

  const addTier = () => {
    if (!editable || rows.length >= MAX_QTY_TIERS) return;
    const parsed = draftToTiers(rows);
    const maxTo = parsed.reduce((acc, r) => (Number.isFinite(r.toKg) && r.toKg > acc ? r.toKg : acc), 0);
    const from = rows.length === 0 ? 0 : maxTo + 1;
    const to = from + 4999;
    const template = parsed[parsed.length - 1] || setup?.defaults[0];
    const base: QtySetupTier = template
      ? { ...template, id: '', fromKg: from, toKg: to }
      : {
          id: '',
          fromKg: from,
          toKg: to,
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
        };
    setRows((prev) => [...prev, toDraftTier(base, nextKey())]);
    setNotice(null);
  };

  const removeTier = (key: string) => {
    if (!editable || rows.length <= 1) return;
    setRows((prev) => prev.filter((row) => row.key !== key));
    setNotice(null);
  };

  const resetToStandard = () => {
    if (!editable || !setup?.defaults.length) return;
    if (
      dirty &&
      typeof window !== 'undefined' &&
      !window.confirm('Replace Qty Setup values in this form with the standard tiers?')
    ) {
      return;
    }
    setRows(setup.defaults.map((item) => toDraftTier(item, nextKey())));
    setNotice(null);
  };

  const reload = () => {
    if (
      dirty &&
      typeof window !== 'undefined' &&
      !window.confirm('Discard unsaved Qty Setup changes and reload from the server?')
    ) {
      return;
    }
    void load(true);
  };

  const save = async () => {
    if (!setup || !canEdit || busy) return;
    const checked = validateQtySetupTiersClient(parsedDraft);
    if (!checked.ok) {
      setNotice({ kind: 'error', text: checked.message, badRows: checked.badRows });
      return;
    }

    setSaving(true);
    setNotice(null);
    try {
      const saved = await saveQtySetup(checked.sorted, setup.version);
      applyView(saved);
      setToast('Qty Setup saved');
    } catch (err) {
      if (err instanceof QtySetupError && err.code === 'CONFLICT') {
        setNotice({ kind: 'conflict', text: err.message });
      } else {
        setNotice({ kind: 'error', text: qtySetupErrorText(err, 'Could not save Qty Setup.') });
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {toast && (
        <div className="toast toast-top toast-end z-50">
          <div className="alert alert-success text-xs font-bold text-white shadow-lg">
            <CheckCircle2 className="h-4 w-4" />
            <span>{toast}</span>
          </div>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <div className="text-[11px] font-bold uppercase tracking-wider text-base-content/50 mb-1">
            Data Management › Plan Check List › Qty Setup
          </div>
          <h2 className="text-xl font-extrabold tracking-tight flex items-center gap-2">
            <SlidersHorizontal className="h-6 w-6 text-primary shrink-0" />
            Qty Setup
          </h2>
          <p className="text-xs text-base-content/60 mt-1 max-w-3xl">
            Booking Qty (kg) tiers used by each order&apos;s Auto Plan (Rules 01.1–05). Start/End values are days relative
            to the previous stage (negative values start before Yarn Date).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button type="button" onClick={reload} disabled={busy} className="btn btn-outline btn-sm gap-2">
            <RefreshCw className={cn('h-4 w-4', loading && 'animate-spin')} /> Reload
          </button>
          {canEdit && (
            <>
              <button
                type="button"
                onClick={resetToStandard}
                disabled={busy || !setup || setup.defaults.length === 0}
                className="btn btn-ghost btn-sm gap-2"
              >
                <RotateCcw className="h-4 w-4" /> Reset to Standard
              </button>
              <button
                type="button"
                onClick={save}
                disabled={busy || !dirty}
                className="btn btn-primary btn-sm font-bold shadow-md shadow-primary/25 gap-2"
              >
                {saving ? (
                  <>
                    <InlineSpinner size={12} /> Saving…
                  </>
                ) : (
                  <>
                    <Save className="h-4 w-4" /> Save Changes
                  </>
                )}
              </button>
            </>
          )}
        </div>
      </div>

      {notice && (
        <div
          role="alert"
          className={cn(
            'alert text-xs font-semibold py-2 flex flex-wrap items-center gap-2',
            notice.kind === 'conflict' ? 'alert-warning' : 'alert-error'
          )}
        >
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span className="flex-1 min-w-0">{notice.text}</span>
          {notice.kind === 'conflict' && (
            <button type="button" onClick={() => void load(true)} disabled={busy} className="btn btn-xs">
              <RefreshCw className="h-3 w-3" /> Reload
            </button>
          )}
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="btn btn-ghost btn-xs btn-square text-current"
            aria-label="Close message"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Qty Tiers Matrix */}
      <div className="card bg-base-100 border border-base-300 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-base-300 flex flex-wrap items-center justify-between gap-2">
          <span className="font-bold text-sm">Booking Qty (kg) Tiers</span>
          <span className="text-xs text-base-content/60" data-testid="qty-setup-status">
            {setup ? (
              <>
                {rows.length} {rows.length === 1 ? 'tier' : 'tiers'} ·{' '}
                <span className={cn(dirty && 'font-bold text-base-content')}>
                  {dirty ? 'Unsaved changes' : 'Saved'}
                </span>{' '}
                · {savedByText(setup)}
              </>
            ) : loading ? (
              'Loading…'
            ) : (
              'Not loaded'
            )}
          </span>
        </div>

        {setup && !canEdit && (
          <div className="px-4 py-2 border-b border-base-300 text-xs text-base-content/60">
            View only: saving Qty Setup needs the Plan Check List permission. Ask an Admin.
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="table table-xs w-full">
            <thead className="bg-base-200/70 text-[11px]">
              <tr>
                <th rowSpan={2} className="w-8 align-bottom">#</th>
                <th colSpan={2} className="text-center border-x border-base-300 bg-base-200">
                  Booking Qty (kg)
                </th>
                {DAY_COLUMNS.map((col) => (
                  <th key={col.group} colSpan={2} title={col.hint} className="text-center border-r border-base-300">
                    <div>{col.group}</div>
                    <div className="text-[10px] font-semibold text-primary/80">{col.rule}</div>
                  </th>
                ))}
                {canEdit && <th rowSpan={2} className="text-right align-bottom">Del</th>}
              </tr>
              <tr>
                <th className="text-center border-l border-base-300">From (kg)</th>
                <th className="text-center border-r border-base-300">To (kg)</th>
                {DAY_COLUMNS.map((col) => (
                  <React.Fragment key={`${col.group}-sub`}>
                    <th className="text-center">Start</th>
                    <th className="text-center border-r border-base-300">End</th>
                  </React.Fragment>
                ))}
              </tr>
            </thead>
            <tbody className="text-xs">
              {!setup ? (
                <tr>
                  <td colSpan={canEdit ? 18 : 17} className="p-8 text-center">
                    {loading ? (
                      <LoadingSpinner message="Loading Qty Setup..." size="sm" overlay={false} />
                    ) : (
                      <span className="text-base-content/60">Qty Setup could not be loaded. Try Reload.</span>
                    )}
                  </td>
                </tr>
              ) : (
                rows.map((row, index) => {
                  const n = index + 1;
                  const isBad = notice?.badRows?.has(index);
                  return (
                    <tr key={row.key} className={cn(isBad && 'bg-error/10')}>
                      <td className="font-bold text-base-content/60">{n}</td>
                      <td className="border-l border-base-300">
                        {canEdit ? (
                          <input
                            type="number"
                            inputMode="numeric"
                            min={0}
                            step={1}
                            value={row.fromKg}
                            onChange={(e) => updateCell(row.key, 'fromKg', e.target.value)}
                            disabled={!editable}
                            aria-label={`From kg, tier ${n}`}
                            className="input input-bordered input-xs w-20 text-xs font-mono text-right"
                          />
                        ) : (
                          <span className="font-mono">{formatKg(Number(row.fromKg) || 0)}</span>
                        )}
                      </td>
                      <td className="border-r border-base-300">
                        {canEdit ? (
                          <input
                            type="number"
                            inputMode="numeric"
                            min={0}
                            step={1}
                            value={row.toKg}
                            onChange={(e) => updateCell(row.key, 'toKg', e.target.value)}
                            disabled={!editable}
                            aria-label={`To kg, tier ${n}`}
                            className="input input-bordered input-xs w-24 text-xs font-mono text-right"
                          />
                        ) : (
                          <span className="font-mono">{formatKg(Number(row.toKg) || 0)}</span>
                        )}
                      </td>
                      {DAY_COLUMNS.map((col) => {
                        const sVal = Number(row[col.startField]);
                        return (
                          <React.Fragment key={`${row.key}-${col.group}`}>
                            <td>
                              {canEdit ? (
                                <input
                                  type="number"
                                  inputMode="numeric"
                                  min={-365}
                                  max={365}
                                  step={1}
                                  value={row[col.startField]}
                                  onChange={(e) => updateCell(row.key, col.startField, e.target.value)}
                                  disabled={!editable}
                                  aria-label={`${col.group} Start, tier ${n}`}
                                  className={cn(
                                    'input input-bordered input-xs w-14 text-xs font-mono text-center',
                                    Number.isFinite(sVal) && sVal < 0 && 'text-warning font-bold border-warning/60'
                                  )}
                                />
                              ) : (
                                <span className={cn('font-mono', sVal < 0 && 'text-warning font-bold')}>
                                  {row[col.startField]}
                                </span>
                              )}
                            </td>
                            <td className="border-r border-base-300">
                              {canEdit ? (
                                <input
                                  type="number"
                                  inputMode="numeric"
                                  min={-365}
                                  max={365}
                                  step={1}
                                  value={row[col.endField]}
                                  onChange={(e) => updateCell(row.key, col.endField, e.target.value)}
                                  disabled={!editable}
                                  aria-label={`${col.group} End, tier ${n}`}
                                  className="input input-bordered input-xs w-14 text-xs font-mono text-center"
                                />
                              ) : (
                                <span className="font-mono">{row[col.endField]}</span>
                              )}
                            </td>
                          </React.Fragment>
                        );
                      })}
                      {canEdit && (
                        <td className="text-right">
                          <button
                            type="button"
                            onClick={() => removeTier(row.key)}
                            disabled={!editable || rows.length <= 1}
                            aria-label={`Delete tier ${n}`}
                            title={rows.length <= 1 ? 'At least 1 tier is required' : 'Delete tier'}
                            className="btn btn-ghost btn-xs btn-square text-error"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <div className="px-4 py-2.5 bg-base-200/40 border-t border-base-300 text-[11px] text-base-content/70 space-y-1">
          <div>
            <strong>Qty Setup Note:</strong> Booking Qty (kg) is matched against the selected Booking&apos;s{' '}
            <em>Booking Qty (General Info)</em>.
          </div>
          <div>
            When <strong>YD Post</strong> is <em>Yes</em>, negative <strong>Knit-YD Post Start</strong> offsets schedule
            Knitting Start before Yarn Date (e.g. -2, -4, -6 days).
          </div>
        </div>

        {canEdit && (
          <div className="p-3 border-t border-base-300">
            <button
              type="button"
              onClick={addTier}
              disabled={busy || rows.length >= MAX_QTY_TIERS}
              className="btn btn-outline btn-sm gap-1"
            >
              <Plus className="h-4 w-4" /> Add Tier
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
