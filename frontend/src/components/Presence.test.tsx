import { act, render, renderHook, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useArrivals } from '../lib/motion';
import Presence from './Presence';

function fakeAnimate() {
  let finish = () => {};
  const finished = new Promise<void>((resolve) => { finish = resolve; });
  const animate = vi.fn(() => ({ finished, cancel: vi.fn() }) as unknown as Animation);
  Element.prototype.animate = animate;
  Element.prototype.getAnimations = () => [];
  return { animate, finish };
}

describe('Presence', () => {
  afterEach(() => {
    delete (Element.prototype as Partial<Element>).animate;
    delete (Element.prototype as Partial<Element>).getAnimations;
  });

  it('removes the child at once when the browser cannot animate', () => {
    const { rerender } = render(<Presence show exit="slide-right"><aside>Drawer</aside></Presence>);
    expect(screen.getByText('Drawer')).toBeInTheDocument();
    rerender(<Presence show={false} exit="slide-right"><aside>Drawer</aside></Presence>);
    expect(screen.queryByText('Drawer')).not.toBeInTheDocument();
  });

  it('keeps the last shown child during the exit, then removes it', async () => {
    const { animate, finish } = fakeAnimate();
    const { rerender } = render(<Presence show exit="slide-right"><aside>Node A</aside></Presence>);
    rerender(<Presence show={false} exit="slide-right"><aside>Something else</aside></Presence>);
    expect(screen.getByText('Node A')).toBeInTheDocument();
    expect(animate).toHaveBeenCalledOnce();
    await act(async () => finish());
    expect(screen.queryByText('Node A')).not.toBeInTheDocument();
  });
});

describe('useArrivals', () => {
  it('ignores the first batch and reports ids added later', () => {
    const { result, rerender } = renderHook(({ ids }) => useArrivals(ids), {
      initialProps: { ids: undefined as string[] | undefined },
    });
    rerender({ ids: ['a', 'b'] });
    expect([...result.current]).toEqual([]);
    rerender({ ids: ['c', 'a', 'b'] });
    expect([...result.current]).toEqual(['c']);
  });
});
