import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { Card } from '../api/types';
import ReproducibilityCard from './ReproducibilityCard';

const compared: Card = {
  status: 'COMPARED',
  verdict: 'PARTLY_REPRODUCED',
  params: { dropout: 0.5, epochs: 400 },
  seed: 42,
  environment: { python: '3.11.9', packages: { numpy: '2.2.6', torch: '2.5.1' } },
  seconds: 12.34,
  fixesUsed: [{ fixId: 'f1', runId: 'r1', description: 'pin numpy' }, { fixId: 'f2', runId: 'r2', description: null }],
  metrics: [
    { metric: 'test_accuracy', reported: 0.95, obtained: 0.94, difference: -0.01, relativeDifference: -0.0105, withinTolerance: true },
    { metric: 'test_loss', reported: 0.1, obtained: 0.2, difference: 0.1, relativeDifference: 1, withinTolerance: false },
  ],
  explanation: 'Loss is higher because of fewer epochs.',
};

describe('reproducibility card', () => {
  it('waits for the first successful run', () => {
    render(<ReproducibilityCard card={null} />);
    expect(screen.getByText('The card appears after the first successful run.')).toBeInTheDocument();
    render(<ReproducibilityCard card={{ status: 'NO_SUCCESSFUL_RUN' }} />);
    expect(screen.getAllByText('The card appears after the first successful run.')).toHaveLength(2);
  });

  it('shows the verdict and a row per metric with the difference', () => {
    render(<ReproducibilityCard card={compared} />);
    const card = screen.getByRole('region', { name: 'Reproducibility card' });
    expect(within(card).getByText('Partly reproduced')).toBeInTheDocument();
    const rows = within(card).getAllByRole('row');
    expect(rows).toHaveLength(3);
    expect(rows[1]).toHaveTextContent('test_accuracy0.950.94-0.01 (-1.1%)');
    expect(rows[2]).toHaveTextContent('test_loss0.10.20.1 (100%)');
    expect(within(card).getByText(/Loss is higher/)).toBeInTheDocument();
  });

  it('lists the environment and the fixes in order', () => {
    render(<ReproducibilityCard card={compared} />);
    expect(screen.getByText('dropout=0.5, epochs=400')).toBeInTheDocument();
    expect(screen.getByText('42')).toBeInTheDocument();
    expect(screen.getByText('3.11.9')).toBeInTheDocument();
    expect(screen.getByText('numpy 2.2.6, torch 2.5.1')).toBeInTheDocument();
    expect(screen.getByText('12.3 s')).toBeInTheDocument();
    expect(screen.getByText('pin numpy -> fix')).toBeInTheDocument();
  });

  it('a run without reported metrics shows the obtained values and its status', () => {
    render(<ReproducibilityCard card={{ status: 'NO_REPORTED_METRICS', obtained: { test_accuracy: 0.93 }, params: {} }} />);
    expect(screen.getByText('No reported metrics')).toBeInTheDocument();
    expect(screen.getByText('test_accuracy=0.93')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.getByText('none needed')).toBeInTheDocument();
    expect(screen.getAllByText('-').length).toBeGreaterThan(0);
  });
});
