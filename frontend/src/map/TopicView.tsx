import { useMemo } from 'react';
import type { MapSnapshot, Tag } from '../api/types';
import { TopicIcon } from '../components/icons';
import { EmptyState, Select } from '../components/ui';
import { topicNeighbourhood } from '../lib/layout';
import { useUiStore } from '../store/uiStore';
import GraphView from './GraphView';

export default function TopicView({ map, tags }: { map: MapSnapshot; tags: Tag[] }) {
  const focusTopicId = useUiStore((s) => s.focusTopicId);
  const focusTopic = useUiStore((s) => s.focusTopic);
  const topicId = focusTopicId && map.topics.some((t) => t.id === focusTopicId) ? focusTopicId : map.topics[0]?.id;
  const visible = useMemo(
    () => (topicId ? topicNeighbourhood(topicId, map.nodes, map.edges) : new Set<string>()),
    [topicId, map.nodes, map.edges],
  );
  if (map.topics.length === 0) {
    return (
      <EmptyState className="h-full" icon={<TopicIcon size={20} />} title="No topics yet">
        Ask the Librarian to cluster the map (Agents, Run task, Cluster).
      </EmptyState>
    );
  }
  return (
    <div className="flex h-full flex-col">
      <div className="flex shrink-0 items-center gap-2.5 border-b border-border bg-surface px-3 py-2.5 text-sm">
        <span className="text-[13px] font-medium text-fg-muted">Topic</span>
        <Select aria-label="Topic" value={topicId} onChange={(e) => focusTopic(e.target.value)} className="h-8! max-w-xs text-[13px]">
          {map.topics.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </Select>
        <span className="hidden text-xs text-fg-subtle sm:inline">{visible.size} nodes, linked ones included</span>
      </div>
      <div className="min-h-0 flex-1">
        <GraphView key={topicId} map={map} tags={tags} visible={visible} />
      </div>
    </div>
  );
}
