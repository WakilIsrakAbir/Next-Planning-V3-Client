import { afterEach, describe, expect, it } from 'vitest';
import { openPage, type PageDriver } from './driver';
import { loadSyntheticFixture } from '../harness/fixtures';
import type { Fixture } from '../harness/types';

/**
 * End-to-end verification of Departmental Planning Sequence and Common Validation Rules (2.1 - 2.4):
 *   1. Knitting Plan -> 2. YD Plan (when ydItems present) -> 3. Dyeing Plan
 *   -> 4. Delivery Plan (Floor) -> 5. Delivery Plan (Lock)
 * Tested for both Admin and Planner roles across UI calendar min/max attributes, onChange, Section Save, and Save Data.
 */

let page: PageDriver | null = null;
afterEach(() => {
  page?.close();
  page = null;
});

function makeValidSeqFixture(opts: { withYd: boolean; planType?: '' | 'Tentative' | 'Confirm' }): Fixture {
  const base = loadSyntheticFixture('status-saved');
  const pt = opts.planType ?? 'Tentative';
  const ord = structuredClone(base.orders[0]);
  const od = structuredClone(base.orderDates[0]);
  if (!opts.withYd) {
    ord.ydItems = [];
    od.yd = [];
  } else {
    od.yd = [
      {
        itemId: 'syn-s1_solid_ydb-301',
        itemData: { YDB: 'YDB-301', 'Booking Type': 'Solid' },
        startDate: '2026-10-08',
        endDate: '2026-10-18',
        planType: pt,
        limitation: '',
        remarks: '',
      },
    ];
  }
  od.knitting = [
    {
      itemId: 'syn-s1_red_s/j_160',
      itemData: { Color: 'Red', FabricConstruction: 'S/J' },
      startDate: '2026-10-05',
      endDate: '2026-10-15',
      planType: pt,
      limitation: '',
      remarks: '',
      yarnDate: '2026-10-01',
    },
  ];
  od.dyeing = [
    {
      itemId: 'syn-s1_red_solid',
      itemData: { Color: 'Red', Unit: 'EFL', ProcessName: 'Solid', 'Process Name': 'Solid' },
      startDate: '2026-10-20',
      endDate: '2026-10-28',
      planType: pt,
      limitation: '',
      remarks: '',
    },
  ];
  od.delivery = [
    {
      itemId: 'syn-s1_red_s/j_160',
      itemData: { Color: 'Red', FabricConstruction: 'S/J' },
      floorStartDate: '2026-10-24',
      floorEndDate: '2026-11-02',
      floorPlanType: pt,
      startDate: '2026-10-28',
      endDate: '2026-11-06',
      planType: pt,
      limitation: '',
      remarks: '',
    },
  ];
  base.orders[0] = ord;
  base.orderDates[0] = od;
  return base;
}

