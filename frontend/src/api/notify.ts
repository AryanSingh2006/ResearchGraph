import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { del, get, post } from './client';
import { keys } from './keys';
import type { TelegramLinkCode, TelegramStatus } from './types';

export function useTelegram(poll: boolean) {
  return useQuery({
    queryKey: keys.telegram,
    queryFn: () => get<TelegramStatus>('/notify/telegram'),
    // while a link is pending, check now and then whether /start arrived
    refetchInterval: poll ? 3000 : false,
  });
}

export function useTelegramLink() {
  return useMutation({ mutationFn: () => post<TelegramLinkCode>('/notify/telegram/link') });
}

export function useTelegramUnlink() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => del('/notify/telegram'),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.telegram }),
  });
}
