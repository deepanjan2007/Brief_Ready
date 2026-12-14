import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getFirestore,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Timestamp,
  type Unsubscribe,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import { analyzeRequest } from './lib/briefEngine';
import type { ProjectWorkspace } from './types/workspace';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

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
      userId: auth.currentUser?.uid ?? null,
      email: auth.currentUser?.email ?? null,
      emailVerified: auth.currentUser?.emailVerified ?? null,
      isAnonymous: auth.currentUser?.isAnonymous ?? null,
      tenantId: auth.currentUser?.tenantId ?? null,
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

async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();

export type BriefStatus = 'Draft' | 'Sent' | 'Approved';
export type DraftLang = 'en' | 'hi' | 'bn' | 'es' | 'fr';
export type ReviewRole =
  | 'Student'
  | 'Client'
  | 'Freelancer'
  | 'Developer'
  | 'Judge'
  | 'Agency lead'
  | 'Other';

export interface SavedBriefDoc {
  id: string;
  ownerId: string;
  title: string;
  score: number;
  status: BriefStatus;
  request: string;
  brief: string;
  questions: string;
  lang: DraftLang;
  shareId: string;
  time: number;
  updatedAt: number;
}

export interface SharedBriefDoc {
  owner: string;
  briefId: string;
  title: string;
  score: number;
  brief: string;
  questions: string;
  time: number;
}

export interface CommunityReviewDoc {
  uid: string;
  name: string;
  role: ReviewRole;
  stars: number;
  text: string;
  isPublic: boolean;
  time: number;
}

const VALID_ROLES: readonly ReviewRole[] = [
  'Student',
  'Client',
  'Freelancer',
  'Developer',
  'Judge',
  'Agency lead',
  'Other',
];

const VALID_DRAFT_LANGS: readonly DraftLang[] = ['en', 'hi', 'bn', 'es', 'fr'];

function toMillis(v: unknown): number {
  if (v && typeof v === 'object' && 'toMillis' in v && typeof (v as Timestamp).toMillis === 'function') {
    return (v as Timestamp).toMillis();
  }
  if (typeof v === 'number') return v;
  return Date.now();
}

function clampString(value: string, maxLength: number, fallback: string): string {
  const trimmed = value.trim();
  if (!trimmed) return fallback;
  return trimmed.slice(0, maxLength);
}

export function formatAuthError(error: unknown): string {
  const code =
    error && typeof error === 'object' && 'code' in error ? String((error as { code: unknown }).code) : '';
  const map: Record<string, string> = {
    'auth/unauthorized-domain':
      'This domain is not authorized for Google sign-in yet. Check Firebase Authentication authorized domains.',
    'auth/operation-not-supported-in-this-environment':
      'Google sign-in requires an HTTPS web environment.',
    'auth/popup-blocked':
      'Your browser blocked the Google sign-in pop-up. Allow pop-ups for this site and try again.',
    'auth/popup-closed-by-user': 'Google sign-in was cancelled.',
    'auth/cancelled-popup-request': 'Google sign-in was cancelled.',
    'auth/operation-not-allowed':
      'Google Sign-In is not enabled in Firebase Authentication.',
    'auth/network-request-failed': 'Network error during Google sign-in. Please try again.',
  };
  if (code && map[code]) return map[code];
  const msg = error instanceof Error ? error.message : String(error);
  return code ? `Sign-in failed (${code})` : `Sign-in failed: ${msg}`;
}

