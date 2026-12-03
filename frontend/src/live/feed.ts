import type { QueryClient } from '@tanstack/react-query';
import { upsertAction, upsertAgent } from '../api/agents';
import { keys } from '../api/keys';
import type { Action, Agent, FeedMessage } from '../api/types';

interface MapEventData {
  eventType: string;
  entityType: string;
  entityId: string;
}

interface RunUpdate {
  runId: string;
  experimentId: string;
  status: string;
}

/**
 * Applies one live message to the query cache. Actions and agents carry the full object, so they are written in;
 * map events and run updates only say what changed, so the affected queries are refetched.
 */
export function applyFeedMessage(qc: QueryClient, wid: string, message: FeedMessage) {
  switch (message.type) {
    case 'ACTION_UPDATED':
      qc.setQueryData<Action[]>(keys.actions(wid), (list) => upsertAction(list, message.data as Action));
      break;
    case 'AGENT_UPDATED':
      qc.setQueryData<Agent[]>(keys.agents(wid), (list) => upsertAgent(list, message.data as Agent));
      break;
    case 'MAP_EVENT': {
      const event = message.data as MapEventData;
      qc.invalidateQueries({ queryKey: keys.map(wid) });
      qc.invalidateQueries({ queryKey: ['search', wid] });
      if (event.entityType === 'NODE' || event.entityType === 'NOTE') {
        qc.invalidateQueries({ queryKey: ['node', wid] });
      }
      if (event.entityType === 'TAG') {
        qc.invalidateQueries({ queryKey: keys.tags(wid) });
      }
      break;
    }
    case 'RUN_UPDATED': {
      const run = message.data as RunUpdate;
      qc.invalidateQueries({ queryKey: keys.experiments(wid) });
      qc.invalidateQueries({ queryKey: keys.experiment(wid, run.experimentId) });
      qc.invalidateQueries({ queryKey: keys.run(wid, run.runId) });
      if (run.status === 'SUCCEEDED' || run.status === 'FAILED') {
        qc.invalidateQueries({ queryKey: keys.memory(wid) });
        qc.invalidateQueries({ queryKey: keys.suggestions(wid, run.experimentId) });
      }
      break;
    }
    default:
      break;
  }
}
