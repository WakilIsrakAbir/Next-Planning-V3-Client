// Messages of today's OrderPlanningScreen.tsx, copied verbatim (used only by the scenario expectations).
export const T = {
  // field-change checks
  startAfterEnd: 'Start Date cannot be greater than End Date!',
  endBeforeStartOnChange: 'End Date cannot be earlier than Start Date!',
  knitBlank: 'Cannot set Dyeing plan because Knitting plan is blank!',
  dyeStartBeforeKnit: 'Dyeing Start Date cannot be less than Knitting Start Date!',
  dyeEndBeforeKnit: 'Dyeing End Date cannot be less than Knitting End Date!',
  datesRequired: 'Start and End dates are required to set Plan Type.',
  yarnForConfirm: "Without Yarn Date input, Knitting Plan Type cannot be 'Confirm'!",
  knitTentative: 'Cannot confirm Dyeing when Knitting is Tentative.',
  finalConfNo: "Cannot confirm Dyeing because Final Confirmation is 'No'.",
  dyeTentativeOrBlank: 'Cannot confirm Delivery when Dyeing is Tentative or blank.',
  knitStartBeforeYarn: 'Knitting Start Date cannot be less than Yarn Date!',
  floorConfirmWhenDyeTentative: 'Cannot confirm Delivery Plan (Floor) when Dyeing is Tentative.',
  floorTentativeLockConfirm:
    'Delivery Plan (Floor) Plan Type is Tentative. Cannot change Delivery Plan (Lock) Plan Type to Confirm.',
  deliMissingDye: 'Cannot set Delivery Plan (Floor) because Dyeing Plan is missing!',
  floorMissingForLock: 'Cannot set Delivery Plan (Lock) because Delivery Plan (Floor) is blank!',
  saveFloorConfirmBlocksDye:
    'Save failed: Delivery Plan (Floor) Plan Type is Confirm. Dyeing Plan Plan Type cannot be Tentative.',
  saveLockStartBeforeFloor:
    'Save failed: Delivery Plan (Lock) Start Date cannot be earlier than Delivery Plan (Floor) Start Date!',
  saveFloorStartAfterLock:
    'Save failed: Delivery Plan (Floor) Start Date cannot be later than Delivery Plan (Lock) Start Date!',
  saveFloorEndAfterLock:
    'Save failed: Delivery Plan (Floor) End Date cannot be later than Delivery Plan (Lock) End Date!',
  saveLockEndBeforeFloor:
    'Save failed: Delivery Plan (Lock) End Date cannot be earlier than Delivery Plan (Floor) End Date!',
  saveDyeConfirmBlocksKnitTentative:
    'Save failed: Dyeing Plan Plan Type is Confirm. Knitting Plan Plan Type cannot be Tentative.',
  // save checks
  noItems: 'No fabric items to save! Please upload department data first.',
  adminOnlyConfirm: 'Save failed: Only Admin can change a Confirmed plan!',
  nextConfirmed: (dept: string) => `Save failed: Cannot change ${dept} because the next department is already Confirmed!`,
  endBeforeStart: 'Save failed: End date cant be less than start date.',
  typeWithoutDates: 'Save failed: Plan Type selected without Start and End dates.',
  saveYarnForConfirm: "Save failed: Without Yarn Date input, Knitting Plan Type cannot be 'Confirm'!",
  saveStartBeforeYarn: 'Save failed: Knitting Planning Start Date cannot be less than Yarn Date!',
  saveKnitTypeMandatory: 'Save failed: Knitting Plan type selection is mandatory before inputting Dyeing plan!',
  saveDyeStartBeforeKnit: 'Save failed: Dyeing Start Date cannot be before Knitting Start Date!',
  saveDyeEndBeforeKnit: 'Save failed: Dyeing End Date cannot be before Knitting End Date!',
  saveDyeTypeMandatory: 'Save failed: Dyeing Plan type selection is mandatory before inputting Delivery plan!',
  saveDyeMissing: 'Save failed: Cannot input Delivery. Dyeing plan is missing!',
  saveDeliStartBeforeDye: 'Save failed: Delivery Start Date cannot be before Dyeing Start Date!',
  saveDeliEndBeforeDye: 'Save failed: Delivery End Date cannot be before Dyeing End Date!',
  completedConfirm: (orderNo: string) =>
    `Are you sure you want to mark order '${orderNo}' as Completed? It will be moved to the Completed List.`,
  saved: (orderNo: string) => `Planning schedule successfully saved for Order #${orderNo}!`,
  saveFailedDefault: 'Failed to save planning schedule.',
  loadFailed: (orderNo: string) => `Failed to load order #${orderNo}`,
  // row lock tooltips
  knitTypeMandatory: 'Knitting Plan type selection is mandatory to input Dyeing plan',
  unitProcessFirst: 'Unit & Process Name must be selected before planning',
  dyeTypeMandatory: 'Dyeing Plan type selection is mandatory to input Delivery plan',
  adminOnly: 'Only Admin can modify Confirmed plan',
  dyeMissing: 'Dyeing plan is missing for this item',
  rowOneHint: '⚡ Changing Row 1 Yarn Date auto-fills all items',
};