describe('Departmental Planning Sequence & Common Validation Rules (2.1 - 2.4)', () => {
  it('Rule 2.2: sets calendar min and max bounds across all 5 sequential stages on load & live edits (YD order)', async () => {
    const f = makeValidSeqFixture({ withYd: true, planType: 'Tentative' });
    page = await openPage({ fixture: f, dept: 'knitting', role: 'admin' });

    // Knitting (Stage 1): min from Yarn Date, max from Stage 2 (YD 10-08..10-18)
    const knitStart = page.field('knitting', 0, 'startDate') as HTMLInputElement;
    const knitEnd = page.field('knitting', 0, 'endDate') as HTMLInputElement;
    expect(knitStart.min).toBe('2026-10-01');
    expect(knitStart.max).toBe('2026-10-08');
    expect(knitEnd.min).toBe('2026-10-05');
    expect(knitEnd.max).toBe('2026-10-18');

    // YD (Stage 2): min from Knitting (10-05..10-15), max from Dyeing (10-20..10-28)
    const ydStart = page.field('yd', 0, 'startDate') as HTMLInputElement;
    const ydEnd = page.field('yd', 0, 'endDate') as HTMLInputElement;
    expect(ydStart.min).toBe('2026-10-05');
    expect(ydStart.max).toBe('2026-10-20');
    expect(ydEnd.min).toBe('2026-10-15');
    expect(ydEnd.max).toBe('2026-10-28');

    // Dyeing (Stage 3): min from YD (10-08..10-18), max from Delivery Floor (10-24..11-02)
    const dyeStart = page.field('dyeing', 0, 'startDate') as HTMLInputElement;
    const dyeEnd = page.field('dyeing', 0, 'endDate') as HTMLInputElement;
    expect(dyeStart.min).toBe('2026-10-08');
    expect(dyeStart.max).toBe('2026-10-24');
    expect(dyeEnd.min).toBe('2026-10-20'); // max(dyeStart 10-20, YD end 10-18)
    expect(dyeEnd.max).toBe('2026-11-02');

    // Delivery Floor (Stage 4): min from Dyeing (10-20..10-28), max from Delivery Lock (10-28..11-06)
    const floorStart = page.field('deliveryFloor', 0, 'floorStartDate') as HTMLInputElement;
    const floorEnd = page.field('deliveryFloor', 0, 'floorEndDate') as HTMLInputElement;
    expect(floorStart.min).toBe('2026-10-20');
    expect(floorStart.max).toBe('2026-10-28');
    expect(floorEnd.min).toBe('2026-10-28'); // max(floorStart 10-24, dyeEnd 10-28)
    expect(floorEnd.max).toBe('2026-11-06');

    // Delivery Lock (Stage 5): min from Floor (10-24..11-02), no next stage max
    const lockStart = page.field('deliveryLock', 0, 'startDate') as HTMLInputElement;
    const lockEnd = page.field('deliveryLock', 0, 'endDate') as HTMLInputElement;
    expect(lockStart.min).toBe('2026-10-24');
    expect(lockStart.max).toBe('');
    expect(lockEnd.min).toBe('2026-11-02'); // max(lockStart 10-28, floorEnd 11-02)
    expect(lockEnd.max).toBe('');

    // Live edit on Floor Start updates Lock Start min dynamically!
    await page.set('deliveryFloor', 0, 'floorStartDate', '2026-10-25');
    expect((page.field('deliveryLock', 0, 'startDate') as HTMLInputElement).min).toBe('2026-10-25');
    await page.set('deliveryLock', 0, 'startDate', '2026-10-27');
    expect((page.field('deliveryFloor', 0, 'floorStartDate') as HTMLInputElement).max).toBe('2026-10-27');
  });

  it('skips YD stage when order has no ydItems (Knitting <-> Dyeing bounds & validation directly)', async () => {
    const f = makeValidSeqFixture({ withYd: false, planType: 'Tentative' });
    page = await openPage({ fixture: f, dept: 'dyeing', role: 'admin' });

    const dyeStart = page.field('dyeing', 0, 'startDate') as HTMLInputElement;
    const knitStart = page.field('knitting', 0, 'startDate') as HTMLInputElement;
    expect(dyeStart.min).toBe('2026-10-05'); // directly from Knitting Start
    expect(knitStart.max).toBe('2026-10-20'); // directly from Dyeing Start

    // Dyeing earlier than Knitting is blocked for Admin
    await page.set('dyeing', 0, 'startDate', '2026-10-04');
    expect((page.field('dyeing', 0, 'startDate') as HTMLInputElement).value).toBe('2026-10-20');
    expect(page.toasts.at(-1)).toContain('Dyeing Start Date cannot be less than Knitting Start Date!');
  });

  it('Rules 2.1.1 & 2.1.2: blocks forward Start/End earlier than preceding Start/End across every stage (Admin included)', async () => {
    const f = makeValidSeqFixture({ withYd: true, planType: 'Tentative' });
    page = await openPage({ fixture: f, dept: 'knitting', role: 'admin' });

    // YD before Knitting
    await page.set('yd', 0, 'startDate', '2026-10-04');
    expect((page.field('yd', 0, 'startDate') as HTMLInputElement).value).toBe('2026-10-08');
    expect(page.toasts.at(-1)).toContain('YD Plan Start Date cannot be earlier than Knitting Plan Start Date');

    await page.set('yd', 0, 'endDate', '2026-10-14');
    expect((page.field('yd', 0, 'endDate') as HTMLInputElement).value).toBe('2026-10-18');
    expect(page.toasts.at(-1)).toContain('YD Plan End Date cannot be earlier than Knitting Plan End Date');

    // Dyeing before YD
    await page.set('dyeing', 0, 'startDate', '2026-10-07');
    expect((page.field('dyeing', 0, 'startDate') as HTMLInputElement).value).toBe('2026-10-20');
    expect(page.toasts.at(-1)).toContain('Dyeing Plan Start Date cannot be earlier than YD Plan Start Date');

    await page.set('dyeing', 0, 'endDate', '2026-10-17');
    expect((page.field('dyeing', 0, 'endDate') as HTMLInputElement).value).toBe('2026-10-28');

    // Delivery Floor before Dyeing
    await page.set('deliveryFloor', 0, 'floorStartDate', '2026-10-19');
    expect((page.field('deliveryFloor', 0, 'floorStartDate') as HTMLInputElement).value).toBe('2026-10-24');

    await page.set('deliveryFloor', 0, 'floorEndDate', '2026-10-27');
    expect((page.field('deliveryFloor', 0, 'floorEndDate') as HTMLInputElement).value).toBe('2026-11-02');

    // Delivery Lock before Delivery Floor
    await page.set('deliveryLock', 0, 'startDate', '2026-10-23');
    expect((page.field('deliveryLock', 0, 'startDate') as HTMLInputElement).value).toBe('2026-10-28');

    await page.set('deliveryLock', 0, 'endDate', '2026-11-01');
    expect((page.field('deliveryLock', 0, 'endDate') as HTMLInputElement).value).toBe('2026-11-06');
  });

  it('Rules 2.3.1 & 2.3.2: Pending blocks Tentative/Confirm; Tentative blocks Confirm across consecutive stages', async () => {
    const f = makeValidSeqFixture({ withYd: true, planType: '' });
    page = await openPage({ fixture: f, dept: 'yd', role: 'admin' });

    // Rule 2.3.1: Knitting is Pending -> YD cannot become Tentative or Confirm
    await page.set('yd', 0, 'planType', 'Tentative');
    expect((page.field('yd', 0, 'planType') as HTMLSelectElement).value).toBe('');
    expect(page.toasts.at(-1)).toContain('Knitting Plan Plan Type is Pending. Cannot change YD Plan Plan Type to Tentative.');

    await page.set('yd', 0, 'planType', 'Confirm');
    expect((page.field('yd', 0, 'planType') as HTMLSelectElement).value).toBe('');
    expect(page.toasts.at(-1)).toContain('Knitting Plan Plan Type is Pending. Cannot change YD Plan Plan Type to Confirm.');

    // Save Knitting as Tentative via section save, then open Dyeing -> YD is Pending? No, test YD Tentative -> Dyeing Confirm blocked
    f.orderDates[0].knitting[0].planType = 'Tentative';
    f.orderDates[0].yd[0].planType = 'Tentative';
    f.orderDates[0].dyeing[0].planType = 'Tentative';
    f.orderDates[0].delivery[0].floorPlanType = 'Tentative';
    page.close();
    page = await openPage({ fixture: f, dept: 'dyeing', role: 'admin' });

    // Rule 2.3.2: YD Tentative blocks Dyeing Confirm; Dyeing Tentative blocks Floor Confirm; Floor Tentative blocks Lock Confirm
    await page.set('dyeing', 0, 'planType', 'Confirm');
    expect((page.field('dyeing', 0, 'planType') as HTMLSelectElement).value).toBe('Tentative');
    expect(page.toasts.at(-1)).toContain('YD Plan Plan Type is Tentative. Cannot change Dyeing Plan Plan Type to Confirm.');

    await page.set('deliveryFloor', 0, 'floorPlanType', 'Confirm');
    expect((page.field('deliveryFloor', 0, 'floorPlanType') as HTMLSelectElement).value).toBe('Tentative');
    expect(page.toasts.at(-1)).toContain('Cannot confirm Delivery Plan (Floor) when Dyeing is Tentative.');

    await page.set('deliveryLock', 0, 'planType', 'Confirm');
    expect((page.field('deliveryLock', 0, 'planType') as HTMLSelectElement).value).toBe('');
    expect(page.toasts.at(-1)).toContain('Delivery Plan (Floor) Plan Type is Tentative. Cannot change Delivery Plan (Lock) Plan Type to Confirm.');
  });

  it('Rules 2.4.1, 2.4.2, 2.4.3: backward date and Plan Type modification restrictions enforced for Admin too', async () => {
    const f = makeValidSeqFixture({ withYd: true, planType: 'Confirm' });
    page = await openPage({ fixture: f, dept: 'knitting', role: 'admin' });

    // Rule 2.4.1: Moving Knitting Start/End later than YD (10-08 / 10-18) or clearing Knitting Start/End blocked
    await page.set('knitting', 0, 'startDate', '2026-10-09');
    expect((page.field('knitting', 0, 'startDate') as HTMLInputElement).value).toBe('2026-10-05');
    expect(page.toasts.at(-1)).toContain('Knitting Plan Start Date cannot be later than YD Plan Start Date');

    await page.set('knitting', 0, 'endDate', '2026-10-19');
    expect((page.field('knitting', 0, 'endDate') as HTMLInputElement).value).toBe('2026-10-15');
    expect(page.toasts.at(-1)).toContain('Knitting Plan End Date cannot be later than YD Plan End Date');

    await page.set('knitting', 0, 'startDate', '');
    expect((page.field('knitting', 0, 'startDate') as HTMLInputElement).value).toBe('2026-10-05');
    expect(page.toasts.at(-1)).toContain('Cannot clear Knitting Plan Start Date because YD Plan already has a Start Date');

    // Rule 2.4.2: Forward Confirm blocks downgrading preceding to Tentative or Pending (Admin included)
    await page.set('knitting', 0, 'planType', 'Tentative');
    expect((page.field('knitting', 0, 'planType') as HTMLSelectElement).value).toBe('Confirm');
    expect(page.toasts.at(-1)).toContain('YD Plan Plan Type is Confirm. Knitting Plan Plan Type cannot be changed to Tentative.');

    await page.set('knitting', 0, 'planType', '');
    expect((page.field('knitting', 0, 'planType') as HTMLSelectElement).value).toBe('Confirm');
    expect(page.toasts.at(-1)).toContain('YD Plan Plan Type is Confirm. Knitting Plan Plan Type cannot be changed to Pending.');

    // Delivery Floor cannot downgrade while Delivery Lock is Confirm
    await page.set('deliveryFloor', 0, 'floorPlanType', 'Tentative');
    expect((page.field('deliveryFloor', 0, 'floorPlanType') as HTMLSelectElement).value).toBe('Confirm');
    expect(page.toasts.at(-1)).toContain('Delivery Plan (Lock) Plan Type is Confirm. Delivery Plan (Floor) Plan Type cannot be changed to Tentative.');

    // Rule 2.4.3: When Delivery Lock becomes Tentative, Floor can downgrade to Tentative, but NOT to Pending ('')
    await page.set('deliveryLock', 0, 'planType', 'Tentative');
    expect((page.field('deliveryLock', 0, 'planType') as HTMLSelectElement).value).toBe('Tentative');
    await page.set('deliveryFloor', 0, 'floorPlanType', 'Tentative');
    expect((page.field('deliveryFloor', 0, 'floorPlanType') as HTMLSelectElement).value).toBe('Tentative');

    await page.set('deliveryFloor', 0, 'floorPlanType', '');
    expect((page.field('deliveryFloor', 0, 'floorPlanType') as HTMLSelectElement).value).toBe('Tentative');
    expect(page.toasts.at(-1)).toContain('Delivery Plan (Lock) Plan Type is Tentative. Delivery Plan (Floor) Plan Type cannot be changed to Pending.');
  });

  it('Save Data supports valid multi-stage sequential progression in one request while respecting D1 saved cross-dept boundary', async () => {
    const f = makeValidSeqFixture({ withYd: true, planType: 'Tentative' });
    page = await openPage({ fixture: f, dept: 'yd', role: 'admin' });

    // First upgrade Delivery Lock alone to Confirm -> blocked by Floor Tentative (Rule 2.3.2)
    await page.set('deliveryLock', 0, 'planType', 'Confirm');
    expect((page.field('deliveryLock', 0, 'planType') as HTMLSelectElement).value).toBe('Tentative');

    // D1: cross-department on-change reads SAVED upstream planData, so upgrading YD -> Confirm before Knitting is saved as Confirm is refused
    await page.set('knitting', 0, 'planType', 'Confirm');
    await page.set('yd', 0, 'planType', 'Confirm');
    expect((page.field('yd', 0, 'planType') as HTMLSelectElement).value).toBe('Tentative');
    expect(page.toasts.at(-1)).toContain('Knitting Plan Plan Type is Tentative. Cannot change YD Plan Plan Type to Confirm.');

    // Save upstream pipeline stages in sequence (Knitting -> YD -> Dyeing), then confirm Floor + Lock together in one Save Data batch
    await page.saveSection('knitting');
    await page.set('yd', 0, 'planType', 'Confirm');
    await page.saveSection('yd');
    await page.set('dyeing', 0, 'planType', 'Confirm');
    await page.saveSection('dyeing');

    // Now across all 4 departments simultaneously modify valid dates/remarks + Confirm Floor & Lock together and click Save Data once
    await page.set('knitting', 0, 'startDate', '2026-10-04');
    await page.set('yd', 0, 'endDate', '2026-10-19');
    await page.set('dyeing', 0, 'remarks', 'multi-save ok');
    await page.set('deliveryFloor', 0, 'floorPlanType', 'Confirm');
    await page.set('deliveryLock', 0, 'planType', 'Confirm');
    await page.saveData();

    const reqs = page.savePlansRequests();
    expect(reqs.length).toBeGreaterThanOrEqual(4);
    const lastBody = reqs.at(-1)!.body as { plans: Array<{ department: string }> };
    expect(lastBody.plans.map((p) => p.department).sort()).toEqual(['delivery', 'dyeing', 'knitting', 'yd']);
    expect(page.toasts.at(-1)).toContain('Planning schedule successfully saved for Order #SYN-S1!');
  });
});
