// @vitest-environment-options {"url": "http://plan-guide.test/planning/knitting/ORD-271025"}
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { QTY_SETUP_DEFAULTS } from '@/features/management/plan-check-list/lib/qty-setup';
import type { PlanGuide } from '@/features/planning/guide/lib/plan-guide-api';
import type { SaveExtra } from '@/features/planning/guide/hooks/use-planning-guide';
import { harnessState } from '../harness/state';
import { ADMIN, STANDARD, signIn, type Item } from '../plan-check-list/mock-server';
import { GuideServer } from './guide-server';

const TOKEN = 'test-token';
const ORDER_NO = '271025';

const EXAMPLE_ORDER = {
  orderNo: ORDER_NO,
  buyer: 'V3T BUYER',
  requiredQtyKgs: 1326,
  yarnDate: '2026-11-28',
  knittingItems: [
    { itemId: 'k1', Color: 'Black', RequiredQtyKgs: 500 },
    { itemId: 'k2', Color: 'Dark Navy', RequiredQtyKgs: 826 },
  ],
};

type Modules = {
  PlanningGuideCard: typeof import('@/features/planning/guide/components/PlanningGuideCard').default;
  api: typeof import('@/features/planning/guide/lib/plan-guide-api');
  cache: typeof import('@/features/planning/lib/planning-cache');
  guard: typeof import('@/lib/unsaved-changes');
};

async function freshModules(): Promise<Modules> {
  vi.resetModules();
  const { default: PlanningGuideCard } = await import('@/features/planning/guide/components/PlanningGuideCard');
  const api = await import('@/features/planning/guide/lib/plan-guide-api');
  const cache = await import('@/features/planning/lib/planning-cache');
  const guard = await import('@/lib/unsaved-changes');
  return { PlanningGuideCard, api, cache, guard };
}

let server: GuideServer;
let confirms: string[];
let answers: boolean[];
let extras: SaveExtra[];
let toasts: Array<{ message: string; type?: string }>;
let changes: PlanGuide[];

function startServer(list: Item[] = STANDARD, order: Record<string, unknown> = EXAMPLE_ORDER) {
  server = new GuideServer({ list }).install();
  server.addUser(TOKEN, ADMIN);
  server.addOrder(order);
  signIn(TOKEN, ADMIN);
  return server;
}

async function showCard(opts: { order?: Record<string, unknown> | null; guide?: unknown; orderNo?: string } = {}) {
  const m = await freshModules();
  const orderNo = opts.orderNo ?? ORDER_NO;
  const order = opts.order === undefined ? EXAMPLE_ORDER : opts.order;
  const renderCard = (o: Record<string, unknown> | null, g: unknown) => (
    <m.PlanningGuideCard
      orderNo={orderNo}
      order={o}
      guide={g}
      onSaveExtraChange={(e) => extras.push(e)}
      onGuideChange={(gNext) => changes.push(gNext)}
      onToast={(message, type) => toasts.push({ message, type })}
    />
  );
  const view = render(renderCard(order, opts.guide ?? null));
  await waitFor(() => expect(screen.getByTestId('guide-saved-by')).toBeTruthy());
  if (order) {
    await waitFor(() => expect(screen.queryByTestId('check-point-table') || screen.queryByRole('alert')).toBeTruthy());
  }
  return {
    m,
    ...view,
    rerenderGuide: (next: { order?: Record<string, unknown> | null; guide?: unknown }) =>
      view.rerender(renderCard(next.order === undefined ? order : next.order, next.guide === undefined ? (opts.guide ?? null) : next.guide)),
  };
}

const select = (criterion: string, color = 'Black') => screen.getByLabelText(`${criterion}, ${color}`) as HTMLSelectElement;
const yarnInput = (color = 'Black') => screen.getByLabelText(`Yarn Date, ${color}`) as HTMLInputElement;
const autoCell = (colorKey: string, fieldKey: string) =>
  document.querySelector(`[data-auto-cell="${colorKey}:${fieldKey}"]`)?.getAttribute('data-iso') ?? '';
