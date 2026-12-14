import React, { useMemo, useState } from 'react';
import {
  Bot,
  Cloud,
  FileEdit,
  HelpCircle,
  History,
  LayoutDashboard,
  Layers,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { calculateReadiness } from '../../lib/readiness';
import { TRANSLATIONS, type FindingState } from '../../lib/briefEngine';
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
} from '../../types/workspace';
import { BriefEditor } from './BriefEditor';
import { DeliverablesWorkspace } from './DeliverablesWorkspace';
import { ProjectAssistant } from './ProjectAssistant';
import { ReadinessDashboard } from './ReadinessDashboard';
import { ScopeRiskDetector } from './ScopeRiskDetector';
import { VersionHistoryPanel } from './VersionHistoryPanel';

interface ProjectWorkspaceShellProps {
  workspace: ProjectWorkspace;
  activeTab: WorkspaceTab;
  tabFilter?: string;
  saveStatus: 'saved' | 'saving' | 'unsaved';
  lastSavedAt: number | null;
  savingBrief: boolean;
  extractingAi: boolean;
  checklistChecks: boolean[];
  focusedFindingId: string | null;
  highlightedNodes: React.ReactNode;
  onSelectTab: (tab: WorkspaceTab, filter?: string) => void;
  onSaveToCloud: () => void;
  onExtractWithAi: () => void;
  onChangeTitle: (title: string) => void;
  onChangeSections: (sections: BriefSection[]) => void;
  onManualSave: (summary?: string) => void;
  onResetToOriginalAi: () => void;
  onExportPdf: () => void;
  onExportFormat: (fmt: 'md' | 'txt' | 'json') => void;
  onCopyBrief: () => void;
  onCopyQuestions: (text: string) => void;
  onUpdateDeliverables: (deliverables: DeliverableItem[]) => void;
  onUpdateQuestions: (questions: ClientQuestionItem[]) => void;
  onApplyAnswerSuggestion: (
    questionId: string,
    suggestion: AnswerSuggestion,
    deliverableId: string | null
  ) => void;
  onUpdateChatHistory: (messages: AssistantMessage[]) => void;
  onApplyProposal: (messageId: string, proposal: AssistantProposal) => void;
  onIgnoreProposal: (messageId: string) => void;
  onAddScopeChecks: (items: ScopeChangeItem[]) => void;
  onDecideScopeChange: (id: string, decision: ScopeDecision) => void;
  onRestoreVersion: (version: ProjectVersion) => void;
  onToggleChecklist: (idx: number, checked: boolean) => void;
  onShowToast: (msg: string) => void;
}

const STATE_ICONS: Record<FindingState, string> = {
  confirmed: '✓',
  unclear: '!',
  missing: '✕',
};

