import { afterEach, describe, expect, it } from 'vitest';
import { openGuidePage, type GuidePage } from './guide-page';
import { loadSyntheticFixture } from '../harness/fixtures';
import { STANDARD } from '../plan-check-list/mock-server';
import type { Fixture, Loose } from '../harness/types';

function makePendingMultiColorFixture(options: { withYd?: boolean } = {}): Fixture {
  const { withYd = true } = options;
  const base = loadSyntheticFixture('yd-basic');
  const orderNo = 'PEND-AUTO-1';
  const blackK = { ...base.orders[0].knittingItems?.[0], itemId: 'k-black', Color: 'Black', RequiredQtyKgs: 3000, FabricConstruction: 'SJ', GSM: 160 };
  const navyK = { ...blackK, itemId: 'k-navy', Color: 'Dark Navy', RequiredQtyKgs: 5000 };
  const blackD = { itemId: 'd-black', Color: 'Black', RequiredQtyKgs: 3000, FabricConstruction: 'SJ', GSM: 160, Unit: '', ProcessName: '', 'Process Name': '' };
  const navyD = { ...blackD, itemId: 'd-navy', Color: 'Dark Navy', RequiredQtyKgs: 5000 };
  const blackDel = { itemId: 'del-black', Color: 'Black', RequiredQtyKgs: 3000, FabricConstruction: 'SJ', GSM: 160 };
  const navyDel = { ...blackDel, itemId: 'del-navy', Color: 'Dark Navy', RequiredQtyKgs: 5000 };
  const ydRow = { ...base.orders[0].ydItems[0], itemId: 'yd-1', BodyPart: 'Collar/Cuff' };

  return {
    ...base,
    orderNo,
    orders: [
      {
        ...base.orders[0],
        orderNo,
        requiredQtyKgs: 8000,
        yarnDate: '2026-11-28',
        finalConfirmation: 'Yes',
        ydItems: withYd ? [ydRow] : [],
        knittingItems: [blackK, navyK],
        dyeingItems: [blackD, navyD],
        deliveryItems: [blackDel, navyDel],
        finishingItems: [],
      },
    ],
    orderDates: [],
  };
}

let page: GuidePage | null = null;
afterEach(() => {
  page?.close();
  page = null;
});

