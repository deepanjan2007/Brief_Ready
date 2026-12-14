import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  advanceBriefStatus,
  createShareLink,
  deleteBriefFromCloud,
  ensureUserProfile,
  fetchSharedBrief,
  formatAuthError,
  loadWorkspaceFromCloud,
  postCommunityReview,
  revokeShareLink,
  saveBriefToCloud,
  saveWorkspaceToCloud,
  signInWithGoogle,
  signOutUser,
  subscribeAuth,
  subscribeBriefs,
  subscribeReviews,
  updateBriefContentInCloud,
  type CommunityReviewDoc,
  type ReviewRole,
  type SavedBriefDoc,
  type SharedBriefDoc,
} from './firebase';
import {
  analyzeRequest,
  buildBrief,
  buildQuestions,
  CHECKPOINTS,
  findMatches,
  formatDate,
  getBriefTitle,
  getTranslation,
  HERO_DEMOS,
  LANGS,
  SAMPLE_NAMES,
  SAMPLES,
  TRANSLATIONS,
  VAGUE_RE,
  wordCount,
  type AnalysisResult,
  type FindingState,
  type SampleKey,
} from './lib/briefEngine';
import {
  calculateReadiness,
  computeChangedSections,
  createInitialWorkspace,
  makeId,
  serializeQuestionsToText,
  serializeWorkspaceToMarkdown,
} from './lib/readiness';
import { requestWorkspaceExtraction } from './lib/aiClient';
import {
  DynamicAnalytics,
  getPreviewAnalysis,
  type CurveballOption,
} from './components/DynamicAnalytics';
import { ProjectWorkspaceShell } from './components/workspace/ProjectWorkspaceShell';
import type {
  AnswerSuggestion,
  AssistantMessage,
  AssistantProposal,
  BriefSection,
  ClientQuestionItem,
  DeliverableItem,
  ProjectVersion,
  ProjectWorkspace,
  ScopeChangeItem,
  ScopeDecision,
  WorkspaceTab,
} from './types/workspace';

declare global {
  interface Window {
    Tesseract?: {
      createWorker: (
        lang: string,
        oem?: number,
        options?: { logger?: (m: { status: string; progress: number }) => void }
      ) => Promise<{
        recognize: (img: File) => Promise<{ data: { text: string } }>;
        terminate: () => Promise<void>;
      }>;
    };
  }
}

const SECTION_IDS = ['home', 'how', 'compare', 'channels', 'engine', 'studio', 'library', 'reviews'] as const;
const COMPARE_TEXT =
  'Hey! Can you build a sleek website for our bakery ASAP? Keep it simple with online ordering. We’ll send the photos later.';

function FlowArrow() {
  return (
    <div className="flow-connector" aria-hidden="true">
      <svg viewBox="0 0 44 30" fill="none">
        <path
          d="M 2 15 L 34 15"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          className="flow-dash"
        />
        <path
          d="M 27 8 L 36 15 L 27 22"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="flow-head"
        />
      </svg>
    </div>
  );
}

function BriefLogo() {
  return (
    <svg className="lg" viewBox="0 0 48 48" aria-hidden="true">
      <rect width="48" height="48" rx="12" fill="#0f172a" />
      <path d="M15 9h13l8 8v18a3 3 0 0 1-3 3H15a3 3 0 0 1-3-3V12a3 3 0 0 1 3-3z" fill="#fff" />
      <path d="M28 9v8h8" fill="#cbd5e1" />
      <path d="M17 22h14M17 27h8" stroke="#0f172a" strokeWidth="2.4" strokeLinecap="round" />
      <circle cx="35" cy="35" r="8.5" fill="#2563eb" stroke="#0f172a" strokeWidth="2" />
      <path
        d="M31.4 35l2.5 2.5 4.3-4.8"
        fill="none"
        stroke="#fff"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function GoogleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
      <path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <path
        fill="#FBBC05"
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
    </svg>
  );
}

function loadScript(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${src}"]`);
    if (existing) {
      resolve();
      return;
    }
    const s = document.createElement('script');
    s.src = src;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error('Failed to load script'));
    document.head.appendChild(s);
  });
}

function downloadFile(name: string, content: string, type = 'text/plain') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([content], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

function lsGet<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw == null ? fallback : (JSON.parse(raw) as T);
  } catch {
    return fallback;
  }
}

function lsSet(key: string, val: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(val));
  } catch {
    // ignore storage errors
  }
}

