import type { ReactNode } from 'react';
import { NODE_COLORS } from '../lib/format';
import { CodeIcon, DatabaseIcon, FlaskIcon, GlobeIcon, NoteIcon, QuestionIcon, StickyNoteIcon } from './icons';

const ICONS: Record<string, (p: { size?: number }) => ReactNode> = {
  PAGE: GlobeIcon,
  PAPER: NoteIcon,
  DATASET: DatabaseIcon,
  CODE: CodeIcon,
  NOTE: StickyNoteIcon,
  QUESTION: QuestionIcon,
  RESULT: FlaskIcon,
};

/** 24px node-type tile: the type colour only lives here, as a tint and an icon, never as text. */
export default function TypeTile({ type, size = 24 }: { type: string; size?: number }) {
  const colour = NODE_COLORS[type] ?? NODE_COLORS.PAGE;
  const Icon = ICONS[type] ?? GlobeIcon;
  return (
    <span aria-hidden="true" className="inline-flex shrink-0 items-center justify-center rounded-md"
      style={{ width: size, height: size, color: colour, background: `color-mix(in srgb, ${colour} var(--rg-tile-mix), transparent)` }}>
      <Icon size={Math.round(size * 0.58)} />
    </span>
  );
}
