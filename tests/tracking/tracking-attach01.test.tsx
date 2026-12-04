import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as XLSX from 'xlsx';
import { signIn } from '../plan-check-list/mock-server';

vi.mock('@/hooks/use-fit-rows', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/hooks/use-fit-rows')>()),
  useFitRows: () => ({ rows: 10, rowHeight: 35 }),
}));

vi.mock('xlsx', async (importOriginal) => {
  const actual = await importOriginal<typeof import('xlsx')>();
  return {
    ...actual,
    writeFile: vi.fn(),
  };
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  localStorage.clear();
  sessionStorage.clear();
});

describe('Attach 01: Plan vs Actual Tracking & Plan Vs Actual Tracking Filter', () => {
  it('renders Criteria multi-select, Plan Date filter, and Attach 01 table columns on Plan vs Actual Tracking, and saves Start/End reasons independently', async () => {
    vi.useFakeTimers({ now: new Date('2026-10-20T06:00:00.000Z'), toFake: ['Date'] });
    signIn('tok-1', { username: 'planner1', role: 'Planner', permissions: {} });

    const requestedUrls: string[] = [];
    const savedBodies: Array<Record<string, unknown>> = [];

    const criteriaOrders = [
      {
        rowId: '272084__Start',
        orderNo: '272084',
        buyer: 'VARNER',
        extProd: 3909,
        extBal: 64,
        criteria: 'Start',
        planDate: '2026-09-13',
        actualDate: '',
        planStart: '2026-09-13',
        planEnd: '2026-10-30',
        actualStart: '',
        actualEnd: '',
        startFailReason: 'Dye + H/set delay',
        startRelatedDept: 'Finishing+ Dye',
        endFailReason: 'Gray wait',
        endRelatedDept: 'Knitting',
        failReason: 'Dye + H/set delay',
        relatedDept: 'Finishing+ Dye',
      },
      {
        rowId: '272084__End',
        orderNo: '272084',
        buyer: 'VARNER',
        extProd: 3909,
        extBal: 64,
        criteria: 'End',
        planDate: '2026-10-30',
        actualDate: '',
        planStart: '2026-09-13',
        planEnd: '2026-10-30',
        actualStart: '',
        actualEnd: '',
        startFailReason: 'Dye + H/set delay',
        startRelatedDept: 'Finishing+ Dye',
        endFailReason: 'Gray wait',
        endRelatedDept: 'Knitting',
        failReason: 'Gray wait',
        relatedDept: 'Knitting',
      },
    ];

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: unknown, init?: RequestInit) => {
        const url = String(input);
        if (url.includes('/api/orders/save-dates')) {
          savedBodies.push(JSON.parse(String(init?.body || '{}')));
          return new Response(JSON.stringify({ ok: true }), { status: 200 });
        }
        requestedUrls.push(url);
        const q = new URL(url).searchParams;
        const crit = q.get('criteria') || 'Start,End';
        const filtered = criteriaOrders.filter((o) => crit.split(',').includes(o.criteria));
        return new Response(
          JSON.stringify({ orders: filtered, total: filtered.length, totalPages: 1, buyers: ['VARNER'] }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      })
    );

    vi.resetModules();
    const { default: TrackingScreen } = await import('@/features/tracking/tracking/components/TrackingScreen');
    await act(async () => {
      render(<TrackingScreen params={Promise.resolve({ dept: 'dyeing' })} />);
    });

    await screen.findByText('Dye + H/set delay');

    const headers = screen.getAllByRole('columnheader').map((th) => th.textContent);
    expect(headers).toEqual([
      'SL',
      'Order / Booking No',
      'Buyer',
      'Dyeing Prod.',
      'Dyeing Bal.',
      'Plan Date',
      'Criteria (Start or End)',
      'Actual Date',
      'Result',
      'Fail Reason',
      'Related Dept.',
    ]);

    expect(requestedUrls[0]).toContain('view=criteria');
    expect(requestedUrls[0]).toContain('criteria=Start%2CEnd');

    const rows = screen.getAllByRole('row');
    expect(within(rows[1]).getByText('Start')).toBeTruthy();
    expect(within(rows[1]).getByText('Fail')).toBeTruthy();
    expect(within(rows[2]).getByText('End')).toBeTruthy();
    expect(within(rows[2]).getByText('—')).toBeTruthy();

    // Update Actual Date on Start row and edit Fail Reason independently
    fireEvent.change(screen.getByLabelText('Actual Date (Start), 272084'), { target: { value: '2026-09-12' } });
    expect(within(screen.getAllByRole('row')[1]).getByText('Pass')).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Fail Reason (Start), 272084'), { target: { value: 'Recovered' } });
    expect((screen.getByLabelText('Fail Reason (End), 272084') as HTMLTextAreaElement).value).toBe('Gray wait');

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Save Actual Tracking/i }));
    });
    expect(savedBodies).toHaveLength(1);
    expect(savedBodies[0]).toMatchObject({
      orderNo: '272084',
      department: 'dyeingActual',
      actualData: {
        actualStart: '2026-09-12',
        actualEnd: '',
        startFailReason: 'Recovered',
        startRelatedDept: 'Finishing+ Dye',
        endFailReason: 'Gray wait',
        endRelatedDept: 'Knitting',
        status: 'Pending',
      },
    });

    // Filter by Criteria = End only + Plan Date range
    fireEvent.click(screen.getByRole('button', { name: 'Criteria filter' }));
    fireEvent.click(screen.getByLabelText('Criteria: Start')); // unchecks Start -> End only
    fireEvent.change(screen.getByLabelText('Plan Date From'), { target: { value: '2026-10-01' } });
    fireEvent.change(screen.getByLabelText('Plan Date To'), { target: { value: '2026-10-31' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Apply Filter' }));
    });

    await waitFor(() => expect(requestedUrls.some((u) => u.includes('criteria=End') && u.includes('planMin=2026-10-01'))).toBe(true));
  });

  it('renders Attach 01 report preview & Excel export on Plan Vs Actual Tracking Filter for all departments', async () => {
    vi.useFakeTimers({ now: new Date('2026-10-20T06:00:00.000Z'), toFake: ['Date'] });
    signIn('tok-2', { username: 'planner1', role: 'Planner', permissions: {} });

    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            planDocs: [
              {
                orderNo: '272118',
                buyer: 'VOGUE SOURCING LIMITED',
                extProd: 11385,
                extBal: 8,
                unit: 'ESL',
                processName: 'YD',
                dyeing: [{ startDate: '2026-09-13', endDate: '2026-10-15' }],
                dyeingActual: {
                  actualStart: '2026-09-12',
                  actualEnd: '2026-10-18',
                  startFailReason: '',
                  startRelatedDept: '',
                  endFailReason: 'Yd delay',
                  endRelatedDept: 'YD',
                },
              },
            ],
            orderMap: {
              '272118': { buyer: 'VOGUE SOURCING LIMITED' },
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      )
    );

    vi.resetModules();
    const { default: TrackingFilterScreen } = await import(
      '@/features/filters/tracking-filter/components/TrackingFilterScreen'
    );
    await act(async () => {
      render(<TrackingFilterScreen params={Promise.resolve({ dept: 'dyeing' })} />);
    });

    await waitFor(() =>
      expect((screen.getByRole('button', { name: /Preview Conformance Analysis/i }) as HTMLButtonElement).disabled).toBe(false)
    );

    fireEvent.change(screen.getByLabelText('From Date'), { target: { value: '2026-09-01' } });
    fireEvent.change(screen.getByLabelText('To Date'), { target: { value: '2026-10-31' } });
    fireEvent.click(screen.getByRole('button', { name: /Preview Conformance Analysis/i }));

    await screen.findByText('Filtered Tracking Results (2 Records)');

    const headers = screen.getAllByRole('columnheader').map((th) => th.textContent);
    expect(headers).toEqual([
      'SL',
      'Order / Booking No',
      'Buyer',
      'Dyeing Prod.',
      'Dyeing Bal.',
      'Plan Date',
      'Criteria (Start or End)',
      'Actual Date',
      'Result',
      'Fail Reason',
      'Related Dept.',
    ]);

    const bodyRows = screen.getAllByRole('row').slice(1);
    expect(within(bodyRows[0]).getByText('Start')).toBeTruthy();
    expect(within(bodyRows[0]).getByText('Pass')).toBeTruthy();
    expect(within(bodyRows[1]).getByText('End')).toBeTruthy();
    expect(within(bodyRows[1]).getByText('Fail')).toBeTruthy();
    expect(within(bodyRows[1]).getByText('Yd delay')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Export Excel \(2\)/i }));
    expect(vi.mocked(XLSX.writeFile)).toHaveBeenCalledTimes(1);

    // Selecting Start only narrows preview cleanly to Start row
    fireEvent.click(screen.getByRole('button', { name: 'Criteria filter' }));
    fireEvent.click(screen.getByLabelText('Criteria: End'));
    fireEvent.click(screen.getByRole('button', { name: /Preview Conformance Analysis/i }));
    await screen.findByText('Filtered Tracking Results (1 Records)');
  });
});
