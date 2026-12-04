'use client';

import { formatDateDisplay } from '@/lib/date-utils';
import { formatTrackingQty, getTrackingProdBalColumns } from '@/features/tracking/tracking/lib/tracking-criteria';
import type { TrackingResultRow } from '@/features/filters/tracking-filter/types';

interface TrackingFilterTableProps {
  dept: string;
  filteredRows: TrackingResultRow[];
}

/** Filtered tracking report preview in Attach 01 Criteria format (Start / End rows with Plan Date, Actual Date & Result). */
export default function TrackingFilterTable({ dept, filteredRows }: TrackingFilterTableProps) {
  const { col1: dynCol1, col2: dynCol2 } = getTrackingProdBalColumns(dept);

  return (
    <div className="overflow-x-auto custom-scrollbar max-h-[600px]">
      <table className="table table-xs table-pin-rows table-pin-cols w-full border border-base-300">
        <thead className="bg-base-200 text-base-content font-bold">
          <tr>
            <th className="text-center w-10">SL</th>
            <th className="text-center whitespace-nowrap px-3 py-2 border-r border-base-300">Order / Booking No</th>
            <th className="text-center whitespace-nowrap px-3 py-2 border-r border-base-300">Buyer</th>
            {dynCol1 && (
              <th className="text-center whitespace-nowrap px-3 py-2 border-r border-base-300 bg-amber-500/10 text-amber-700">
                {dynCol1}
              </th>
            )}
            {dynCol2 && (
              <th className="text-center whitespace-nowrap px-3 py-2 border-r border-base-300 bg-amber-500/10 text-amber-700">
                {dynCol2}
              </th>
            )}
            <th className="text-center whitespace-nowrap px-3 py-2 border-r border-base-300 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400">
              Plan Date
            </th>
            <th className="text-center whitespace-nowrap px-3 py-2 border-r border-base-300 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400">
              Criteria (Start or End)
            </th>
            <th className="text-center whitespace-nowrap px-3 py-2 border-r border-base-300">Actual Date</th>
            <th className="text-center whitespace-nowrap px-3 py-2 border-r border-base-300">Result</th>
            <th className="text-center whitespace-nowrap px-3 py-2 border-r border-base-300">Fail Reason</th>
            <th className="text-center whitespace-nowrap px-3 py-2">Related Dept.</th>
          </tr>
        </thead>
        <tbody>
          {filteredRows.map((r, i) => (
            <tr
              key={`${r.orderNo}__${r.criteria}__${i}`}
              className="hover:bg-base-200/50 transition-colors border-b border-base-200"
            >
              <td className="text-center font-bold text-base-content/50 border-r border-base-300">{i + 1}</td>
              <td className="px-3 py-1.5 text-center font-bold text-primary border-r border-base-200 whitespace-nowrap">
                {r.orderNo}
              </td>
              <td className="px-3 py-1.5 text-center font-medium border-r border-base-200 whitespace-nowrap">
                {r.buyer}
              </td>
              {dynCol1 && (
                <td className="px-3 py-1.5 text-center font-bold bg-amber-500/5 text-amber-800 dark:text-amber-400 border-r border-base-200">
                  {formatTrackingQty(r.extProd)}
                </td>
              )}
              {dynCol2 && (
                <td className="px-3 py-1.5 text-center font-bold bg-amber-500/5 text-amber-800 dark:text-amber-400 border-r border-base-200">
                  {formatTrackingQty(r.extBal)}
                </td>
              )}
              <td className="px-3 py-1.5 text-center font-bold text-emerald-700 dark:text-emerald-400 bg-emerald-500/5 border-r border-base-200 whitespace-nowrap">
                {formatDateDisplay(r.planDate) || '—'}
              </td>
              <td className="px-3 py-1.5 text-center bg-emerald-500/5 border-r border-base-200">
                <span className="inline-flex items-center justify-center px-3 py-0.5 rounded text-[11px] font-bold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 min-w-[54px]">
                  {r.criteria}
                </span>
              </td>
              <td className="px-3 py-1.5 text-center border-r border-base-200 whitespace-nowrap">
                {formatDateDisplay(r.actualDate) || '—'}
              </td>
              <td className="px-3 py-1.5 text-center border-r border-base-200">
                {r.result === 'Pass' ? (
                  <span className="badge badge-success text-white badge-xs font-bold">Pass</span>
                ) : r.result === 'Fail' ? (
                  <span className="badge badge-error text-white badge-xs font-bold">Fail</span>
                ) : (
                  '—'
                )}
              </td>
              <td className="px-3 py-1.5 border-r border-base-200 text-xs">{r.failReason || '—'}</td>
              <td className="px-3 py-1.5 text-xs">{r.relatedDept || '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
