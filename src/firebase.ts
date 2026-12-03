import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithCredential,
  signInWithPopup,
  signOut,
  type UserCredential,
} from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
export const FIREBASE_PROJECT_ID = firebaseConfig.projectId;
export const AUTHORIZED_DEV_ORIGIN =
  'https://ais-dev-qowygau5tet223fm2t22im-244351681856.us-west2.run.app';
export const ALLOWED_BRIDGE_TARGET_ORIGINS = new Set<string>([
  'https://ais-pre-qowygau5tet223fm2t22im-244351681856.us-west2.run.app',
  'https://ais-dev-qowygau5tet223fm2t22im-244351681856.us-west2.run.app',
  'http://localhost:3000',
  'http://localhost:5173',
  'https://localhost',
  'http://localhost',
  'http://tauri.localhost',
  'https://tauri.localhost',
  'tauri://localhost',
]);

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return;
  }
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch {
    // Ignore transient offline/connection check failures so offline desktop/mobile launches cleanly
  }
}

if (typeof window !== 'undefined' && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
  void testConnection();
}

export async function signInWithGoogle(): Promise<UserCredential> {
  return signInWithPopup(auth, googleProvider);
}

export function extractGoogleOAuthTokens(result: UserCredential): {
  idToken: string | null;
  accessToken: string | null;
} {
  const cred = GoogleAuthProvider.credentialFromResult(result);
  return {
    idToken: cred?.idToken ?? null,
    accessToken: cred?.accessToken ?? null,
  };
}

export async function signInWithGoogleTokens(
  idToken?: string | null,
  accessToken?: string | null
): Promise<UserCredential> {
  const credential = GoogleAuthProvider.credential(idToken ?? null, accessToken ?? null);
  return signInWithCredential(auth, credential);
}

export function isUnauthorizedDomainError(err: unknown): boolean {
  const code = (err as { code?: string })?.code || '';
  const msg = err instanceof Error ? err.message : String(err || '');
  return (
    code === 'auth/unauthorized-domain' ||
    msg.includes('auth/unauthorized-domain') ||
    msg.includes('unauthorized-domain')
  );
}

export async function signOutFirebase() {
  return signOut(auth);
}

// Blueprint-synchronized sanitization helpers matching firebase-blueprint.json & firestore.rules
export const BLUEPRINT_LIMITS = {
  maxIdLength: 128,
  maxDisplayNameLength: 80,
  maxStreetAddressLength: 160,
  maxHouseholdNameLength: 64,
  maxCartItems: 200,
  maxSavedLists: 50,
  maxPricebookEntries: 400,
  maxSelectedStoreIds: 10,
  idPattern: /^[a-zA-Z0-9_-]+$/,
  zipPattern: /^[0-9]{5}(-[0-9]{4})?$/,
  joinCodePattern: /^[A-Z0-9]{6,12}$/,
} as const;

export function sanitizeValidId(raw: string): string {
  const cleaned = (raw || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, BLUEPRINT_LIMITS.maxIdLength);
  return cleaned;
}

export function sanitizeZipCode(raw: string): string {
  const digits = (raw || '').replace(/\D/g, '').slice(0, 5);
  return digits.length === 5 ? digits : '24210';
}

export function sanitizeJoinCode(raw: string): string {
  return (raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
}

export function sanitizePublicDisplayName(rawName?: string | null, fallback = 'CartTally Shopper'): string {
  const cleaned = (rawName || '')
    .trim()
    .replace(/\S+@\S+\.\S+/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, BLUEPRINT_LIMITS.maxDisplayNameLength);
  return cleaned || fallback;
}

function getCryptoRandomBytes(length: number): Uint8Array {
  const bytes = new Uint8Array(length);
  if (typeof globalThis !== 'undefined' && globalThis.crypto?.getRandomValues) {
    globalThis.crypto.getRandomValues(bytes);
    return bytes;
  }
  for (let i = 0; i < length; i++) {
    bytes[i] = Math.floor(Math.random() * 256);
  }
  return bytes;
}

export function generateHouseholdId(): string {
  const bytes = getCryptoRandomBytes(12);
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `hh_${hex}`;
}

export function generateJoinCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = getCryptoRandomBytes(8);
  let out = '';
  for (let i = 0; i < 8; i++) {
    out += chars[bytes[i] % chars.length];
  }
  return out;
}

const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/**
 * Strips undefined values and dangerous prototype-pollution keys recursively
 * so Firestore writes and JSON imports remain strictly clean and safe.
 */
export function stripUndefinedDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined && !DANGEROUS_KEYS.has(k)) {
        out[k] = stripUndefinedDeep(v);
      }
    }
    return out as T;
  }
  return value;
}
