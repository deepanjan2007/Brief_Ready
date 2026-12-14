import React, { useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  HelpCircle,
  MessageSquareWarning,
  ShieldAlert,
  Sparkles,
  X,
} from 'lucide-react';
import { requestScopeDetection } from '../../lib/aiClient';
import { makeId } from '../../lib/readiness';
import type {
  ProjectWorkspace,
  ScopeCategory,
  ScopeChangeItem,
  ScopeDecision,
} from '../../types/workspace';

const SAMPLE_CLIENT_MESSAGES = [
  {
    label: 'Add mobile app & login',
    text: 'Actually, can we also include an iOS/Android companion app with customer loyalty points and push notifications before launch? Same budget works right?',
  },
  {
    label: 'Clarify existing feature',
    text: 'For the online ordering page we mentioned, we only need pickup time slots and Stripe checkout — no delivery drivers needed.',
  },
  {
    label: 'Admin dashboard + CRM',
    text: 'Our sales team also wants a custom admin analytics dashboard synced two-way with HubSpot CRM and automated weekly PDF invoices.',
  },
];

interface ScopeRiskDetectorProps {
  workspace: ProjectWorkspace;
  onAddScopeChecks: (items: ScopeChangeItem[]) => void;
  onDecideScopeChange: (id: string, decision: ScopeDecision) => void;
  onShowToast: (msg: string) => void;
}

