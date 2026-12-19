import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { dismissDemoGuide, startDemoGuide } from '../lib/demoGuide';
import DemoGuide from './DemoGuide';

const WID = '33333333-3333-3333-3333-333333333333';

afterEach(() => {
  act(() => dismissDemoGuide());
});

describe('DemoGuide', () => {
  it('shows nothing when no demo was started', () => {
    render(<DemoGuide workspaceId={WID} />);
    expect(screen.queryByRole('region', { name: 'Demo guide' })).not.toBeInTheDocument();
  });

  it('shows nothing on a workspace that is not the demo one', () => {
    act(() => startDemoGuide(WID));
    render(<DemoGuide workspaceId="another" />);
    expect(screen.queryByRole('region', { name: 'Demo guide' })).not.toBeInTheDocument();
  });

  it('lists five steps, ticks and unticks them and counts progress', async () => {
    act(() => startDemoGuide(WID));
    render(<DemoGuide workspaceId={WID} />);
    expect(screen.getAllByRole('checkbox')).toHaveLength(5);
    expect(screen.getByText('0 of 5')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('checkbox', { name: /Look at the map/ }));
    expect(screen.getByText('1 of 5')).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: /Look at the map/ })).toHaveAttribute('aria-checked', 'true');

    await userEvent.click(screen.getByRole('checkbox', { name: /Look at the map/ }));
    expect(screen.getByText('0 of 5')).toBeInTheDocument();
  });

  it('folds to its header and closes for good', async () => {
    act(() => startDemoGuide(WID));
    render(<DemoGuide workspaceId={WID} />);

    await userEvent.click(screen.getByRole('button', { name: 'Fold the guide' }));
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Open the guide' }));
    expect(screen.getAllByRole('checkbox')).toHaveLength(5);

    await userEvent.click(screen.getByRole('button', { name: 'Close the guide' }));
    expect(screen.queryByRole('region', { name: 'Demo guide' })).not.toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem('rg.demoGuide')!).dismissed).toBe(true);
  });

  it('keeps progress across a reload', () => {
    localStorage.setItem('rg.demoGuide', JSON.stringify({ workspaceId: WID, done: ['map', 'link'], dismissed: false }));
    render(<DemoGuide workspaceId={WID} />);
    expect(screen.getByText('2 of 5')).toBeInTheDocument();
  });
});
