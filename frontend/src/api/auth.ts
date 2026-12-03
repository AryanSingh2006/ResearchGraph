import { post } from './client';
import type { TokenResponse } from './types';

export const authApi = {
  login: (email: string, password: string) => post<TokenResponse>('/auth/login', { email, password }),
  register: (email: string, password: string, displayName: string) =>
    post<TokenResponse>('/auth/register', { email, password, displayName }),
};
