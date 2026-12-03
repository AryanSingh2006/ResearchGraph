import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { get, post } from './client';
import { keys } from './keys';
import type {
  Experiment, ExperimentCreate, ExperimentSummary, Json, MemoryEntry, Run, RunStarted, Suggestion, Template,
} from './types';

const ws = (wid: string) => `/workspaces/${wid}`;

export function useTemplates() {
  return useQuery({ queryKey: keys.templates, queryFn: () => get<Template[]>('/experiment-templates'), staleTime: Infinity });
}

export function useExperiments(wid: string) {
  return useQuery({ queryKey: keys.experiments(wid), queryFn: () => get<ExperimentSummary[]>(`${ws(wid)}/experiments`) });
}

export function useExperiment(wid: string, xid: string | null) {
  return useQuery({
    queryKey: keys.experiment(wid, xid ?? ''),
    queryFn: () => get<Experiment>(`${ws(wid)}/experiments/${xid}`),
    enabled: !!xid,
  });
}

export function useRun(wid: string, rid: string | null) {
  return useQuery({
    queryKey: keys.run(wid, rid ?? ''),
    queryFn: () => get<Run>(`${ws(wid)}/runs/${rid}`),
    enabled: !!rid,
  });
}

export function useSuggestions(wid: string, xid: string, enabled: boolean) {
  return useQuery({
    queryKey: keys.suggestions(wid, xid),
    queryFn: () => get<Suggestion[]>(`${ws(wid)}/experiments/${xid}/suggestions`),
    enabled,
  });
}

export function useMemory(wid: string) {
  return useQuery({
    queryKey: keys.memory(wid),
    queryFn: () => get<MemoryEntry[]>(`${ws(wid)}/memory`, { limit: 100 }),
  });
}

function useExperimentMutation<A, R>(wid: string, fn: (args: A) => Promise<R>, xidOf?: (args: A) => string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: (_r, args) => {
      qc.invalidateQueries({ queryKey: keys.experiments(wid) });
      qc.invalidateQueries({ queryKey: keys.actions(wid) });
      if (xidOf) {
        qc.invalidateQueries({ queryKey: keys.experiment(wid, xidOf(args)) });
      }
    },
  });
}

export function useCreateExperiment(wid: string) {
  return useExperimentMutation(wid, (body: ExperimentCreate) => post<Experiment>(`${ws(wid)}/experiments`, body));
}

export function useStartRun(wid: string) {
  return useExperimentMutation(wid, ({ xid, params }: { xid: string; params?: Json }) =>
    post<RunStarted>(`${ws(wid)}/experiments/${xid}/runs`, { params }), (a) => a.xid);
}

export function useWhatIf(wid: string) {
  return useExperimentMutation(wid, ({ xid, params }: { xid: string; params: Json }) =>
    post<RunStarted>(`${ws(wid)}/experiments/${xid}/what-if`, { params }), (a) => a.xid);
}

export function useLoadSample(wid: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => post<{ nodeIds: string[]; experiment: Experiment }>(`${ws(wid)}/samples/dropout-two-moons`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.map(wid) });
      qc.invalidateQueries({ queryKey: keys.experiments(wid) });
      qc.invalidateQueries({ queryKey: keys.actions(wid) });
    },
  });
}