export function ScopeRiskDetector({
  workspace,
  onAddScopeChecks,
  onDecideScopeChange,
  onShowToast,
}: ScopeRiskDetectorProps) {
  const [clientMessage, setClientMessage] = useState('');
  const [analyzing, setAnalyzing] = useState(false);
  const [lastSummary, setLastSummary] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = clientMessage.trim();
    if (!trimmed || analyzing) return;

    setAnalyzing(true);
    setErrorMsg(null);
    setLastSummary(null);

    try {
      const res = await requestScopeDetection({
        workspace,
        newClientMessage: trimmed,
      });
      setLastSummary(res.summary);
      const now = Date.now();
      const created: ScopeChangeItem[] = (res.changes || []).map((c) => ({
        id: makeId('scp'),
        sourceMessage: trimmed,
        originalRequirement: c.originalRequirement,
        newRequirement: c.newRequirement,
        changeType: c.changeType,
        category: c.category,
        relatedDeliverable: c.relatedDeliverable,
        impact: c.impact,
        recommendedAction: c.recommendedAction,
        reasoning: c.reasoning,
        decision: 'pending',
        createdAt: now,
      }));
      if (created.length > 0) {
        onAddScopeChecks(created);
        setClientMessage('');
        onShowToast(
          `Detected ${created.length} scope item${created.length > 1 ? 's' : ''} — review actions below`
        );
      } else {
        onShowToast('No scope deviations detected');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Scope analysis failed';
      setErrorMsg(msg);
      onShowToast(msg);
    } finally {
      setAnalyzing(false);
    }
  };

  const getCategoryMeta = (cat: ScopeCategory) => {
    if (cat === 'Within Existing Scope') {
      return { tint: 'tint-g', chip: 'confirmed', icon: <CheckCircle2 size={16} className="ok" /> };
    }
    if (cat === 'Requires Clarification') {
      return { tint: 'tint-y', chip: 'unclear', icon: <HelpCircle size={16} className="warn" /> };
    }
    return { tint: 'tint-p', chip: 'missing', icon: <ShieldAlert size={16} className="bad" /> };
  };

  const pendingCount = workspace.scopeChecks.filter((c) => c.decision === 'pending').length;
  const expansionCount = workspace.scopeChecks.filter(
    (c) => c.category === 'Potential Scope Expansion'
  ).length;

  return (
    <div className="ws-scope">
      <div className="srow">
        <div>
          <span className="mono eyebrow">SCOPE CREEP &amp; CHANGE DETECTOR</span>
          <h3 style={{ marginTop: 4 }}>Compare new client messages against agreed scope</h3>
          <p className="mute small">
            Paste any follow-up email, Slack message, or WhatsApp reply to detect hidden scope
            expansions before quoting or building extra work for free.
          </p>
        </div>
        <div className="row">
          <span className="pillc p" style={{ margin: 0 }}>
            {expansionCount} expansion{expansionCount === 1 ? '' : 's'} flagged
          </span>
          <span className="pillc y" style={{ margin: 0 }}>
            {pendingCount} pending review
          </span>
        </div>
      </div>

      {/* Input Form */}
      <form className="card ws-scope-form" onSubmit={handleAnalyze}>
        <label className="mono small mute" htmlFor="ws-scope-msg">
          NEW CLIENT MESSAGE OR CHANGE REQUEST
        </label>
        <textarea
          id="ws-scope-msg"
          className="ws-textarea"
          rows={4}
          value={clientMessage}
          onChange={(e) => setClientMessage(e.target.value)}
          placeholder="Paste a new message from the client (e.g., “Can we also add a client portal and automated invoices?”)…"
        />

        <div className="chips" style={{ margin: '8px 0 12px' }}>
          <span className="mute small">Try a follow-up message:</span>
          {SAMPLE_CLIENT_MESSAGES.map((s) => (
            <button
              key={s.label}
              type="button"
              onClick={() => setClientMessage(s.text)}
            >
              {s.label}
            </button>
          ))}
        </div>

        <div className="row">
          <button
            type="submit"
            className="blue"
            disabled={analyzing || !clientMessage.trim()}
          >
            <Sparkles size={15} />
            {analyzing ? 'Comparing Against Original Brief…' : 'Analyze Scope Impact'}
          </button>
        </div>
      </form>

      {errorMsg && (
        <div className="ws-alert bad-alert" role="alert">
          <span>{errorMsg}</span>
          <button
            type="button"
            className="ws-icon-btn"
            aria-label="Dismiss error"
            onClick={() => setErrorMsg(null)}
          >
            <X size={14} />
          </button>
        </div>
      )}

      {lastSummary && (
        <div className="card tint" style={{ padding: '14px 18px' }}>
          <b>Latest Scope Verdict:</b> <span className="mute">{lastSummary}</span>
        </div>
      )}

      {/* Baseline Contradictions from Original Input */}
      {workspace.originalAnalysis.conflicts.length > 0 && (
        <div className="card tint tint-p">
          <div className="row" style={{ marginBottom: 6 }}>
            <AlertTriangle size={18} className="bad" />
            <b>
              {workspace.originalAnalysis.conflicts.length} Baseline Contradiction
              {workspace.originalAnalysis.conflicts.length > 1 ? 's' : ''} in Original Request
            </b>
          </div>
          <ul className="ws-doc-list small">
            {workspace.originalAnalysis.conflicts.map((c, idx) => (
              <li key={idx}>
                <b>{c.name}:</b>{' '}
                {c.conflict
                  ? `Client stated “${c.conflict[0]}” and also “${c.conflict[1]}”.`
                  : c.note}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Detected Scope Change History */}
      {workspace.scopeChecks.length === 0 ? (
        <div className="card mute" style={{ textAlign: 'center' }}>
          No follow-up messages analyzed yet. Paste a client message above or pick a sample to test
          scope creep detection.
        </div>
      ) : (
        <div className="ws-cards-stack">
          {workspace.scopeChecks.map((item) => {
            const meta = getCategoryMeta(item.category);
            return (
              <article key={item.id} className={`card tint ${meta.tint} ws-scope-card`}>
                <div className="srow" style={{ marginBottom: 8 }}>
                  <div className="row" style={{ gap: 8 }}>
                    {meta.icon}
                    <span className={`chip ${meta.chip}`}>{item.category}</span>
                    <span className="ws-tag">{item.changeType}</span>
                    <span className="ws-tag dep">Deliverable: {item.relatedDeliverable}</span>
                  </div>
                  <span className="mono small mute">
                    {item.decision === 'approved'
                      ? 'Approved into Brief ✓'
                      : item.decision === 'discuss'
                        ? 'Added to Client Questions'
                        : item.decision === 'rejected'
                          ? 'Rejected (Out of Scope)'
                          : 'Awaiting Decision'}
                  </span>
                </div>

                <div className="ws-diff-grid" style={{ marginBottom: 10 }}>
                  <div>
                    <span className="mono small mute">ORIGINAL BRIEF SCOPE</span>
                    <p className="ws-compare-box">{item.originalRequirement}</p>
                  </div>
                  <div>
                    <span className="mono small">NEW CLIENT REQUEST</span>
                    <p className="ws-compare-box ws-compare-new">{item.newRequirement}</p>
                  </div>
                </div>

                <p className="small" style={{ marginBottom: 4 }}>
                  <b>Impact:</b> {item.impact}
                </p>
                <p className="small mute" style={{ marginBottom: 4 }}>
                  <b>Reasoning:</b> {item.reasoning}
                </p>
                <p className="small mute" style={{ marginBottom: 12 }}>
                  <b>Recommended Action:</b> {item.recommendedAction}
                </p>

                <div className="row">
                  <button
                    type="button"
                    className={item.decision === 'approved' ? 'blue' : undefined}
                    disabled={item.decision === 'approved'}
                    onClick={() => onDecideScopeChange(item.id, 'approved')}
                  >
                    <Check size={14} />
                    {item.decision === 'approved' ? 'Approved into Brief' : 'Approve Change'}
                  </button>
                  <button
                    type="button"
                    className={item.decision === 'discuss' ? 'warnb' : undefined}
                    disabled={item.decision === 'discuss'}
                    onClick={() => onDecideScopeChange(item.id, 'discuss')}
                  >
                    <MessageSquareWarning size={14} />
                    {item.decision === 'discuss'
                      ? 'Marked for Discussion'
                      : 'Mark for Client Discussion'}
                  </button>
                  <button
                    type="button"
                    disabled={item.decision === 'rejected'}
                    onClick={() => onDecideScopeChange(item.id, 'rejected')}
                  >
                    <X size={14} />
                    {item.decision === 'rejected' ? 'Rejected' : 'Reject'}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
