import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, HelpCircle, Layers, Sparkles } from 'lucide-react';
import { requestSmartRecommendations } from '../../lib/aiClient';
import { makeId } from '../../lib/readiness';
import type {
  ProjectWorkspace,
  ReadinessMetrics,
  SmartRecommendation,
  WorkspaceTab,
} from '../../types/workspace';

interface ReadinessDashboardProps {
  workspace: ProjectWorkspace;
  readiness: ReadinessMetrics;
  onNavigateTab: (tab: WorkspaceTab, filter?: string) => void;
  onShowToast: (msg: string) => void;
}

export function ReadinessDashboard({
  workspace,
  readiness,
  onNavigateTab,
  onShowToast,
}: ReadinessDashboardProps) {
  const [aiRecs, setAiRecs] = useState<SmartRecommendation[] | null>(null);
  const [loadingRecs, setLoadingRecs] = useState(false);

  const badgeTone =
    readiness.category === 'Ready to Start'
      ? 'g'
      : readiness.category === 'Almost Ready'
        ? 'y'
        : 'p';

  const barColor =
    readiness.category === 'Ready to Start'
      ? 'var(--ok)'
      : readiness.category === 'Almost Ready'
        ? 'var(--warn)'
        : 'var(--bad)';

  const displayedRecommendations = aiRecs ?? readiness.recommendations;

  const handleRefreshAiRecs = async () => {
    if (loadingRecs) return;
    setLoadingRecs(true);
    try {
      const res = await requestSmartRecommendations(workspace);
      if (Array.isArray(res.recommendations) && res.recommendations.length > 0) {
        setAiRecs(
          res.recommendations.map((r) => ({
            ...r,
            id: makeId('rec'),
          }))
        );
        onShowToast('Updated AI recommendations from live project data ✓');
      }
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'Could not fetch AI recommendations');
    } finally {
      setLoadingRecs(false);
    }
  };

  return (
    <div className="ws-overview">
      {/* Main Readiness Banner */}
      <div className="card ws-readiness-hero">
        <div className="ws-readiness-top">
          <div>
            <span className="mono eyebrow">PROJECT READINESS DASHBOARD</span>
            <div className="row" style={{ marginTop: 6, gap: 12 }}>
              <span className="big ws-readiness-num">{readiness.score}%</span>
              <span className={`pillc ${badgeTone}`} style={{ margin: 0 }}>
                {readiness.category}
              </span>
            </div>
            <p className="mute small" style={{ marginTop: 6 }}>
              {readiness.stats.criticalPendingQuestions > 0
                ? `${readiness.stats.criticalPendingQuestions} critical unanswered client question${
                    readiness.stats.criticalPendingQuestions > 1 ? 's' : ''
                  } prevent this project from being Ready to Start.`
                : readiness.category === 'Ready to Start'
                  ? 'All critical requirements, deliverables, and questions are verified.'
                  : 'Complete remaining brief sections or resolve open items to reach Ready to Start.'}
            </p>
          </div>

          <div className="row">
            <button type="button" className="blue" onClick={() => onNavigateTab('brief')}>
              Edit Project Brief
            </button>
            <button type="button" onClick={() => onNavigateTab('assistant')}>
              Ask AI Assistant
            </button>
          </div>
        </div>

        <div className="ws-progress-track" role="progressbar" aria-valuenow={readiness.score} aria-valuemin={0} aria-valuemax={100}>
          <div
            className="ws-progress-fill"
            style={{ width: `${readiness.score}%`, background: barColor }}
          />
        </div>

        {/* Transparent Scoring Factors */}
        <div className="ws-factors-grid">
          {readiness.factors.map((f) => (
            <div key={f.id} className="ws-factor-item">
              <div className="ws-factor-head">
                <b>{f.label}</b>
                <span
                  className={`mono ${
                    f.status === 'good' ? 'ok' : f.status === 'warn' ? 'warn' : 'bad'
                  }`}
                >
                  {f.earned}/{f.max} pts
                </span>
              </div>
              <div className="ws-mini-bar">
                <i
                  style={{
                    width: `${Math.round((f.earned / f.max) * 100)}%`,
                    background:
                      f.status === 'good'
                        ? 'var(--ok)'
                        : f.status === 'warn'
                          ? 'var(--warn)'
                          : 'var(--bad)',
                  }}
                />
              </div>
              <small className="mute">{f.detail}</small>
            </div>
          ))}
        </div>
      </div>

      {/* 7 Clickable Live Statistics Cards */}
      <div className="ws-stats-grid">
        <button
          type="button"
          className="card tint tint-g ws-stat-btn"
          onClick={() => onNavigateTab('brief')}
        >
          <span className="big">{readiness.stats.confirmedRequirements}</span>
          <b>Confirmed Requirements</b>
          <small className="mute">Inspect in Brief →</small>
        </button>

        <button
          type="button"
          className="card tint tint-y ws-stat-btn"
          onClick={() => onNavigateTab('questions', 'Pending')}
        >
          <span className="big">{readiness.stats.unclearRequirements}</span>
          <b>Unclear Requirements</b>
          <small className="mute">Clarify now →</small>
        </button>

        <button
          type="button"
          className="card tint tint-p ws-stat-btn"
          onClick={() => onNavigateTab('questions', 'Pending')}
        >
          <span className="big">{readiness.stats.missingInformation}</span>
          <b>Missing Information</b>
          <small className="mute">Ask client →</small>
        </button>

        <button
          type="button"
          className="card tint ws-stat-btn"
          onClick={() => onNavigateTab('deliverables', 'All')}
        >
          <Layers size={16} className="mute" />
          <span className="big">{readiness.stats.totalDeliverables}</span>
          <b>Total Deliverables</b>
          <small className="mute">View scope →</small>
        </button>

        <button
          type="button"
          className="card tint tint-g ws-stat-btn"
          onClick={() => onNavigateTab('deliverables', 'Completed')}
        >
          <CheckCircle2 size={16} className="ok" />
          <span className="big">{readiness.stats.completedDeliverables}</span>
          <b>Completed Deliverables</b>
          <small className="mute">Filter completed →</small>
        </button>

        <button
          type="button"
          className="card tint tint-y ws-stat-btn"
          onClick={() => onNavigateTab('questions', 'Pending')}
        >
          <HelpCircle size={16} className="warn" />
          <span className="big">{readiness.stats.pendingQuestions}</span>
          <b>Pending Questions</b>
          <small className="mute">Answer queue →</small>
        </button>

        <button
          type="button"
          className="card tint tint-p ws-stat-btn"
          onClick={() =>
            onNavigateTab(
              workspace.scopeChecks.some((c) => c.decision === 'pending') ? 'scope' : 'questions',
              'Pending'
            )
          }
        >
          <AlertTriangle size={16} className="bad" />
          <span className="big">{readiness.stats.criticalRisks}</span>
          <b>Critical Risks</b>
          <small className="mute">Resolve blockers →</small>
        </button>
      </div>

      {/* Smart Recommendations */}
      <div className="card">
        <div className="srow" style={{ marginBottom: 12 }}>
          <div>
            <b>Smart Recommendations</b>
            <p className="mute small">
              Actionable next steps computed from your actual deliverables, brief, and questions.
            </p>
          </div>
          <button
            type="button"
            className="ws-ai-btn"
            disabled={loadingRecs}
            onClick={handleRefreshAiRecs}
          >
            <Sparkles size={14} />
            {loadingRecs ? 'Analyzing…' : 'AI Deep Recommendations'}
          </button>
        </div>

        <div className="ws-recs-list">
          {displayedRecommendations.map((rec) => (
            <div
              key={rec.id}
              className={`ws-rec-item tint ${
                rec.severity === 'high' ? 'tint-p' : rec.severity === 'medium' ? 'tint-y' : 'tint-g'
              }`}
            >
              <div>
                <b>{rec.title}</b>
                <p className="mute small" style={{ marginTop: 2 }}>
                  {rec.detail}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigateTab(rec.targetTab, rec.targetFilter)}
              >
                {rec.actionLabel}
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