export default function App() {
  // Theme
  const [dark, setDark] = useState<boolean>(() => lsGet<string>('br-theme', 'light') === 'dark');
  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    lsSet('br-theme', dark ? 'dark' : 'light');
  }, [dark]);

  // Language
  const [lang, setLangState] = useState<string>(() => lsGet<string>('br-lang', 'en'));

  // Toast
  const [toastMsg, setToastMsg] = useState('');
  const [toastOpen, setToastOpen] = useState(false);
  const toastTimer = useRef<number | null>(null);
  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    setToastOpen(true);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToastOpen(false), Math.max(2400, msg.length * 55));
  }, []);

  const copyText = useCallback(
    (text: string, msg = 'Copied ✓') => {
      if (navigator.clipboard) {
        navigator.clipboard.writeText(text).then(
          () => showToast(msg),
          () => showToast('Select and copy manually')
        );
      } else {
        showToast('Select and copy manually');
      }
    },
    [showToast]
  );

  // Firebase Auth & Firestore state
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [briefs, setBriefs] = useState<SavedBriefDoc[]>([]);
  const [briefsLoading, setBriefsLoading] = useState(false);
  const [reviews, setReviews] = useState<CommunityReviewDoc[]>([]);
  const [savingBrief, setSavingBrief] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Review form state
  const [rating, setRating] = useState(0);
  const [reviewRole, setReviewRole] = useState<ReviewRole>('Student');
  const [reviewText, setReviewText] = useState('');
  const [postingReview, setPostingReview] = useState(false);

  // Share view overlay state
  const [shareId, setShareId] = useState<string | null>(() =>
    window.location.hash.startsWith('#share=')
      ? decodeURIComponent(window.location.hash.slice(7))
      : null
  );
  const [shareLoading, setShareLoading] = useState(false);
  const [shareDoc, setShareDoc] = useState<SharedBriefDoc | null>(null);
  const [shareError, setShareError] = useState<string | null>(null);

  // Hero demo state
  const [heroKey, setHeroKey] = useState<'bakery' | 'student'>('bakery');
  const [heroActiveFind, setHeroActiveFind] = useState<string | null>(null);
  const [heroResolved, setHeroResolved] = useState<Record<string, boolean>>({});

  // Compare section state
  const [cmpView, setCmpView] = useState<'split' | 'raw' | 'after'>('split');
  const [cmpActiveGroup, setCmpActiveGroup] = useState<'c' | 'u' | 'm' | null>(null);

  // Checkpoint tester state
  const [openCheckpoints, setOpenCheckpoints] = useState<Record<number, boolean>>({});
  const [checkpointInputs, setCheckpointInputs] = useState<Record<number, string>>(() =>
    Object.fromEntries(CHECKPOINTS.map((c, idx) => [idx, c.ex]))
  );

  // Studio & Unified Project Workspace state (restored from localStorage if present)
  const initialSavedWorkspace = useMemo(() => {
    const saved = lsGet<ProjectWorkspace | null>('br-active-workspace-v1', null);
    if (saved && typeof saved.originalInput === 'string' && saved.originalInput.trim()) {
      return {
        ...saved,
        originalAnalysis: analyzeRequest(saved.originalInput),
      };
    }
    return null;
  }, []);

  const [studioMode, setStudioMode] = useState<'text' | 'ocr'>('text');
  const [inputText, setInputText] = useState<string>(() => initialSavedWorkspace?.originalInput || '');
  const [workspace, setWorkspace] = useState<ProjectWorkspace | null>(() => initialSavedWorkspace);
  const [workspaceTab, setWorkspaceTab] = useState<WorkspaceTab>('overview');
  const [workspaceFilter, setWorkspaceFilter] = useState<string | undefined>(undefined);
  const [saveStatus, setSaveStatus] = useState<'saved' | 'saving' | 'unsaved'>('saved');
  const [lastSavedAt, setLastSavedAt] = useState<number | null>(() => initialSavedWorkspace?.updatedAt || null);
  const [extractingAi, setExtractingAi] = useState(false);

  const [currentReview, setCurrentReview] = useState<{ text: string; a: AnalysisResult } | null>(() =>
    initialSavedWorkspace
      ? { text: initialSavedWorkspace.originalInput, a: initialSavedWorkspace.originalAnalysis }
      : null
  );
  const [originalBeforeCurveball, setOriginalBeforeCurveball] = useState<string | null>(null);
  const [focusedFindingId, setFocusedFindingId] = useState<string | null>(null);
  const [checklistChecks, setChecklistChecks] = useState<boolean[]>(() =>
    initialSavedWorkspace
      ? initialSavedWorkspace.originalAnalysis.res.map((r) => r.state === 'confirmed')
      : []
  );
  const [ocrPreview, setOcrPreview] = useState<string | null>(null);
  const [ocrStatus, setOcrStatus] = useState('');

  // Scroll UI state
  const [scrollProgress, setScrollProgress] = useState(0);
  const [activeSection, setActiveSection] = useState<string>('home');
  const [atBottom, setAtBottom] = useState(false);

  // Count-up stats
  const [statVals, setStatVals] = useState([10, 5, 9, 4]);
  const statsRef = useRef<HTMLDivElement | null>(null);
  const statsAnimated = useRef(false);

  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const demoTimers = useRef<number[]>([]);

  // Subscribe to Firebase Auth
  useEffect(() => {
    const unsub = subscribeAuth((u) => {
      setUser(u);
      setAuthReady(true);
      if (u) {
        ensureUserProfile(u).catch((err) => {
          console.error('Failed to ensure user profile:', err);
        });
      }
    });
    return unsub;
  }, []);

  // Subscribe to private briefs when authenticated
  useEffect(() => {
    if (!authReady || !user?.uid) {
      setBriefs([]);
      setBriefsLoading(false);
      return;
    }
    setBriefsLoading(true);
    const unsub = subscribeBriefs(
      user.uid,
      (list) => {
        setBriefs(list);
        setBriefsLoading(false);
      },
      () => {
        setBriefsLoading(false);
        showToast('Could not load your saved briefs. Please try signing in again.');
      }
    );
    return unsub;
  }, [authReady, user?.uid, showToast]);

  // Subscribe to public community reviews
  useEffect(() => {
    const unsub = subscribeReviews(
      (list) => setReviews(list),
      () => showToast('Could not load community reviews right now.')
    );
    return unsub;
  }, [showToast]);

  // Share link hash listener
  useEffect(() => {
    const onHash = () => {
      if (window.location.hash.startsWith('#share=')) {
        setShareId(decodeURIComponent(window.location.hash.slice(7)));
      }
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  useEffect(() => {
    if (!shareId) {
      setShareDoc(null);
      setShareError(null);
      return;
    }
    let cancelled = false;
    setShareLoading(true);
    setShareError(null);
    fetchSharedBrief(shareId)
      .then((docData) => {
        if (!cancelled) {
          setShareDoc(docData);
          setShareLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setShareError('Unable to load this shared brief right now.');
          setShareLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [shareId]);

  // Scroll UX
  useEffect(() => {
    const onScroll = () => {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      const p = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0;
      setScrollProgress(p);
      setAtBottom(window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 80);

      let current = 'home';
      for (const id of SECTION_IDS) {
        const el = document.getElementById(id);
        if (el && el.getBoundingClientRect().top < window.innerHeight / 2) {
          current = id;
        }
      }
      setActiveSection(current);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, []);

  // Stats count-up animation
  useEffect(() => {
    const el = statsRef.current;
    if (!el || statsAnimated.current || !('IntersectionObserver' in window)) return;
    const targets = [10, 5, 9, 4];
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && !statsAnimated.current) {
          statsAnimated.current = true;
          observer.disconnect();
          const start = performance.now();
          const duration = 700;
          const tick = (now: number) => {
            const t = Math.min(1, (now - start) / duration);
            setStatVals(targets.map((target) => Math.max(1, Math.round(target * t))));
            if (t < 1) requestAnimationFrame(tick);
          };
          requestAnimationFrame(tick);
        }
      },
      { threshold: 0.4 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Demo timers cleanup
  const stopDemo = useCallback(() => {
    demoTimers.current.forEach((id) => {
      window.clearInterval(id);
      window.clearTimeout(id);
    });
    demoTimers.current = [];
  }, []);

  useEffect(() => stopDemo, [stopDemo]);

  // Autosave workspace to localStorage + Cloud Firestore (debounced)
  const autosaveSkipFirst = useRef(true);
  useEffect(() => {
    if (!workspace) {
      try {
        localStorage.removeItem('br-active-workspace-v1');
      } catch {
        // ignore storage errors
      }
      return;
    }
    if (autosaveSkipFirst.current) {
      autosaveSkipFirst.current = false;
      return;
    }
    setSaveStatus('saving');
    const timer = window.setTimeout(() => {
      lsSet('br-active-workspace-v1', workspace);
      setLastSavedAt(Date.now());
      setSaveStatus('saved');

      if (user && workspace.cloudBriefId) {
        const cloudId = workspace.cloudBriefId;
        const linkedBrief = briefs.find((b) => b.id === cloudId);
        void saveWorkspaceToCloud(cloudId, workspace).catch((err) => {
          console.error('Background workspace sync failed:', err);
        });
        if (!linkedBrief || linkedBrief.status !== 'Approved') {
          const readiness = calculateReadiness(workspace);
          void updateBriefContentInCloud(cloudId, {
            title: workspace.projectTitle,
            score: readiness.score,
            brief: serializeWorkspaceToMarkdown(workspace),
            questions: serializeQuestionsToText(workspace),
          }).catch((err) => {
            console.error('Background brief summary sync failed:', err);
          });
        }
      }
    }, 650);
    return () => window.clearTimeout(timer);
  }, [workspace, user, briefs]);

  const appendVersionSnapshot = useCallback(
    (ws: ProjectWorkspace, summary: string): ProjectWorkspace => {
      const readiness = calculateReadiness(ws);
      const latest = ws.versions[ws.versions.length - 1];
      const nextNum = latest ? latest.versionNumber + 1 : 1;
      const changedSections = latest
        ? computeChangedSections(latest.snapshot.sections, ws.sections)
        : ws.sections.map((s) => s.title);
      const version: ProjectVersion = {
        id: makeId('ver'),
        versionNumber: nextNum,
        timestamp: Date.now(),
        author: user?.displayName || user?.email || 'Workspace User',
        summary,
        changedSections,
        snapshot: {
          projectTitle: ws.projectTitle,
          sections: ws.sections.map((s) => ({ ...s })),
          deliverables: ws.deliverables.map((d) => ({
            ...d,
            relatedRequirements: [...d.relatedRequirements],
            acceptanceCriteria: [...d.acceptanceCriteria],
            dependencies: [...d.dependencies],
          })),
          questions: ws.questions.map((q) => ({ ...q })),
          readinessScore: readiness.score,
        },
      };
      return {
        ...ws,
        updatedAt: Date.now(),
        versions: [...ws.versions, version],
      };
    },
    [user]
  );

  const handleSetLang = useCallback(
    (newLang: string) => {
      setLangState(newLang);
      lsSet('br-lang', newLang);
      setWorkspace((prev) => (prev ? { ...prev, lang: newLang, updatedAt: Date.now() } : prev));
      if (!TRANSLATIONS[newLang]) {
        showToast(
          'Drafts are available in 5 languages. Your input is accepted, and the draft will be in English.'
        );
      }
    },
    [showToast]
  );

  const runReview = useCallback(
    (overrideText?: string) => {
      stopDemo();
      const raw = (overrideText ?? inputText).trim();
      if (!raw) {
        showToast('Paste a client request first');
        return;
      }
      const analysis = analyzeRequest(raw);
      const authorName = user?.displayName || 'Workspace User';
      const nextWs = createInitialWorkspace(raw, lang, authorName, analysis);
      setCurrentReview({ text: raw, a: analysis });
      setWorkspace(nextWs);
      setChecklistChecks(analysis.res.map((r) => r.state === 'confirmed'));
      setWorkspaceTab('overview');
      setWorkspaceFilter(undefined);
      setFocusedFindingId(null);
    },
    [inputText, lang, showToast, stopDemo, user]
  );

  const loadSample = useCallback(
    (key: SampleKey, shouldRun = true) => {
      stopDemo();
      setStudioMode('text');
      setOriginalBeforeCurveball(null);
      const txt = SAMPLES[key];
      setInputText(txt);
      if (shouldRun) {
        const analysis = analyzeRequest(txt);
        const authorName = user?.displayName || 'Workspace User';
        setCurrentReview({ text: txt, a: analysis });
        setWorkspace(createInitialWorkspace(txt, lang, authorName, analysis));
        setChecklistChecks(analysis.res.map((r) => r.state === 'confirmed'));
        setWorkspaceTab('overview');
        setWorkspaceFilter(undefined);
        setFocusedFindingId(null);
      }
    },
    [lang, stopDemo, user]
  );

  const runAutoDemo = useCallback(() => {
    stopDemo();
    document.getElementById('studio')?.scrollIntoView({ behavior: 'smooth' });
    setStudioMode('text');
    setOriginalBeforeCurveball(null);
    setInputText('');
    setCurrentReview(null);
    setWorkspace(null);
    const txt = SAMPLES.vague;
    let i = 0;
    const intervalId = window.setInterval(() => {
      i += 1;
      setInputText(txt.slice(0, i));
      if (i >= txt.length) {
        window.clearInterval(intervalId);
        const t1 = window.setTimeout(() => {
          const analysis = analyzeRequest(txt);
          const authorName = user?.displayName || 'Workspace User';
          setCurrentReview({ text: txt, a: analysis });
          setWorkspace(createInitialWorkspace(txt, lang, authorName, analysis));
          setChecklistChecks(analysis.res.map((r) => r.state === 'confirmed'));
          setWorkspaceTab('overview');
          const t2 = window.setTimeout(() => setWorkspaceTab('brief'), 2600);
          const t3 = window.setTimeout(() => setWorkspaceTab('questions'), 5200);
          const t4 = window.setTimeout(() => setWorkspaceTab('overview'), 8000);
          demoTimers.current.push(t2, t3, t4);
        }, 500);
        demoTimers.current.push(t1);
      }
    }, 24);
    demoTimers.current.push(intervalId);
  }, [lang, stopDemo, user]);

  // Google Sign-In handler
  const handleGoogleSignIn = useCallback(async (): Promise<User | null> => {
    if (authBusy) return null;
    setAuthBusy(true);
    try {
      const signedInUser = await signInWithGoogle();
      showToast(`Signed in as ${signedInUser.displayName || signedInUser.email || 'Google user'} ✓`);
      return signedInUser;
    } catch (error) {
      showToast(formatAuthError(error));
      return null;
    } finally {
      setAuthBusy(false);
    }
  }, [authBusy, showToast]);

  const handleSignOut = useCallback(async () => {
    try {
      await signOutUser();
      showToast('Signed out');
    } catch {
      showToast('Could not sign out. Please try again.');
    }
  }, [showToast]);

  const handleSaveBrief = useCallback(async () => {
    if (!workspace || savingBrief) return;
    let activeUser = user;
    if (!activeUser) {
      showToast('Sign in with Google to save briefs');
      activeUser = await handleGoogleSignIn();
      if (!activeUser) return;
    }
    setSavingBrief(true);
    try {
      const readiness = calculateReadiness(workspace);
      const mdBrief = serializeWorkspaceToMarkdown(workspace);
      const questionsTxt = serializeQuestionsToText(workspace);

      if (workspace.cloudBriefId) {
        const linked = briefs.find((b) => b.id === workspace.cloudBriefId);
        await saveWorkspaceToCloud(workspace.cloudBriefId, workspace);
        if (!linked || linked.status !== 'Approved') {
          await updateBriefContentInCloud(workspace.cloudBriefId, {
            title: workspace.projectTitle,
            score: readiness.score,
            brief: mdBrief,
            questions: questionsTxt,
          });
        }
        showToast('Synced workspace to Cloud Firestore ✓');
      } else {
        const briefId = await saveBriefToCloud({
          title: workspace.projectTitle,
          score: readiness.score,
          request: workspace.originalInput,
          brief: mdBrief,
          questions: questionsTxt,
          lang: TRANSLATIONS[workspace.lang] ? workspace.lang : 'en',
        });
        const linkedWs: ProjectWorkspace = {
          ...workspace,
          cloudBriefId: briefId,
          updatedAt: Date.now(),
        };
        setWorkspace(linkedWs);
        lsSet('br-active-workspace-v1', linkedWs);
        await saveWorkspaceToCloud(briefId, linkedWs);
        showToast('Saved full workspace to your cloud library ✓');
      }
    } catch {
      showToast('Could not save workspace right now. Please try again.');
    } finally {
      setSavingBrief(false);
    }
  }, [briefs, handleGoogleSignIn, savingBrief, showToast, user, workspace]);

  // AI Deep Workspace Extraction
  const handleExtractWithAi = useCallback(async () => {
    if (!workspace || extractingAi) return;
    setExtractingAi(true);
    try {
      const deterministicSummary = workspace.originalAnalysis.res
        .map((r) => `${r.name} [${r.state}]: ${r.note}`)
        .join('\n');
      const res = await requestWorkspaceExtraction({
        originalInput: workspace.originalInput,
        deterministicSummary,
        lang: workspace.lang,
      });
      const now = Date.now();
      const newSections: BriefSection[] = (res.sections || []).map((s) => ({
        id: makeId('sec'),
        title: s.title,
        content: s.content,
        updatedAt: now,
      }));
      const newDeliverables: DeliverableItem[] = (res.deliverables || []).map((d) => ({
        ...d,
        id: makeId('del'),
      }));
      const newQuestions: ClientQuestionItem[] = (res.questions || []).map((q) => {
        const linked = newDeliverables.find(
          (d) => d.name.toLowerCase() === q.relatedDeliverableName.toLowerCase()
        );
        return {
          id: makeId('q'),
          title: q.title,
          explanation: q.explanation,
          priority: q.priority,
          whyRequired: q.whyRequired,
          relatedDeliverableId: linked?.id || null,
          relatedDeliverableName: linked?.name || q.relatedDeliverableName || 'General Project Scope',
          status: 'Pending',
          clientAnswer: '',
          aiSuggestion: null,
        };
      });

      setWorkspace((prev) => {
        if (!prev) return prev;
        const enriched: ProjectWorkspace = {
          ...prev,
          projectTitle: res.projectTitle || prev.projectTitle,
          originalAiSections: newSections.length ? newSections.map((s) => ({ ...s })) : prev.originalAiSections,
          sections: newSections.length ? newSections : prev.sections,
          deliverables: newDeliverables.length ? newDeliverables : prev.deliverables,
          questions: newQuestions.length ? newQuestions : prev.questions,
          aiEnriched: true,
          updatedAt: now,
        };
        return appendVersionSnapshot(enriched, 'AI extracted structured brief, deliverables & client questions');
      });
      showToast('AI extracted structured brief sections, deliverables & linked questions ✓');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'AI extraction failed');
    } finally {
      setExtractingAi(false);
    }
  }, [appendVersionSnapshot, extractingAi, showToast, workspace]);

  const handleManualSaveVersion = useCallback(
    (summary = 'Saved manual edits') => {
      setWorkspace((prev) => {
        if (!prev) return prev;
        const next = appendVersionSnapshot(prev, summary);
        lsSet('br-active-workspace-v1', next);
        setLastSavedAt(Date.now());
        setSaveStatus('saved');
        const vNum = next.versions[next.versions.length - 1]?.versionNumber ?? 1;
        showToast(`Saved changes as version v${vNum} ✓`);
        return next;
      });
    },
    [appendVersionSnapshot, showToast]
  );

  const handleResetToOriginalAi = useCallback(() => {
    setWorkspace((prev) => {
      if (!prev) return prev;
      const resetWs: ProjectWorkspace = {
        ...prev,
        sections: prev.originalAiSections.map((s) => ({ ...s, updatedAt: Date.now() })),
        updatedAt: Date.now(),
      };
      return appendVersionSnapshot(resetWs, 'Reset brief sections to original AI version');
    });
    showToast('Restored original AI brief sections ✓');
  }, [appendVersionSnapshot, showToast]);

  const handleApplyAnswerSuggestion = useCallback(
    (questionId: string, suggestion: AnswerSuggestion, deliverableId: string | null) => {
      setWorkspace((prev) => {
        if (!prev) return prev;
        const now = Date.now();
        const nextSections = [...prev.sections];
        for (const upd of suggestion.suggestedBriefUpdates) {
          const idx = nextSections.findIndex(
            (s) => s.title.toLowerCase() === upd.sectionTitle.toLowerCase()
          );
          if (idx >= 0) {
            nextSections[idx] = {
              ...nextSections[idx],
              content: upd.proposedContent,
              updatedAt: now,
            };
          } else {
            nextSections.push({
              id: makeId('sec'),
              title: upd.sectionTitle,
              content: upd.proposedContent,
              updatedAt: now,
            });
          }
        }

        const nextDeliverables = prev.deliverables.map((d) => {
          if (!suggestion.suggestedDeliverableUpdate) return d;
          const isMatch =
            (deliverableId && d.id === deliverableId) ||
            prev.questions.find((q) => q.id === questionId)?.relatedDeliverableName.toLowerCase() ===
              d.name.toLowerCase();
          if (!isMatch) return d;
          const extraCriteria = (suggestion.suggestedDeliverableUpdate.additionalCriteria || []).filter(
            (c) => c.trim() && !d.acceptanceCriteria.includes(c.trim())
          );
          return {
            ...d,
            status: suggestion.suggestedDeliverableUpdate.status,
            acceptanceCriteria: [...d.acceptanceCriteria, ...extraCriteria],
          };
        });

        const nextQuestions = prev.questions.map((q) =>
          q.id === questionId && q.aiSuggestion
            ? { ...q, status: 'Answered' as const, aiSuggestion: { ...q.aiSuggestion, applied: true } }
            : q
        );

        const qTitle = prev.questions.find((q) => q.id === questionId)?.title || 'client question';
        const updatedWs: ProjectWorkspace = {
          ...prev,
          sections: nextSections,
          deliverables: nextDeliverables,
          questions: nextQuestions,
          updatedAt: now,
        };
        return appendVersionSnapshot(updatedWs, `Applied client answer updates for “${qTitle.slice(0, 60)}”`);
      });
      showToast('Applied client answer updates to Brief & Deliverable ✓');
    },
    [appendVersionSnapshot, showToast]
  );

  const handleApplyAssistantProposal = useCallback(
    (messageId: string, proposal: AssistantProposal) => {
      setWorkspace((prev) => {
        if (!prev) return prev;
        const now = Date.now();
        const nextSections = [...prev.sections];
        for (const upd of proposal.briefUpdates) {
          const idx = nextSections.findIndex(
            (s) => s.title.toLowerCase() === upd.sectionTitle.toLowerCase()
          );
          if (idx >= 0) {
            nextSections[idx] = {
              ...nextSections[idx],
              content:
                upd.mode === 'replace'
                  ? upd.content
                  : `${nextSections[idx].content.trim()}\n\n${upd.content.trim()}`,
              updatedAt: now,
            };
          } else {
            nextSections.push({
              id: makeId('sec'),
              title: upd.sectionTitle,
              content: upd.content,
              isCustom: true,
              updatedAt: now,
            });
          }
        }

        const addedDeliverables: DeliverableItem[] = proposal.newDeliverables.map((d) => ({
          ...d,
          id: makeId('del'),
        }));
        const allDeliverables = [...prev.deliverables, ...addedDeliverables];

        const addedQuestions: ClientQuestionItem[] = proposal.newQuestions.map((q) => {
          const linked = allDeliverables.find(
            (d) => d.name.toLowerCase() === q.relatedDeliverableName.toLowerCase()
          );
          return {
            id: makeId('q'),
            title: q.title,
            explanation: q.explanation,
            priority: q.priority,
            whyRequired: q.whyRequired,
            relatedDeliverableId: linked?.id || null,
            relatedDeliverableName: linked?.name || q.relatedDeliverableName || 'General Project Scope',
            status: 'Pending',
            clientAnswer: '',
            aiSuggestion: null,
          };
        });

        const nextChat = prev.chatHistory.map((m) =>
          m.id === messageId && m.proposal
            ? { ...m, proposal: { ...m.proposal, status: 'applied' as const } }
            : m
        );

        const updatedWs: ProjectWorkspace = {
          ...prev,
          sections: nextSections,
          deliverables: allDeliverables,
          questions: [...addedQuestions, ...prev.questions],
          chatHistory: nextChat,
          updatedAt: now,
        };
        return appendVersionSnapshot(updatedWs, `Applied AI Assistant proposal: ${proposal.title}`);
      });
      showToast('Applied AI proposal to Brief, Deliverables & Questions ✓');
    },
    [appendVersionSnapshot, showToast]
  );

  const handleIgnoreAssistantProposal = useCallback(
    (messageId: string) => {
      setWorkspace((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          chatHistory: prev.chatHistory.map((m) =>
            m.id === messageId && m.proposal
              ? { ...m, proposal: { ...m.proposal, status: 'ignored' as const } }
              : m
          ),
          updatedAt: Date.now(),
        };
      });
      showToast('Suggestion ignored — project unchanged');
    },
    [showToast]
  );

  const handleDecideScopeChange = useCallback(
    (changeId: string, decision: ScopeDecision) => {
      setWorkspace((prev) => {
        if (!prev) return prev;
        const target = prev.scopeChecks.find((c) => c.id === changeId);
        if (!target) return prev;
        const now = Date.now();
        const nextScopeChecks = prev.scopeChecks.map((c) =>
          c.id === changeId ? { ...c, decision } : c
        );

        if (decision === 'approved') {
          const nextSections = [...prev.sections];
          const scopeIdx = nextSections.findIndex((s) => /scope|requirement/i.test(s.title));
          const addition = `- [Approved Scope Change] ${target.newRequirement} (Impact: ${target.impact})`;
          if (scopeIdx >= 0) {
            nextSections[scopeIdx] = {
              ...nextSections[scopeIdx],
              content: `${nextSections[scopeIdx].content.trim()}\n${addition}`,
              updatedAt: now,
            };
          } else {
            nextSections.push({
              id: makeId('sec'),
              title: 'Approved Scope Changes',
              content: addition,
              isCustom: true,
              updatedAt: now,
            });
          }
          const updatedWs: ProjectWorkspace = {
            ...prev,
            sections: nextSections,
            scopeChecks: nextScopeChecks,
            updatedAt: now,
          };
          return appendVersionSnapshot(updatedWs, `Approved scope change: ${target.changeType}`);
        }

        if (decision === 'discuss') {
          const linked = prev.deliverables.find(
            (d) => d.name.toLowerCase() === target.relatedDeliverable.toLowerCase()
          );
          const q: ClientQuestionItem = {
            id: makeId('q'),
            title: `Confirm scope change: ${target.newRequirement}`,
            explanation: `Follow-up request categorized as ${target.category}. ${target.reasoning}`,
            priority: target.category === 'Potential Scope Expansion' ? 'Critical' : 'Important',
            whyRequired: `Impact: ${target.impact}. Recommended action: ${target.recommendedAction}`,
            relatedDeliverableId: linked?.id || null,
            relatedDeliverableName: linked?.name || target.relatedDeliverable || 'General Project Scope',
            status: 'Pending',
            clientAnswer: '',
            aiSuggestion: null,
          };
          return {
            ...prev,
            questions: [q, ...prev.questions],
            scopeChecks: nextScopeChecks,
            updatedAt: now,
          };
        }

        return {
          ...prev,
          scopeChecks: nextScopeChecks,
          updatedAt: now,
        };
      });

      if (decision === 'approved') {
        showToast('Approved change added to Project Brief ✓');
      } else if (decision === 'discuss') {
        showToast('Added follow-up item to Client Questions ✓');
      } else if (decision === 'rejected') {
        showToast('Marked as out of scope (rejected)');
      }
    },
    [appendVersionSnapshot, showToast]
  );

  const handleRestoreVersion = useCallback(
    (version: ProjectVersion) => {
      setWorkspace((prev) => {
        if (!prev) return prev;
        const restoredWs: ProjectWorkspace = {
          ...prev,
          projectTitle: version.snapshot.projectTitle,
          sections: version.snapshot.sections.map((s) => ({ ...s })),
          deliverables: version.snapshot.deliverables.map((d) => ({
            ...d,
            relatedRequirements: [...d.relatedRequirements],
            acceptanceCriteria: [...d.acceptanceCriteria],
            dependencies: [...d.dependencies],
          })),
          questions: version.snapshot.questions.map((q) => ({ ...q })),
          updatedAt: Date.now(),
        };
        return appendVersionSnapshot(restoredWs, `Restored from version v${version.versionNumber}`);
      });
      showToast(`Restored version v${version.versionNumber} as a new revision ✓`);
    },
    [appendVersionSnapshot, showToast]
  );

  // OCR handler
  const handleOcrFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!/^image\/(png|jpe?g|webp)$/.test(file.type)) {
      setOcrStatus('Please choose a PNG, JPG or WebP image.');
      return;
    }
    if (file.size > 6 * 1024 * 1024) {
      setOcrStatus('That image is over 6 MB. Please choose a smaller one.');
      return;
    }
    setOcrPreview(URL.createObjectURL(file));
    setOcrStatus('Loading text reader…');
    try {
      if (!window.Tesseract) {
        await loadScript('https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js');
      }
      const code = (LANGS.find((l) => l[0] === lang) || LANGS[0])[2];
      const worker = await window.Tesseract!.createWorker(code, 1, {
        logger: (p) => {
          if (p.status === 'recognizing text') {
            setOcrStatus(`Reading text… ${Math.round(p.progress * 100)}%`);
          }
        },
      });
      const { data } = await worker.recognize(file);
      await worker.terminate();
      const extracted = data.text.replace(/\n{3,}/g, '\n\n').trim();
      if (!extracted) {
        setOcrStatus('No text found. Try a clearer image.');
        return;
      }
      setInputText(extracted);
      setOcrStatus('Text extracted. Check it, then review.');
      setStudioMode('text');
      runReview(extracted);
    } catch {
      setOcrStatus('Could not read the image. Check your internet connection and try again.');
    }
  };

  // Export handlers
  const handleExport = (fmt: 'md' | 'txt' | 'json') => {
    if (!workspace) return;
    const mdBrief = serializeWorkspaceToMarkdown(workspace);
    const questions = serializeQuestionsToText(workspace);
    const readiness = calculateReadiness(workspace);
    if (fmt === 'md') {
      downloadFile('project-brief.md', mdBrief);
    } else if (fmt === 'txt') {
      downloadFile(
        'project-brief.txt',
        mdBrief.replace(/^#+\s*/gm, '').replace(/\*\*/g, '').replace(/^- /gm, '• ')
      );
    } else {
      downloadFile(
        'project-brief.json',
        JSON.stringify(
          {
            title: workspace.projectTitle,
            readinessScore: readiness.score,
            readinessCategory: readiness.category,
            language: TRANSLATIONS[workspace.lang] ? workspace.lang : 'en',
            originalInput: workspace.originalInput,
            sections: workspace.sections,
            deliverables: workspace.deliverables,
            questions: workspace.questions,
            scopeChecks: workspace.scopeChecks,
            versionsCount: workspace.versions.length,
            briefMarkdown: mdBrief,
            questionsText: questions,
          },
          null,
          2
        ),
        'application/json'
      );
    }
  };

  const handlePrintPdf = () => {
    window.setTimeout(() => window.print(), 60);
  };

  // Library actions
  const handleAdvanceStatus = async (b: SavedBriefDoc) => {
    if (b.status === 'Approved') {
      showToast('Approved briefs are locked to protect final sign-off.');
      return;
    }
    try {
      const next = await advanceBriefStatus(b.id, b.status);
      showToast(`Status updated to ${next} ✓`);
    } catch {
      showToast('Could not update status right now.');
    }
  };

  const handleShareBrief = async (b: SavedBriefDoc) => {
    try {
      const id = await createShareLink(b);
      const url = `${window.location.href.split('#')[0]}#share=${id}`;
      copyText(url, 'Client link copied ✓');
    } catch {
      showToast('Could not create client share link.');
    }
  };

  const handleRevokeShare = async (b: SavedBriefDoc) => {
    try {
      await revokeShareLink(b);
      showToast('Client link revoked');
    } catch {
      showToast('Could not revoke link right now.');
    }
  };

  const handleDeleteBrief = async (b: SavedBriefDoc) => {
    if (confirmDeleteId !== b.id) {
      setConfirmDeleteId(b.id);
      return;
    }
    setConfirmDeleteId(null);
    try {
      await deleteBriefFromCloud(b);
      showToast('Brief deleted');
    } catch {
      showToast('Could not delete brief right now.');
    }
  };

  // Review form submit
  const handlePostReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rating) {
      showToast('Please pick a star rating');
      return;
    }
    if (!reviewText.trim() || postingReview) return;
    setPostingReview(true);
    try {
      await postCommunityReview({
        stars: rating,
        role: reviewRole,
        text: reviewText.trim(),
      });
      setReviewText('');
      setRating(0);
      showToast('Review posted ✓');
    } catch {
      showToast('Could not post review right now.');
    } finally {
      setPostingReview(false);
    }
  };

  // Derived data
  const heroDemo = HERO_DEMOS[heroKey];
  const heroAnalysis = useMemo(() => analyzeRequest(heroDemo.text), [heroDemo.text]);
  const compareAnalysis = useMemo(() => analyzeRequest(COMPARE_TEXT), []);
  const compareVagueCount = useMemo(() => findMatches(VAGUE_RE, COMPARE_TEXT).length, []);
  const reviewStats = useMemo(() => {
    const count = reviews.length;
    const avg = count ? reviews.reduce((acc, r) => acc + r.stars, 0) / count : 0;
    const dist = [5, 4, 3, 2, 1].map((s) => reviews.filter((r) => r.stars === s).length);
    return { count, avg, dist };
  }, [reviews]);

  const previewAnalysis = useMemo(() => getPreviewAnalysis(SAMPLES.vague), []);

  const handleInjectCurveball = useCallback(
    (curveball: CurveballOption) => {
      const baseText = currentReview?.text || inputText.trim() || SAMPLES.detailed;
      if (originalBeforeCurveball === null) {
        setOriginalBeforeCurveball(baseText);
      }
      const mutated = baseText + curveball.snippet;
      setStudioMode('text');
      setInputText(mutated);
      const analysis = analyzeRequest(mutated);
      const authorName = user?.displayName || 'Workspace User';
      setCurrentReview({ text: mutated, a: analysis });
      setWorkspace(createInitialWorkspace(mutated, lang, authorName, analysis));
      setChecklistChecks(analysis.res.map((r) => r.state === 'confirmed'));
      showToast(`Injected curveball: ${curveball.label}`);
    },
    [currentReview, inputText, lang, originalBeforeCurveball, showToast, user]
  );

  const handleRestoreOriginal = useCallback(() => {
    if (originalBeforeCurveball === null) return;
    const restored = originalBeforeCurveball;
    setOriginalBeforeCurveball(null);
    setStudioMode('text');
    setInputText(restored);
    const analysis = analyzeRequest(restored);
    const authorName = user?.displayName || 'Workspace User';
    setCurrentReview({ text: restored, a: analysis });
    setWorkspace(createInitialWorkspace(restored, lang, authorName, analysis));
    setChecklistChecks(analysis.res.map((r) => r.state === 'confirmed'));
    showToast('Restored original brief ✓');
  }, [lang, originalBeforeCurveball, showToast, user]);

  const handleFocusFinding = (id: string) => {
    setWorkspaceTab('overview');
    setFocusedFindingId(id);
    window.setTimeout(() => {
      document.getElementById(`fd-${id}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }, 40);
  };

  const handleScrollNext = () => {
    if (atBottom) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    for (const id of SECTION_IDS) {
      const el = document.getElementById(id);
      if (el && el.getBoundingClientRect().top > 90) {
        el.scrollIntoView({ behavior: 'smooth' });
        return;
      }
    }
    window.scrollBy({ top: window.innerHeight * 0.8, behavior: 'smooth' });
  };

  const ratingWords = ['', 'Poor', 'Fair', 'Good', 'Very good', 'Excellent'];
  const stateIcons: Record<FindingState, string> = { confirmed: '✓', unclear: '!', missing: '✕' };

  const highlightedNodes = useMemo(() => {
    if (!currentReview) return null;
    const { text, a } = currentReview;
    const nodes: React.ReactNode[] = [];
    let pos = 0;
    a.spans.forEach((span, idx) => {
      if (span.s > pos) {
        nodes.push(<React.Fragment key={`t-${idx}`}>{text.slice(pos, span.s)}</React.Fragment>);
      }
      nodes.push(
        <mark
          key={`m-${idx}`}
          className={span.state}
          tabIndex={0}
          role="button"
          onClick={() => handleFocusFinding(span.id)}
          onKeyDown={(ev) => {
            if (ev.key === 'Enter' || ev.key === ' ') {
              ev.preventDefault();
              handleFocusFinding(span.id);
            }
          }}
        >
          {text.slice(span.s, span.e)}
        </mark>
      );
      pos = span.e;
    });
    if (pos < text.length) {
      nodes.push(<React.Fragment key="t-end">{text.slice(pos)}</React.Fragment>);
    }
    return nodes;
  }, [currentReview]);

  const workspaceReadiness = useMemo(
    () => (workspace ? calculateReadiness(workspace) : null),
    [workspace]
  );

  return (
    <>
      <div id="bar" style={{ transform: `scaleX(${scrollProgress})` }} />
      <div
        id="orb"
        style={{
          transform: `translateY(${Math.sin(scrollProgress * 6) * 120}px) scale(${1 + scrollProgress * 0.4})`,
        }}
      />

      <nav>
        <a className="brand" href="#home">
          <BriefLogo />
          BriefReady
        </a>
        <div className="row">
          {authReady && user ? (
            <div className="nav-user-chip" title={user.email || user.displayName || 'Signed in'}>
              {user.photoURL ? (
                <img
                  src={user.photoURL}
                  alt={user.displayName || 'User avatar'}
                  className="nav-user-avatar"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <span className="nav-user-avatar">
                  {(user.displayName || user.email || 'G')[0].toUpperCase()}
                </span>
              )}
              <span className="nav-user-name">{user.displayName || 'Google user'}</span>
            </div>
          ) : (
            <button
              type="button"
              onClick={handleGoogleSignIn}
              disabled={authBusy}
              aria-label="Sign in with Google"
            >
              <GoogleIcon />
              <span>{authBusy ? 'Signing in…' : 'Sign in'}</span>
            </button>
          )}
          <button
            type="button"
            id="theme"
            aria-label="Switch light or dark theme"
            onClick={() => setDark((d) => !d)}
          >
            {dark ? 'Light' : 'Dark'}
          </button>
          <button
            type="button"
            className="blue"
            id="navGo"
            onClick={() => {
              document.getElementById('studio')?.scrollIntoView({ behavior: 'smooth' });
              inputRef.current?.focus({ preventScroll: true });
            }}
          >
            Review<span className="more"> a request</span>
          </button>
        </div>
      </nav>

      <div id="dots">
        {SECTION_IDS.map((id) => (
          <a
            key={id}
            href={`#${id}`}
            aria-label={id}
            className={activeSection === id ? 'on' : undefined}
          />
        ))}
      </div>

      <main>
        <div className="herowrap">
          <div className="wrap">
            <section className="hero" id="home">
              <div>
                <p className="kick pill">
                  Client brief review · Instant quote extraction · Zero guesswork
                </p>
                <h1>
                  Turn a vague client request into a brief{' '}
                  <span className="grad">everyone agrees on.</span>
                </h1>
                <p className="lead">
                  Paste what the client sent—or upload a screenshot with OCR. BriefReady marks
                  every point as confirmed, unclear or missing, quotes their exact words, and
                  drafts the brief and follow-up questions.
                </p>
                <div className="row">
                  <button
                    type="button"
                    className="primary"
                    onClick={() => {
                      document.getElementById('studio')?.scrollIntoView({ behavior: 'smooth' });
                      loadSample('vague');
                    }}
                  >
                    Try it with a sample ↘
                  </button>
                  <button type="button" className="hero-ghost" onClick={runAutoDemo}>
                    ▶ Watch auto demo
                  </button>
                </div>
                <p className="kick" style={{ marginTop: 18 }}>
                  No sign-up needed for basic review · Multi-language &amp; OCR ready
                </p>
                <div className="langs">
                  <span>🌐 Language:</span>
                  {LANGS.map(([code, label]) => (
                    <button
                      key={code}
                      type="button"
                      aria-pressed={lang === code}
                      onClick={() => handleSetLang(code)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </section>

            <div className="demo-wrap">
              <div className="paper card demo" id="hd">
                <div className="dh">
                  <span className="mono">{heroDemo.file}</span>
                  <span className="mono bad">
                    {heroAnalysis.score}% ·{' '}
                    {heroAnalysis.score >= 75
                      ? 'Ready to quote'
                      : heroAnalysis.score >= 45
                        ? 'Almost ready'
                        : 'Needs clarification'}
                  </span>
                </div>
                <div className="seg">
                  <button
                    type="button"
                    aria-selected={heroKey === 'bakery'}
                    onClick={() => {
                      setHeroKey('bakery');
                      setHeroActiveFind(null);
                    }}
                  >
                    Bakery email
                  </button>
                  <button
                    type="button"
                    aria-selected={heroKey === 'student'}
                    onClick={() => {
                      setHeroKey('student');
                      setHeroActiveFind(null);
                    }}
                  >
                    Student app
                  </button>
                </div>
                <p className="mute small" style={{ marginTop: 12 }}>
                  Click any highlighted client phrase to inspect the finding
                </p>
                <p className="quote">
                  {heroDemo.parts.map((part, i) =>
                    part.length === 3 ? (
                      <mark
                        key={i}
                        className={part[1]}
                        tabIndex={0}
                        role="button"
                        onClick={() => setHeroActiveFind(part[2])}
                        onKeyDown={(ev) => {
                          if (ev.key === 'Enter' || ev.key === ' ') {
                            ev.preventDefault();
                            setHeroActiveFind(part[2]);
                          }
                        }}
                      >
                        {part[0]}
                      </mark>
                    ) : (
                      <React.Fragment key={i}>{part[0]}</React.Fragment>
                    )
                  )}
                </p>
                <div>
                  {heroDemo.finds.map(([fid, state, label, desc]) => {
                    const isDone = Boolean(heroResolved[fid]);
                    return (
                      <div
                        key={fid}
                        className={`fd ${state}${heroActiveFind === fid ? ' on' : ''}${isDone ? ' done' : ''}`}
                      >
                        <span className="ic">{stateIcons[state]}</span>
                        <div>
                          <b>{label}</b> {desc}
                        </div>
                        <label className="ios" title="Mark as resolved">
                          <input
                            type="checkbox"
                            aria-label="Mark as resolved"
                            checked={isDone}
                            onChange={(ev) => {
                              const checked = ev.target.checked;
                              const next = { ...heroResolved, [fid]: checked };
                              setHeroResolved(next);
                              const total = heroDemo.finds.length;
                              const doneCount = heroDemo.finds.filter((f) => next[f[0]]).length;
                              showToast(
                                checked
                                  ? `Marked resolved ✓ (${doneCount}/${total})`
                                  : `Reopened (${doneCount}/${total} resolved)`
                              );
                            }}
                          />
                          <i />
                        </label>
                      </div>
                    );
                  })}
                </div>
                <div className="dfoot">
                  <span className="ok">{heroAnalysis.counts.confirmed} confirmed</span>
                  <span className="warn">{heroAnalysis.counts.unclear} unclear</span>
                  <span className="bad">{heroAnalysis.counts.missing} missing</span>
                  <a
                    href="#studio"
                    onClick={(ev) => {
                      ev.preventDefault();
                      setStudioMode('text');
                      setInputText(heroDemo.text);
                      document.getElementById('studio')?.scrollIntoView({ behavior: 'smooth' });
                      runReview(heroDemo.text);
                    }}
                  >
                    Open in studio →
                  </a>
                </div>
              </div>
            </div>

            <div className="stats" ref={statsRef}>
              <div>
                <span className="big">{statVals[0]}</span>
                <b>Requirement checkpoints</b>
                <span className="mute">Scope, deadline, budget &amp; sign-off rules</span>
              </div>
              <div>
                <span className="big">{statVals[1]}</span>
                <b>Vague-word detectors</b>
                <span className="mute">Flags “modern”, “ASAP”, “simple” &amp; more</span>
              </div>
              <div>
                <span className="big">{statVals[2]}</span>
                <b>Languages &amp; Vision OCR</b>
                <span className="mute">Paste messages or scan screenshots globally</span>
              </div>
              <div>
                <span className="big">{statVals[3]}</span>
                <b>Exports &amp; free cloud storage</b>
                <span className="mute">.pdf, .md, .txt, .json + revocable client links</span>
              </div>
            </div>
          </div>
        </div>

        <section className="sec" id="how">
          <div className="wrap">
            <p className="eyebrow">01. Three-step workflow</p>
            <h2>From scattered client thread to signed-off scope</h2>
            <button type="button" className="primary" id="howDemo" onClick={runAutoDemo}>
              ▶ Watch auto demo
            </button>
            <div className="workflow-flow">
              <div className="card tint step">
                <div className="badge">1</div>
                <span className="mono">Step 01</span>
                <h3 style={{ marginTop: 6 }}>Paste or scan the raw message</h3>
                <p className="mute">
                  Drop in an email, WhatsApp thread, or screenshot via Vision OCR exactly as the
                  client sent it.
                </p>
              </div>
              <FlowArrow />
              <div className="card tint tint-y step">
                <div className="badge">2</div>
                <span className="mono">Step 02</span>
                <h3 style={{ marginTop: 6 }}>Audit against their exact words</h3>
                <p className="mute">
                  Every confirmed, unclear, and missing requirement links straight back to a
                  verbatim client quote.
                </p>
              </div>
              <FlowArrow />
              <div className="card tint tint-g step">
                <div className="badge">3</div>
                <span className="mono">Step 03</span>
                <h3 style={{ marginTop: 6 }}>Resolve gaps and share the brief</h3>
                <p className="mute">
                  Fill missing details live, translate into 5 languages, export, or send a
                  read-only sign-off link.
                </p>
              </div>
            </div>
          </div>
        </section>

        <section className="sec" id="compare">
          <div className="wrap">
            <p className="eyebrow">02. Side-by-side transformation</p>
            <h2>Turn an unstructured chat message into a verifiable brief</h2>
            <p className="lead">
              Hover or click any highlighted phrase to trace how BriefReady isolates confirmed
              scope from hidden deadline and budget risks.
            </p>
            <div className="seg" id="cmpTabs" style={{ marginTop: 18 }}>
              <button
                type="button"
                aria-selected={cmpView === 'split'}
                onClick={() => setCmpView('split')}
              >
                Split view
              </button>
              <button
                type="button"
                aria-selected={cmpView === 'raw'}
                onClick={() => setCmpView('raw')}
              >
                Raw message
              </button>
              <button
                type="button"
                aria-selected={cmpView === 'after'}
                onClick={() => setCmpView('after')}
              >
                Verified brief
              </button>
            </div>
            <div className="cmp-bridge" aria-hidden="true">
              <span className="mono">Raw thread</span>
              <svg viewBox="0 0 64 20" fill="none">
                <path
                  d="M 2 10 L 54 10"
                  stroke="currentColor"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  className="flow-dash"
                />
                <path
                  d="M 48 4 L 56 10 L 48 16"
                  stroke="currentColor"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              <span className="mono">Verified scope</span>
            </div>
            <div className="split split-with-arrow" id="split" data-view={cmpView}>
              <div className="card tint tint-p" id="beforeCard">
                <div className="tag">
                  <span>Before · Raw client message</span>
                  <b className="bad">High scope risk</b>
                </div>
                <p className="quote hl">
                  “Hey! Can you build a{' '}
                  <mark
                    className="unclear"
                    onMouseEnter={() => setCmpActiveGroup('u')}
                    onClick={() => setCmpActiveGroup('u')}
                  >
                    sleek
                  </mark>{' '}
                  website for our bakery{' '}
                  <mark
                    className="unclear"
                    onMouseEnter={() => setCmpActiveGroup('u')}
                    onClick={() => setCmpActiveGroup('u')}
                  >
                    ASAP
                  </mark>
                  ? Keep it{' '}
                  <mark
                    className="unclear"
                    onMouseEnter={() => setCmpActiveGroup('u')}
                    onClick={() => setCmpActiveGroup('u')}
                  >
                    simple
                  </mark>{' '}
                  with{' '}
                  <mark
                    className="confirmed"
                    onMouseEnter={() => setCmpActiveGroup('c')}
                    onClick={() => setCmpActiveGroup('c')}
                  >
                    online ordering
                  </mark>
                  . We’ll{' '}
                  <mark
                    className="unclear"
                    onMouseEnter={() => setCmpActiveGroup('u')}
                    onClick={() => setCmpActiveGroup('u')}
                  >
                    send the photos later
                  </mark>
                  .”
                </p>
                <div className="tag" style={{ border: 0, margin: 0 }}>
                  <span>
                    Hides {compareAnalysis.counts.missing} missing project decisions and{' '}
                    {compareVagueCount} subjective phrases.
                  </span>
                  <span className="mono">{wordCount(COMPARE_TEXT)} words</span>
                </div>
              </div>
              <div className="card tint tint-g" id="afterCard">
                <div className="tag">
                  <span>After · BriefReady output</span>
                  <b className="ok">Structured &amp; traceable</b>
                </div>
                <div className={`fd confirmed${cmpActiveGroup === 'c' ? ' on' : ''}`}>
                  <span className="ic">✓</span>
                  <div>
                    <b>Confirmed scope:</b> Website with online ordering feature
                  </div>
                </div>
                <div className={`fd unclear${cmpActiveGroup === 'u' ? ' on' : ''}`}>
                  <span className="ic">?</span>
                  <div>
                    <b>Clarify before quoting:</b> Exact date for “ASAP”, style references for
                    “sleek”, and photo handover date
                  </div>
                </div>
                <div className={`fd missing${cmpActiveGroup === 'm' ? ' on' : ''}`}>
                  <span className="ic">!</span>
                  <div>
                    <b>Missing blockers:</b> Page count, budget range, hosting &amp; revision limit
                  </div>
                </div>
                <div className="tag" style={{ border: 0, margin: 0 }}>
                  <span>Drafted deterministically with verbatim quotes</span>
                  <a
                    href="#studio"
                    style={{ color: '#2563eb', fontWeight: 600, textDecoration: 'none' }}
                    onClick={(ev) => {
                      ev.preventDefault();
                      loadSample('vague');
                      document.getElementById('studio')?.scrollIntoView({ behavior: 'smooth' });
                    }}
                  >
                    Run this example ↗
                  </a>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="sec" id="channels">
          <div className="wrap">
            <p className="eyebrow">03. Built for real client channels</p>
            <h2>Capture screenshots, translate drafts, and lock client sign-off</h2>
            <div className="grid2">
              <div className="card tint chan">
                <svg viewBox="0 0 300 170" role="img" aria-label="Phone chat being scanned">
                  <rect x="105" y="14" width="90" height="142" rx="14" fill="#fff" stroke="#93c5fd" strokeWidth="3" />
                  <rect x="118" y="34" width="52" height="16" rx="8" fill="#dbeafe" />
                  <rect x="130" y="58" width="52" height="16" rx="8" fill="#bfdbfe" />
                  <rect x="118" y="82" width="40" height="16" rx="8" fill="#dbeafe" />
                  <path
                    d="M92 40v-14h14M208 40v-14h-14M92 130v14h14M208 130v14h-14"
                    fill="none"
                    stroke="#2563eb"
                    strokeWidth="4"
                    strokeLinecap="round"
                  />
                  <rect x="96" y="92" width="108" height="3" fill="#2563eb" opacity=".6" />
                </svg>
                <span className="meta">Vision OCR · 5 UI &amp; draft languages</span>
                <h3>Scan WhatsApp screenshots or handwritten notes directly</h3>
                <p className="mute">
                  Upload any chat screenshot, photo of meeting notes, or document snippet.
                  BriefReady extracts the client’s exact wording with OCR, audits every
                  requirement, and translates the final draft into English, Hindi, Bengali,
                  Spanish, or French.
                </p>
                <div className="foot">
                  <span>PNG, JPG, WebP up to 6 MB</span>
                  <button
                    type="button"
                    className="link-btn"
                    onClick={() => {
                      setStudioMode('ocr');
                      document.getElementById('studio')?.scrollIntoView({ behavior: 'smooth' });
                    }}
                  >
                    Try OCR upload ↗
                  </button>
                </div>
              </div>

              <div className="card tint tint-g chan">
                <svg viewBox="0 0 300 170" role="img" aria-label="Document with approval status">
                  <rect x="85" y="14" width="130" height="142" rx="12" fill="#fff" stroke="#93c5fd" strokeWidth="3" />
                  <rect x="102" y="34" width="96" height="8" rx="4" fill="#bfdbfe" />
                  <rect x="102" y="52" width="70" height="8" rx="4" fill="#dbeafe" />
                  <rect x="102" y="72" width="30" height="14" rx="7" fill="#fde68a" />
                  <rect x="138" y="72" width="30" height="14" rx="7" fill="#bfdbfe" />
                  <rect x="174" y="72" width="24" height="14" rx="7" fill="#bbf7d0" />
                  <circle cx="190" cy="124" r="18" fill="#16a34a" />
                  <path
                    d="M181 124l7 7 12-14"
                    fill="none"
                    stroke="#fff"
                    strokeWidth="4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
                <span className="meta">Cloud Firestore · Read-only client links</span>
                <h3>Track Draft → Sent → Approved sign-off in one place</h3>
                <p className="mute">
                  Save reviewed briefs to your Google-authenticated cloud library, share clean
                  read-only client review pages, and lock approved specs so scope stays
                  tamper-proof before work begins.
                </p>
                <div className="foot">
                  <span>Export .pdf, .md, .txt, or .json</span>
                  <button
                    type="button"
                    className="link-btn"
                    onClick={() =>
                      document.getElementById('library')?.scrollIntoView({ behavior: 'smooth' })
                    }
                  >
                    Saved library ↗
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="sec" id="engine">
          <div className="wrap">
            <p className="eyebrow">04. Ten-point inspection engine</p>
            <h2>Every checkpoint a dispute-free brief needs</h2>
            <p className="lead">
              Select any checkpoint below to inspect the exact client phrasing BriefReady verifies
              automatically. Type your own phrase to test it.
            </p>
            <div className="legend">
              <span className="pillc p">Pink = high priority</span>
              <span className="pillc y">Yellow = medium</span>
              <span className="pillc g">Green = low</span>
            </div>
            <div className="grid2">
              {CHECKPOINTS.map((cp, idx) => {
                const priTint = cp.pri === 'High' ? 'p' : cp.pri === 'Medium' ? 'y' : 'g';
                const isOpen = Boolean(openCheckpoints[idx]);
                const val = checkpointInputs[idx] ?? cp.ex;
                const liveRes = isOpen ? cp.det(val) : null;
                return (
                  <div
                    key={cp.id}
                    className={`card tint tint-${priTint} cpc`}
                    role="button"
                    tabIndex={0}
                    aria-expanded={isOpen}
                    onClick={(ev) => {
                      if ((ev.target as HTMLElement).closest('.try')) return;
                      setOpenCheckpoints((prev) => ({ ...prev, [idx]: !prev[idx] }));
                    }}
                    onKeyDown={(ev) => {
                      if ((ev.target as HTMLElement).closest('.try')) return;
                      if (ev.key === 'Enter' || ev.key === ' ') {
                        ev.preventDefault();
                        setOpenCheckpoints((prev) => ({ ...prev, [idx]: !prev[idx] }));
                      }
                    }}
                  >
                    <div className="n mono">
                      <span>{String(idx + 1).padStart(2, '0')}</span>
                      <span className="mute">{cp.pri} priority</span>
                    </div>
                    <h3 style={{ marginTop: 8 }}>{cp.name}</h3>
                    <p className="mute">{cp.desc}</p>
                    <em>e.g. “{cp.ex}”</em>
                    {isOpen && liveRes && (
                      <div className="try">
                        <input
                          value={val}
                          aria-label={`Test phrase for ${cp.name}`}
                          onChange={(ev) =>
                            setCheckpointInputs((prev) => ({ ...prev, [idx]: ev.target.value }))
                          }
                        />
                        <div>
                          <span className={`chip ${liveRes.state}`}>{liveRes.state}</span>{' '}
                          <span className="small">{liveRes.note}</span>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        <section
          className="sec"
          id="studio"
          onPointerDown={() => {
            if (demoTimers.current.length) stopDemo();
          }}
        >
          <div className="wrap">
            <p className="eyebrow">05. Interactive brief studio</p>
            <h2>Paste text or scan a screenshot right now</h2>
            <div className="row" style={{ marginBottom: 16 }}>
              <button type="button" className="warnb" onClick={() => loadSample('contra')}>
                ⚠ Test contradictions
              </button>
              <button type="button" onClick={runAutoDemo}>
                ▶ Watch auto demo
              </button>
            </div>

            <div className="card studio">
              <div className="srow">
                <b>Client request</b>
              </div>
              <div className="srow">
                <div className="seg">
                  <button
                    type="button"
                    aria-selected={studioMode === 'text'}
                    onClick={() => setStudioMode('text')}
                  >
                    T&nbsp; Text input
                  </button>
                  <button
                    type="button"
                    aria-selected={studioMode === 'ocr'}
                    onClick={() => setStudioMode('ocr')}
                  >
                    ▣&nbsp; Image OCR
                  </button>
                </div>
                <label className="sel">
                  🌐{' '}
                  <select
                    aria-label="Draft language"
                    value={lang}
                    onChange={(ev) => handleSetLang(ev.target.value)}
                  >
                    {LANGS.map(([code, label]) => (
                      <option key={code} value={code}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              {studioMode === 'text' ? (
                <div>
                  <textarea
                    ref={inputRef}
                    id="input"
                    value={inputText}
                    onChange={(ev) => setInputText(ev.target.value)}
                    onKeyDown={(ev) => {
                      if (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey)) {
                        ev.preventDefault();
                        runReview();
                      }
                    }}
                    placeholder="Paste an email, WhatsApp message or rough project notes here…"
                  />
                  <p className="mute small" style={{ marginTop: 6 }}>
                    Tip: Press Ctrl + Enter to review instantly
                  </p>
                </div>
              ) : (
                <div>
                  <label className="drop" htmlFor="file">
                    <b>Tap to choose a screenshot or photo</b>
                    <br />
                    <span className="small">
                      PNG, JPG or WebP, up to 6 MB. Text is read in your browser and filled in for
                      you.
                    </span>
                  </label>
                  <input
                    type="file"
                    id="file"
                    accept="image/png,image/jpeg,image/webp"
                    hidden
                    onChange={handleOcrFile}
                  />
                  {ocrPreview && <img id="prev" src={ocrPreview} alt="Selected screenshot preview" />}
                  {ocrStatus && (
                    <p className="mute small" role="status" style={{ marginTop: 8 }}>
                      {ocrStatus}
                    </p>
                  )}
                </div>
              )}

              <div className="chips">
                <span className="mute small">Samples:</span>
                {(Object.keys(SAMPLE_NAMES) as SampleKey[]).map((k) => (
                  <button
                    key={k}
                    type="button"
                    className={k === 'contra' ? 'warnb' : undefined}
                    onClick={() => loadSample(k)}
                  >
                    {SAMPLE_NAMES[k]}
                  </button>
                ))}
              </div>

              <div className="foot2">
                <span className="mono mute">{wordCount(inputText)} words</span>
                <div className="row">
                  <button
                    type="button"
                    onClick={() => {
                      stopDemo();
                      setInputText('');
                      setCurrentReview(null);
                      setWorkspace(null);
                      setOcrPreview(null);
                      setOcrStatus('');
                      setStudioMode('text');
                    }}
                  >
                    ↻ Start new project
                  </button>
                  <button type="button" className="blue" onClick={() => runReview()}>
                    Review request
                  </button>
                </div>
              </div>
            </div>

            {!workspace ? (
              <div className="card tint" id="empty">
                <h3>Ready to inspect your first client request</h3>
                <p className="mute">
                  Paste any client email or WhatsApp message above, upload a screenshot via OCR, or
                  launch one of our two judge-ready examples below.
                </p>
                <div className="row">
                  <button type="button" className="primary" onClick={() => loadSample('vague')}>
                    Load vague bakery request
                  </button>
                  <button type="button" className="warnb" onClick={() => loadSample('contra')}>
                    Load contradictory brief example
                  </button>
                </div>
              </div>
            ) : (
              <ProjectWorkspaceShell
                workspace={workspace}
                activeTab={workspaceTab}
                tabFilter={workspaceFilter}
                saveStatus={saveStatus}
                lastSavedAt={lastSavedAt}
                savingBrief={savingBrief}
                extractingAi={extractingAi}
                checklistChecks={checklistChecks}
                focusedFindingId={focusedFindingId}
                highlightedNodes={highlightedNodes}
                onSelectTab={(tab, filter) => {
                  setWorkspaceTab(tab);
                  setWorkspaceFilter(filter);
                }}
                onSaveToCloud={handleSaveBrief}
                onExtractWithAi={handleExtractWithAi}
                onChangeTitle={(title) =>
                  setWorkspace((prev) =>
                    prev ? { ...prev, projectTitle: title, updatedAt: Date.now() } : prev
                  )
                }
                onChangeSections={(sections) =>
                  setWorkspace((prev) =>
                    prev ? { ...prev, sections, updatedAt: Date.now() } : prev
                  )
                }
                onManualSave={handleManualSaveVersion}
                onResetToOriginalAi={handleResetToOriginalAi}
                onExportPdf={handlePrintPdf}
                onExportFormat={handleExport}
                onCopyBrief={() => copyText(serializeWorkspaceToMarkdown(workspace))}
                onCopyQuestions={(txt) => copyText(txt, 'Client questions copied ✓')}
                onUpdateDeliverables={(deliverables) =>
                  setWorkspace((prev) =>
                    prev ? { ...prev, deliverables, updatedAt: Date.now() } : prev
                  )
                }
                onUpdateQuestions={(questions) =>
                  setWorkspace((prev) =>
                    prev ? { ...prev, questions, updatedAt: Date.now() } : prev
                  )
                }
                onApplyAnswerSuggestion={handleApplyAnswerSuggestion}
                onUpdateChatHistory={(chatHistory) =>
                  setWorkspace((prev) =>
                    prev ? { ...prev, chatHistory, updatedAt: Date.now() } : prev
                  )
                }
                onApplyProposal={handleApplyAssistantProposal}
                onIgnoreProposal={handleIgnoreAssistantProposal}
                onAddScopeChecks={(items) =>
                  setWorkspace((prev) =>
                    prev
                      ? {
                          ...prev,
                          scopeChecks: [...items, ...prev.scopeChecks],
                          updatedAt: Date.now(),
                        }
                      : prev
                  )
                }
                onDecideScopeChange={handleDecideScopeChange}
                onRestoreVersion={handleRestoreVersion}
                onToggleChecklist={(idx, checked) => {
                  setChecklistChecks((prev) => {
                    const next = [...prev];
                    next[idx] = checked;
                    return next;
                  });
                }}
                onShowToast={showToast}
              />
            )}

            <DynamicAnalytics
              text={currentReview ? currentReview.text : SAMPLES.vague}
              analysis={currentReview ? currentReview.a : previewAnalysis}
              resolvedOverrides={currentReview ? checklistChecks : []}
              isSamplePreview={!currentReview}
              onFocusFinding={handleFocusFinding}
              onInjectCurveball={handleInjectCurveball}
              onRestoreOriginal={handleRestoreOriginal}
              canRestore={originalBeforeCurveball !== null}
            />
          </div>
        </section>

        <section className="sec" id="library">
          <div className="wrap">
            <p className="eyebrow">06. Cloud workspace &amp; shareable client links</p>
            <h2>Saved briefs library</h2>
            <div className="card">
              {!authReady ? (
                <p className="mute">Checking sign-in status…</p>
              ) : !user ? (
                <div>
                  <button
                    type="button"
                    className="primary"
                    onClick={handleGoogleSignIn}
                    disabled={authBusy}
                  >
                    <GoogleIcon />
                    <span>{authBusy ? 'Signing in…' : 'Sign in with Google'}</span>
                  </button>
                  <div className="privacy">
                    <b>Free cloud storage &amp; privacy controls:</b> Basic brief reviews work
                    without signing in. Sign in with Google for free Cloud Firestore storage
                    private to your account. When you generate a client link, only the project
                    title, completeness summary, brief and questions are shared, and you can revoke
                    access any time.
                  </div>
                  <h3>
                    Free cloud storage for saved briefs, status tracking &amp; shareable client
                    links
                  </h3>
                  <p className="mute">
                    Sign in with Google to save reviewed briefs privately in Cloud Firestore for
                    free, track approvals (Draft → Sent → Approved), and revoke external share
                    links with one click.
                  </p>
                </div>
              ) : (
                <div>
                  <div className="srow">
                    <span className="row">
                      {user.photoURL && (
                        <img
                          src={user.photoURL}
                          alt={user.displayName || 'Google user'}
                          className="nav-user-avatar"
                          referrerPolicy="no-referrer"
                        />
                      )}
                      <span>
                        Signed in as <b>{user.displayName || user.email || 'Google user'}</b>
                      </span>
                    </span>
                    <button type="button" onClick={handleSignOut}>
                      Sign out
                    </button>
                  </div>

                  {briefsLoading ? (
                    <p className="mute">Loading your saved briefs…</p>
                  ) : briefs.length === 0 ? (
                    <p className="mute">
                      No saved briefs yet. Review a request in the studio and tap “Save to
                      library”.
                    </p>
                  ) : (
                    <div>
                      {briefs.map((b) => {
                        const tintClass =
                          b.status === 'Approved' ? 'tint-g' : b.status === 'Sent' ? '' : 'tint-y';
                        return (
                          <div key={b.id} className={`card lib tint ${tintClass}`}>
                            <div>
                              <b>{b.title}</b>
                              <small>
                                {formatDate(b.time)} · {b.score}% complete
                              </small>
                            </div>
                            <div className="row">
                              <button
                                type="button"
                                className="st"
                                data-s={b.status}
                                title={
                                  b.status === 'Approved'
                                    ? 'Approved specs are locked'
                                    : 'Advance approval status'
                                }
                                onClick={() => handleAdvanceStatus(b)}
                              >
                                {b.status === 'Approved' ? 'Approved ✓' : b.status}
                              </button>
                              <button
                                type="button"
                                onClick={async () => {
                                  setStudioMode('text');
                                  setInputText(b.request);
                                  document
                                    .getElementById('studio')
                                    ?.scrollIntoView({ behavior: 'smooth' });
                                  try {
                                    const cloudWs = await loadWorkspaceFromCloud(b.id);
                                    if (cloudWs) {
                                      setWorkspace(cloudWs);
                                      setCurrentReview({
                                        text: cloudWs.originalInput,
                                        a: cloudWs.originalAnalysis,
                                      });
                                      setChecklistChecks(
                                        cloudWs.originalAnalysis.res.map((r) => r.state === 'confirmed')
                                      );
                                      setWorkspaceTab('overview');
                                      showToast(`Loaded full workspace “${cloudWs.projectTitle}” ✓`);
                                      return;
                                    }
                                  } catch {
                                    // fall back to deterministic reconstruction
                                  }
                                  const analysis = analyzeRequest(b.request);
                                  const ws = createInitialWorkspace(
                                    b.request,
                                    b.lang,
                                    user?.displayName || 'Workspace User',
                                    analysis
                                  );
                                  ws.cloudBriefId = b.id;
                                  ws.projectTitle = b.title;
                                  setWorkspace(ws);
                                  setCurrentReview({ text: b.request, a: analysis });
                                  setChecklistChecks(analysis.res.map((r) => r.state === 'confirmed'));
                                  setWorkspaceTab('overview');
                                }}
                              >
                                Open
                              </button>
                              {b.shareId ? (
                                <>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      copyText(
                                        `${window.location.href.split('#')[0]}#share=${b.shareId}`,
                                        'Client link copied ✓'
                                      )
                                    }
                                  >
                                    Copy link
                                  </button>
                                  <button type="button" onClick={() => handleRevokeShare(b)}>
                                    Revoke
                                  </button>
                                </>
                              ) : (
                                <button type="button" onClick={() => handleShareBrief(b)}>
                                  Client link
                                </button>
                              )}
                              {confirmDeleteId === b.id ? (
                                <>
                                  <button
                                    type="button"
                                    className="warnb"
                                    onClick={() => handleDeleteBrief(b)}
                                  >
                                    Confirm delete
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(null)}
                                  >
                                    Cancel
                                  </button>
                                </>
                              ) : (
                                <button
                                  type="button"
                                  aria-label="Delete"
                                  onClick={() => handleDeleteBrief(b)}
                                >
                                  ✕
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </section>

        <section className="sec" id="reviews">
          <div className="wrap">
            <p className="eyebrow">07. Community feedback</p>
            <h2>Public opinion &amp; real reviews</h2>
            <p className="lead">
              Share your honest verdict on BriefReady—whether you are a hackathon judge,
              freelancer, developer, or agency lead.
            </p>
            <div className="rev" style={{ marginTop: 24 }}>
              <div className="card">
                <div className="row" style={{ gap: 20, alignItems: 'flex-start' }}>
                  <div>
                    <span className="big avg">
                      {reviewStats.count ? reviewStats.avg.toFixed(1) : '–'}
                    </span>
                    <span className="mute"> / 5.0</span>
                    <div className="stars">
                      {'★'.repeat(Math.round(reviewStats.avg))}
                      {'☆'.repeat(5 - Math.round(reviewStats.avg))}
                    </div>
                    <small className="mute">
                      {reviewStats.count} public review{reviewStats.count === 1 ? '' : 's'}
                    </small>
                  </div>
                  <div style={{ flex: 1, minWidth: 160 }}>
                    {reviewStats.dist.map((cnt, idx) => {
                      const pct = reviewStats.count ? (cnt / reviewStats.count) * 100 : 0;
                      return (
                        <div key={5 - idx} className="dist">
                          <span>{5 - idx}★</span>
                          <i style={{ ['--w' as string]: `${pct}%` }} />
                          <span>{cnt}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <p className="mute small" style={{ margin: '14px 0' }}>
                  Reviews are verified through Google Sign-In so community ratings stay authentic.
                  Your email is never published.
                </p>

                {!user ? (
                  <button
                    type="button"
                    className="primary"
                    onClick={handleGoogleSignIn}
                    disabled={authBusy}
                  >
                    <GoogleIcon />
                    <span>{authBusy ? 'Signing in…' : 'Sign in with Google to post a review'}</span>
                  </button>
                ) : (
                  <form onSubmit={handlePostReview}>
                    <p>
                      Signed in as <b>{user.displayName || 'Google user'}</b>
                    </p>
                    <div id="stars" role="group" aria-label="Your rating">
                      {[1, 2, 3, 4, 5].map((n) => (
                        <button
                          key={n}
                          type="button"
                          className={n <= rating ? 'on' : undefined}
                          aria-label={`${n} star`}
                          aria-pressed={rating === n}
                          onClick={() => setRating(n)}
                        >
                          ★
                        </button>
                      ))}
                    </div>
                    <p className="mute small">
                      {rating ? `${rating}/5 · ${ratingWords[rating]}` : 'Tap a star to rate'}
                    </p>
                    <select
                      aria-label="You are"
                      value={reviewRole}
                      onChange={(ev) => setReviewRole(ev.target.value as ReviewRole)}
                    >
                      <option value="Student">Student</option>
                      <option value="Client">Client</option>
                      <option value="Freelancer">Freelancer</option>
                      <option value="Developer">Developer</option>
                      <option value="Judge">Judge</option>
                      <option value="Agency lead">Agency lead</option>
                      <option value="Other">Other</option>
                    </select>
                    <textarea
                      id="rtext"
                      maxLength={500}
                      required
                      value={reviewText}
                      onChange={(ev) => setReviewText(ev.target.value)}
                      placeholder="Write your review…"
                    />
                    <div className="row">
                      <button type="submit" className="blue" disabled={postingReview}>
                        {postingReview ? 'Posting…' : 'Post review'}
                      </button>
                      <button type="button" onClick={handleSignOut}>
                        Sign out
                      </button>
                    </div>
                  </form>
                )}
              </div>

              <div>
                <div className="srow">
                  <b>Recent community opinions</b>
                  <span className="mute small">Synced with Cloud Firestore</span>
                </div>
                {reviews.length === 0 ? (
                  <p className="mute">No reviews yet. Be the first to share your verdict.</p>
                ) : (
                  reviews.map((r) => (
                    <div
                      key={r.uid}
                      className={`card rv tint tint-${r.stars >= 4 ? 'g' : r.stars === 3 ? 'y' : 'p'}`}
                    >
                      <div className="by">
                        <b>{r.name}</b>
                        <span className="role">{r.role}</span>
                        <small className="mute">{formatDate(r.time)}</small>
                      </div>
                      <div className="stars">
                        {'★'.repeat(r.stars)}
                        {'☆'.repeat(5 - r.stars)}
                      </div>
                      <p>“{r.text}”</p>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer>
        <div className="wrap">
          <BriefLogo />
          <b>BriefReady</b>
          <span className="mute">· Built by HALCYON OVERFLOW</span>
          <p className="mute small" style={{ width: '100%' }}>
            Structured client brief verification, OCR extraction &amp; client sign-off links.
          </p>
        </div>
      </footer>

      <button
        type="button"
        id="down"
        className={atBottom ? 'up' : undefined}
        aria-label={atBottom ? 'Back to top' : 'Scroll to next section'}
        style={{ background: `conic-gradient(#2563eb ${scrollProgress * 360}deg, var(--line) 0)` }}
        onClick={handleScrollNext}
      >
        <span>↓</span>
      </button>

      <div id="toast" role="status" className={toastOpen ? 'show' : undefined}>
        {toastMsg}
      </div>

      <div id="print">
        {workspace && workspaceReadiness && (
          <div>
            <h1>{workspace.projectTitle}</h1>
            <p className="print-meta">
              BriefReady Project Brief · Readiness: {workspaceReadiness.score}% (
              {workspaceReadiness.category}) · Generated {new Date().toLocaleDateString()}
            </p>
            {workspace.sections.map((s) => (
              <div key={s.id}>
                <h2>{s.title}</h2>
                <p>{s.content}</p>
              </div>
            ))}
            {workspace.deliverables.length > 0 && (
              <div>
                <h2>Project Deliverables ({workspace.deliverables.length})</h2>
                <ul>
                  {workspace.deliverables.map((d) => (
                    <li key={d.id}>
                      <b>{d.name}</b> ({d.priority} · {d.status}) — {d.description}
                      {d.acceptanceCriteria.length > 0 && (
                        <span>
                          {' '}
                          | Criteria: {d.acceptanceCriteria.join('; ')}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {workspace.questions.filter((q) => q.status === 'Pending').length > 0 && (
              <div>
                <h2>Open Client Clarifications</h2>
                <ol>
                  {workspace.questions
                    .filter((q) => q.status === 'Pending')
                    .map((q) => (
                      <li key={q.id}>
                        <b>{q.title}</b> [{q.priority}] — Affects {q.relatedDeliverableName}
                      </li>
                    ))}
                </ol>
              </div>
            )}
          </div>
        )}
      </div>

      {shareId && (
        <div id="shareView">
          <div className="wrap" style={{ maxWidth: 760 }}>
            <div className="brand" style={{ marginBottom: 20 }}>
              <BriefLogo />
              BriefReady
            </div>
            {shareLoading ? (
              <p className="mute">Loading…</p>
            ) : shareError ? (
              <>
                <h2>Link cannot be opened</h2>
                <p className="mute">{shareError}</p>
              </>
            ) : shareDoc ? (
              <>
                <h2>{shareDoc.title}</h2>
                <p className="mute">Completeness {shareDoc.score}% · read-only client review</p>
                <h3 style={{ marginTop: 20 }}>Brief</h3>
                <pre>{shareDoc.brief}</pre>
                <h3>Open questions</h3>
                <pre>{shareDoc.questions}</pre>
              </>
            ) : (
              <>
                <h2>This link is no longer active</h2>
                <p className="mute">The sender revoked it, or it never existed.</p>
              </>
            )}
            <button
              type="button"
              className="primary"
              style={{ marginTop: 10 }}
              onClick={() => {
                setShareId(null);
                window.history.replaceState(null, '', window.location.pathname);
              }}
            >
              Open BriefReady
            </button>
          </div>
        </div>
      )}
    </>
  );
}
