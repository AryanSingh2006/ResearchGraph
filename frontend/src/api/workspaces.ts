import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { del, get, patch, post } from './client';
import { keys } from './keys';
import type { Json, Workspace } from './types';

export function useWorkspaces() {
  return useQuery({ queryKey: keys.workspaces, queryFn: () => get<Workspace[]>('/workspaces') });
}

export function useWorkspace(wid: string) {
  return useQuery({ queryKey: keys.workspace(wid), queryFn: () => get<Workspace>(`/workspaces/${wid}`) });
}

export function useCreateWorkspace() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { name: string; description?: string }) => post<Workspace>('/workspaces', body),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.workspaces }),
  });
}

export function useDeleteWorkspace() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (wid: string) => del(`/workspaces/${wid}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.workspaces }),
  });
}

export function useUpdateSettings(wid: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (settings: Json) => patch<Workspace>(`/workspaces/${wid}`, { settings }),
    onSuccess: (workspace) => qc.setQueryData(keys.workspace(wid), workspace),
  });
}
