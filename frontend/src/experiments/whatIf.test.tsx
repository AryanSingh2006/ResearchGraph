import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { DROPOUT_SPECS } from '../test/fixtures';
import WhatIfBar from './WhatIfBar';
import { changedParams, checkParams } from './whatIf';

describe('what-if checks', () => {
  it('applies the schema: range, whole numbers, numbers', () => {
    expect(checkParams(DROPOUT_SPECS, { dropout: '0.2', epochs: '400' })).toEqual({});
    expect(checkParams(DROPOUT_SPECS, { dropout: '5', epochs: '40.5' })).toEqual({
      dropout: 'must be from 0 to 0.9', epochs: 'must be a whole number',
    });
    expect(checkParams(DROPOUT_SPECS, { dropout: 'abc', epochs: '' })).toEqual({
      dropout: 'must be a number', epochs: 'needs a value',
    });
  });

  it('sends only what changed', () => {
    expect(changedParams(DROPOUT_SPECS, { dropout: 0.5, epochs: 400 }, { dropout: '0', epochs: '400' })).toEqual({ dropout: 0 });
  });
});

describe('what-if bar', () => {
  it('runs with the changed values only', async () => {
    const onRun = vi.fn();
    render(<WhatIfBar specs={DROPOUT_SPECS} base={{ dropout: 0.5, epochs: 400 }} busy={false} error={null} onRun={onRun} />);
    const run = screen.getByRole('button', { name: 'Run with these values' });
    expect(run).toBeDisabled();
    await userEvent.clear(screen.getByLabelText('dropout'));
    await userEvent.type(screen.getByLabelText('dropout'), '0');
    await userEvent.click(run);
    expect(onRun).toHaveBeenCalledWith({ dropout: 0 });
  });

  it('leaves range checks to its own code, so the browser does not block values like 0.1', () => {
    render(<WhatIfBar specs={DROPOUT_SPECS} base={{ dropout: 0.5, epochs: 400 }} busy={false} error={null} onRun={vi.fn()} />);
    expect(screen.getByRole('form', { name: 'What if' })).toHaveAttribute('novalidate');
    expect(screen.getByLabelText('dropout')).toHaveAttribute('step', 'any');
    expect(screen.getByLabelText('epochs')).toHaveAttribute('step', '1');
  });

  it('blocks out-of-range values', async () => {
    const onRun = vi.fn();
    render(<WhatIfBar specs={DROPOUT_SPECS} base={{ dropout: 0.5, epochs: 400 }} busy={false} error={null} onRun={onRun} />);
    await userEvent.clear(screen.getByLabelText('dropout'));
    await userEvent.type(screen.getByLabelText('dropout'), '2');
    expect(screen.getByText('must be from 0 to 0.9')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Run with these values' })).toBeDisabled();
  });

  it('starts from a suggestion when one is loaded', () => {
    render(<WhatIfBar specs={DROPOUT_SPECS} base={{ dropout: 0.5, epochs: 400 }} preset={{ epochs: 800 }} busy={false}
      error={null} onRun={vi.fn()} />);
    expect(screen.getByLabelText('epochs')).toHaveValue(800);
    expect(screen.getByRole('button', { name: 'Run with these values' })).toBeEnabled();
  });
});