const saveButton = () => document.querySelector('[data-action="save-guide"]') as HTMLButtonElement;
const setYes = (criterion: string, yes: boolean, color = 'Black') =>
  fireEvent.change(select(criterion, color), { target: { value: yes ? 'Yes' : 'No' } });

beforeEach(() => {
  confirms = [];
  answers = [];
  extras = [];
  toasts = [];
  changes = [];
  vi.stubGlobal('confirm', (msg: string) => {
    confirms.push(msg);
    return answers.length > 0 ? Boolean(answers.shift()) : false;
  });
});

afterEach(() => {
  harnessState().fetchHandler = null;
  vi.unstubAllGlobals();
});

describe('Color-wise Check Point & Auto Plan By Setup & Check Point', () => {
  it('renders Booking Qty, matched tier, per-color Check Point rows, and Rules 01.1-05 live Auto Plan', async () => {
    startServer();
    const { m } = await showCard();

    expect(screen.getByTestId('guide-booking-qty').textContent).toBe('Qty: 1,326 kg');
    expect(screen.getByTestId('guide-qty-tier').textContent).toBe('Tier: 0–1,500 kg');
    expect(screen.getByTestId('guide-yes-count').textContent).toBe('0 Yes');
    expect(screen.getByTestId('guide-saved-by').textContent).toBe('Not saved yet');
    expect(yarnInput('Black').value).toBe('2026-11-28');
    expect(yarnInput('Dark Navy').value).toBe('2026-11-28');
    expect(m.guard.getUnsavedLabels()).toEqual([]);

    // Baseline Rule 01.1 (all Check Points No): Knit +4/+4, Dye +7/+7 (All Criteria No Rule 02), Floor +7/+7, Lock +12/+12
    expect(autoCell('black', 'ydStart')).toBe('');
    expect(autoCell('black', 'knitStart')).toBe('2026-12-02');
    expect(autoCell('black', 'knitEnd')).toBe('2026-12-06');
    expect(autoCell('black', 'dyeStart')).toBe('2026-12-09');
    expect(autoCell('black', 'dyeEnd')).toBe('2026-12-13');
    expect(autoCell('black', 'floorStart')).toBe('2026-12-16');
    expect(autoCell('black', 'lockStart')).toBe('2026-12-21');

    // Black: Heatset (10/7) + CPB (12/9) + Mercerized (11/9) => Dye +12/+9 (Peach/Brush = No)
    setYes('Heatset', true, 'Black');
    setYes('CPB', true, 'Black');
    setYes('Mercerized', true, 'Black');
    expect(autoCell('black', 'dyeStart')).toBe('2026-12-14'); // Dec 02 + 12
    expect(autoCell('black', 'dyeEnd')).toBe('2026-12-15'); // Dec 06 + 9
    expect(autoCell('black', 'floorStart')).toBe('2026-12-21'); // Dec 14 + 7
    expect(autoCell('black', 'lockStart')).toBe('2026-12-26'); // Dec 14 + 12

    // Dark Navy: YD Post (7/4) + Peach/Brush (7/7) -> Rule 01.2 Knit-YD Post (-2/10), Rule 05 YD Post (8/15), Peach/Brush only on Floor/Lock!
    setYes('YD Post', true, 'Dark Navy');
    setYes('Peach/Brush', true, 'Dark Navy');
    expect(autoCell('dark navy', 'ydStart')).toBe('2026-12-06'); // Nov 28 + 8
    expect(autoCell('dark navy', 'ydEnd')).toBe('2026-12-21'); // Dec 06 + 15
    expect(autoCell('dark navy', 'knitStart')).toBe('2026-11-26'); // Nov 28 - 2 (before Yarn Date!)
    expect(autoCell('dark navy', 'knitEnd')).toBe('2026-12-06'); // Nov 26 + 10
    expect(autoCell('dark navy', 'dyeStart')).toBe('2026-12-03'); // Nov 26 + 7 (YD Post only; Peach/Brush excluded!)
    expect(autoCell('dark navy', 'dyeEnd')).toBe('2026-12-10'); // Dec 06 + 4
    expect(autoCell('dark navy', 'floorStart')).toBe('2026-12-17'); // Dec 03 + 7 + 7 Peach/Brush
    expect(autoCell('dark navy', 'lockStart')).toBe('2026-12-22'); // Dec 03 + 12 + 7 Peach/Brush

    expect(screen.getByTestId('guide-yes-count').textContent).toBe('5 Yes');
    expect(m.guard.getUnsavedLabels()).toEqual(['Planning Guide']);
  });

  it('Copy 1st Row to All copies Yarn Date and Active Yes choices to sibling colors', async () => {
    startServer();
    await showCard();
    fireEvent.change(yarnInput('Black'), { target: { value: '2026-12-01' } });
    setYes('Heatset', true, 'Black');
    fireEvent.click(screen.getByRole('button', { name: /Copy 1st Row to All/i }));
    expect(yarnInput('Dark Navy').value).toBe('2026-12-01');
    expect(select('Heatset', 'Dark Navy').value).toBe('Yes');
  });

  it('shows clear warnings when Booking Qty is missing or exceeds configured tiers', async () => {
    startServer(STANDARD, { orderNo: ORDER_NO, buyer: 'V3T' });
    const v1 = await showCard({ order: { orderNo: ORDER_NO, buyer: 'V3T' } });
    expect(screen.getByTestId('guide-booking-qty').textContent).toBe('Booking Qty missing');
    expect(autoCell('_default', 'knitStart')).toBe('');
    v1.unmount();

    const bigOrder = { orderNo: ORDER_NO, buyer: 'V3T', requiredQtyKgs: 999999, yarnDate: '2026-11-28' };
    startServer(STANDARD, bigOrder);
    await showCard({ order: bigOrder });
    expect(screen.getByTestId('guide-qty-tier').textContent).toContain('No Qty Setup tier');
    expect(autoCell('_default', 'knitStart')).toBe('');
  });
});