export function ProjectWorkspaceShell({
  workspace,
  activeTab,
  tabFilter,
  saveStatus,
  lastSavedAt,
  savingBrief,
  extractingAi,
  checklistChecks,
  focusedFindingId,
  highlightedNodes,
  onSelectTab,
  onSaveToCloud,
  onExtractWithAi,
  onChangeTitle,
  onChangeSections,
  onManualSave,
  onResetToOriginalAi,
  onExportPdf,
  onExportFormat,
  onCopyBrief,
  onCopyQuestions,
  onUpdateDeliverables,
  onUpdateQuestions,
  onApplyAnswerSuggestion,
  onUpdateChatHistory,
  onApplyProposal,
  onIgnoreProposal,
  onAddScopeChecks,
  onDecideScopeChange,
  onRestoreVersion,
  onToggleChecklist,
  onShowToast,
}: ProjectWorkspaceShellProps) {
  const [findingFilter, setFindingFilter] = useState<'all' | FindingState>('all');
  const [showOriginalAudit, setShowOriginalAudit] = useState(true);

  const readiness = useMemo(() => calculateReadiness(workspace), [workspace]);
  const pendingQuestionsCount = readiness.stats.pendingQuestions;
  const pendingScopeCount = workspace.scopeChecks.filter((c) => c.decision === 'pending').length;

  const tabs: {
    id: WorkspaceTab;
    label: string;
    icon: React.ReactNode;
    badge?: number;
    badgeTone?: 'ok' | 'warn' | 'bad';
  }[] = [
    { id: 'overview', label: 'Overview', icon: <LayoutDashboard size={15} /> },
    {
      id: 'brief',
      label: 'Project Brief',
      icon: <FileEdit size={15} />,
      badge: workspace.sections.length,
    },
    {
      id: 'deliverables',
      label: 'Deliverables',
      icon: <Layers size={15} />,
      badge: workspace.deliverables.length,
    },
    {
      id: 'questions',
      label: 'Client Questions',
      icon: <HelpCircle size={15} />,
      badge: pendingQuestionsCount,
      badgeTone: readiness.stats.criticalPendingQuestions > 0 ? 'bad' : 'warn',
    },
    {
      id: 'assistant',
      label: 'AI Assistant',
      icon: <Bot size={15} />,
      badge: workspace.chatHistory.length || undefined,
    },
    {
      id: 'scope',
      label: 'Scope Risk Analysis',
      icon: <ShieldAlert size={15} />,
      badge: pendingScopeCount || undefined,
      badgeTone: pendingScopeCount > 0 ? 'bad' : undefined,
    },
    {
      id: 'history',
      label: 'Version History',
      icon: <History size={15} />,
      badge: workspace.versions.length,
    },
  ];

  const checkedCount = checklistChecks.filter(Boolean).length;

  return (
    <div className="card ws-shell" id="results">
      {/* Unified Workspace Header */}
      <div className="ws-shell-head">
        <div className="top" style={{ marginBottom: 0 }}>
          <div
            id="ring"
            style={{
              background: `conic-gradient(${
                readiness.category === 'Ready to Start'
                  ? 'var(--ok)'
                  : readiness.category === 'Almost Ready'
                    ? 'var(--warn)'
                    : 'var(--bad)'
              } ${readiness.score * 3.6}deg, var(--line) 0)`,
            }}
          >
            <span className="big">{readiness.score}%</span>
          </div>
          <div>
            <div className="row" style={{ gap: 8, marginBottom: 4 }}>
              <span className="mono eyebrow">ACTIVE PROJECT WORKSPACE</span>
              <span className={`ws-save-pill ${saveStatus}`}>
                {saveStatus === 'saving'
                  ? 'Autosaving…'
                  : saveStatus === 'unsaved'
                    ? 'Unsaved'
                    : 'Saved'}
              </span>
              {workspace.cloudBriefId && <span className="chip confirmed">Cloud Synced</span>}
              {workspace.aiEnriched && <span className="chip confirmed">AI Enriched</span>}
            </div>
            <h3>{workspace.projectTitle}</h3>
            <p style={{ marginTop: 4 }}>
              <span className="pillc g">✓ {readiness.stats.confirmedRequirements} confirmed</span>
              <span className="pillc y">! {readiness.stats.unclearRequirements} unclear</span>
              <span className="pillc p">✕ {readiness.stats.missingInformation} missing</span>
              {workspace.originalAnalysis.conflicts.length > 0 && (
                <span className="pillc p">
                  ⚠ {workspace.originalAnalysis.conflicts.length} contradiction
                  {workspace.originalAnalysis.conflicts.length > 1 ? 's' : ''}
                </span>
              )}
            </p>
          </div>
        </div>

        <div className="row acts" style={{ margin: 0 }}>
          <button
            type="button"
            className="ws-ai-btn"
            disabled={extractingAi}
            onClick={onExtractWithAi}
          >
            <Sparkles size={15} />
            {extractingAi ? 'Enriching Workspace…' : 'AI Deep Extract'}
          </button>
          <button type="button" className="blue" onClick={onSaveToCloud} disabled={savingBrief}>
            <Cloud size={15} />
            {savingBrief
              ? 'Syncing…'
              : workspace.cloudBriefId
                ? 'Sync to Cloud'
                : 'Save to Library'}
          </button>
          <button type="button" onClick={onExportPdf}>
            Export PDF
          </button>
        </div>
      </div>

      {/* 7-Tab Unified Navigation */}
      <div className="ws-nav-bar" role="tablist" aria-label="Project Workspace Tabs">
        {tabs.map((t) => {
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={active}
              className={`ws-tab-btn${active ? ' active' : ''}`}
              onClick={() => onSelectTab(t.id)}
            >
              {t.icon}
              <span>{t.label}</span>
              {typeof t.badge === 'number' && t.badge > 0 && (
                <span className={`ws-tab-badge ${t.badgeTone || ''}`}>{t.badge}</span>
              )}
            </button>
          );
        })}
      </div>

      {/* TAB 1: OVERVIEW (Project Readiness Dashboard + Original Verbatim Quote Audit) */}
      {activeTab === 'overview' && (
        <div className="pane">
          <ReadinessDashboard
            workspace={workspace}
            readiness={readiness}
            onNavigateTab={onSelectTab}
            onShowToast={onShowToast}
          />

          {/* Preserved 10-Point Verbatim Client Quote Audit & Resolution Checklist */}
          <div className="card" style={{ marginTop: 18 }}>
            <div className="srow" style={{ marginBottom: showOriginalAudit ? 12 : 0 }}>
              <div>
                <span className="mono eyebrow">BASELINE 10-POINT VERBATIM QUOTE AUDIT</span>
                <h4 style={{ marginTop: 2 }}>
                  Original Client Request Inspection &amp; Checklist ({checkedCount}/
                  {workspace.originalAnalysis.res.length})
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setShowOriginalAudit((v) => !v)}
              >
                {showOriginalAudit ? 'Hide Audit' : 'Show Audit'}
              </button>
            </div>

            {showOriginalAudit && (
              <div>
                <p className="mute small">
                  Original client input is preserved separately from your edits. Click any
                  highlighted phrase to inspect the exact finding.
                </p>
                <p className="hl">{highlightedNodes}</p>

                <div className="srow" style={{ marginBottom: 10 }}>
                  <div className="seg">
                    {(['all', 'confirmed', 'unclear', 'missing'] as const).map((f) => (
                      <button
                        key={f}
                        type="button"
                        aria-selected={findingFilter === f}
                        onClick={() => setFindingFilter(f)}
                      >
                        {f[0].toUpperCase() + f.slice(1)}
                      </button>
                    ))}
                  </div>
                  <span className="mono small mute">
                    Checklist: {checkedCount}/{workspace.originalAnalysis.res.length} resolved
                  </span>
                </div>

                <progress
                  value={checkedCount}
                  max={workspace.originalAnalysis.res.length || 1}
                />

                <div>
                  {workspace.originalAnalysis.res
                    .filter((r) => findingFilter === 'all' || r.state === findingFilter)
                    .map((r) => (
                      <div
                        key={r.id}
                        id={`fd-${r.id}`}
                        className={`fd ${r.state}${focusedFindingId === r.id ? ' on' : ''}${
                          checklistChecks[r.i] ? ' done' : ''
                        }`}
                      >
                        <span className="ic">{r.conflict ? '⚠' : STATE_ICONS[r.state]}</span>
                        <div>
                          <b>{r.name}</b>
                          <span className="pri">
                            {r.pri} priority{r.conflict ? ' · contradiction' : ''}
                          </span>
                          <div>{r.note}</div>
                          {r.state !== 'confirmed' && (
                            <small>Ask: {TRANSLATIONS.en.qs[r.i]}</small>
                          )}
                        </div>
                        <label className="ios" title="Mark checkpoint resolved">
                          <input
                            type="checkbox"
                            aria-label={`Mark ${r.name} resolved`}
                            checked={Boolean(checklistChecks[r.i])}
                            onChange={(ev) => onToggleChecklist(r.i, ev.target.checked)}
                          />
                          <i />
                        </label>
                      </div>
                    ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: EDITABLE PROJECT BRIEF */}
      {activeTab === 'brief' && (
        <div className="pane">
          <BriefEditor
            workspace={workspace}
            saveStatus={saveStatus}
            lastSavedAt={lastSavedAt}
            onChangeTitle={onChangeTitle}
            onChangeSections={onChangeSections}
            onManualSave={onManualSave}
            onResetToOriginalAi={onResetToOriginalAi}
            onExportPdf={onExportPdf}
            onExportFormat={onExportFormat}
            onCopyBrief={onCopyBrief}
            onShowToast={onShowToast}
          />
        </div>
      )}

      {/* TAB 3 & 4: CONNECTED DELIVERABLES & CLIENT QUESTIONS */}
      {(activeTab === 'deliverables' || activeTab === 'questions') && (
        <div className="pane">
          <DeliverablesWorkspace
            key={`${activeTab}-${tabFilter || 'All'}`}
            mode={activeTab}
            workspace={workspace}
            initialFilter={tabFilter}
            extractingAi={extractingAi}
            onExtractWithAi={onExtractWithAi}
            onUpdateDeliverables={onUpdateDeliverables}
            onUpdateQuestions={onUpdateQuestions}
            onApplyAnswerSuggestion={onApplyAnswerSuggestion}
            onSwitchMode={(m) => onSelectTab(m)}
            onCopyQuestions={onCopyQuestions}
            onShowToast={onShowToast}
          />
        </div>
      )}

      {/* TAB 5: AI INTERACTIVE PROJECT ASSISTANT */}
      {activeTab === 'assistant' && (
        <div className="pane">
          <ProjectAssistant
            workspace={workspace}
            onUpdateChatHistory={onUpdateChatHistory}
            onApplyProposal={onApplyProposal}
            onIgnoreProposal={onIgnoreProposal}
            onShowToast={onShowToast}
          />
        </div>
      )}

      {/* TAB 6: SCOPE RISK ANALYSIS */}
      {activeTab === 'scope' && (
        <div className="pane">
          <ScopeRiskDetector
            workspace={workspace}
            onAddScopeChecks={onAddScopeChecks}
            onDecideScopeChange={onDecideScopeChange}
            onShowToast={onShowToast}
          />
        </div>
      )}

      {/* TAB 7: VERSION HISTORY */}
      {activeTab === 'history' && (
        <div className="pane">
          <VersionHistoryPanel
            workspace={workspace}
            onRestoreVersion={onRestoreVersion}
            onSaveNewVersion={onManualSave}
          />
        </div>
      )}
    </div>
  );
}
