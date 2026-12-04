import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Button, IconButton, Input, MenuItem, Select, Tabs, TextArea } from './ui';

// jsdom does not run CSS, so these check that every control carries the classes for each state
const has = (el: HTMLElement, ...classes: string[]) => classes.forEach((c) => expect(el.className).toContain(c));

describe('button', () => {
  it.each(['primary', 'secondary', 'danger', 'ghost', 'subtle'] as const)('%s has hover, focus-visible and disabled styles', (variant) => {
    render(<Button variant={variant}>Save changes</Button>);
    const button = screen.getByRole('button', { name: 'Save changes' });
    has(button, 'enabled:hover:', 'focus-visible:outline-2', 'focus-visible:outline-accent', 'disabled:opacity-45', 'disabled:cursor-not-allowed');
  });

  it('while loading keeps its label, shows a spinner, is disabled and busy', async () => {
    const onClick = vi.fn();
    render(<Button loading onClick={onClick}>Run</Button>);
    const button = screen.getByRole('button', { name: 'Run' });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute('aria-busy', 'true');
    expect(button.querySelector('svg.animate-spin')).not.toBeNull();
    await userEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });

  it('a disabled primary keeps its lavender fill', () => {
    render(<Button disabled>Add node</Button>);
    const button = screen.getByRole('button', { name: 'Add node' });
    expect(button).toBeDisabled();
    has(button, 'bg-accent');
    expect(button.className).not.toMatch(/(^|\s)hover:/);
  });
});

describe('icon button', () => {
  it('has hover, focus-visible and disabled styles', () => {
    render(<IconButton aria-label="Close"><span>x</span></IconButton>);
    has(screen.getByRole('button', { name: 'Close' }), 'enabled:hover:', 'focus-visible:outline-2', 'disabled:opacity-45');
  });

  it('swaps its icon for a spinner while loading', () => {
    render(<IconButton aria-label="Copy link" loading><span data-testid="icon" /></IconButton>);
    const button = screen.getByRole('button', { name: 'Copy link' });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute('aria-busy', 'true');
    expect(screen.queryByTestId('icon')).not.toBeInTheDocument();
    expect(button.querySelector('svg.animate-spin')).not.toBeNull();
  });
});

describe('inputs', () => {
  it('input, text area and select share hover, focus, error and disabled styles', () => {
    render(<>
      <Input aria-label="Title" disabled />
      <TextArea aria-label="Summary" />
      <Select aria-label="Topic"><option>None</option></Select>
    </>);
    for (const el of [screen.getByLabelText('Title'), screen.getByLabelText('Summary'), screen.getByLabelText('Topic')]) {
      has(el, 'enabled:hover:border-border-strong', 'focus:border-accent', 'focus:ring-ring', 'aria-invalid:border-error',
        'disabled:bg-surface-2', 'disabled:text-fg-faint', 'disabled:cursor-not-allowed');
    }
    expect(screen.getByLabelText('Title')).toBeDisabled();
  });
});

describe('tabs', () => {
  const items = [
    { id: 'graph', label: 'Graph' },
    { id: 'list', label: 'List' },
    { id: 'timeline', label: 'Timeline', disabled: true },
  ] as const;

  it.each(['underline', 'segmented'] as const)('%s tabs show focus, hover and a disabled tab that cannot be picked', async (variant) => {
    const onChange = vi.fn();
    render(<Tabs variant={variant} items={[...items]} value="graph" onChange={onChange} label="Map view" />);
    const list = screen.getByRole('tab', { name: 'List' });
    has(list, 'enabled:hover:', 'focus-visible:outline-2', 'disabled:opacity-45');
    const timeline = screen.getByRole('tab', { name: 'Timeline' });
    expect(timeline).toBeDisabled();
    await userEvent.click(timeline);
    expect(onChange).not.toHaveBeenCalled();
    await userEvent.click(list);
    expect(onChange).toHaveBeenCalledWith('list');
  });

  it('the active segment is a flat surface-4 chip', () => {
    render(<Tabs variant="segmented" items={[...items]} value="graph" onChange={() => {}} />);
    const active = screen.getByRole('tab', { name: 'Graph' });
    has(active, 'bg-surface-4', 'text-fg');
    expect(active.className).not.toContain('shadow');
  });
});

describe('menu item', () => {
  it('has hover and inset focus styles, and danger items use the error text colour', () => {
    render(<>
      <MenuItem onClick={() => {}}>Export</MenuItem>
      <MenuItem onClick={() => {}} danger>Delete node</MenuItem>
    </>);
    has(screen.getByRole('menuitem', { name: 'Export' }), 'enabled:hover:bg-surface-2', 'focus-visible:-outline-offset-2');
    has(screen.getByRole('menuitem', { name: 'Delete node' }), 'text-error-text', 'enabled:hover:bg-error-soft');
  });

  it('cannot be used while disabled or loading', async () => {
    const onClick = vi.fn();
    render(<>
      <MenuItem onClick={onClick} disabled>Load Dropout sample</MenuItem>
      <MenuItem onClick={onClick} loading>Export</MenuItem>
    </>);
    const loading = screen.getByRole('menuitem', { name: 'Export' });
    expect(screen.getByRole('menuitem', { name: 'Load Dropout sample' })).toBeDisabled();
    expect(loading).toBeDisabled();
    expect(loading).toHaveAttribute('aria-busy', 'true');
    expect(loading.querySelector('svg.animate-spin')).not.toBeNull();
    await userEvent.click(loading);
    expect(onClick).not.toHaveBeenCalled();
  });
});
