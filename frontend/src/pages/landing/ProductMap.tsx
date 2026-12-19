import { useEffect, useState } from 'react';
import { SparkleIcon, StarIcon } from '../../components/icons';
import TypeTile from '../../components/TypeTile';
import { motionAllowed } from '../../lib/motion';
import { useStageScale } from './hooks';

/*
 * A drawn copy of the Dropout study map from scripts/seed-demo.mjs, made of the same pieces as the real canvas
 * (type tiles, 220px cards, topic frames, edge labels). It is HTML and SVG, so it stays sharp at any size and in
 * both themes, which a screenshot does not.
 */

const W = 1090;
const H = 510;

interface MapNode { id: string; type: string; title: string; meta: string; x: number; y: number; star?: boolean }
interface MapEdge { id: string; d: string; label?: string; lx: number; ly: number; from?: string; to?: string; suggested?: boolean }

const NODES: MapNode[] = [
  { id: 'q', type: 'QUESTION', title: 'Does dropout prevent overfitting in small networks?', meta: 'Question · 4m ago', x: 0, y: 190, star: true },
  { id: 'drop', type: 'PAPER', title: 'Dropout: a simple way to prevent overfitting', meta: 'Paper · jmlr.org', x: 290, y: 50, star: true },
  { id: 'bn', type: 'PAPER', title: 'Batch normalization reduces the need for dropout', meta: 'Paper · 3m ago', x: 560, y: 50 },
  { id: 'wd', type: 'NOTE', title: 'Weight decay alone closes half the gap', meta: 'Note · 3m ago', x: 290, y: 160 },
  { id: 'moons', type: 'DATASET', title: 'Two moons, 300 points, noise 0.25', meta: 'Dataset · 2m ago', x: 290, y: 336 },
  { id: 'code', type: 'CODE', title: 'train_mlp.py', meta: 'Code · 2m ago', x: 560, y: 336 },
  { id: 'res', type: 'RESULT', title: 'Test accuracy 0.91 with p = 0.5, 0.86 without', meta: 'Result · 1m ago', x: 830, y: 336, star: true },
];

const EDGES: MapEdge[] = [
  { id: 'supports', d: 'M290 94 C255 94 255 234 220 234', label: 'supports', lx: 255, ly: 164, from: 'drop', to: 'q' },
  { id: 'questions', d: 'M560 94 L510 94', lx: 535, ly: 94, from: 'bn', to: 'drop' },
  { id: 'compares', d: 'M400 160 L400 138', label: 'compares', lx: 400, ly: 149, from: 'wd', to: 'drop' },
  { id: 'uses', d: 'M560 380 L510 380', lx: 535, ly: 380, from: 'code', to: 'moons' },
  { id: 'produces', d: 'M780 380 L830 380', lx: 805, ly: 380, from: 'code', to: 'res' },
  { id: 'answers', d: 'M940 424 C940 520 110 520 110 278', label: 'answers', lx: 525, ly: 478, from: 'res', to: 'q' },
];
const SUGGESTED: MapEdge = {
  id: 'tested', d: 'M400 248 C400 292 670 292 670 336', label: 'tested by', lx: 535, ly: 290, from: 'wd', to: 'code', suggested: true,
};

// the order things appear in on the replay scrubber: a node, then its links
export const REPLAY_STEPS: { text: string; nodes: string[]; edges: string[] }[] = [
  { text: 'Added the question', nodes: ['q'], edges: [] },
  { text: 'Added the Dropout paper', nodes: ['q', 'drop'], edges: [] },
  { text: 'Linked the paper: supports the question', nodes: ['q', 'drop'], edges: ['supports'] },
  { text: 'Added a second paper', nodes: ['q', 'drop', 'bn'], edges: ['supports'] },
  { text: 'Linked it: questions the first paper', nodes: ['q', 'drop', 'bn'], edges: ['supports', 'questions'] },
  { text: 'Added a note on weight decay', nodes: ['q', 'drop', 'bn', 'wd'], edges: ['supports', 'questions'] },
  { text: 'Linked the note: compares', nodes: ['q', 'drop', 'bn', 'wd'], edges: ['supports', 'questions', 'compares'] },
  { text: 'Added the two-moons dataset', nodes: ['q', 'drop', 'bn', 'wd', 'moons'], edges: ['supports', 'questions', 'compares'] },
  { text: 'Added the training script', nodes: ['q', 'drop', 'bn', 'wd', 'moons', 'code'], edges: ['supports', 'questions', 'compares', 'uses'] },
  { text: 'Added the result and linked it to the question', nodes: ['q', 'drop', 'bn', 'wd', 'moons', 'code', 'res'], edges: ['supports', 'questions', 'compares', 'uses', 'produces', 'answers'] },
];

const FRAMES = [
  { id: 'reg', name: 'Regularisation', colour: 'var(--rg-node-paper)', x: 270, y: 0, w: 530, h: 268, members: ['drop', 'bn', 'wd'] },
  { id: 'rep', name: 'Reproduction', colour: 'var(--rg-node-dataset)', x: 270, y: 292, w: 800, h: 156, members: ['moons', 'code', 'res'] },
];

