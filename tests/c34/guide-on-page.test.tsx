import { fireEvent } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { openGuidePage, type GuidePage } from './guide-page';
import { savedOrder } from '../c2/fixtures';
import { fingerprintAllDepts } from '../harness/mock-server';
import { T } from '../golden/scenarios/texts';
import type { Loose } from '../harness/types';
import { STANDARD } from '../plan-check-list/mock-server';
import type { StoredGuide } from '../plan-guide/guide-server';

const ORDER = 'SYN-S1';
const DEPTS = ['yd', 'knitting', 'dyeing', 'finishing', 'delivery'];
const PAGE_ROUTES = ['yd', 'knitting', 'dyeing', 'finishing', 'delivery', 'deliveryfloor', 'deliverylock'];
const PUT = `PUT /api/orders/${ORDER}/plan-guide`;
const SAVE_PLANS = 'POST /api/orders/save-plans';
const GUIDE_SAVED = `success: Planning Guide saved for Order #${ORDER}.`;
const colorPayloads = (firstYes: string[], firstYarn = '2026-10-01') => [
  { colorKey: 'red', color: 'Red', yarnDate: firstYarn, yesIds: firstYes },
];

const cachedGuide = (p: GuidePage, dept: string) =>
  (p.modules.cache.cachedOrderDetails.get(`${dept}_${p.orderNo}`) as { guide?: { version: number; yesIds: string[] } } | undefined)?.guide;
const storedPlan = (p: GuidePage) => p.server.plans.db.orderDates.find((d) => d.orderNo === ORDER);
const allTables = () =>
  Array.from(document.querySelectorAll('[data-plan-table]')).map((table) =>
    Array.from(table.querySelectorAll('tbody tr [data-field]')).map((el) => (el as HTMLInputElement).value)
  );
const lastPut = (p: GuidePage) => p.server.guides.requests('PUT').at(-1);

function detailReply(server: GuidePage['server'], planData: Loose, guide: StoredGuide | null): { status: number; json: Loose } {
  const flags = Object.fromEntries(DEPTS.map((d) => [d, { inLatestFile: true, hasItems: true }]));
  return {
    status: 200,
    json: { order: JSON.parse(JSON.stringify(server.order(ORDER))), planData, fingerprints: fingerprintAllDepts(planData), deptFlags: flags, guide },
  };
}

let page: GuidePage | null = null;
afterEach(() => {
  page?.close();
  page = null;
});

