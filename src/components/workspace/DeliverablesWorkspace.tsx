import React, { useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  HelpCircle,
  Link2,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { requestAnswerAnalysis } from '../../lib/aiClient';
import { makeId, serializeQuestionsToText } from '../../lib/readiness';
import type {
  AnswerSuggestion,
  ClientQuestionItem,
  DeliverableItem,
  DeliverableStatus,
  PriorityLevel,
  ProjectWorkspace,
  QuestionStatus,
} from '../../types/workspace';

const DELIVERABLE_STATUSES: DeliverableStatus[] = [
  'Not Started',
  'In Progress',
  'Completed',
  'Blocked',
  'Needs Clarification',
];

const QUESTION_STATUSES: QuestionStatus[] = ['Pending', 'Answered', 'Not Applicable'];
const PRIORITIES: PriorityLevel[] = ['Critical', 'Important', 'Optional'];

interface DeliverablesWorkspaceProps {
  mode: 'deliverables' | 'questions';
  workspace: ProjectWorkspace;
  initialFilter?: string;
  extractingAi: boolean;
  onExtractWithAi: () => void;
  onUpdateDeliverables: (deliverables: DeliverableItem[]) => void;
  onUpdateQuestions: (questions: ClientQuestionItem[]) => void;
  onApplyAnswerSuggestion: (
    questionId: string,
    suggestion: AnswerSuggestion,
    deliverableId: string | null
  ) => void;
  onSwitchMode: (mode: 'deliverables' | 'questions') => void;
  onCopyQuestions: (text: string) => void;
  onShowToast: (msg: string) => void;
}

export function DeliverablesWorkspace({
  mode,
  workspace,
  initialFilter,
  extractingAi,
  onExtractWithAi,
  onUpdateDeliverables,
  onUpdateQuestions,
  onApplyAnswerSuggestion,
  onSwitchMode,
  onCopyQuestions,
  onShowToast,
}: DeliverablesWorkspaceProps) {
  const [delivFilter, setDelivFilter] = useState<string>(
    mode === 'deliverables' && initialFilter ? initialFilter : 'All'
  );
  const [qFilter, setQFilter] = useState<string>(
    mode === 'questions' && initialFilter ? initialFilter : 'All'
  );
  const [highlightDelivId, setHighlightDelivId] = useState<string | null>(null);
  const [highlightQuestionId, setHighlightQuestionId] = useState<string | null>(null);

  // Add deliverable form
  const [showAddDeliv, setShowAddDeliv] = useState(false);
  const [newDelivName, setNewDelivName] = useState('');
  const [newDelivDesc, setNewDelivDesc] = useState('');
  const [newDelivPriority, setNewDelivPriority] = useState<PriorityLevel>('Important');
  const [newDelivCriteria, setNewDelivCriteria] = useState('');

  // Add question form
  const [showAddQ, setShowAddQ] = useState(false);
  const [newQTitle, setNewQTitle] = useState('');
  const [newQExplain, setNewQExplain] = useState('');
  const [newQWhy, setNewQWhy] = useState('');
  const [newQPriority, setNewQPriority] = useState<PriorityLevel>('Critical');
  const [newQDelivId, setNewQDelivId] = useState<string>(workspace.deliverables[0]?.id || '');

  // Inline criterion add
  const [criterionDrafts, setCriterionDrafts] = useState<Record<string, string>>({});
  const [analyzingQId, setAnalyzingQId] = useState<string | null>(null);

  // Bidirectional linkage maps
  const questionsByDeliverable = useMemo(() => {
    const map = new Map<string, ClientQuestionItem[]>();
    workspace.questions.forEach((q) => {
      const targetId =
        q.relatedDeliverableId ||
        workspace.deliverables.find(
          (d) => d.name.toLowerCase() === q.relatedDeliverableName.toLowerCase()
        )?.id;
      if (targetId) {
        const list = map.get(targetId) || [];
        list.push(q);
        map.set(targetId, list);
      }
    });
    return map;
  }, [workspace.deliverables, workspace.questions]);

  const filteredDeliverables = useMemo(() => {
    if (delivFilter === 'All') return workspace.deliverables;
    return workspace.deliverables.filter((d) => d.status === delivFilter);
  }, [delivFilter, workspace.deliverables]);

  const filteredQuestions = useMemo(() => {
    if (qFilter === 'All') return workspace.questions;
    return workspace.questions.filter((q) => q.status === qFilter);
  }, [qFilter, workspace.questions]);

  const updateDeliverable = (id: string, patch: Partial<DeliverableItem>) => {
    onUpdateDeliverables(
      workspace.deliverables.map((d) => (d.id === id ? { ...d, ...patch } : d))
    );
  };

  const deleteDeliverable = (id: string) => {
    onUpdateDeliverables(workspace.deliverables.filter((d) => d.id !== id));
    onShowToast('Deliverable removed');
  };

  const handleCreateDeliverable = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDelivName.trim()) return;
    const item: DeliverableItem = {
      id: makeId('del'),
      name: newDelivName.trim(),
      description: newDelivDesc.trim() || 'Deliverable added manually by project lead.',
      priority: newDelivPriority,
      status: 'Not Started',
      relatedRequirements: ['Manual addition'],
      acceptanceCriteria: newDelivCriteria
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean),
      dependencies: [],
    };
    onUpdateDeliverables([...workspace.deliverables, item]);
    setNewDelivName('');
    setNewDelivDesc('');
    setNewDelivCriteria('');
    setShowAddDeliv(false);
    onShowToast(`Added deliverable “${item.name}”`);
  };

  const addCriterion = (deliv: DeliverableItem) => {
    const val = (criterionDrafts[deliv.id] || '').trim();
    if (!val) return;
    updateDeliverable(deliv.id, {
      acceptanceCriteria: [...deliv.acceptanceCriteria, val],
    });
    setCriterionDrafts((prev) => ({ ...prev, [deliv.id]: '' }));
  };

  const updateCriterion = (deliv: DeliverableItem, idx: number, val: string) => {
    const next = [...deliv.acceptanceCriteria];
    next[idx] = val;
    updateDeliverable(deliv.id, { acceptanceCriteria: next });
  };

  const removeCriterion = (deliv: DeliverableItem, idx: number) => {
    updateDeliverable(deliv.id, {
      acceptanceCriteria: deliv.acceptanceCriteria.filter((_, i) => i !== idx),
    });
  };

  const updateQuestion = (id: string, patch: Partial<ClientQuestionItem>) => {
    onUpdateQuestions(workspace.questions.map((q) => (q.id === id ? { ...q, ...patch } : q)));
  };

  const deleteQuestion = (id: string) => {
    onUpdateQuestions(workspace.questions.filter((q) => q.id !== id));
    onShowToast('Question removed');
  };

  const handleCreateQuestion = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newQTitle.trim()) return;
    const linked = workspace.deliverables.find((d) => d.id === newQDelivId);
    const created: ClientQuestionItem = {
      id: makeId('q'),
      title: newQTitle.trim(),
      explanation: newQExplain.trim() || 'Clarification added manually.',
      priority: newQPriority,
      whyRequired:
        newQWhy.trim() ||
        `${linked?.name || 'Project scope'} cannot be finalized until confirmed.`,
      relatedDeliverableId: linked?.id || null,
      relatedDeliverableName: linked?.name || 'General Project Scope',
      status: 'Pending',
      clientAnswer: '',
      aiSuggestion: null,
    };
    onUpdateQuestions([created, ...workspace.questions]);
    setNewQTitle('');
    setNewQExplain('');
    setNewQWhy('');
    setShowAddQ(false);
    onShowToast('Clarification question added');
  };

  const handleAnalyzeAnswer = async (q: ClientQuestionItem) => {
    if (!q.clientAnswer.trim()) {
      onShowToast('Enter the client’s response first');
      return;
    }
    if (analyzingQId) return;
    setAnalyzingQId(q.id);
    try {
      const linked =
        workspace.deliverables.find(
          (d) =>
            d.id === q.relatedDeliverableId ||
            d.name.toLowerCase() === q.relatedDeliverableName.toLowerCase()
        ) || null;
      const suggestion = await requestAnswerAnalysis({
        originalInput: workspace.originalInput,
        questionTitle: q.title,
        questionWhy: q.whyRequired,
        clientAnswer: q.clientAnswer,
        relatedDeliverable: linked,
        sections: workspace.sections.map((s) => ({ title: s.title, content: s.content })),
      });
      updateQuestion(q.id, {
        status: 'Answered',
        aiSuggestion: { ...suggestion, applied: false },
      });
      onShowToast('AI analyzed the client’s answer — review suggested updates below');
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'Could not analyze answer');
    } finally {
      setAnalyzingQId(null);
    }
  };

  const jumpToQuestion = (questionId: string) => {
    setQFilter('All');
    setHighlightQuestionId(questionId);
    onSwitchMode('questions');
    window.setTimeout(() => {
      document.getElementById(`wq-${questionId}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 60);
  };

  const jumpToDeliverable = (delivId: string | null, delivName: string) => {
    const resolvedId =
      delivId ||
      workspace.deliverables.find((d) => d.name.toLowerCase() === delivName.toLowerCase())?.id ||
      null;
    setDelivFilter('All');
    setHighlightDelivId(resolvedId);
    onSwitchMode('deliverables');
    if (resolvedId) {
      window.setTimeout(() => {
        document.getElementById(`wd-${resolvedId}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 60);
    }
  };

  const shareText = useMemo(() => serializeQuestionsToText(workspace), [workspace]);

  return (
    <div className="ws-connected">
      {/* Unified Header */}
      <div className="srow">
        <div>
          <span className="mono eyebrow">CONNECTED REQUIREMENTS WORKSPACE</span>
          <h3 style={{ marginTop: 4 }}>
            {mode === 'deliverables'
              ? `Project Deliverables (${workspace.deliverables.length})`
              : `Client Clarification Questions (${workspace.questions.length})`}
          </h3>
        </div>

        <div className="row">
          <button
            type="button"
            className="ws-ai-btn"
            disabled={extractingAi}
            onClick={onExtractWithAi}
          >
            <Sparkles size={14} />
            {extractingAi ? 'Extracting with AI…' : 'AI Extract Deliverables & Questions'}
          </button>
          {mode === 'deliverables' ? (
            <button type="button" className="blue" onClick={() => setShowAddDeliv((v) => !v)}>
              <Plus size={15} />
              Add Deliverable
            </button>
          ) : (
            <button type="button" className="blue" onClick={() => setShowAddQ((v) => !v)}>
              <Plus size={15} />
              Add Question
            </button>
          )}
        </div>
      </div>

      {/* DELIVERABLES MODE */}
      {mode === 'deliverables' && (
        <>
          <div className="seg" style={{ marginBottom: 14 }}>
            {['All', ...DELIVERABLE_STATUSES].map((st) => (
              <button
                key={st}
                type="button"
                aria-selected={delivFilter === st}
                onClick={() => setDelivFilter(st)}
              >
                {st}
              </button>
            ))}
          </div>

          {showAddDeliv && (
            <form className="card ws-custom-form" onSubmit={handleCreateDeliverable}>
              <h4>Add Project Deliverable</h4>
              <div className="ws-form-row">
                <input
                  className="ws-input"
                  value={newDelivName}
                  onChange={(e) => setNewDelivName(e.target.value)}
                  placeholder="Deliverable name (e.g., Payment Gateway Integration)"
                  required
                />
                <select
                  aria-label="Deliverable priority"
                  value={newDelivPriority}
                  onChange={(e) => setNewDelivPriority(e.target.value as PriorityLevel)}
                >
                  {PRIORITIES.map((p) => (
                    <option key={p} value={p}>
                      {p} Priority
                    </option>
                  ))}
                </select>
              </div>
              <textarea
                className="ws-textarea"
                rows={2}
                value={newDelivDesc}
                onChange={(e) => setNewDelivDesc(e.target.value)}
                placeholder="Deliverable description…"
              />
              <textarea
                className="ws-textarea"
                rows={3}
                value={newDelivCriteria}
                onChange={(e) => setNewDelivCriteria(e.target.value)}
                placeholder="Acceptance criteria (one per line)…"
              />
              <div className="row">
                <button type="submit" className="blue">
                  <Check size={14} />
                  Add Deliverable
                </button>
                <button type="button" onClick={() => setShowAddDeliv(false)}>
                  Cancel
                </button>
              </div>
            </form>
          )}

          {filteredDeliverables.length === 0 ? (
            <div className="card mute" style={{ textAlign: 'center' }}>
              No deliverables match this filter.
            </div>
          ) : (
            <div className="ws-cards-stack">
              {filteredDeliverables.map((d) => {
                const linkedQs = questionsByDeliverable.get(d.id) || [];
                const pendingLinked = linkedQs.filter((q) => q.status === 'Pending');
                const statusTint =
                  d.status === 'Completed'
                    ? 'tint-g'
                    : d.status === 'Blocked' || d.status === 'Needs Clarification'
                      ? 'tint-p'
                      : 'tint-y';

                return (
                  <article
                    key={d.id}
                    id={`wd-${d.id}`}
                    className={`card tint ${statusTint} ws-deliv-card${
                      highlightDelivId === d.id ? ' ws-highlight' : ''
                    }`}
                  >
                    <div className="srow" style={{ marginBottom: 8 }}>
                      <input
                        className="ws-inline-title"
                        value={d.name}
                        aria-label="Deliverable name"
                        onChange={(e) => updateDeliverable(d.id, { name: e.target.value })}
                      />
                      <div className="row">
                        <select
                          aria-label="Priority"
                          value={d.priority}
                          onChange={(e) =>
                            updateDeliverable(d.id, { priority: e.target.value as PriorityLevel })
                          }
                        >
                          {PRIORITIES.map((p) => (
                            <option key={p} value={p}>
                              {p}
                            </option>
                          ))}
                        </select>
                        <select
                          aria-label="Status"
                          value={d.status}
                          onChange={(e) =>
                            updateDeliverable(d.id, { status: e.target.value as DeliverableStatus })
                          }
                        >
                          {DELIVERABLE_STATUSES.map((s) => (
                            <option key={s} value={s}>
                              {s}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          className="ws-icon-btn"
                          aria-label="Delete deliverable"
                          onClick={() => deleteDeliverable(d.id)}
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </div>

                    <textarea
                      className="ws-desc-input"
                      rows={2}
                      value={d.description}
                      aria-label="Deliverable description"
                      onChange={(e) => updateDeliverable(d.id, { description: e.target.value })}
                    />

                    {/* Related Requirements & Dependencies */}
                    <div className="ws-meta-chips">
                      {d.relatedRequirements.map((req, idx) => (
                        <span key={idx} className="ws-tag">
                          Req: {req}
                        </span>
                      ))}
                      {d.dependencies.map((dep, idx) => (
                        <span key={idx} className="ws-tag dep">
                          Depends on: {dep}
                        </span>
                      ))}
                    </div>

                    {/* Linked Client Questions Banner */}
                    {linkedQs.length > 0 && (
                      <div className="ws-linked-box">
                        <div className="ws-linked-head">
                          <Link2 size={14} />
                          <b>
                            {pendingLinked.length > 0
                              ? `${pendingLinked.length} unanswered client question${
                                  pendingLinked.length > 1 ? 's' : ''
                                } impacting this deliverable`
                              : `${linkedQs.length} linked client question${
                                  linkedQs.length > 1 ? 's' : ''
                                } resolved`}
                          </b>
                        </div>
                        <div className="ws-linked-list">
                          {linkedQs.map((q) => (
                            <button
                              key={q.id}
                              type="button"
                              className={`ws-link-pill ${q.status === 'Pending' ? 'pending' : 'done'}`}
                              onClick={() => jumpToQuestion(q.id)}
                            >
                              <span>
                                [{q.status}] {q.title}
                              </span>
                              <span>Answer →</span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Editable Acceptance Criteria */}
                    <div className="ws-criteria-box">
                      <span className="mono small mute">ACCEPTANCE CRITERIA</span>
                      <div className="ws-criteria-list">
                        {d.acceptanceCriteria.map((crit, idx) => (
                          <div key={idx} className="ws-criterion-row">
                            <CheckCircle2 size={15} className="ok" style={{ flex: 'none' }} />
                            <input
                              className="ws-criterion-input"
                              value={crit}
                              aria-label={`Acceptance criterion ${idx + 1}`}
                              onChange={(e) => updateCriterion(d, idx, e.target.value)}
                            />
                            <button
                              type="button"
                              className="ws-icon-btn"
                              aria-label="Remove criterion"
                              onClick={() => removeCriterion(d, idx)}
                            >
                              <X size={13} />
                            </button>
                          </div>
                        ))}
                      </div>
                      <div className="ws-add-crit">
                        <input
                          className="ws-input"
                          value={criterionDrafts[d.id] || ''}
                          onChange={(e) =>
                            setCriterionDrafts((prev) => ({ ...prev, [d.id]: e.target.value }))
                          }
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              addCriterion(d);
                            }
                          }}
                          placeholder="Add acceptance criterion and press Enter…"
                        />
                        <button type="button" onClick={() => addCriterion(d)}>
                          <Plus size={14} />
                          Add
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* CLIENT QUESTIONS MODE */}
      {mode === 'questions' && (
        <>
          <div className="srow">
            <div className="seg">
              {['All', ...QUESTION_STATUSES].map((st) => (
                <button
                  key={st}
                  type="button"
                  aria-selected={qFilter === st}
                  onClick={() => setQFilter(st)}
                >
                  {st}
                </button>
              ))}
            </div>
            <div className="row">
              <button type="button" onClick={() => onCopyQuestions(shareText)}>
                Copy Questions
              </button>
              <a
                className="btn"
                href={`https://wa.me/?text=${encodeURIComponent(shareText)}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                WhatsApp
              </a>
              <a
                className="btn"
                href={`mailto:?subject=${encodeURIComponent(workspace.projectTitle + ' — Clarifications')}&body=${encodeURIComponent(shareText)}`}
              >
                Email
              </a>
            </div>
          </div>

          {showAddQ && (
            <form className="card ws-custom-form" onSubmit={handleCreateQuestion}>
              <h4>Add Client Clarification Question</h4>
              <input
                className="ws-input"
                value={newQTitle}
                onChange={(e) => setNewQTitle(e.target.value)}
                placeholder="Question title (e.g., Which payment gateway do you prefer?)"
                required
              />
              <div className="ws-form-row">
                <select
                  aria-label="Question priority"
                  value={newQPriority}
                  onChange={(e) => setNewQPriority(e.target.value as PriorityLevel)}
                >
                  {PRIORITIES.map((p) => (
                    <option key={p} value={p}>
                      {p} Priority
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Linked deliverable"
                  value={newQDelivId}
                  onChange={(e) => setNewQDelivId(e.target.value)}
                >
                  <option value="">General Project Scope</option>
                  {workspace.deliverables.map((d) => (
                    <option key={d.id} value={d.id}>
                      Affects: {d.name}
                    </option>
                  ))}
                </select>
              </div>
              <input
                className="ws-input"
                value={newQExplain}
                onChange={(e) => setNewQExplain(e.target.value)}
                placeholder="Detailed explanation of what is unclear…"
              />
              <input
                className="ws-input"
                value={newQWhy}
                onChange={(e) => setNewQWhy(e.target.value)}
                placeholder="Why this information is required before development…"
              />
              <div className="row">
                <button type="submit" className="blue">
                  <Check size={14} />
                  Add Question
                </button>
                <button type="button" onClick={() => setShowAddQ(false)}>
                  Cancel
                </button>
              </div>
            </form>
          )}

          {filteredQuestions.length === 0 ? (
            <div className="card mute" style={{ textAlign: 'center' }}>
              No clarification questions match this filter.
            </div>
          ) : (
            <div className="ws-cards-stack">
              {filteredQuestions.map((q) => {
                const isAnalyzing = analyzingQId === q.id;
                const qTint =
                  q.status === 'Answered'
                    ? 'tint-g'
                    : q.priority === 'Critical'
                      ? 'tint-p'
                      : 'tint-y';

                return (
                  <article
                    key={q.id}
                    id={`wq-${q.id}`}
                    className={`card tint ${qTint} ws-q-card${
                      highlightQuestionId === q.id ? ' ws-highlight' : ''
                    }`}
                  >
                    <div className="srow" style={{ marginBottom: 8 }}>
                      <div className="row" style={{ gap: 8 }}>
                        <HelpCircle size={18} />
                        <span
                          className={`chip ${
                            q.priority === 'Critical'
                              ? 'missing'
                              : q.priority === 'Important'
                                ? 'unclear'
                                : 'confirmed'
                          }`}
                        >
                          {q.priority}
                        </span>
                        <button
                          type="button"
                          className="ws-link-chip"
                          onClick={() =>
                            jumpToDeliverable(q.relatedDeliverableId, q.relatedDeliverableName)
                          }
                        >
                          <Link2 size={13} />
                          Deliverable: {q.relatedDeliverableName}
                        </button>
                      </div>

                      <div className="row">
                        <select
                          aria-label="Question status"
                          value={q.status}
                          onChange={(e) =>
                            updateQuestion(q.id, { status: e.target.value as QuestionStatus })
                          }
                        >
                          {QUESTION_STATUSES.map((st) => (
                            <option key={st} value={st}>
                              {st}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          className="ws-icon-btn"
                          aria-label="Delete question"
                          onClick={() => deleteQuestion(q.id)}
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </div>

                    <h4 style={{ margin: '0 0 6px' }}>{q.title}</h4>
                    <p className="small mute" style={{ marginBottom: 6 }}>
                      <b>Context:</b> {q.explanation}
                    </p>
                    <p className="small mute" style={{ marginBottom: 12 }}>
                      <b>Impact if unanswered:</b> {q.whyRequired}
                    </p>

                    <div className="ws-answer-box">
                      <label className="mono small mute" htmlFor={`ans-${q.id}`}>
                        CLIENT RESPONSE (NEVER ASSUMED AUTOMATICALLY)
                      </label>
                      <textarea
                        id={`ans-${q.id}`}
                        className="ws-textarea"
                        rows={2}
                        value={q.clientAnswer}
                        onChange={(e) =>
                          updateQuestion(q.id, {
                            clientAnswer: e.target.value,
                            status: e.target.value.trim() ? 'Answered' : 'Pending',
                          })
                        }
                        placeholder="Paste or type the client’s confirmed answer here…"
                      />
                      <div className="row" style={{ marginTop: 8 }}>
                        <button
                          type="button"
                          className="ws-ai-btn"
                          disabled={!q.clientAnswer.trim() || Boolean(analyzingQId)}
                          onClick={() => handleAnalyzeAnswer(q)}
                        >
                          <Sparkles size={14} />
                          {isAnalyzing
                            ? 'Analyzing Answer…'
                            : 'Analyze Answer & Suggest Brief Updates'}
                        </button>
                      </div>
                    </div>

                    {q.aiSuggestion && (
                      <div className="ws-suggestion-box">
                        <div className="srow" style={{ marginBottom: 6 }}>
                          <b>
                            ✨ AI Update Proposal{' '}
                            {q.aiSuggestion.applied && (
                              <span className="chip confirmed">Applied</span>
                            )}
                          </b>
                          {!q.aiSuggestion.applied && (
                            <div className="row">
                              <button
                                type="button"
                                className="blue"
                                onClick={() =>
                                  onApplyAnswerSuggestion(
                                    q.id,
                                    q.aiSuggestion!,
                                    q.relatedDeliverableId
                                  )
                                }
                              >
                                <Check size={14} />
                                Apply Updates
                              </button>
                              <button
                                type="button"
                                onClick={() => updateQuestion(q.id, { aiSuggestion: null })}
                              >
                                Dismiss
                              </button>
                            </div>
                          )}
                        </div>
                        <p className="small mute">{q.aiSuggestion.summary}</p>
                        {q.aiSuggestion.suggestedBriefUpdates.length > 0 && (
                          <ul className="ws-doc-list small" style={{ marginTop: 6 }}>
                            {q.aiSuggestion.suggestedBriefUpdates.map((u, idx) => (
                              <li key={idx}>
                                <b>Brief ({u.sectionTitle}):</b> {u.reason}
                              </li>
                            ))}
                          </ul>
                        )}
                        {q.aiSuggestion.suggestedDeliverableUpdate && (
                          <p className="small" style={{ marginTop: 6 }}>
                            <b>Deliverable status update:</b>{' '}
                            <span className="chip confirmed">
                              {q.aiSuggestion.suggestedDeliverableUpdate.status}
                            </span>{' '}
                            — {q.aiSuggestion.suggestedDeliverableUpdate.reason}
                          </p>
                        )}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
}