describe('Save, Discard, 409 Conflict, Config-Change Guard, Legacy & Error Handling', () => {
  it('saves colorGuides to PUT plan-guide and populates all 5 detail cache keys', async () => {
    startServer();
    const { m } = await showCard();
    const depts = ['yd', 'knitting', 'dyeing', 'finishing', 'delivery'];
    for (const d of depts) m.cache.setPrecachedOrderDetail(d, ORDER_NO, { order: EXAMPLE_ORDER, planData: null });

    setYes('Heatset', true, 'Black');
    setYes('YD Pre', true, 'Dark Navy');

    fireEvent.click(saveButton());
    await waitFor(() => expect(toasts.at(-1)?.message).toBe(`Planning Guide saved for Order #${ORDER_NO}.`));
    const put = server.requests('PUT')[0];
    expect(put.body).toEqual({
      colorGuides: [
        { colorKey: 'black', color: 'Black', yarnDate: '2026-11-28', yesIds: ['heatset'] },
        { colorKey: 'dark navy', color: 'Dark Navy', yarnDate: '2026-11-28', yesIds: ['yd_pre'] },
      ],
    });
    expect(changes).toHaveLength(1);
    expect(screen.getByTestId('guide-saved-by').textContent).toMatch(/^Saved by admin,/);
    for (const d of depts) {
      expect((m.cache.cachedOrderDetails.get(`${d}_${ORDER_NO}`) as { guide?: PlanGuide }).guide?.version).toBe(1);
    }
  });

  it('Discard asks first, Conflict 409 Reloads latest version, and Config Changes hold save safely', async () => {
    startServer();
    await showCard();
    setYes('CPB', true, 'Black');

    answers.push(false);
    fireEvent.click(screen.getByRole('button', { name: /Discard/i }));
    expect(confirms[0]).toBe('Discard the unsaved changes in Planning Guide?');
    expect(select('CPB', 'Black').value).toBe('Yes');

    answers.push(true);
    fireEvent.click(screen.getByRole('button', { name: /Discard/i }));
    expect(select('CPB', 'Black').value).toBe('No');

    // Save check detects Qty Setup change before PUT
    setYes('Heatset', true, 'Black');
    server.lists.saveQtyDirectly(
      QTY_SETUP_DEFAULTS.map((t, i) => (i === 0 ? { ...t, knitStart: 6 } : { ...t })),
      'other'
    );
    fireEvent.click(saveButton());
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('Booking Qty, Qty Setup, or Plan Check List changed'));
    expect(server.requests('PUT')).toHaveLength(0);
    expect(autoCell('black', 'knitStart')).toBe('2026-12-04'); // Updated immediately to +6d!

    // Now save succeeds, then simulate 409 conflict
    fireEvent.click(saveButton());
    await waitFor(() => expect(server.guides.get(ORDER_NO)?.version).toBe(1));

    server.saveDirectly(
      ORDER_NO,
      {
        colorGuides: [
          { colorKey: 'black', color: 'Black', yarnDate: '2026-11-28', yesIds: ['singeing'] },
          { colorKey: 'dark navy', color: 'Dark Navy', yarnDate: '2026-11-28', yesIds: [] },
        ],
      },
      'planner9'
    );
    setYes('CPB', true, 'Black');
    fireEvent.click(saveButton());
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('was changed by planner9'));

    answers.push(true);
    fireEvent.click(within(screen.getByRole('alert')).getByRole('button', { name: 'Reload' }));
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
    expect(select('Singeing', 'Black').value).toBe('Yes');
    expect(select('CPB', 'Black').value).toBe('No');
  });

  it('hydrates legacy orderplanguides cleanly and keeps React.memo + SSR hydration safety', async () => {
    startServer();
    const legacy = server.saveDirectly(
      ORDER_NO,
      {
        yesIds: ['heatset'],
        dates: {
          ydStart: '2026-11-28',
          ydEnd: '',
          knitStart: '2026-12-02',
          knitEnd: '2026-12-06',
          dyeStart: '2026-12-12',
          dyeEnd: '2026-12-13',
          floorStart: '2026-12-19',
          floorEnd: '2026-12-20',
          lockStart: '',
          lockEnd: '',
        },
      },
      'legacy_user'
    );
    const view = await showCard({ guide: legacy });
    expect(select('Heatset', 'Black').value).toBe('Yes');
    expect(select('Heatset', 'Dark Navy').value).toBe('Yes');
    expect(screen.queryByText('Unsaved')).toBeNull();
    expect(view.m.guard.getUnsavedLabels()).toEqual([]);
    expect((view.m.PlanningGuideCard as unknown as { $$typeof: symbol }).$$typeof).toBe(Symbol.for('react.memo'));
    view.unmount();

    // When Check Point Setup updates All Criteria No days, save preflight catches it & live dates recalculate
    startServer();
    await showCard();
    expect(autoCell('black', 'dyeStart')).toBe('2026-12-09'); // Dec 02 + 7
    server.lists.saveDirectly(STANDARD, 'admin', 11);
    fireEvent.click(saveButton());
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('Booking Qty, Qty Setup, or Plan Check List changed'));
    expect(autoCell('black', 'dyeStart')).toBe('2026-12-13'); // Dec 02 + 11
    expect(autoCell('black', 'dyeEnd')).toBe('2026-12-17'); // Dec 06 + 11

    const m = await freshModules();
    const { renderToString } = await import('react-dom/server');
    const { hydrateRoot } = await import('react-dom/client');
    const element = <m.PlanningGuideCard orderNo={ORDER_NO} order={EXAMPLE_ORDER} guide={null} />;
    const html = renderToString(element);
    const host = document.createElement('div');
    host.innerHTML = html;
    document.body.appendChild(host);
    const hydrationErrors: unknown[] = [];
    let root: ReturnType<typeof hydrateRoot> | undefined;
    await act(async () => {
      root = hydrateRoot(host, element, { onRecoverableError: (err) => hydrationErrors.push(err) });
    });
    expect(hydrationErrors).toEqual([]);
    act(() => root?.unmount());
    host.remove();
  });
});
