'use client';

import type { CSSProperties } from 'react';
import { LayoutGrid } from 'lucide-react';
import { formatDateDisplay } from '@/lib/date-utils';
import { calcTrackingBadge } from '@/features/tracking/tracking/lib/tracking-badge';
import { formatTrackingQty } from '@/features/tracking/tracking/lib/tracking-criteria';
import { RESIZABLE_INPUT_CLS } from '@/features/tracking/tracking/lib/tracking-table';
import type { TrackingEdit, TrackingOrder } from '@/features/tracking/tracking/types';

interface TrackingTableRowProps {
  ord: TrackingOrder;
  idx: number;
  page: number;
  limit: number | null;
  editedRows: Record<string, TrackingEdit>;
  rowStyle: CSSProperties | undefined;
  hasOttBoard: boolean;
  setOttOrderNo: (orderNo: string | null) => void;
  dynCol1: string;
  dynCol2: string;
  handleRowChange: (orderNo: string, field: keyof TrackingEdit, value: string) => void;
}

/** One milestone row (Start or End): Plan Date, Criteria pill, Actual Date, Result badge, Fail Reason & Related Dept. */
export default function TrackingTableRow({
  ord,
  idx,
  page,
  limit,
  editedRows,
  rowStyle,
  hasOttBoard,
  setOttOrderNo,
  dynCol1,
  dynCol2,
  handleRowChange,
}: TrackingTableRowProps) {
  const sl = (page - 1) * (limit ?? 0) + idx + 1;
  const criteria = ord.criteria === 'End' ? 'End' : 'Start';
  const rowEdit: TrackingEdit = editedRows[ord.orderNo] || {
    actualStart: ord.actualStart || '',
    actualEnd: ord.actualEnd || '',
    startFailReason: ord.startFailReason ?? ord.failReason ?? '',
    startRelatedDept: ord.startRelatedDept ?? ord.relatedDept ?? '',
    endFailReason: ord.endFailReason ?? ord.failReason ?? '',
    endRelatedDept: ord.endRelatedDept ?? ord.relatedDept ?? '',
  };

  const planDate = ord.planDate !== undefined ? ord.planDate : criteria === 'Start' ? ord.planStart : ord.planEnd;
  const actualField: keyof TrackingEdit = criteria === 'Start' ? 'actualStart' : 'actualEnd';
  const reasonField: keyof TrackingEdit = criteria === 'Start' ? 'startFailReason' : 'endFailReason';
  const deptField: keyof TrackingEdit = criteria === 'Start' ? 'startRelatedDept' : 'endRelatedDept';

  const actualDate = rowEdit[actualField];
  const failReason = rowEdit[reasonField];
  const relatedDept = rowEdit[deptField];
  const result = calcTrackingBadge(actualDate, planDate);

  return (
    <tr style={rowStyle} className="hover:bg-base-200/40 transition-colors">
      <td className="text-center font-bold text-base-content/40">{sl}</td>
      <td className="font-bold text-primary whitespace-nowrap">
        {ord.orderNo}
        {hasOttBoard && (
          <button
            type="button"
            data-action="ott-board"
            onClick={() => setOttOrderNo(ord.orderNo)}
            className="btn btn-ghost btn-xs btn-square ml-1 align-middle"
            title="OTT Board — Same Booking Status"
            aria-label={`OTT board of ${ord.orderNo}`}
          >
            <LayoutGrid className="h-3.5 w-3.5" />
          </button>
        )}
      </td>
      <td className="font-medium whitespace-nowrap">{ord.buyer}</td>
      {dynCol1 && (
        <td className="text-center font-bold bg-amber-500/5 text-amber-800 dark:text-amber-400">
          {formatTrackingQty(ord.extProd)}
        </td>
      )}
      {dynCol2 && (
        <td className="text-center font-bold bg-amber-500/5 text-amber-800 dark:text-amber-400">
          {formatTrackingQty(ord.extBal)}
        </td>
      )}
      <td className="text-center font-bold text-emerald-700 dark:text-emerald-400 bg-emerald-500/5 whitespace-nowrap">
        {formatDateDisplay(planDate) || '—'}
      </td>
      <td className="text-center bg-emerald-500/5">
        <span className="inline-flex items-center justify-center px-3 py-0.5 rounded text-[11px] font-bold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 min-w-[54px]">
          {criteria}
        </span>
      </td>

      {/* Actual Date Input */}
      <td className="text-center">
        <input
          type="date"
          aria-label={`Actual Date (${criteria}), ${ord.orderNo}`}
          value={actualDate}
          min={criteria === 'End' && rowEdit.actualStart ? rowEdit.actualStart : undefined}
          onChange={(e) => handleRowChange(ord.orderNo, actualField, e.target.value)}
          className="input input-bordered input-xs w-full text-center"
        />
      </td>

      {/* Result Badge */}
      <td className="text-center">
        {result === 'Pass' ? (
          <span className="badge badge-success text-white badge-xs font-bold">Pass</span>
        ) : result === 'Fail' ? (
          <span className="badge badge-error text-white badge-xs font-bold">Fail</span>
        ) : (
          '—'
        )}
      </td>

      {/* Fail Reason */}
      <td>
        <textarea
          rows={1}
          aria-label={`Fail Reason (${criteria}), ${ord.orderNo}`}
          value={failReason}
          placeholder="Delay reason..."
          onChange={(e) => handleRowChange(ord.orderNo, reasonField, e.target.value)}
          className={`textarea textarea-xs w-full px-2 py-1 ${RESIZABLE_INPUT_CLS}`}
        />
      </td>

      {/* Related Dept. */}
      <td>
        <textarea
          rows={1}
          aria-label={`Related Dept. (${criteria}), ${ord.orderNo}`}
          value={relatedDept}
          placeholder="Attributed dept..."
          onChange={(e) => handleRowChange(ord.orderNo, deptField, e.target.value)}
          className={`textarea textarea-xs w-full px-2 py-1 ${RESIZABLE_INPUT_CLS}`}
        />
      </td>
    </tr>
  );
}
