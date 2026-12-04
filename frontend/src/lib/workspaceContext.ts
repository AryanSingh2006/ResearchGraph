import { createContext, useContext } from 'react';
import type { WorkspaceRole } from '../api/types';
import type { LiveStatus } from '../live/useLive';

export interface WorkspaceInfo {
  wid: string;
  role: WorkspaceRole;
  canEdit: boolean;
  /** Socket state for the live feed; missing outside the workspace page, which reads as live. */
  live?: LiveStatus;
}

export const WorkspaceContext = createContext<WorkspaceInfo | null>(null);

export function useWorkspaceInfo(): WorkspaceInfo {
  const info = useContext(WorkspaceContext);
  if (!info) {
    throw new Error('useWorkspaceInfo outside a workspace page');
  }
  return info;
}
