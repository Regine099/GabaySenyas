// Stores the signed-in session. "Keep me signed in" → localStorage (survives closing the browser);
// otherwise sessionStorage (cleared when the tab closes).
import type { User } from '../api/auth';

const TOKEN_KEY = 'gs_token';
const USER_KEY = 'gs_user';

function stores(): Storage[] {
  try {
    return [localStorage, sessionStorage];
  } catch {
    return [];
  }
}

function read(key: string): string | null {
  for (const s of stores()) {
    try {
      const v = s.getItem(key);
      if (v) return v;
    } catch {
      /* storage blocked */
    }
  }
  return null;
}

export function saveSession(token: string, user: User, remember: boolean) {
  clearSession();
  try {
    const store = remember ? localStorage : sessionStorage;
    store.setItem(TOKEN_KEY, token);
    store.setItem(USER_KEY, JSON.stringify(user));
  } catch {
    /* storage blocked: the user stays signed in only until reload */
  }
}

export function getToken(): string | null {
  return read(TOKEN_KEY);
}

export function getUser(): User | null {
  const raw = read(USER_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as User;
  } catch {
    return null;
  }
}

export function clearSession() {
  for (const s of stores()) {
    try {
      s.removeItem(TOKEN_KEY);
      s.removeItem(USER_KEY);
    } catch {
      /* storage blocked */
    }
  }
}

// Where a user lands after signing in: FSL Teachers (and admins) go to class management, Signers to their course list.
export function homePathFor(user: User): string {
  return user.role === 'teacher' || user.role === 'admin' ? '/teacher/classes' : '/home';
}

// After sign-in/sign-up: return to the page RequireAuth sent them away from, else their home page.
// Only same-app paths are accepted ("/x", not "//host" or full URLs).
export function afterAuthPath(state: unknown, user: User): string {
  const from = (state as { from?: unknown } | null)?.from;
  if (typeof from === 'string' && from.startsWith('/') && !from.startsWith('//')) return from;
  return homePathFor(user);
}