interface Props {
  /** Play the build-up once: cards appear, links draw, the suggested link is accepted. */
  animate?: boolean;
  /** Replay position (an index into REPLAY_STEPS). Leave out to show the whole map. */
  step?: number;
  /** Smallest scale before the map is cropped on the right instead of shrinking. */
  minScale?: number;
  className?: string;
}

export default function ProductMap({ animate = false, step, minScale = 0.62, className = '' }: Props) {
  const { ref, scale } = useStageScale(W, minScale);
  const play = animate && motionAllowed();
  // the dashed link is accepted a moment after everything has drawn, then keeps its solid look
  const [accepted, setAccepted] = useState(!play);
  useEffect(() => {
    if (!play) return;
    const t = window.setTimeout(() => setAccepted(true), 3600);
    return () => window.clearTimeout(t);
  }, [play]);

  const shown = step === undefined ? null : REPLAY_STEPS[Math.min(step, REPLAY_STEPS.length - 1)];
  const nodeShown = (id: string) => !shown || shown.nodes.includes(id);
  const edgeShown = (id: string) => !shown || shown.edges.includes(id);
  const suggestedShown = !shown;
  const delay = (i: number) => (play ? { animationDelay: `${450 + i * 140}ms` } : undefined);

  return (
    <div ref={ref} role="img" className={`relative overflow-hidden ${className}`} style={{ height: H * scale }}
      aria-label="A ResearchGraph map: the question 'Does dropout prevent overfitting in small networks?' linked to two papers, a note, a dataset, a training script and a result, grouped into the topics Regularisation and Reproduction.">
      <div aria-hidden="true" className="absolute left-0 top-0 origin-top-left" style={{ width: W, height: H, transform: `scale(${scale})` }}>
        {FRAMES.map((f) => {
          const visible = !shown || f.members.some(nodeShown);
          return (
            <div key={f.id} className={`absolute rounded-2xl border border-dashed border-border-strong transition-opacity duration-200 ${visible ? 'opacity-100' : 'opacity-0'}`}
              style={{ left: f.x, top: f.y, width: f.w, height: f.h, background: 'var(--rg-topic-fill)' }}>
              <div className="flex items-center gap-2 px-4 pt-3 text-label text-fg-muted">
                <span className="h-2 w-2 rounded-full" style={{ background: f.colour, boxShadow: `0 0 0 3px color-mix(in srgb, ${f.colour} 18%, transparent)` }} />
                {f.name}
                <span className="font-mono text-caption tabular-nums text-fg-subtle">{f.members.filter(nodeShown).length}</span>
              </div>
            </div>
          );
        })}

        <svg className="absolute inset-0" width={W} height={H} fill="none">
          {EDGES.map((e, i) => (
            <path key={e.id} d={e.d} pathLength={1} stroke="var(--rg-edge)" strokeWidth={1.5}
              className={`transition-opacity duration-200 ${edgeShown(e.id) ? 'opacity-100' : 'opacity-0'} ${play ? 'lp-draw' : ''}`}
              style={play ? { animationDelay: `${1500 + i * 160}ms` } : undefined} />
          ))}
          <path d={SUGGESTED.d} pathLength={1} strokeWidth={1.5}
            stroke={accepted ? 'var(--rg-edge)' : 'var(--rg-warning)'} strokeDasharray={accepted ? undefined : '6 4'}
            className={`transition-[stroke,opacity] duration-300 ${suggestedShown ? 'opacity-100' : 'opacity-0'} ${play ? 'lp-fade' : ''}`}
            style={play ? { animationDelay: '2600ms' } : undefined} />
        </svg>

        {[...EDGES, SUGGESTED].filter((e) => e.label).map((e, i) => {
          const suggested = e.suggested && !accepted;
          const visible = e.suggested ? suggestedShown : edgeShown(e.id);
          return (
            <span key={e.id} style={{ left: e.lx, top: e.ly, ...(play ? { animationDelay: `${1900 + i * 160}ms` } : {}) }}
              className={`absolute inline-flex h-[18px] -translate-x-1/2 -translate-y-1/2 items-center gap-1 whitespace-nowrap rounded-full border bg-surface-2 px-2 text-micro transition-opacity duration-200 ${visible ? 'opacity-100' : 'opacity-0'} ${play ? 'lp-fade' : ''} ${suggested ? 'border-warning-border text-warning-text' : 'border-border text-fg-subtle'}`}>
              {suggested && <SparkleIcon size={10} />}
              {suggested ? 'Suggested: tested by' : e.label}
            </span>
          );
        })}

        {NODES.map((n, i) => (
          <div key={n.id} style={{ left: n.x, top: n.y, ...delay(i) }}
            className={`absolute h-[88px] w-[220px] rounded-xl border border-border bg-surface p-3 transition-opacity duration-200 ${nodeShown(n.id) ? 'opacity-100' : 'opacity-0'} ${play ? 'lp-pop' : ''}`}>
            <div className="flex items-start gap-2.5">
              <TypeTile type={n.type} />
              <p className="line-clamp-2 text-node-title text-fg">{n.title}</p>
            </div>
            <p className="absolute bottom-3 left-[46px] flex items-center gap-1.5 text-caption text-fg-subtle">
              {n.meta}
              {n.star && <StarIcon size={12} className="fill-warning text-warning" />}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}
