// register, login, me.
import { apiGet, apiPost } from './client';

export type Role = 'learner' | 'teacher' | 'admin';

// Roles a visitor may pick when signing up.
export type SignUpRole = Exclude<Role, 'admin'>;

export type User = {
  id: number;
  name: string;
  email: string;
  role: Role;
};

export type AuthSession = {
  access_token: string;
  user: User;
};

export function register(body: { name: string; email: string; password: string; role: SignUpRole }) {
  return apiPost<AuthSession>('/auth/register', body);
}

export function login(body: { email: string; password: string; role: SignUpRole }) {
  return apiPost<AuthSession>('/auth/login', body);
}

export function me() {
  return apiGet<User>('/me');
}
