import { type TabItem, Tabs } from '../components/ui';
import ExperimentList from '../experiments/ExperimentList';
import { useMediaQuery } from '../lib/useMediaQuery';
import { type PanelTab, useUiStore } from '../store/uiStore';
import AgentList from './AgentList';
import Approvals from './Approvals';
import Feed from './Feed';

export default function AgentPanel({ waiting }: { waiting: number }) {
  const tab = useUiStore((s) => s.panelTab);
  const setTab = useUiStore((s) => s.setPanelTab);
  const desktop = useMediaQuery('(min-width: 768px)');
  const tabs: TabItem<PanelTab>[] = [
    { id: 'feed', label: 'Live feed' },
    { id: 'approvals', label: 'Approvals', count: waiting, countTone: 'warning', demo: 'approvals-tab' },
    { id: 'agents', label: 'Agents' },
    ...(desktop ? [{ id: 'experiments' as PanelTab, label: 'Experiments', demo: 'experiments-tab' }] : []),
  ];
  const current = !desktop && tab === 'experiments' ? 'feed' : tab;
  return (
    <div className="flex h-full flex-col">
      <Tabs items={tabs} value={current} onChange={setTab} label="Agent panel" className="shrink-0 bg-surface" />
      <div key={current} className="min-h-0 flex-1 overflow-y-auto animate-fade-in">
        {current === 'feed' && <Feed />}
        {current === 'approvals' && <Approvals />}
        {current === 'agents' && <AgentList />}
        {current === 'experiments' && <ExperimentList />}
      </div>
    </div>
  );
}
