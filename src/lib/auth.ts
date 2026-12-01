import type { User } from '../types';
import { uid } from './utils';

const USERS_KEY = 'muse:accounts';
const SESSION_KEY = 'muse:session';
const ITERATIONS = 150_000;

export class AuthError extends Error {}

function hex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function fromHex(value: string): Uint8Array {
  const out = new Uint8Array(value.length / 2);
  for (let i = 0; i < out.length; i += 1) out[i] = parseInt(value.slice(i * 2, i * 2 + 2), 16);
  return out;
}

function randomSalt(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return hex(bytes);
}

async function derive(password: string, saltHex: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    { name: 'PBKDF2' },
    false,
    ['deriveBits'],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: fromHex(saltHex) as unknown as BufferSource, iterations: ITERATIONS, hash: 'SHA-256' },
    key,
    256,
  );
  return hex(new Uint8Array(bits));
}

function readUsers(): User[] {
  try {
    const raw = localStorage.getItem(USERS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as User[]) : [];
  } catch {
    return [];
  }
}

function writeUsers(users: User[]): void {
  localStorage.setItem(USERS_KEY, JSON.stringify(users));
}

export function listAccounts(): User[] {
  return readUsers();
}

export function normalizeUsername(username: string): string {
  return username.trim().toLowerCase();
}

export async function createAccount(username: string, password: string, displayName: string): Promise<User> {
  const handle = normalizeUsername(username);
  if (handle.length < 3) throw new AuthError('Username needs at least 3 characters.');
  if (!/^[a-z0-9_.-]+$/.test(handle)) throw new AuthError('Use letters, numbers, dots, dashes or underscores.');
  if (password.length < 6) throw new AuthError('Password needs at least 6 characters.');
  const users = readUsers();
  if (users.some((u) => u.username === handle)) throw new AuthError('That username is already taken on this device.');

  const salt = randomSalt();
  const hash = await derive(password, salt);
  const user: User = {
    id: uid(),
    username: handle,
    displayName: displayName.trim() || username.trim() || handle,
    salt,
    hash,
    createdAt: Date.now(),
  };
  writeUsers([...users, user]);
  return user;
}

export async function verifyAccount(username: string, password: string): Promise<User> {
  const handle = normalizeUsername(username);
  const user = readUsers().find((u) => u.username === handle);
  if (!user) throw new AuthError('No account with that username on this device.');
  const hash = await derive(password, user.salt);
  if (hash !== user.hash) throw new AuthError('Incorrect password.');
  return user;
}

export function updateProfile(userId: string, patch: { displayName?: string }): User | null {
  const users = readUsers();
  const idx = users.findIndex((u) => u.id === userId);
  if (idx < 0) return null;
  const next = { ...users[idx], ...patch };
  users[idx] = next;
  writeUsers(users);
  return next;
}

export function getSession(): string | null {
  return localStorage.getItem(SESSION_KEY);
}

export function setSession(userId: string | null): void {
  if (userId) localStorage.setItem(SESSION_KEY, userId);
  else localStorage.removeItem(SESSION_KEY);
}

export function accountById(id: string): User | undefined {
  return readUsers().find((u) => u.id === id);
}
