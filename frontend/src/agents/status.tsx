import { PauseIcon } from '../components/icons';
import { toneClass } from '../components/ui';
import { type StatusKind, type StatusMarker, statusStyle } from '../lib/status';

function Marker({ marker }: { marker: StatusMarker }) {
  switch (marker) {
    case 'none':
      return null;
    case 'pause':
      return <PauseIcon size={10} strokeWidth={3} />;
    case 'hollow':
      return <span data-marker="hollow" className="h-1.5 w-1.5 shrink-0 rounded-full ring-1 ring-current ring-inset" />;
    case 'pulse':
      return <span data-marker="pulse" className="h-1.5 w-1.5 shrink-0 animate-status-pulse rounded-full bg-current" />;
    default:
      return <span data-marker="dot" className="h-1.5 w-1.5 shrink-0 rounded-full bg-current" />;
  }
}

/** The one status badge: label, tone and marker all come from lib/status.ts, never from the raw enum. */
export function StatusBadge({ kind, status, className = '', title }:
  { kind: StatusKind; status: string | null | undefined; className?: string; title?: string }) {
  const style = statusStyle(kind, status);
  return (
    <span title={title} data-tone={style.tone}
      className={`inline-flex h-5 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2 text-micro ring-1 ring-inset ${toneClass[style.tone]} ${className}`}>
      <Marker marker={style.marker} />
      {style.label}
    </span>
  );
}