export async function signInWithGoogle(): Promise<User> {
  const result = await signInWithPopup(auth, googleProvider);
  await ensureUserProfile(result.user);
  return result.user;
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

export function subscribeAuth(callback: (user: User | null) => void): Unsubscribe {
  return onAuthStateChanged(auth, callback);
}

export async function ensureUserProfile(user: User): Promise<void> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  const displayName = clampString(user.displayName || 'Google user', 80, 'Google user');
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid: user.uid,
        displayName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else if (snap.data()?.displayName !== displayName) {
      await updateDoc(ref, {
        displayName,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribeBriefs(
  uid: string,
  onData: (briefs: SavedBriefDoc[]) => void,
  onError: (err: unknown) => void
): Unsubscribe {
  const path = `users/${uid}/briefs`;
  const q = query(collection(db, 'users', uid, 'briefs'), where('ownerId', '==', uid), limit(50));
  return onSnapshot(
    q,
    (snapshot) => {
      const items: SavedBriefDoc[] = snapshot.docs
        .map((d) => {
          const data = d.data();
          return {
            id: d.id,
            ownerId: String(data.ownerId || uid),
            title: String(data.title || 'Client project'),
            score: Number(data.score ?? 0),
            status: (data.status === 'Sent' || data.status === 'Approved' ? data.status : 'Draft') as BriefStatus,
            request: String(data.request || ''),
            brief: String(data.brief || ''),
            questions: String(data.questions || ''),
            lang: (VALID_DRAFT_LANGS.includes(data.lang) ? data.lang : 'en') as DraftLang,
            shareId: String(data.shareId || ''),
            time: toMillis(data.time),
            updatedAt: toMillis(data.updatedAt ?? data.time),
          };
        })
        .sort((a, b) => b.time - a.time);
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped);
      }
    }
  );
}

export async function saveBriefToCloud(input: {
  title: string;
  score: number;
  request: string;
  brief: string;
  questions: string;
  lang: string;
}): Promise<string> {
  const currentUser = auth.currentUser;
  if (!currentUser) throw new Error('Not signed in');
  await ensureUserProfile(currentUser);

  const path = `users/${currentUser.uid}/briefs`;
  const safeLang: DraftLang = VALID_DRAFT_LANGS.includes(input.lang as DraftLang)
    ? (input.lang as DraftLang)
    : 'en';
  const payload = {
    ownerId: currentUser.uid,
    title: clampString(input.title, 200, 'Client project'),
    score: Math.max(0, Math.min(100, Math.round(input.score))),
    status: 'Draft' as BriefStatus,
    request: clampString(input.request, 20000, 'Client request'),
    brief: clampString(input.brief, 30000, 'Project brief'),
    questions: clampString(input.questions, 15000, '✓'),
    lang: safeLang,
    shareId: '',
    time: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    const ref = await addDoc(collection(db, 'users', currentUser.uid, 'briefs'), payload);
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function advanceBriefStatus(
  briefId: string,
  currentStatus: BriefStatus
): Promise<BriefStatus> {
  const currentUser = auth.currentUser;
  if (!currentUser) throw new Error('Not signed in');
  if (currentStatus === 'Approved') return 'Approved';

  const nextStatus: BriefStatus = currentStatus === 'Draft' ? 'Sent' : 'Approved';
  const path = `users/${currentUser.uid}/briefs/${briefId}`;
  try {
    await updateDoc(doc(db, 'users', currentUser.uid, 'briefs', briefId), {
      status: nextStatus,
      updatedAt: serverTimestamp(),
    });
    return nextStatus;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

function generateShareId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  return Array.from(bytes, (n) => (n % 36).toString(36)).join('');
}

export async function createShareLink(brief: SavedBriefDoc): Promise<string> {
  const currentUser = auth.currentUser;
  if (!currentUser) throw new Error('Not signed in');

  const shareId = generateShareId();
  const shareRef = doc(db, 'shares', shareId);
  const briefRef = doc(db, 'users', currentUser.uid, 'briefs', brief.id);
  const path = `shares/${shareId}`;

  try {
    const batch = writeBatch(db);
    batch.set(shareRef, {
      owner: currentUser.uid,
      briefId: brief.id,
      title: clampString(brief.title, 200, 'Client project'),
      score: Math.max(0, Math.min(100, Math.round(brief.score))),
      brief: clampString(brief.brief, 30000, 'Project brief'),
      questions: clampString(brief.questions, 15000, '✓'),
      time: serverTimestamp(),
    });
    batch.update(briefRef, {
      shareId,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return shareId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function revokeShareLink(brief: SavedBriefDoc): Promise<void> {
  const currentUser = auth.currentUser;
  if (!currentUser || !brief.shareId) return;

  const shareRef = doc(db, 'shares', brief.shareId);
  const briefRef = doc(db, 'users', currentUser.uid, 'briefs', brief.id);
  const path = `shares/${brief.shareId}`;

  try {
    const batch = writeBatch(db);
    batch.delete(shareRef);
    batch.update(briefRef, {
      shareId: '',
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteBriefFromCloud(brief: SavedBriefDoc): Promise<void> {
  const currentUser = auth.currentUser;
  if (!currentUser) throw new Error('Not signed in');

  const briefRef = doc(db, 'users', currentUser.uid, 'briefs', brief.id);
  const path = `users/${currentUser.uid}/briefs/${brief.id}`;

  try {
    if (brief.shareId) {
      const shareRef = doc(db, 'shares', brief.shareId);
      await deleteDoc(shareRef).catch(() => undefined);
    }
    const wsRef = doc(db, 'users', currentUser.uid, 'workspaces', brief.id);
    await deleteDoc(wsRef).catch(() => undefined);
    await deleteDoc(briefRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchSharedBrief(shareId: string): Promise<SharedBriefDoc | null> {
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(shareId)) return null;
  const path = `shares/${shareId}`;
  try {
    const snap = await getDoc(doc(db, 'shares', shareId));
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      owner: String(data.owner || ''),
      briefId: String(data.briefId || ''),
      title: String(data.title || 'Client project'),
      score: Number(data.score ?? 0),
      brief: String(data.brief || ''),
      questions: String(data.questions || ''),
      time: toMillis(data.time),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export function subscribeReviews(
  onData: (reviews: CommunityReviewDoc[]) => void,
  onError: (err: unknown) => void
): Unsubscribe {
  const path = 'reviews';
  const q = query(collection(db, 'reviews'), where('isPublic', '==', true), limit(50));
  return onSnapshot(
    q,
    (snapshot) => {
      const list: CommunityReviewDoc[] = snapshot.docs
        .map((d) => {
          const data = d.data();
          return {
            uid: String(data.uid || d.id),
            name: String(data.name || 'Google user'),
            role: (VALID_ROLES.includes(data.role) ? data.role : 'Other') as ReviewRole,
            stars: Math.max(1, Math.min(5, Math.round(Number(data.stars || 5)))),
            text: String(data.text || ''),
            isPublic: Boolean(data.isPublic),
            time: toMillis(data.time),
          };
        })
        .sort((a, b) => b.time - a.time);
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped);
      }
    }
  );
}

export async function postCommunityReview(input: {
  stars: number;
  role: ReviewRole;
  text: string;
}): Promise<void> {
  const currentUser = auth.currentUser;
  if (!currentUser) throw new Error('Not signed in');

  const path = `reviews/${currentUser.uid}`;
  const safeRole: ReviewRole = VALID_ROLES.includes(input.role) ? input.role : 'Other';
  const safeStars = Math.max(1, Math.min(5, Math.round(input.stars)));
  const safeText = clampString(input.text, 500, '');
  if (!safeText) throw new Error('Review text is required');

  const name = clampString(currentUser.displayName || 'Google user', 80, 'Google user');

  try {
    await setDoc(doc(db, 'reviews', currentUser.uid), {
      uid: currentUser.uid,
      name,
      role: safeRole,
      stars: safeStars,
      text: safeText,
      isPublic: true,
      time: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateBriefContentInCloud(
  briefId: string,
  input: { title: string; score: number; brief: string; questions: string }
): Promise<void> {
  const currentUser = auth.currentUser;
  if (!currentUser) return;
  const path = `users/${currentUser.uid}/briefs/${briefId}`;
  try {
    await updateDoc(doc(db, 'users', currentUser.uid, 'briefs', briefId), {
      title: clampString(input.title, 200, 'Client project'),
      score: Math.max(0, Math.min(100, Math.round(input.score))),
      brief: clampString(input.brief, 30000, 'Project brief'),
      questions: clampString(input.questions, 15000, '✓'),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefined(item)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefined(v);
      }
    }
    return out as T;
  }
  return value;
}

export async function saveWorkspaceToCloud(
  briefId: string,
  workspace: ProjectWorkspace
): Promise<void> {
  const currentUser = auth.currentUser;
  if (!currentUser) return;
  await ensureUserProfile(currentUser);

  const path = `users/${currentUser.uid}/workspaces/${briefId}`;
  const ref = doc(db, 'users', currentUser.uid, 'workspaces', briefId);
  const safeLang: DraftLang = VALID_DRAFT_LANGS.includes(workspace.lang as DraftLang)
    ? (workspace.lang as DraftLang)
    : 'en';

  const sanitized = stripUndefined({
    ownerId: currentUser.uid,
    briefId,
    projectTitle: clampString(workspace.projectTitle, 200, 'Client project'),
    originalInput: clampString(workspace.originalInput, 20000, 'Client request'),
    lang: safeLang,
    aiEnriched: Boolean(workspace.aiEnriched),
    originalAiSections: workspace.originalAiSections.slice(0, 30),
    sections: workspace.sections.slice(0, 30),
    deliverables: workspace.deliverables.slice(0, 40),
    questions: workspace.questions.slice(0, 40),
    scopeChecks: workspace.scopeChecks.slice(0, 30),
    versions: workspace.versions.slice(-20),
    chatHistory: workspace.chatHistory.slice(-40),
  });

  try {
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      await updateDoc(ref, {
        ...sanitized,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ...sanitized,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function loadWorkspaceFromCloud(briefId: string): Promise<ProjectWorkspace | null> {
  const currentUser = auth.currentUser;
  if (!currentUser || !/^[a-zA-Z0-9_-]{1,128}$/.test(briefId)) return null;
  const path = `users/${currentUser.uid}/workspaces/${briefId}`;
  try {
    const snap = await getDoc(doc(db, 'users', currentUser.uid, 'workspaces', briefId));
    if (!snap.exists()) return null;
    const d = snap.data();
    const originalInput = String(d.originalInput || '');
    return {
      workspaceId: briefId,
      cloudBriefId: briefId,
      projectTitle: String(d.projectTitle || 'Client project'),
      originalInput,
      originalAnalysis: analyzeRequest(originalInput),
      originalAiSections: Array.isArray(d.originalAiSections) ? d.originalAiSections : [],
      sections: Array.isArray(d.sections) ? d.sections : [],
      deliverables: Array.isArray(d.deliverables) ? d.deliverables : [],
      questions: Array.isArray(d.questions) ? d.questions : [],
      scopeChecks: Array.isArray(d.scopeChecks) ? d.scopeChecks : [],
      versions: Array.isArray(d.versions) ? d.versions : [],
      chatHistory: Array.isArray(d.chatHistory) ? d.chatHistory : [],
      aiEnriched: Boolean(d.aiEnriched),
      lang: String(d.lang || 'en'),
      createdAt: toMillis(d.createdAt),
      updatedAt: toMillis(d.updatedAt),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}