describe('placement, strip and Hide/Unhide', () => {
  it('sits between General Information and the plan sections on every department page', async () => {
    for (const dept of PAGE_ROUTES) {
      page = await openGuidePage({ fixture: savedOrder(), dept });
      const gen = document.querySelector('[data-testid="order-general-info"]') ?? document.querySelector('h2')?.closest('div')?.parentElement;
      const guide = page.card();
      const firstSection = document.querySelector('[data-plan-section]');
      expect(guide).toBeTruthy();
      expect(firstSection).toBeTruthy();
      if (gen && gen.compareDocumentPosition) {
        expect(Boolean(gen.compareDocumentPosition(guide) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true);
      }
      expect(Boolean(guide.compareDocumentPosition(firstSection!) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true);
      expect(page.cardAutoIso('knitStart')).toBe('2026-10-05');
      expect(page.cardAutoIso('dyeStart')).toBe('2026-10-12');
      page.close();
      page = null;
    }
  });

  it('Hide/Unhide like the other parts: remembered per page in the same store, the card body gone while hidden', async () => {
    page = await openGuidePage({ fixture: savedOrder(), dept: 'knitting' });
    const toggle = () => page!.card().querySelector('[data-action="toggle-guide"]') as HTMLButtonElement;
    expect(toggle().getAttribute('aria-label')).toBe('Hide Check Point & Auto Plan');
    expect(toggle().getAttribute('aria-expanded')).toBe('true');
    const bodyId = toggle().getAttribute('aria-controls') as string;
    expect(document.getElementById(bodyId)?.querySelector('[data-guide-table]')).not.toBeNull();

    await page.click(toggle());
    expect(page.card().querySelector('[data-guide-table]')).toBeNull();
    expect([toggle().textContent, toggle().getAttribute('aria-expanded')]).toEqual(['Unhide', 'false']);

    await page.reopen('dyeing');
    expect(page.card().querySelector('[data-guide-table]')).not.toBeNull();

    await page.reopen('knitting');
    expect(page.card().querySelector('[data-guide-table]')).toBeNull();
    await page.click(toggle());
    expect(page.card().querySelector('[data-guide-table]')).not.toBeNull();
  });
});

describe('the guide comes only from the full detail answer', () => {
  it('waits for the details (no T&A from a header), then shows the stored guide of the detail answer', async () => {
    page = await openGuidePage({
      fixture: savedOrder(),
      dept: 'knitting',
      before: (s) => {
        s.plans.scriptNext('detail', { hold: true });
        s.guides.saveDirectly(ORDER, { colorGuides: colorPayloads(['heatset']) }, 'planner9');
      },
    });
    expect(page.card().textContent).toContain("Loading order's Check Point data");
    expect((page.card().querySelector('[data-action="save-guide"]') as HTMLButtonElement).disabled).toBe(true);

    page.server.plans.releaseHeld();
    await page.settle();
    expect(page.cardSelect('Heatset').value).toBe('Yes');
    expect(page.cardAutoIso('dyeStart')).toBe('2026-10-15');
    expect(page.cardAutoIso('dyeEnd')).toBe('2026-10-19');
    expect(page.card().querySelector('[data-testid="guide-saved-by"]')?.textContent).toMatch(/^Saved by planner9, /);
    expect(page.cardPills()).toEqual(['1 Yes']);
    expect(page.saveDataButton().textContent).toBe('Save Data');
  });
});

describe('Save Data with the Planning Guide (SPEC C2 10a)', () => {
  it('guide only: counts in Save Data, sends no save-plans request, saves the guide and changes nothing else (T13)', async () => {
    page = await openGuidePage({ fixture: savedOrder(), dept: 'knitting' });
    expect(page.saveDataButton().disabled).toBe(true);
    const planBefore = storedPlan(page);
    const tablesBefore = allTables();

    await page.setYes('Heatset', true);
    expect(page.cardAutoIso('dyeStart')).toBe('2026-10-15');
    expect(page.cardAutoIso('dyeEnd')).toBe('2026-10-19');
    expect(page.cardPills()).toEqual(['1 Yes', 'Unsaved']);
    expect(page.saveDataButton().textContent).toBe('Save Data (1)');
    expect(page.saveDataButton().disabled).toBe(false);
    expect(page.modules.guard.getUnsavedLabels()).toEqual(['Planning Guide']);

    const from = page.server.log.length;
    await page.saveData();
    expect(page.server.log.slice(from)).toEqual([`GET /api/orders/${ORDER}?fresh=1`, 'GET /api/plan-check-list', 'GET /api/qty-setup', PUT]);
    expect(lastPut(page)?.body).toMatchObject({ colorGuides: colorPayloads(['heatset']) });
    expect(page.toasts).toEqual([GUIDE_SAVED]);
    expect(page.saveDataButton().textContent).toBe('Save Data');
    expect(page.saveDataButton().disabled).toBe(true);
    expect(page.cardPills()).toEqual(['1 Yes']);
    expect(page.modules.guard.getUnsavedLabels()).toEqual([]);
    expect(page.server.guides.guides.get(ORDER)).toMatchObject({
      version: 1,
      yesIds: ['heatset'],
      lead: { startDays: 10, endDays: 7 },
    });

    expect(storedPlan(page)).toEqual(planBefore);
    expect(allTables()).toEqual(tablesBefore);
    expect(page.server.plans.log.filter((r) => r.method !== 'GET')).toEqual([]);
    expect(page.errors).toEqual([]);
  });

  it('anyone who can open the page edits and saves the guide (D12): a Planner, other sections View only', async () => {
    page = await openGuidePage({ fixture: savedOrder(), dept: 'knitting', role: 'planner' });
    expect(page.pills('dyeing')).toContain('View only');
    await page.setYes('CPB', true);
    expect(page.saveDataButton().textContent).toBe('Save Data (1)');
    await page.saveData();
    expect(page.toasts).toEqual([GUIDE_SAVED]);
    expect(page.server.guides.guides.get(ORDER)).toMatchObject({ yesIds: ['cpb'], updatedBy: 'planner1', lead: { startDays: 12, endDays: 9 } });
  });

  it('plans first, then the guide: one save-plans request with the dirty plans only, then the PUT', async () => {
    page = await openGuidePage({ fixture: savedOrder(), dept: 'knitting' });
    await page.set('knitting', 0, 'remarks', 'k');
    await page.setYes('Heatset', true);
    expect(page.saveDataButton().textContent).toBe('Save Data (2)');

    const from = page.server.log.length;
    await page.saveData();
    expect(page.server.log.slice(from)).toEqual([
      SAVE_PLANS,
      `GET /api/orders/${ORDER}?fresh=1`,
      'GET /api/plan-check-list',
      'GET /api/qty-setup',
      PUT,
      `GET /api/orders/${ORDER}?dept=knitting&fresh=1`,
    ]);
    expect(page.toasts).toEqual([`success: ${T.saved(ORDER)}`]);
    expect(page.pills('knitting')).not.toContain('Unsaved');
    expect(page.cardPills()).toEqual(['1 Yes']);
    expect(page.saveDataButton().textContent).toBe('Save Data');
  });

  it('the guide fails after the plans saved: "Plans saved. Planning Guide not saved: <reason>", the guide stays unsaved', async () => {
    page = await openGuidePage({ fixture: savedOrder(), dept: 'knitting' });
    await page.set('knitting', 0, 'remarks', 'k');
    await page.setYes('Heatset', true);
    page.server.guides.scriptNext({ method: 'PUT', status: 500, json: { message: 'Server error while saving the Planning Guide.' } });
    await page.saveData();

    expect(page.toasts.at(-1)).toBe('error: Plans saved. Planning Guide not saved: Server error while saving the Planning Guide.');
    expect(page.pills('knitting')).not.toContain('Unsaved');
    expect(page.cardPills()).toEqual(['1 Yes', 'Unsaved']);
    expect(page.saveDataButton().textContent).toBe('Save Data (1)');

    await page.wait(4000);
    await page.saveData();
    expect(page.toasts.at(-1)).toBe(GUIDE_SAVED);
    expect(page.saveDataButton().textContent).toBe('Save Data');
  });

  it('while a plan save runs, Save Guide and Discard wait; a section Save never sends the guide', async () => {
    page = await openGuidePage({ fixture: savedOrder(), dept: 'knitting' });
    await page.set('knitting', 0, 'remarks', 'k');
    await page.setYes('Heatset', true);
    page.server.plans.scriptNext('saveDates', { hold: true });
    await page.saveSection('knitting');
    const saveGuide = () => page!.card().querySelector('[data-action="save-guide"]') as HTMLButtonElement;
    const discard = () => page!.card().querySelector('[data-action="discard-guide"]') as HTMLButtonElement;
    expect(saveGuide().disabled).toBe(true);
    expect(discard().disabled).toBe(true);
    page.server.plans.releaseHeld();
    await page.settle();
    expect(saveGuide().disabled).toBe(false);
    expect(discard().disabled).toBe(false);
    expect(page.server.guides.requests('PUT')).toEqual([]);
  });

  it('guide edits made while its Save Data PUT runs stay unsaved, and count again', async () => {
    page = await openGuidePage({ fixture: savedOrder(), dept: 'knitting' });
    await page.setYes('Heatset', true);
    const release = page.server.guides.holdNext('PUT');
    fireEvent.click(page.saveDataButton());
    await page.settle();
    expect(page.server.guides.requests('PUT')).toHaveLength(1);
    await page.setCardDate('Yarn Date, Red', '2026-10-05');
    release();
    await page.settle();
    expect(page.server.guides.guides.get(ORDER)).toMatchObject({ version: 1 });
    expect(page.cardInput('Yarn Date, Red').value).toBe('2026-10-05');
    expect(page.cardPills()).toEqual(['1 Yes', 'Unsaved']);
    expect(page.saveDataButton().textContent).toBe('Save Data (1)');
    await page.wait(4000);
    await page.saveData();
    expect(lastPut(page)?.body).toMatchObject({ version: 1, colorGuides: colorPayloads(['heatset'], '2026-10-05') });
    expect(page.saveDataButton().textContent).toBe('Save Data');
  });
});

describe('the detail cache and keep-newest', () => {
  it('the PUT answer goes into all five detail cache keys: another department page paints the saved guide at once', async () => {
    page = await openGuidePage({ fixture: savedOrder(), dept: 'knitting' });
    await page.setYes('Heatset', true);
    await page.saveGuide();
    expect(page.toasts).toEqual([GUIDE_SAVED]);
    expect(DEPTS.map((d) => cachedGuide(page!, d))).toEqual(DEPTS.map(() => expect.objectContaining({ version: 1, yesIds: ['heatset'] })));

    for (const dept of ['dyeing', 'delivery']) {
      page.server.plans.scriptNext('detail', { hold: true });
      await page.reopen(dept);
      expect(page.cardSelect('Heatset').value, dept).toBe('Yes');
      expect(page.cardAutoIso('dyeStart')).toBe('2026-10-15');
      page.server.plans.releaseHeld();
      await page.settle();
    }
  });

  it('keep-newest by guide.version: an older guide never replaces a newer one', async () => {
    let v1: StoredGuide | null = null;
    page = await openGuidePage({
      fixture: savedOrder(),
      dept: 'knitting',
      before: (s) => {
        v1 = s.guides.saveDirectly(ORDER, { colorGuides: colorPayloads(['heatset']) }, 'planner9');
        s.guides.saveDirectly(ORDER, { colorGuides: colorPayloads(['cpb']) }, 'planner9');
      },
    });
    expect([page.cardSelect('Heatset').value, page.cardSelect('CPB').value, page.cardAutoIso('dyeStart')]).toEqual(['No', 'Yes', '2026-10-17']);

    const plan = () => JSON.parse(JSON.stringify(page!.server.plans.db.orderDates[0]));
    page.server.plans.scriptNext('detail', detailReply(page.server, plan(), v1));
    await page.reopen('knitting');
    expect([page.cardSelect('Heatset').value, page.cardSelect('CPB').value]).toEqual(['No', 'Yes']);
    expect(cachedGuide(page, 'knitting')?.version).toBe(2);
  });
});

describe('typing in a plan section does not draw the card (SPEC C2 10c)', () => {
  it('no card render while typing in Knitting or Delivery Lock; a guide edit draws it', async () => {
    const counter = { renders: 0 };
    (globalThis as Loose).__C34_GUIDE_RENDERS__ = counter;
    vi.doMock('@/features/planning/guide/hooks/use-planning-guide', async () => {
      const real = await vi.importActual<typeof import('@/features/planning/guide/hooks/use-planning-guide')>('@/features/planning/guide/hooks/use-planning-guide');
      return {
        ...real,
        usePlanningGuide: (options: Parameters<typeof real.usePlanningGuide>[0]) => {
          (globalThis as Loose).__C34_GUIDE_RENDERS__.renders += 1;
          return real.usePlanningGuide(options);
        },
      };
    });
    try {
      page = await openGuidePage({ fixture: savedOrder(), dept: 'knitting' });
      expect(counter.renders).toBeGreaterThan(0);
      counter.renders = 0;
      for (const value of ['a', 'ab', 'abc']) await page.set('knitting', 0, 'remarks', value);
      for (const value of ['x', 'xy']) await page.set('deliveryLock', 0, 'remarks', value);
      await page.set('dyeing', 0, 'remarks', 'd');
      expect(page.saveDataButton().textContent).toBe('Save Data (3)');
      expect(counter.renders).toBe(0);
      await page.setYes('Heatset', true);
      expect(counter.renders).toBeGreaterThan(0);
      expect(page.saveDataButton().textContent).toBe('Save Data (4)');
    } finally {
      vi.doUnmock('@/features/planning/guide/hooks/use-planning-guide');
    }
  });
});

describe('carry-over checks on the page', () => {
  it('a Plan Check List change holds the save back when lead differs, updates Auto Plan, and then saves', async () => {
    page = await openGuidePage({ fixture: savedOrder(), dept: 'knitting' });
    await page.setYes('Singeing', true);
    expect(page.cardAutoIso('dyeEnd')).toBe('2026-10-19');

    page.server.guides.lists.saveDirectly(
      STANDARD.map((item) => (item.id === 'singeing' ? { ...item, endDays: 9 } : item)),
      'planner9'
    );
    await page.saveData();
    expect(page.toasts.at(-1)).toContain('Booking Qty, Qty Setup, or Plan Check List changed');
    expect(page.server.guides.requests('PUT')).toEqual([]);
    expect(page.cardAutoIso('dyeEnd')).toBe('2026-10-21');
    await page.wait(4000);
    await page.saveData();
    expect(page.toasts.at(-1)).toBe(GUIDE_SAVED);
    expect(page.server.guides.guides.get(ORDER)).toMatchObject({ lead: { startDays: 7, endDays: 9 } });
  });

  it('an order number with "/" and a space: encoded request paths, cache keys by the order number', async () => {
    const orderNo = 'V3T-C34/2 X';
    const f = savedOrder();
    f.orderNo = orderNo;
    f.orders[0].orderNo = orderNo;
    f.orderDates[0].orderNo = orderNo;
    page = await openGuidePage({ fixture: f, dept: 'knitting' });
    expect(page.server.log).toContain('GET /api/orders/V3T-C34%2F2%20X?dept=knitting');
    await page.setYes('Heatset', true);
    const from = page.server.log.length;
    await page.saveData();
    expect(page.server.log.slice(from)).toEqual([
      'GET /api/orders/V3T-C34%2F2%20X?fresh=1',
      'GET /api/plan-check-list',
      'GET /api/qty-setup',
      'PUT /api/orders/V3T-C34%2F2%20X/plan-guide',
    ]);
    expect(page.toasts.at(-1)).toBe(`success: Planning Guide saved for Order #${orderNo}.`);
    expect(page.server.guides.guides.get(orderNo)).toMatchObject({ orderNo, version: 1 });
    expect(DEPTS.map((d) => cachedGuide(page!, d)?.version)).toEqual([1, 1, 1, 1, 1]);
  });
});
