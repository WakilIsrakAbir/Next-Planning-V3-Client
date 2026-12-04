import type { Dispatch, SetStateAction } from 'react';
import { type Loose } from '@/features/planning/lib/order-plan-logic';
import {
  getStageBounds,
  normPlanType,
  readStageFields,
  stageOfDeptGroup,
  STAGE_LABELS,
  toIsoDay,
  validateStageDateChange,
  validateStagePlanTypeChange,
  validateStageRowForSave,
  type PlanStage,
} from '@/features/planning/lib/plan-sequence';

export interface DeptPlanLogicContext {
  dept: string;
  orderNo: string;
  order: Loose;
  /** Saved (or overlaid) plan data for cross-department comparisons. */
  planData: Loose;
  planItems: Loose[];
  setPlanItems: Dispatch<SetStateAction<Loose[]>>;
  orderStatus: string;
  setOrderStatus: Dispatch<SetStateAction<string>>;
  isAdmin: boolean;
  showToast: (message: string, type?: 'error' | 'success') => void;
  isKnitBeforeYarnAllowed?: (item: Loose) => boolean;
}

function shiftDaysIso(isoDate: string, delta: number): string {
  if (!isoDate) return '';
  const d = new Date(isoDate);
  if (isNaN(d.getTime())) return '';
  d.setDate(d.getDate() + delta);
  return d.toISOString().split('T')[0];
}

/** Applies a deterministic row-map transformation over the latest `prev` items so sibling groups never clobber each other. */
function patchRows(prev: Loose[], fn: (rows: Loose[]) => Loose[]): Loose[] {
  const next = [...prev];
  return fn(next);
}

