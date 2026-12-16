import { render, screen } from '@testing-library/react';
import { type NodeProps, ReactFlowProvider } from '@xyflow/react';
import { describe, expect, it } from 'vitest';
import { node } from '../test/fixtures';
import { ResearchNode, type ResearchFlowNode } from './nodes';

function card(summary: string | null) {
  const props = { data: { node: node('a', { title: 'Dropout paper', summary }), tags: [] }, selected: false, dragging: false } as unknown as NodeProps<ResearchFlowNode>;
  return render(<ReactFlowProvider><ResearchNode {...props} /></ReactFlowProvider>);
}

describe('research node card', () => {
  it('shows the start of the summary under the title', () => {
    card('Randomly drops units during training, which cuts overfitting.');
    expect(screen.getByText('Randomly drops units during training, which cuts overfitting.')).toBeInTheDocument();
  });

  it('leaves the space empty when there is no summary', () => {
    const { container } = card(null);
    expect(container.querySelectorAll('p')).toHaveLength(1);
  });
});
