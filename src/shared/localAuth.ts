import type { AuthUser } from './types.ts';

interface StoredLocalUser extends AuthUser {
  salt: string;
  passwordHash: string;
}

const USERS_KEY = 'breaking24-local-users-v1';
const ACTIVE_USER_KEY = 'breaking24-local-active-uid-v1';

function toHex(bytes: ArrayBuffer | Uint8Array): string {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  return Array.from(view, (b) => b.toString(16).padStart(2, '0')).join('');
}

function generateSaltHex(): string {
  const buf = new Uint8Array(16);
  crypto.getRandomValues(buf);
  return toHex(buf);
}

async function hashPassword(password: string, salt: string): Promise<string> {
  const enc = new TextEncoder();
  const data = enc.encode(`${salt}:${password}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return toHex(digest);
}

function loadLocalUsers(): StoredLocalUser[] {
  try {
    const raw = window.localStorage.getItem(USERS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as StoredLocalUser[]) : [];
  } catch {
    return [];
  }
}

function saveLocalUsers(users: StoredLocalUser[]): void {
  try {
    window.localStorage.setItem(USERS_KEY, JSON.stringify(users));
  } catch {
    // Ignore storage quota errors
  }
}

function toPublicUser(u: StoredLocalUser): AuthUser {
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    clubName: u.clubName,
    createdAt: u.createdAt,
  };
}

export function getActiveLocalUser(): AuthUser | null {
  try {
    const uid = window.localStorage.getItem(ACTIVE_USER_KEY);
    if (!uid) return null;
    const found = loadLocalUsers().find((u) => u.id === uid);
    return found ? toPublicUser(found) : null;
  } catch {
    return null;
  }
}

export async function localSignUp(input: {
  name: string;
  email: string;
  password: string;
  clubName?: string;
}): Promise<AuthUser> {
  const email = input.email.trim().toLowerCase();
  const name = input.name.trim().slice(0, 60);
  const clubName = input.clubName?.trim().slice(0, 80) || undefined;

  if (name.length < 2) throw new Error('Please enter your full name.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Please enter a valid email address.');
  if (input.password.length < 6) throw new Error('Password must be at least 6 characters.');

  const users = loadLocalUsers();
  if (users.some((u) => u.email === email)) {
    throw new Error('An account with this email already exists on this device.');
  }

  const salt = generateSaltHex();
  const passwordHash = await hashPassword(input.password, salt);
  const user: StoredLocalUser = {
    id: `u-${Date.now().toString(36)}`,
    name,
    email,
    clubName,
    createdAt: new Date().toISOString(),
    salt,
    passwordHash,
  };
  users.push(user);
  saveLocalUsers(users);
  try {
    window.localStorage.setItem(ACTIVE_USER_KEY, user.id);
  } catch {
    // Ignore storage errors in restricted contexts
  }
  return toPublicUser(user);
}

export async function localLogin(input: { email: string; password: string }): Promise<AuthUser> {
  const email = input.email.trim().toLowerCase();
  const users = loadLocalUsers();
  const found = users.find((u) => u.email === email);
  if (!found) {
    throw new Error('No account found with this email.');
  }
  const hash = await hashPassword(input.password, found.salt);
  if (hash !== found.passwordHash) {
    throw new Error('Incorrect password.');
  }
  try {
    window.localStorage.setItem(ACTIVE_USER_KEY, found.id);
  } catch {
    // Ignore storage errors in restricted contexts
  }
  return toPublicUser(found);
}

export function localLogout(): void {
  try {
    window.localStorage.removeItem(ACTIVE_USER_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function localDeleteAccount(userId: string): void {
  const users = loadLocalUsers().filter((u) => u.id !== userId);
  saveLocalUsers(users);
  localLogout();
}