export function createDeptPlanLogic(ctx: DeptPlanLogicContext) {
  const { dept, orderNo, order, planData, planItems, setPlanItems, orderStatus, setOrderStatus, isAdmin, showToast } = ctx;
  const allowBeforeYarn = (item: Loose) => Boolean(ctx.isKnitBeforeYarnAllowed?.(item));

  const mainStage: PlanStage = stageOfDeptGroup(dept, dept === 'delivery' ? 'lock' : 'main');

  function isValidStartDate(index: number, newStart: string, currentEnd: string): boolean {
    const item = planItems[index];
    if (!item) return false;
    const probe = currentEnd !== undefined ? { ...item, endDate: currentEnd } : item;
    const res = validateStageDateChange({
      stage: mainStage,
      field: 'startDate',
      newValue: newStart,
      item: probe,
      rowIndex: index,
      sameDeptRows: planItems,
      order,
      planData,
      isKnitBeforeYarnAllowed: allowBeforeYarn(item),
    });
    if (!res.valid && res.message) showToast(res.message, 'error');
    return res.valid;
  }

  function isValidEndDate(index: number, newEnd: string, currentStart: string): boolean {
    const item = planItems[index];
    if (!item) return false;
    const probe = currentStart !== undefined ? { ...item, startDate: currentStart } : item;
    const res = validateStageDateChange({
      stage: mainStage,
      field: 'endDate',
      newValue: newEnd,
      item: probe,
      rowIndex: index,
      sameDeptRows: planItems,
      order,
      planData,
      isKnitBeforeYarnAllowed: allowBeforeYarn(item),
    });
    if (!res.valid && res.message) showToast(res.message, 'error');
    return res.valid;
  }

  function isValidPlanType(index: number, newType: string): boolean {
    const item = planItems[index];
    if (!item) return false;
    const res = validateStagePlanTypeChange({
      stage: mainStage,
      newType,
      item,
      rowIndex: index,
      sameDeptRows: planItems,
      order,
      planData,
    });
    if (!res.valid && res.message) showToast(res.message, 'error');
    return res.valid;
  }

  const handleYarnDateChange = (index: number, newDate: string) => {
    const target = planItems[index];
    if (!target) return;

    const cleanDate = toIsoDay(newDate);
    if (!cleanDate) {
      const bounds = getStageBounds({
        stage: 'knitting',
        item: target,
        rowIndex: index,
        sameDeptRows: planItems,
        order,
        planData,
        isKnitBeforeYarnAllowed: allowBeforeYarn(target),
      });
      if (normPlanType(target.planType) === 'Confirm' && bounds.nextStage && bounds.nextPlanRank >= 1) {
        showToast(
          `${bounds.nextLabel} Plan Type is ${bounds.nextPlanRank === 2 ? 'Confirm' : 'Tentative'}. Cannot clear Yarn Date and drop Confirm.`,
          'error'
        );
        return;
      }
    }

    let blockedPush = false;
    let showedDropToast = false;
    const applyYarnToRow = (row: Loose, rowIdx: number, allRows: Loose[]): Loose | null => {
      const copy: Loose = { ...row, yarnDate: newDate };
      const knitBeforeYarnOk = allowBeforeYarn(copy);
      if (newDate && !knitBeforeYarnOk) {
        const bounds = getStageBounds({
          stage: 'knitting',
          item: copy,
          rowIndex: rowIdx,
          sameDeptRows: allRows,
          order,
          planData,
          isKnitBeforeYarnAllowed: false,
        });
        if (copy.startDate && copy.startDate < newDate) {
          if (bounds.nextMaxStart && newDate > bounds.nextMaxStart) {
            if (rowIdx === index) {
              showToast(`Knitting Start Date cannot be later than ${bounds.nextLabel} Start Date!`, 'error');
              blockedPush = true;
            }
            return null;
          }
          copy.startDate = newDate;
        }
        if (copy.endDate && copy.endDate < newDate) {
          if (bounds.nextMaxEnd && newDate > bounds.nextMaxEnd) {
            if (rowIdx === index) {
              showToast(`Knitting End Date cannot be later than ${bounds.nextLabel} End Date!`, 'error');
              blockedPush = true;
            }
            return null;
          }
          copy.endDate = newDate;
        }
      }
      if (!newDate && normPlanType(copy.planType) === 'Confirm') {
        const bounds = getStageBounds({ stage: 'knitting', item: copy, rowIndex: rowIdx, sameDeptRows: allRows, order, planData });
        if (bounds.nextStage && bounds.nextPlanRank >= 1) {
          return null;
        }
        copy.planType = '';
        if (!showedDropToast) {
          showedDropToast = true;
          showToast("Without Yarn Date input, Knitting Plan Type cannot be 'Confirm'!", 'error');
        }
      }
      return copy;
    };

    const preview = applyYarnToRow(target, index, planItems);
    if (blockedPush || !preview) return;

    setPlanItems((prev) =>
      patchRows(prev, (rows) => {
        const self = rows[index] ? applyYarnToRow(rows[index], index, rows) : null;
        if (self) rows[index] = self;
        if (index === 0) {
          for (let i = 1; i < rows.length; i++) {
            const cascaded = applyYarnToRow(rows[i], i, rows);
            if (cascaded) rows[i] = cascaded;
          }
        }
        return rows;
      })
    );
  };

  const handleStartDateChange = (index: number, newStart: string) => {
    const target = planItems[index];
    if (!target) return;

    const check = validateStageDateChange({
      stage: mainStage,
      field: 'startDate',
      newValue: newStart,
      item: target,
      rowIndex: index,
      sameDeptRows: planItems,
      order,
      planData,
      isKnitBeforeYarnAllowed: allowBeforeYarn(target),
    });
    if (!check.valid) {
      if (check.message) showToast(check.message, 'error');
      return;
    }
    if (!newStart && normPlanType(target.planType)) {
      showToast('Start and End dates are required to set Plan Type.', 'error');
    }

    setPlanItems((prev) =>
      patchRows(prev, (rows) => {
        const cur = rows[index];
        if (!cur) return rows;
        const nextRow: Loose = { ...cur, startDate: newStart };
        if (dept === 'yd') nextRow.floorStartDate = newStart ? shiftDaysIso(newStart, -4) : '';
        if (!newStart && normPlanType(nextRow.planType)) nextRow.planType = '';
        rows[index] = nextRow;

        if (index === 0) {
          let showedFinalNoToast = false;
          for (let i = 1; i < rows.length; i++) {
            const row = rows[i];
            let candidateEnd = row.endDate || '';
            const candidate: Loose = { ...row };
            if (newStart && candidateEnd && newStart > candidateEnd) {
              const bounds = getStageBounds({ stage: mainStage, item: candidate, rowIndex: i, sameDeptRows: rows, order, planData });
              if (bounds.nextMaxEnd && newStart > bounds.nextMaxEnd) continue;
              candidateEnd = newStart;
              candidate.endDate = newStart;
            }
            const rowCheck = validateStageDateChange({
              stage: mainStage,
              field: 'startDate',
              newValue: newStart,
              item: candidate,
              rowIndex: i,
              sameDeptRows: rows,
              order,
              planData,
              isKnitBeforeYarnAllowed: allowBeforeYarn(candidate),
            });
            if (!rowCheck.valid) continue;

            const nextCopy: Loose = { ...candidate, startDate: newStart };
            if (dept === 'yd') {
              nextCopy.floorStartDate = newStart ? shiftDaysIso(newStart, -4) : '';
              if (candidateEnd !== row.endDate) {
                nextCopy.floorEndDate = candidateEnd ? shiftDaysIso(candidateEnd, -4) : '';
              }
            }
            if (!newStart) nextCopy.planType = '';
            if (dept === 'dyeing' && order?.finalConfirmation === 'No' && normPlanType(nextCopy.planType) === 'Confirm') {
              const rowBounds = getStageBounds({ stage: 'dyeing', item: nextCopy, rowIndex: i, sameDeptRows: rows, order, planData });
              if (!rowBounds.nextStage || rowBounds.nextPlanRank < 2) {
                nextCopy.planType = '';
                if (!showedFinalNoToast) {
                  showedFinalNoToast = true;
                  showToast("Cannot confirm Dyeing because Final Confirmation is 'No'.", 'error');
                }
              }
            }
            rows[i] = nextCopy;
          }
        }
        return rows;
      })
    );
  };

  const handleEndDateChange = (index: number, newEnd: string) => {
    const target = planItems[index];
    if (!target) return;

    const check = validateStageDateChange({
      stage: mainStage,
      field: 'endDate',
      newValue: newEnd,
      item: target,
      rowIndex: index,
      sameDeptRows: planItems,
      order,
      planData,
      isKnitBeforeYarnAllowed: allowBeforeYarn(target),
    });
    if (!check.valid) {
      if (check.message) showToast(check.message, 'error');
      return;
    }
    if (!newEnd && normPlanType(target.planType)) {
      showToast('Start and End dates are required to set Plan Type.', 'error');
    }

    setPlanItems((prev) =>
      patchRows(prev, (rows) => {
        const cur = rows[index];
        if (!cur) return rows;
        const nextRow: Loose = { ...cur, endDate: newEnd };
        if (dept === 'yd') nextRow.floorEndDate = newEnd ? shiftDaysIso(newEnd, -4) : '';
        if (!newEnd && normPlanType(nextRow.planType)) nextRow.planType = '';
        rows[index] = nextRow;

        if (index === 0) {
          let showedFinalNoToast = false;
          for (let i = 1; i < rows.length; i++) {
            const row = rows[i];
            const rowCheck = validateStageDateChange({
              stage: mainStage,
              field: 'endDate',
              newValue: newEnd,
              item: row,
              rowIndex: i,
              sameDeptRows: rows,
              order,
              planData,
              isKnitBeforeYarnAllowed: allowBeforeYarn(row),
            });
            if (!rowCheck.valid) continue;

            const nextCopy: Loose = { ...row, endDate: newEnd };
            if (dept === 'yd') nextCopy.floorEndDate = newEnd ? shiftDaysIso(newEnd, -4) : '';
            if (!newEnd) nextCopy.planType = '';
            if (dept === 'dyeing' && order?.finalConfirmation === 'No' && normPlanType(nextCopy.planType) === 'Confirm') {
              const rowBounds = getStageBounds({ stage: 'dyeing', item: nextCopy, rowIndex: i, sameDeptRows: rows, order, planData });
              if (!rowBounds.nextStage || rowBounds.nextPlanRank < 2) {
                nextCopy.planType = '';
                if (!showedFinalNoToast) {
                  showedFinalNoToast = true;
                  showToast("Cannot confirm Dyeing because Final Confirmation is 'No'.", 'error');
                }
              }
            }
            rows[i] = nextCopy;
          }
        }
        return rows;
      })
    );
  };

  const handlePlanTypeChange = (index: number, newType: string) => {
    const target = planItems[index];
    if (!target) return;

    const check = validateStagePlanTypeChange({
      stage: mainStage,
      newType,
      item: target,
      rowIndex: index,
      sameDeptRows: planItems,
      order,
      planData,
    });
    if (!check.valid) {
      if (check.message) showToast(check.message, 'error');
      return;
    }

    setPlanItems((prev) =>
      patchRows(prev, (rows) => {
        const cur = rows[index];
        if (!cur) return rows;
        rows[index] = { ...cur, planType: newType };
        if (index === 0) {
          let shownToast = false;
          for (let i = 1; i < rows.length; i++) {
            const row = rows[i];
            const rowCheck = validateStagePlanTypeChange({
              stage: mainStage,
              newType,
              item: row,
              rowIndex: i,
              sameDeptRows: rows,
              order,
              planData,
            });
            if (rowCheck.valid) {
              rows[i] = { ...row, planType: newType };
            } else if (!shownToast && rowCheck.message) {
              shownToast = true;
              showToast(rowCheck.message, 'error');
            }
          }
        }
        return rows;
      })
    );
  };

  const handleUnitProcessChange = (index: number, field: string, val: string) => {
    setPlanItems((prev) =>
      patchRows(prev, (rows) => {
        if (!rows[index]) return rows;
        rows[index] = { ...rows[index], [field]: val };
        if (index === 0) {
          for (let i = 1; i < rows.length; i++) {
            rows[i] = { ...rows[i], [field]: val };
          }
        }
        return rows;
      })
    );
  };

  const handleFloorChange = (index: number, field: string, val: string) => {
    const target = planItems[index];
    if (!target) return;

    if (dept === 'delivery') {
      if (field === 'floorStartDate' || field === 'floorEndDate') {
        const dateField = field === 'floorStartDate' ? 'startDate' : 'endDate';
        const check = validateStageDateChange({
          stage: 'deliveryFloor',
          field: dateField,
          newValue: val,
          item: target,
          rowIndex: index,
          sameDeptRows: planItems,
          order,
          planData,
        });
        if (!check.valid) {
          if (check.message) showToast(check.message, 'error');
          return;
        }
        if (!val && normPlanType(target.floorPlanType)) {
          showToast('Start and End dates are required to set Plan Type.', 'error');
        }

        setPlanItems((prev) =>
          patchRows(prev, (rows) => {
            const cur = rows[index];
            if (!cur) return rows;
            const nextRow: Loose = { ...cur, [field]: val };
            if (!val && normPlanType(nextRow.floorPlanType)) nextRow.floorPlanType = '';
            rows[index] = nextRow;

            if (index === 0) {
              for (let i = 1; i < rows.length; i++) {
                const row = rows[i];
                const rowCheck = validateStageDateChange({
                  stage: 'deliveryFloor',
                  field: dateField,
                  newValue: val,
                  item: row,
                  rowIndex: i,
                  sameDeptRows: rows,
                  order,
                  planData,
                });
                if (!rowCheck.valid) continue;
                const nextCopy: Loose = { ...row, [field]: val };
                if (!val) nextCopy.floorPlanType = '';
                rows[i] = nextCopy;
              }
            }
            return rows;
          })
        );
        return;
      }

      if (field === 'floorPlanType') {
        const check = validateStagePlanTypeChange({
          stage: 'deliveryFloor',
          newType: val,
          item: target,
          rowIndex: index,
          sameDeptRows: planItems,
          order,
          planData,
        });
        if (!check.valid) {
          if (check.message) showToast(check.message, 'error');
          return;
        }

        setPlanItems((prev) =>
          patchRows(prev, (rows) => {
            const cur = rows[index];
            if (!cur) return rows;
            rows[index] = { ...cur, floorPlanType: val };
            if (index === 0) {
              let shownToast = false;
              for (let i = 1; i < rows.length; i++) {
                const row = rows[i];
                const rowCheck = validateStagePlanTypeChange({
                  stage: 'deliveryFloor',
                  newType: val,
                  item: row,
                  rowIndex: i,
                  sameDeptRows: rows,
                  order,
                  planData,
                });
                if (rowCheck.valid) {
                  rows[i] = { ...row, floorPlanType: val };
                } else if (!shownToast && rowCheck.message) {
                  shownToast = true;
                  showToast(rowCheck.message, 'error');
                }
              }
            }
            return rows;
          })
        );
        return;
      }
    }

    setPlanItems((prev) =>
      patchRows(prev, (rows) => {
        if (!rows[index]) return rows;
        rows[index] = { ...rows[index], [field]: val };
        if (index === 0) {
          for (let i = 1; i < rows.length; i++) {
            rows[i] = { ...rows[i], [field]: val };
          }
        }
        return rows;
      })
    );
  };

  const handleYarnOkDateChange = (index: number, val: string) => {
    setPlanItems((prev) =>
      patchRows(prev, (rows) => {
        if (!rows[index]) return rows;
        rows[index] = { ...rows[index], yarnOkDate: val };
        if (index === 0) {
          for (let i = 1; i < rows.length; i++) {
            rows[i] = { ...rows[i], yarnOkDate: val };
          }
        }
        return rows;
      })
    );
  };

  const handleMatchingOptionDateChange = (index: number, val: string) => {
    setPlanItems((prev) =>
      patchRows(prev, (rows) => {
        if (!rows[index]) return rows;
        rows[index] = { ...rows[index], matchingOptionDate: val };
        if (index === 0) {
          for (let i = 1; i < rows.length; i++) {
            rows[i] = { ...rows[i], matchingOptionDate: val };
          }
        }
        return rows;
      })
    );
  };

  const handleCustomQtyChange = (index: number, field: string, val: string) => {
    setPlanItems((prev) =>
      patchRows(prev, (rows) => {
        if (!rows[index]) return rows;
        rows[index] = { ...rows[index], [field]: val };
        return rows;
      })
    );
  };

  const handleTextChange = (index: number, field: string, val: string) => {
    setPlanItems((prev) =>
      patchRows(prev, (rows) => {
        if (!rows[index]) return rows;
        rows[index] = { ...rows[index], [field]: val };
        if (index === 0) {
          for (let i = 1; i < rows.length; i++) {
            rows[i] = { ...rows[i], [field]: val };
          }
        }
        return rows;
      })
    );
  };

  /**
   * Full pre-save validation (SAVE-00..14 + Sequential 2.1, 2.3, 2.4 for all users including Admin).
   */
  const validateForSave = (overrideItems?: Loose[], groups?: Array<'main' | 'floor' | 'lock'>): boolean => {
    const items = overrideItems ?? planItems;
    if (items.length === 0) {
      showToast('No fabric items to save! Please upload department data first.');
      return false;
    }

    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const orig = planData?.[dept]?.find((p: Loose) => p.itemId === item.itemId);

      // SAVE-01: Non-Admin cannot modify an already-saved Confirm row
      if (!isAdmin && orig?.planType === 'Confirm') {
        const changed =
          orig.planType !== item.planType ||
          orig.startDate !== item.startDate ||
          orig.endDate !== item.endDate;
        if (changed) {
          showToast('Save failed: Only Admin can change a Confirmed plan!');
          return false;
        }
      }

      // SAVE-02: Non-Admin downstream Confirm lock by exact itemId
      if (!isAdmin && orig) {
        let nextConfirmed = false;
        if (dept === 'knitting' && planData?.dyeing) {
          const dMatch = planData.dyeing.find((d: Loose) => d.itemId === item.itemId);
          if (dMatch?.planType === 'Confirm') nextConfirmed = true;
        } else if (dept === 'dyeing' && planData?.delivery) {
          const delMatch = planData.delivery.find((d: Loose) => d.itemId === item.itemId);
          if (delMatch?.planType === 'Confirm') nextConfirmed = true;
        }
        if (nextConfirmed) {
          const changed =
            orig.planType !== item.planType ||
            orig.startDate !== item.startDate ||
            orig.endDate !== item.endDate;
          if (changed) {
            showToast(`Save failed: Cannot change ${dept} because the next department is already Confirmed!`);
            return false;
          }
        }
      }

      // Same-dept floor dates on non-delivery (e.g., YD / legacy knitting floor)
      if (dept !== 'delivery' && item.floorStartDate && item.floorEndDate && item.floorEndDate < item.floorStartDate) {
        showToast('Save failed: End date cant be less than start date.');
        return false;
      }

      const stagesToCheck: PlanStage[] =
        dept === 'delivery'
          ? groups && groups.includes('floor') && !groups.includes('lock')
            ? ['deliveryFloor']
            : groups && groups.includes('lock') && !groups.includes('floor')
              ? ['deliveryLock']
              : ['deliveryFloor', 'deliveryLock']
          : [mainStage];

      if (dept === 'delivery' && stagesToCheck.length === 1) {
        if (stagesToCheck[0] === 'deliveryFloor') {
          const lockFields = readStageFields('deliveryLock', item);
          if (lockFields.startDate || lockFields.endDate || lockFields.planType) {
            stagesToCheck.push('deliveryLock');
          }
        } else if (stagesToCheck[0] === 'deliveryLock') {
          const floorFields = readStageFields('deliveryFloor', item);
          if (floorFields.startDate || floorFields.endDate || floorFields.planType) {
            stagesToCheck.unshift('deliveryFloor');
          }
        }
      }

      for (const stage of stagesToCheck) {
        const res = validateStageRowForSave({
          stage,
          item,
          rowIndex: i,
          sameDeptRows: items,
          order,
          planData,
          isKnitBeforeYarnAllowed: allowBeforeYarn(item),
        });
        if (!res.valid) {
          showToast(res.message || `Save failed: ${STAGE_LABELS[stage]} validation error.`);
          return false;
        }
      }
    }

    return true;
  };

  const confirmCompletion = (): boolean => {
    const prevStatus = (planData && planData[`${dept}Status`]) || 'On Process';
    if (orderStatus === 'Completed' && prevStatus !== 'Completed') {
      const ok = window.confirm(
        `Are you sure you want to mark order '${orderNo}' as Completed? It will be moved to the Completed List.`
      );
      if (!ok) {
        setOrderStatus(prevStatus);
        return false;
      }
    }
    return true;
  };

  return {
    isValidStartDate,
    isValidEndDate,
    isValidPlanType,
    handleYarnDateChange,
    handleStartDateChange,
    handleEndDateChange,
    handlePlanTypeChange,
    handleUnitProcessChange,
    handleFloorChange,
    handleYarnOkDateChange,
    handleMatchingOptionDateChange,
    handleCustomQtyChange,
    handleTextChange,
    validateForSave,
    confirmCompletion,
  };
}

export type DeptPlanLogic = ReturnType<typeof createDeptPlanLogic>;
