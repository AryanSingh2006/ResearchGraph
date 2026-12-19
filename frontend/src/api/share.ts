import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { del, get, patch, post } from './client';
import { completeDemoStep } from '../lib/demoGuide';
import { keys } from './keys';
import type { Member, SharedWorkspace, ShareLink, WorkspaceRole } from './types';

const ws = (wid: string) => `/workspaces/${wid}`;

export function useMembers(wid: string) {
  return useQuery({ queryKey: keys.members(wid), queryFn: () => get<Member[]>(`${ws(wid)}/members`) });
}

export function useInviteMember(wid: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { email: string; role: WorkspaceRole }) => post<Member>(`${ws(wid)}/members`, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.members(wid) }),
  });
}

export function useChangeRole(wid: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ userId, role }: { userId: string; role: WorkspaceRole }) =>
      patch<Member>(`${ws(wid)}/members/${userId}`, { role }),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.members(wid) }),
  });
}

export function useRemoveMember(wid: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (userId: string) => del(`${ws(wid)}/members/${userId}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.members(wid) }),
  });
}

export function useShareLinks(wid: string) {
  return useQuery({ queryKey: keys.shareLinks(wid), queryFn: () => get<ShareLink[]>(`${ws(wid)}/share-links`) });
}

export function useCreateShareLink(wid: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (expiresInDays: number | null) =>
      post<ShareLink>(`${ws(wid)}/share-links`, expiresInDays ? { expiresInDays } : {}),
    onSuccess: () => {
      completeDemoStep('share');
      return qc.invalidateQueries({ queryKey: keys.shareLinks(wid) });
    },
  });
}

export function useRevokeShareLink(wid: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (linkId: string) => del(`${ws(wid)}/share-links/${linkId}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.shareLinks(wid) }),
  });
}

/** Public, no login needed. */
export function useSharedWorkspace(token: string) {
  return useQuery({
    queryKey: keys.shared(token),
    queryFn: () => get<SharedWorkspace>(`/shared/${encodeURIComponent(token)}`),
    retry: false,
  });
}

/** The address someone else opens: the web app's /s/<token>, not the API path. */
export function shareUrl(token: string): string {
  return `${window.location.origin}/s/${token}`;
}
