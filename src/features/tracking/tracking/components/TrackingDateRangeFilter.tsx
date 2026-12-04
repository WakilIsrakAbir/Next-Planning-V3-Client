'use client';

import TrackingCriteriaSelect from '@/features/tracking/tracking/components/TrackingCriteriaSelect';
import type { TrackingCriteria } from '@/features/tracking/tracking/lib/tracking-criteria';

interface TrackingDateRangeFilterProps {
  selectedCriteria: TrackingCriteria[];
  setSelectedCriteria: (next: TrackingCriteria[]) => void;
  planMin: string;
  setPlanMin: (value: string) => void;
  planMax: string;
  setPlanMax: (value: string) => void;
  handleApplyFilter: () => void;
  handleClearFilter: () => void;
}

/** One-row Criteria (Start / End) + Plan Date range filter matching Attach 01 layout. */
export default function TrackingDateRangeFilter({
  selectedCriteria,
  setSelectedCriteria,
  planMin,
  setPlanMin,
  planMax,
  setPlanMax,
  handleApplyFilter,
  handleClearFilter,
}: TrackingDateRangeFilterProps) {
  return (
    <div className="flex flex-wrap items-center gap-2 shrink-0 py-1">
      <TrackingCriteriaSelect
        selected={selectedCriteria}
        onChange={setSelectedCriteria}
        variant="inline"
      />

      <span className="text-[11px] font-bold text-gray-700 dark:text-base-content/80 bg-cyan-500/15 px-2.5 py-1 rounded ml-1 shrink-0">
        Plan
      </span>
      <input
        type="date"
        aria-label="Plan Date From"
        value={planMin}
        onChange={(e) => {
          setPlanMin(e.target.value);
          if (planMax && planMax < e.target.value) setPlanMax(e.target.value);
        }}
        className="p-1 border border-gray-300 dark:border-base-300 rounded text-[11px] bg-base-100 focus:border-blue-500 outline-none w-[130px] shrink-0"
        title="Min Plan Date"
      />
      <span className="text-gray-400 font-bold shrink-0">—</span>
      <input
        type="date"
        aria-label="Plan Date To"
        value={planMax}
        min={planMin || undefined}
        onChange={(e) => setPlanMax(e.target.value)}
        className="p-1 border border-gray-300 dark:border-base-300 rounded text-[11px] bg-base-100 focus:border-blue-500 outline-none w-[130px] shrink-0"
        title="Max Plan Date"
      />

      <button
        type="button"
        onClick={handleApplyFilter}
        className="px-3 py-1 bg-green-600 text-white font-bold rounded text-[11px] hover:bg-green-700 transition-colors ml-1 shrink-0 shadow-xs"
      >
        Apply Filter
      </button>
      <button
        type="button"
        onClick={handleClearFilter}
        className="px-3 py-1 bg-gray-200 dark:bg-base-200 text-gray-600 dark:text-base-content/70 font-bold rounded text-[11px] hover:bg-gray-300 dark:hover:bg-base-300 transition-colors shrink-0"
      >
        Clear
      </button>
    </div>
  );
}
