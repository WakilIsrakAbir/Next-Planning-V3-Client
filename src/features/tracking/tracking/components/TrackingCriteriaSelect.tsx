'use client';

import { useEffect, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import {
  ALL_TRACKING_CRITERIA,
  normalizeCriteriaSelection,
  type TrackingCriteria,
} from '@/features/tracking/tracking/lib/tracking-criteria';

interface TrackingCriteriaSelectProps {
  selected: TrackingCriteria[];
  onChange: (next: TrackingCriteria[]) => void;
  variant?: 'inline' | 'field';
}

/** Multi-select filter control for Criteria (`Start` / `End` / multi-selection). */
export default function TrackingCriteriaSelect({
  selected,
  onChange,
  variant = 'inline',
}: TrackingCriteriaSelectProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const active = normalizeCriteriaSelection(selected);
  const isAll = active.length === 2;
  const displayLabel = isAll ? 'Start / End (All)' : active.join(', ');

  const toggleItem = (item: TrackingCriteria) => {
    const exists = active.includes(item);
    if (exists) {
      const remaining = active.filter((c) => c !== item);
      // Unchecking the last single selection returns cleanly to All (Start / End).
      onChange(remaining.length > 0 ? remaining : [...ALL_TRACKING_CRITERIA]);
    } else {
      onChange(normalizeCriteriaSelection([...active, item]));
    }
  };

  if (variant === 'field') {
    return (
      <div ref={rootRef} className="relative">
        <label className="block text-[11px] font-bold text-base-content/70 uppercase mb-1">
          Criteria (Start / End)
        </label>
        <button
          type="button"
          aria-label="Criteria filter"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
          className="select select-bordered select-sm w-full flex items-center justify-between text-left font-medium"
        >
          <span className="truncate">{displayLabel}</span>
          <ChevronDown className="h-3.5 w-3.5 opacity-60 shrink-0" />
        </button>
        {open && (
          <div className="absolute left-0 right-0 mt-1 z-30 rounded-lg border border-base-300 bg-base-100 shadow-lg p-2 space-y-1">
            {ALL_TRACKING_CRITERIA.map((option) => (
              <label
                key={option}
                className="flex items-center gap-2 px-2 py-1 rounded hover:bg-base-200/70 cursor-pointer text-xs font-semibold"
              >
                <input
                  type="checkbox"
                  checked={active.includes(option)}
                  onChange={() => toggleItem(option)}
                  aria-label={`Criteria: ${option}`}
                  className="checkbox checkbox-xs checkbox-primary"
                />
                <span>{option}</span>
              </label>
            ))}
            <div className="pt-1 border-t border-base-200 flex justify-end">
              <button
                type="button"
                onClick={() => onChange([...ALL_TRACKING_CRITERIA])}
                className="btn btn-ghost btn-xs text-[11px]"
              >
                Select Both
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div ref={rootRef} className="relative inline-flex items-center gap-1.5 shrink-0">
      <span className="text-[11px] font-bold text-gray-700 dark:text-base-content/80 bg-cyan-500/15 px-2.5 py-1 rounded">
        Criteria
      </span>
      <button
        type="button"
        aria-label="Criteria filter"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="px-3 py-1 border border-gray-300 dark:border-base-300 rounded text-[11px] font-semibold bg-base-100 hover:border-primary flex items-center gap-2 min-w-[165px] justify-between"
      >
        <span className="truncate">{displayLabel}</span>
        <ChevronDown className="h-3.5 w-3.5 opacity-60 shrink-0" />
      </button>
      {open && (
        <div className="absolute left-0 top-full mt-1 z-40 rounded-lg border border-base-300 bg-base-100 shadow-lg p-2 min-w-[180px] space-y-1">
          {ALL_TRACKING_CRITERIA.map((option) => (
            <label
              key={option}
              className="flex items-center gap-2 px-2 py-1 rounded hover:bg-base-200/70 cursor-pointer text-xs font-semibold"
            >
              <input
                type="checkbox"
                checked={active.includes(option)}
                onChange={() => toggleItem(option)}
                aria-label={`Criteria: ${option}`}
                className="checkbox checkbox-xs checkbox-primary"
              />
              <span>{option}</span>
            </label>
          ))}
          <div className="pt-1 border-t border-base-200 flex justify-end">
            <button
              type="button"
              onClick={() => onChange([...ALL_TRACKING_CRITERIA])}
              className="btn btn-ghost btn-xs text-[11px]"
            >
              Select Both
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