describe('Pending Booking Auto-Fill across YD, Knitting, Dyeing, Floor & Lock', () => {
  it('populates Pending sections live from Auto Plan with Plan Type at Select, supports YD Post before-Yarn-Date, and saves Floor without Lock leak', async () => {
    page = await openGuidePage({ fixture: makePendingMultiColorFixture(), dept: 'knitting' });

    // Configure Check Point: Black (Heatset + CPB), Dark Navy (YD Post + Peach/Brush)
    await page.setYes('Heatset', true, 'Black');
    await page.setYes('CPB', true, 'Black');
    await page.setYes('YD Post', true, 'Dark Navy');
    await page.setYes('Peach/Brush', true, 'Dark Navy');

    // Only Planning Guide is dirty; none of the 5 plan sections are dirty or nagging on Back!
    expect(page.saveDataButton().textContent).toBe('Save Data (1)');
    expect(page.modules.guard.getUnsavedLabels()).toEqual(['Planning Guide']);

    // Check Auto-Filled Pending values across all 5 tables with Plan Type = Select (''):
    // YD Plan (Rule 05 YD Post on tier 5001-12000: +8 / +20)
    expect(page.field('yd', 0, 'startDate').value).toBe('2026-12-06');
    expect(page.field('yd', 0, 'endDate').value).toBe('2026-12-26');
    expect(page.field('yd', 0, 'planType').value).toBe('');

    // Knitting Plan: Black (+4/+11 Rule 01.1), Dark Navy (-6/+20 Rule 01.2 Knit-YD Post BEFORE Yarn Date!)
    expect(page.field('knitting', 0, 'yarnDate').value).toBe('2026-11-28');
    expect(page.field('knitting', 0, 'startDate').value).toBe('2026-12-02');
    expect(page.field('knitting', 0, 'endDate').value).toBe('2026-12-13');
    expect(page.field('knitting', 0, 'startDate').getAttribute('min')).toBe('2026-11-28');
    expect(page.field('knitting', 0, 'planType').value).toBe('');

    expect(page.field('knitting', 1, 'startDate').value).toBe('2026-11-22'); // 6 days BEFORE 2026-11-28!
    expect(page.field('knitting', 1, 'endDate').value).toBe('2026-12-12');
    expect(page.field('knitting', 1, 'startDate').hasAttribute('min')).toBe(false);
    expect(page.field('knitting', 1, 'planType').value).toBe('');

    // Dyeing Plan: Black (+12/+9), Dark Navy (+7/+4 YD Post only — Peach/Brush excluded!)
    expect(page.field('dyeing', 0, 'startDate').value).toBe('2026-12-14');
    expect(page.field('dyeing', 0, 'endDate').value).toBe('2026-12-22');
    expect(page.field('dyeing', 0, 'planType').value).toBe('');
    expect(page.field('dyeing', 1, 'startDate').value).toBe('2026-11-29');
    expect(page.field('dyeing', 1, 'endDate').value).toBe('2026-12-16');
    expect(page.field('dyeing', 1, 'startDate').disabled).toBe(true); // A3: Locked until Knitting Plan saved

    // Delivery Floor: Black (+7/+7), Dark Navy (+7 Floor +7 Peach/Brush = +14/+14)
    expect(page.field('deliveryFloor', 0, 'floorStartDate').value).toBe('2026-12-21');
    expect(page.field('deliveryFloor', 0, 'floorEndDate').value).toBe('2026-12-29');
    expect(page.field('deliveryFloor', 0, 'floorPlanType').value).toBe('');
    expect(page.field('deliveryFloor', 1, 'floorStartDate').value).toBe('2026-12-13');
    expect(page.field('deliveryFloor', 1, 'floorEndDate').value).toBe('2026-12-30');

    // Delivery Lock: Black (+12/+12), Dark Navy (+12 Lock +7 Peach/Brush = +19/+19)
    expect(page.field('deliveryLock', 0, 'startDate').value).toBe('2026-12-26');
    expect(page.field('deliveryLock', 0, 'endDate').value).toBe('2027-01-03');
    expect(page.field('deliveryLock', 0, 'planType').value).toBe('');
    expect(page.field('deliveryLock', 1, 'startDate').value).toBe('2026-12-18');
    expect(page.field('deliveryLock', 1, 'endDate').value).toBe('2027-01-04');

    // Save Check Point first, then Confirm Knitting (despite Dark Navy Start < Yarn Date!)
    await page.saveGuide();
    await page.set('knitting', 0, 'planType', 'Confirm');
    expect(page.field('knitting', 1, 'planType').value).toBe('Confirm');
    await page.saveSection('knitting');
    expect(page.toasts.at(-1)).toMatch(/^success:/);

    const savedAfterKnit = page.server.plans.db.orderDates.find((d) => d.orderNo === 'PEND-AUTO-1') as Loose;
    expect(savedAfterKnit.knitting).toHaveLength(2);
    expect(savedAfterKnit.knitting[0]).toMatchObject({ planType: 'Confirm', startDate: '2026-12-02', endDate: '2026-12-13' });
    expect(savedAfterKnit.knitting[1]).toMatchObject({ planType: 'Confirm', startDate: '2026-11-22', endDate: '2026-12-12' });

    // Non-YD-Post color ('Black') blocks manually entering Start Date < Yarn Date immediately!
    await page.wait(4000);
    await page.set('knitting', 0, 'startDate', '2026-11-25');
    expect(page.toasts.at(-1)).toBe('error: Knitting Start Date cannot be less than Yarn Date!');
    expect(page.field('knitting', 0, 'startDate').value).toBe('2026-12-02');
    await page.wait(4000);

    // With YD items present, Departmental Planning Sequence requires YD Plan before Dyeing Plan
    await page.set('dyeing', 0, 'unit', 'EFL');
    await page.set('dyeing', 0, 'processName', 'Solid');
    await page.set('dyeing', 0, 'planType', 'Confirm');
    await page.saveSection('dyeing');
    expect(page.toasts.at(-1)).toBe('error: Save failed: YD Plan must be planned before Dyeing Plan!');
    page.close();

    // Non-YD multi-color order: Knit -> Dyeing -> Delivery Floor progresses cleanly without Lock leak
    page = await openGuidePage({ fixture: makePendingMultiColorFixture({ withYd: false }), dept: 'knitting' });
    await page.setYes('Heatset', true, 'Black');
    await page.setYes('CPB', true, 'Black');
    await page.setYes('YD Post', true, 'Dark Navy');
    await page.setYes('Peach/Brush', true, 'Dark Navy');
    await page.saveGuide();
    await page.set('knitting', 0, 'planType', 'Confirm');
    await page.saveSection('knitting');
    expect(page.toasts.at(-1)).toMatch(/^success:/);
    await page.wait(4000);

    // Dyeing unlocked! Select Unit + ProcessName + PlanType = Confirm and save
    await page.set('dyeing', 0, 'unit', 'EFL');
    await page.set('dyeing', 0, 'processName', 'Solid');
    await page.set('dyeing', 0, 'planType', 'Confirm');
    await page.saveSection('dyeing');
    expect(page.toasts.at(-1)).toMatch(/^success:/);

    const savedAfterDye = page.server.plans.db.orderDates.find((d) => d.orderNo === 'PEND-AUTO-1') as Loose;
    expect(savedAfterDye.dyeing[0]).toMatchObject({ planType: 'Confirm', startDate: '2026-12-14', endDate: '2026-12-22', unit: 'EFL', processName: 'Solid' });
    expect(savedAfterDye.dyeing[1]).toMatchObject({ planType: 'Confirm', startDate: '2026-11-29', endDate: '2026-12-16' });

    // Edit ONLY Delivery Floor and click Save Delivery Floor -> Lock must NOT leak its Pending Auto-Plan dates!
    await page.wait(4000);
    await page.set('deliveryFloor', 0, 'floorPlanType', 'Confirm');
    await page.saveSection('deliveryFloor');
    expect(page.toasts.at(-1)).toMatch(/^success:/);

    const savedAfterFloor = page.server.plans.db.orderDates.find((d) => d.orderNo === 'PEND-AUTO-1') as Loose;
    expect(savedAfterFloor.delivery[0]).toMatchObject({
      floorPlanType: 'Confirm',
      floorStartDate: '2026-12-21',
      floorEndDate: '2026-12-29',
      planType: '',
      startDate: '',
      endDate: '',
    });
  });

  it('auto-fills Pending Dyeing, Floor & Lock rows using Rule 02 All-No days (+7/+7) when all Check Points are No', async () => {
    page = await openGuidePage({ fixture: makePendingMultiColorFixture(), dept: 'knitting' });
    // Tier 5001-12000 (8000 kg): Knit +4/+11 -> Dec 02..Dec 13, Dye (All No Rule 02) +7/+7 -> Dec 09..Dec 20
    expect(page.field('knitting', 0, 'startDate').value).toBe('2026-12-02');
    expect(page.field('knitting', 0, 'endDate').value).toBe('2026-12-13');
    expect(page.field('dyeing', 0, 'startDate').value).toBe('2026-12-09');
    expect(page.field('dyeing', 0, 'endDate').value).toBe('2026-12-20');
    expect(page.field('dyeing', 0, 'planType').value).toBe('');
    expect(page.field('deliveryFloor', 0, 'floorStartDate').value).toBe('2026-12-16');
    expect(page.field('deliveryFloor', 0, 'floorEndDate').value).toBe('2026-12-27');
    expect(page.field('deliveryLock', 0, 'startDate').value).toBe('2026-12-21');
    expect(page.field('deliveryLock', 0, 'endDate').value).toBe('2027-01-01');
  });

  it('applies Rule 02 All-No days (+7/+7 default and customized +10/+10) to Pending Dyeing rows even when Peach/Brush is Yes on tier 1501-5000', async () => {
    const base = makePendingMultiColorFixture({ withYd: false });
    const tierFixture: Fixture = {
      ...base,
      orderNo: '274181',
      orders: [
        {
          ...base.orders[0],
          orderNo: '274181',
          requiredQtyKgs: 2210, // Tier 1501-5000: Knit +4/+7, Floor +7/+7, Lock +12/+12
          yarnDate: '2027-01-07',
          knittingItems: [{ ...base.orders[0].knittingItems![0], Color: 'Ecru', RequiredQtyKgs: 2210 }],
          dyeingItems: [{ ...base.orders[0].dyeingItems![0], Color: 'Ecru', RequiredQtyKgs: 2210 }],
          deliveryItems: [{ ...base.orders[0].deliveryItems![0], Color: 'Ecru', RequiredQtyKgs: 2210 }],
        },
      ],
    };

    page = await openGuidePage({ fixture: tierFixture, dept: 'dyeing' });
    // Tier 1501-5000: Knit = Jan 11..Jan 18; Rule 02 All-No (+7/+7) -> Dye = Jan 18..Jan 25
    expect(page.field('knitting', 0, 'startDate').value).toBe('2027-01-11');
    expect(page.field('knitting', 0, 'endDate').value).toBe('2027-01-18');
    expect(page.field('dyeing', 0, 'startDate').value).toBe('2027-01-18');
    expect(page.field('dyeing', 0, 'endDate').value).toBe('2027-01-25');

    // Setting only Peach/Brush = Yes leaves Dyeing on Rule 02 All-No (+7/+7) while Floor/Lock shift +7 more
    await page.setYes('Peach/Brush', true, 'Ecru');
    expect(page.field('dyeing', 0, 'startDate').value).toBe('2027-01-18');
    expect(page.field('dyeing', 0, 'endDate').value).toBe('2027-01-25');
    expect(page.field('deliveryFloor', 0, 'floorStartDate').value).toBe('2027-02-01');
    expect(page.field('deliveryFloor', 0, 'floorEndDate').value).toBe('2027-02-08');
    page.close();

    // Custom All-No = 10 days configured in Plan Check List
    page = await openGuidePage({
      fixture: tierFixture,
      dept: 'dyeing',
      before: (server) => {
        server.guides.lists.saveDirectly(STANDARD, 'admin', 10);
      },
    });
    expect(page.field('dyeing', 0, 'startDate').value).toBe('2027-01-21'); // Jan 11 + 10
    expect(page.field('dyeing', 0, 'endDate').value).toBe('2027-01-28'); // Jan 18 + 10
  });

  it('never overwrites already-saved plan dates even when Check Point Auto Plan has different dates', async () => {
    const f = makePendingMultiColorFixture();
    f.orderDates = [
      {
        orderNo: 'PEND-AUTO-1',
        knittingStatus: 'Tentative',
        knitting: [
          { itemId: 'k-black', Color: 'Black', yarnDate: '2026-11-28', startDate: '2026-12-10', endDate: '2026-12-20', planType: 'Tentative' },
          { itemId: 'k-navy', Color: 'Dark Navy', yarnDate: '2026-11-28', startDate: '2026-12-11', endDate: '2026-12-21', planType: 'Tentative' },
        ],
        dyeingStatus: 'Pending',
        dyeing: [],
      },
    ];
    page = await openGuidePage({ fixture: f, dept: 'knitting' });
    await page.setYes('Heatset', true, 'Black');

    // Already-saved Knitting keeps its custom saved dates untouched!
    expect(page.field('knitting', 0, 'startDate').value).toBe('2026-12-10');
    expect(page.field('knitting', 0, 'endDate').value).toBe('2026-12-20');
    // Pending Dyeing still receives Check Point Auto Plan dates (+4 Knit + 10 Heatset = Dec 12)!
    expect(page.field('dyeing', 0, 'startDate').value).toBe('2026-12-12');
  });
});
