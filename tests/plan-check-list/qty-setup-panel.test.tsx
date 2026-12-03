// @vitest-environment-options {"url": "http://plan-check-list.test/management/plan-check-list"}
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { QTY_SETUP_DEFAULTS } from '@/features/management/plan-check-list/lib/qty-setup';
import { harnessState } from '../harness/state';
import { ADMIN, EDITOR, PLANNER, PlanCheckListServer, signIn } from './mock-server';

const TOKEN = 'test-token';
let server: PlanCheckListServer;
let confirms: string[];
let answers: boolean[];

async function freshScreen() {
  vi.resetModules();
  const { default: PlanCheckListScreen } = await import('@/features/management/plan-check-list/components/PlanCheckListScreen');
  const guard = await import('@/lib/unsaved-changes');
  return { PlanCheckListScreen, guard };
}

beforeEach(() => {
  server = new PlanCheckListServer().install();
  confirms = [];
  answers = [];
  vi.stubGlobal('confirm', (msg: string) => {
    confirms.push(msg);
    return answers.length > 0 ? Boolean(answers.shift()) : false;
  });
});

afterEach(() => {
  harnessState().fetchHandler = null;
  vi.unstubAllGlobals();
});

describe('Qty Setup tab in Plan Check List', () => {
  it('switches to Qty Setup tab, edits negative Knit-YD Post Start, validates overlaps, and saves', async () => {
    signIn(TOKEN, EDITOR);
    server.addUser(TOKEN, EDITOR);
    const { PlanCheckListScreen, guard } = await freshScreen();
    render(<PlanCheckListScreen />);

    await waitFor(() => expect(screen.getByTestId('plan-check-list-status').textContent).toMatch(/criteri/));
    fireEvent.click(screen.getByRole('tab', { name: 'Qty Setup' }));
    await waitFor(() => expect(screen.getByTestId('qty-setup-status').textContent).toContain('4 tiers'));

    const postStart1 = screen.getByLabelText('Knit-YD Post Start, tier 1') as HTMLInputElement;
    expect(postStart1.value).toBe('-2');
    fireEvent.change(postStart1, { target: { value: '-3' } });
    expect(screen.getByTestId('qty-setup-status').textContent).toContain('Unsaved changes');
    expect(guard.getUnsavedLabels()).toEqual(['Qty Setup']);

    // Overlapping range validation catches overlap before network call
    fireEvent.change(screen.getByLabelText('From kg, tier 2'), { target: { value: '1500' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));
    expect(screen.getByRole('alert').textContent).toContain('overlaps with Row 1');
    expect(server.requests('PUT')).toHaveLength(0);

    // Fix range & save cleanly
    fireEvent.change(screen.getByLabelText('From kg, tier 2'), { target: { value: '1501' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));
    await screen.findByText('Qty Setup saved');
    const puts = server.requests('PUT');
    expect(puts).toHaveLength(1);
    expect((puts[0].body as { items: Array<{ knitYdPostStart: number }> }).items[0].knitYdPostStart).toBe(-3);
  });

  it('handles Add Tier, Delete Tier, 409 Reload, Reset to Standard, and View-Only Viewer mode', async () => {
    signIn(TOKEN, ADMIN);
    server.addUser(TOKEN, ADMIN);
    const { PlanCheckListScreen } = await freshScreen();
    const v1 = render(<PlanCheckListScreen />);
    await waitFor(() => expect(screen.getByTestId('plan-check-list-status').textContent).toMatch(/criteri/));
    fireEvent.click(screen.getByRole('tab', { name: 'Qty Setup' }));
    await waitFor(() => expect(screen.getByTestId('qty-setup-status').textContent).toContain('4 tiers'));

    fireEvent.click(screen.getByRole('button', { name: 'Add Tier' }));
    expect(screen.getByTestId('qty-setup-status').textContent).toContain('5 tiers');
    fireEvent.click(screen.getByLabelText('Delete tier 5'));
    expect(screen.getByTestId('qty-setup-status').textContent).toContain('4 tiers');

    // Modify & get 409 conflict
    fireEvent.change(screen.getByLabelText('Knit Start, tier 1'), { target: { value: '6' } });
    server.saveQtyDirectly(QTY_SETUP_DEFAULTS.map((t) => ({ ...t })), 'other_admin');
    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('Qty Setup was changed by other_admin'));

    // Reset to Standard restores defaults
    answers.push(true);
    fireEvent.click(screen.getByRole('button', { name: 'Reset to Standard' }));
    expect((screen.getByLabelText('Knit Start, tier 1') as HTMLInputElement).value).toBe('4');
    v1.unmount();

    // View-only viewer cannot save Qty Setup
    signIn(TOKEN, PLANNER);
    server.addUser(TOKEN, PLANNER);
    vi.resetModules();
    const { default: QtySetupPanel } = await import('@/features/management/plan-check-list/components/QtySetupPanel');
    render(<QtySetupPanel />);
    await waitFor(() => expect(screen.getByText(/View only: saving Qty Setup/)).toBeTruthy());
  });
});
