import { create } from 'zustand';
import type { TokenResponse, User } from '../api/types';

export const REFRESH_KEY = 'rg.refreshToken';
const USER_KEY = 'rg.user';

interface AuthState {
  /** Kept in memory only; a reload gets a new one through the refresh token. */
  accessToken: string | null;
  refreshToken: string | null;
  user: User | null;
  signIn: (tokens: TokenResponse) => void;
  signOut: () => void;
}

function readUser(): User | null {
  try {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? (JSON.parse(raw) as User) : null;
  } catch {
    return null;
  }
}

export const useAuthStore = create<AuthState>((set) => ({
  accessToken: null,
  refreshToken: localStorage.getItem(REFRESH_KEY),
  user: readUser(),
  signIn: (tokens) => {
    localStorage.setItem(REFRESH_KEY, tokens.refreshToken);
    localStorage.setItem(USER_KEY, JSON.stringify(tokens.user));
    set({ accessToken: tokens.accessToken, refreshToken: tokens.refreshToken, user: tokens.user });
  },
  signOut: () => {
    localStorage.removeItem(REFRESH_KEY);
    localStorage.removeItem(USER_KEY);
    set({ accessToken: null, refreshToken: null, user: null });
  },
}));
