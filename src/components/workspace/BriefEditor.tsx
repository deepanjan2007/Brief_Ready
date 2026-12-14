import React, { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Eye,
  FileDown,
  Plus,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { requestSectionRewrite } from '../../lib/aiClient';
import { makeId } from '../../lib/readiness';
import type { BriefSection, ProjectWorkspace, RewriteMode } from '../../types/workspace';

const REWRITE_MODES: RewriteMode[] = [
  'Make Professional',
  'Simplify Language',
  'Make More Technical',
  'Expand Details',
  'Make Concise',
  'Improve Clarity',
];

interface BriefEditorProps {
  workspace: ProjectWorkspace;
  saveStatus: 'saved' | 'saving' | 'unsaved';
  lastSavedAt: number | null;
  onChangeTitle: (title: string) => void;
  onChangeSections: (sections: BriefSection[]) => void;
  onManualSave: (summary?: string) => void;
  onResetToOriginalAi: () => void;
  onExportPdf: () => void;
  onExportFormat: (fmt: 'md' | 'txt' | 'json') => void;
  onCopyBrief: () => void;
  onShowToast: (msg: string) => void;
}

export function BriefEditor({
  workspace,
  saveStatus,
  lastSavedAt,
  onChangeTitle,
  onChangeSections,
  onManualSave,
  onResetToOriginalAi,
  onExportPdf,
  onExportFormat,
  onCopyBrief,
  onShowToast,
}: BriefEditorProps) {
  const [openRewriteId, setOpenRewriteId] = useState<string | null>(null);
  const [rewritingId, setRewritingId] = useState<string | null>(null);
  const [rewriteError, setRewriteError] = useState<string | null>(null);
  const [rewritePreview, setRewritePreview] = useState<{
    sectionId: string;
    mode: RewriteMode;
    original: string;
    rewritten: string;
    summary: string;
  } | null>(null);

  const [addingSection, setAddingSection] = useState(false);
  const [newSectionTitle, setNewSectionTitle] = useState('');
  const [newSectionContent, setNewSectionContent] = useState('');
  const [confirmReset, setConfirmReset] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);

  const updateSection = (id: string, patch: Partial<BriefSection>) => {
    onChangeSections(
      workspace.sections.map((s) =>
        s.id === id ? { ...s, ...patch, updatedAt: Date.now() } : s
      )
    );
  };

  const moveSection = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= workspace.sections.length) return;
    const copy = [...workspace.sections];
    const [item] = copy.splice(index, 1);
    copy.splice(target, 0, item);
    onChangeSections(copy);
  };

  const deleteSection = (id: string) => {
    if (confirmDeleteId !== id) {
      setConfirmDeleteId(id);
      return;
    }
    setConfirmDeleteId(null);
    onChangeSections(workspace.sections.filter((s) => s.id !== id));
    onShowToast('Section removed');
  };

  const handleAddCustomSection = (e: React.FormEvent) => {
    e.preventDefault();
    const title = newSectionTitle.trim();
    const content = newSectionContent.trim();
    if (!title) {
      onShowToast('Enter a section title first');
      return;
    }
    const created: BriefSection = {
      id: makeId('sec'),
      title,
      content: content || 'Add section details here…',
      isCustom: true,
      updatedAt: Date.now(),
    };
    onChangeSections([...workspace.sections, created]);
    setNewSectionTitle('');
    setNewSectionContent('');
    setAddingSection(false);
    onShowToast(`Added section “${title}”`);
  };

  const handleAiRewrite = async (section: BriefSection, mode: RewriteMode) => {
    if (rewritingId) return;
    setRewritingId(section.id);
    setRewriteError(null);
    setOpenRewriteId(null);
    try {
      const res = await requestSectionRewrite({
        sectionTitle: section.title,
        sectionContent: section.content,
        mode,
        projectTitle: workspace.projectTitle,
        originalInput: workspace.originalInput,
      });
      setRewritePreview({
        sectionId: section.id,
        mode,
        original: section.content,
        rewritten: res.rewrittenContent,
        summary: res.summary,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'AI rewrite failed';
      setRewriteError(msg);
      onShowToast(msg);
    } finally {
      setRewritingId(null);
    }
  };

  const acceptRewrite = () => {
    if (!rewritePreview) return;
    updateSection(rewritePreview.sectionId, { content: rewritePreview.rewritten });
    setRewritePreview(null);
    onShowToast('Section updated with AI rewrite ✓');
  };

  return (
    <div className="ws-editor">
      {/* Document Editor Top Toolbar */}
      <div className="ws-toolbar">
        <div className="ws-title-group">
          <label htmlFor="ws-project-title" className="mono mute small">
            PROJECT BRIEF DOCUMENT
          </label>
          <input
            id="ws-project-title"
            className="ws-title-input"
            value={workspace.projectTitle}
            maxLength={200}
            onChange={(e) => onChangeTitle(e.target.value)}
            placeholder="Project brief title…"
          />
          <div className="ws-save-meta">
            <span className={`ws-save-pill ${saveStatus}`}>
              {saveStatus === 'saving'
                ? 'Saving changes…'
                : saveStatus === 'unsaved'
                  ? 'Unsaved edits'
                  : `All changes saved${
                      lastSavedAt
                        ? ` · ${new Date(lastSavedAt).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}`
                        : ''
                    }`}
            </span>
            <span className="mute small">
              {workspace.sections.length} section{workspace.sections.length === 1 ? '' : 's'}
            </span>
          </div>
        </div>

        <div className="row">
          <button type="button" className="blue" onClick={() => onManualSave('Saved manual edits to project brief')}>
            <Save size={15} />
            Save Changes
          </button>
          <button type="button" onClick={() => setPreviewOpen(true)}>
            <Eye size={15} />
            Preview Final Brief
          </button>
          <button type="button" onClick={onExportPdf}>
            <FileDown size={15} />
            Export PDF
          </button>
        </div>
      </div>

      {/* Secondary Action Bar */}
      <div className="ws-subbar">
        <div className="row">
          <button type="button" onClick={() => setAddingSection((v) => !v)}>
            <Plus size={15} />
            Add Custom Section
          </button>
          <button type="button" onClick={onCopyBrief}>
            Copy Markdown
          </button>
          <button type="button" onClick={() => onExportFormat('md')}>
            .md
          </button>
          <button type="button" onClick={() => onExportFormat('txt')}>
            .txt
          </button>
          <button type="button" onClick={() => onExportFormat('json')}>
            .json
          </button>
        </div>

        <div className="row">
          {confirmReset ? (
            <>
              <button
                type="button"
                className="warnb"
                onClick={() => {
                  setConfirmReset(false);
                  onResetToOriginalAi();
                }}
              >
                Confirm Reset to AI Original
              </button>
              <button type="button" onClick={() => setConfirmReset(false)}>
                Cancel
              </button>
            </>
          ) : (
            <button type="button" onClick={() => setConfirmReset(true)}>
              <RotateCcw size={15} />
              Reset to Original AI Version
            </button>
          )}
        </div>
      </div>

      {rewriteError && (
        <div className="ws-alert bad-alert" role="alert">
          <span>{rewriteError}</span>
          <button type="button" className="ws-icon-btn" onClick={() => setRewriteError(null)} aria-label="Dismiss error">
            <X size={14} />
          </button>
        </div>
      )}

      {/* Add Custom Section Form */}
      {addingSection && (
        <form className="card ws-custom-form" onSubmit={handleAddCustomSection}>
          <h4>New Custom Brief Section</h4>
          <input
            className="ws-input"
            value={newSectionTitle}
            maxLength={140}
            onChange={(e) => setNewSectionTitle(e.target.value)}
            placeholder="Section title (e.g., Security & Compliance, Post-Launch Support)"
            required
          />
          <textarea
            className="ws-textarea"
            rows={4}
            value={newSectionContent}
            onChange={(e) => setNewSectionContent(e.target.value)}
            placeholder="Write section details…"
          />
          <div className="row">
            <button type="submit" className="blue">
              <Check size={15} />
              Create Section
            </button>
            <button type="button" onClick={() => setAddingSection(false)}>
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Editable Section Cards */}
      <div className="ws-sections-list">
        {workspace.sections.map((section, idx) => {
          const isRewriting = rewritingId === section.id;
          const hasPreview = rewritePreview?.sectionId === section.id;

          return (
            <article key={section.id} className="ws-section-card">
              <div className="ws-section-head">
                <div className="ws-section-title-wrap">
                  <span className="mono mute">{String(idx + 1).padStart(2, '0')}</span>
                  <input
                    className="ws-section-title-input"
                    value={section.title}
                    maxLength={140}
                    aria-label={`Section ${idx + 1} title`}
                    onChange={(e) => updateSection(section.id, { title: e.target.value })}
                  />
                  {section.isCustom && <span className="chip confirmed">Custom</span>}
                </div>

                <div className="ws-section-actions">
                  <div className="ws-rewrite-wrap">
                    <button
                      type="button"
                      className="ws-ai-btn"
                      disabled={Boolean(rewritingId)}
                      onClick={() =>
                        setOpenRewriteId((cur) => (cur === section.id ? null : section.id))
                      }
                    >
                      <Sparkles size={14} />
                      {isRewriting ? 'Rewriting…' : 'AI Rewrite'}
                    </button>

                    {openRewriteId === section.id && (
                      <div className="ws-rewrite-menu" role="menu">
                        <div className="ws-rewrite-menu-head">
                          <span className="mono small mute">REWRITE ONLY THIS SECTION</span>
                          <button
                            type="button"
                            className="ws-icon-btn"
                            onClick={() => setOpenRewriteId(null)}
                            aria-label="Close rewrite options"
                          >
                            <X size={13} />
                          </button>
                        </div>
                        {REWRITE_MODES.map((mode) => (
                          <button
                            key={mode}
                            type="button"
                            role="menuitem"
                            className="ws-rewrite-opt"
                            onClick={() => handleAiRewrite(section, mode)}
                          >
                            {mode}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    className="ws-icon-btn"
                    disabled={idx === 0}
                    title="Move section up"
                    aria-label="Move section up"
                    onClick={() => moveSection(idx, -1)}
                  >
                    <ArrowUp size={15} />
                  </button>
                  <button
                    type="button"
                    className="ws-icon-btn"
                    disabled={idx === workspace.sections.length - 1}
                    title="Move section down"
                    aria-label="Move section down"
                    onClick={() => moveSection(idx, 1)}
                  >
                    <ArrowDown size={15} />
                  </button>
                  {confirmDeleteId === section.id ? (
                    <button
                      type="button"
                      className="warnb"
                      style={{ padding: '5px 10px', fontSize: '0.78rem' }}
                      onClick={() => deleteSection(section.id)}
                    >
                      Confirm
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="ws-icon-btn"
                      title="Delete section"
                      aria-label="Delete section"
                      onClick={() => deleteSection(section.id)}
                    >
                      <Trash2 size={15} />
                    </button>
                  )}
                </div>
              </div>

              <textarea
                className="ws-section-textarea"
                rows={Math.max(3, Math.min(12, section.content.split('\n').length + 1))}
                value={section.content}
                aria-label={`${section.title} content`}
                onChange={(e) => updateSection(section.id, { content: e.target.value })}
              />

              {/* AI Rewrite Preview Before Replacing */}
              {hasPreview && rewritePreview && (
                <div className="ws-rewrite-preview">
                  <div className="srow" style={{ marginBottom: 8 }}>
                    <span>
                      <span className="chip confirmed">AI Preview · {rewritePreview.mode}</span>{' '}
                      <small className="mute">{rewritePreview.summary}</small>
                    </span>
                    <div className="row">
                      <button type="button" className="blue" onClick={acceptRewrite}>
                        <Check size={14} />
                        Replace Section
                      </button>
                      <button type="button" onClick={() => setRewritePreview(null)}>
                        Discard
                      </button>
                    </div>
                  </div>
                  <div className="ws-diff-grid">
                    <div>
                      <span className="mono small mute">CURRENT</span>
                      <pre className="ws-pre">{rewritePreview.original}</pre>
                    </div>
                    <div>
                      <span className="mono small ok">AI REWRITTEN PREVIEW</span>
                      <pre className="ws-pre ws-pre-new">{rewritePreview.rewritten}</pre>
                    </div>
                  </div>
                </div>
              )}
            </article>
          );
        })}
      </div>

      {/* Final Brief Preview Modal */}
      {previewOpen && (
        <div className="ws-modal-backdrop" role="dialog" aria-modal="true" aria-label="Final Brief Preview">
          <div className="ws-modal">
            <div className="ws-modal-head">
              <div>
                <span className="mono eyebrow">CLIENT-READY PREVIEW</span>
                <h3 style={{ marginTop: 4 }}>{workspace.projectTitle}</h3>
              </div>
              <div className="row">
                <button type="button" className="blue" onClick={onExportPdf}>
                  <FileDown size={15} />
                  Export PDF
                </button>
                <button type="button" onClick={() => setPreviewOpen(false)}>
                  <X size={15} />
                  Close
                </button>
              </div>
            </div>
            <div className="ws-modal-body">
              {workspace.sections.map((s) => (
                <section key={s.id} className="ws-doc-section">
                  <h4>{s.title}</h4>
                  <p className="ws-doc-text">{s.content}</p>
                </section>
              ))}
              {workspace.deliverables.length > 0 && (
                <section className="ws-doc-section">
                  <h4>Agreed Deliverables ({workspace.deliverables.length})</h4>
                  <ul className="ws-doc-list">
                    {workspace.deliverables.map((d) => (
                      <li key={d.id}>
                        <b>{d.name}</b> <span className="mute">({d.priority} · {d.status})</span> — {d.description}
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              {workspace.questions.filter((q) => q.status === 'Pending').length > 0 && (
                <section className="ws-doc-section">
                  <h4>Open Client Clarifications</h4>
                  <ol className="ws-doc-list">
                    {workspace.questions
                      .filter((q) => q.status === 'Pending')
                      .map((q) => (
                        <li key={q.id}>
                          <b>{q.title}</b> <span className="mute">— Affects {q.relatedDeliverableName}</span>
                        </li>
                      ))}
                  </ol>
                </section>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
