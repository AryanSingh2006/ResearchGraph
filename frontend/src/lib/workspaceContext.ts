import { createContext, useContext } from 'react';
import type { WorkspaceRole } from '../api/types';

export interface WorkspaceInfo {
  wid: string;
  role: WorkspaceRole;
  canEdit: boolean;
}

export const WorkspaceContext = createContext<WorkspaceInfo | null>(null);

export function useWorkspaceInfo(): WorkspaceInfo {
  const info = useContext(WorkspaceContext);
  if (!info) {
    throw new Error('useWorkspaceInfo outside a workspace page');
  }
  return info;
}
