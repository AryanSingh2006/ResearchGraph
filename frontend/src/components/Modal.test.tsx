import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Modal } from './ui';

describe('modal', () => {
  it('is placed straight under <body>, outside the header that opened it', () => {
    render(
      <header data-testid="header" className="backdrop-blur-md">
        <Modal title="Export workspace" onClose={() => {}}>Body</Modal>
      </header>,
    );
    const dialog = screen.getByRole('dialog', { name: 'Export workspace' });
    expect(screen.getByTestId('header')).not.toContainElement(dialog);
    expect(dialog.parentElement?.parentElement).toBe(document.body);
  });

  it('closes on Escape and on a click beside it, not on a click inside', async () => {
    const onClose = vi.fn();
    render(<Modal title="Share workspace" onClose={onClose}>Body</Modal>);
    await userEvent.click(screen.getByText('Body'));
    expect(onClose).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('dialog').parentElement!);
    await userEvent.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});
