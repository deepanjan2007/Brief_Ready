import React, { useMemo, useState } from 'react';
import { Clock, Eye, GitCompare, History, RotateCcw } from 'lucide-react';
import type { ProjectVersion, ProjectWorkspace } from '../../types/workspace';

interface VersionHistoryPanelProps {
  workspace: ProjectWorkspace;
  onRestoreVersion: (version: ProjectVersion) => void;
  onSaveNewVersion: (summary?: string) => void;
}

export function VersionHistoryPanel({
  workspace,
  onRestoreVersion,
  onSaveNewVersion,
}: VersionHistoryPanelProps) {
  const sortedVersions = useMemo(
    () => [...workspace.versions].sort((a, b) => b.versionNumber - a.versionNumber),
    [workspace.versions]
  );

  const [selectedId, setSelectedId] = useState<string>(sortedVersions[0]?.id || '');
  const [compareMode, setCompareMode] = useState(false);
  const [leftVersionId, setLeftVersionId] = useState<string>(
    sortedVersions[1]?.id || sortedVersions[0]?.id || ''
  );
  const [rightVersionId, setRightVersionId] = useState<string>(sortedVersions[0]?.id || '');
  const [confirmRestoreId, setConfirmRestoreId] = useState<string | null>(null);

  const selectedVersion =
    sortedVersions.find((v) => v.id === selectedId) || sortedVersions[0] || null;
  const leftVersion =
    sortedVersions.find((v) => v.id === leftVersionId) ||
    sortedVersions[1] ||
    sortedVersions[0] ||
    null;
  const rightVersion =
    sortedVersions.find((v) => v.id === rightVersionId) || sortedVersions[0] || null;

  const allSectionTitles = useMemo(() => {
    if (!leftVersion || !rightVersion) return [];
    const set = new Set<string>();
    leftVersion.snapshot.sections.forEach((s) => set.add(s.title));
    rightVersion.snapshot.sections.forEach((s) => set.add(s.title));
    return Array.from(set);
  }, [leftVersion, rightVersion]);

  return (
    <div className="ws-history">
      <div className="srow">
        <div>
          <span className="mono eyebrow">PROJECT VERSION HISTORY</span>
          <h3 style={{ marginTop: 4 }}>
            Saved Snapshots ({sortedVersions.length})
          </h3>
          <p className="mute small">
            Track every brief revision, compare changes side-by-side, and restore earlier versions
            non-destructively.
          </p>
        </div>

        <div className="row">
          <button
            type="button"
            className={compareMode ? 'blue' : undefined}
            disabled={sortedVersions.length < 2}
            onClick={() => {
              setCompareMode((v) => !v);
              if (sortedVersions.length >= 2) {
                setLeftVersionId(sortedVersions[1].id);
                setRightVersionId(sortedVersions[0].id);
              }
            }}
          >
            <GitCompare size={15} />
            {compareMode ? 'Exit Compare View' : 'Compare Versions'}
          </button>
          <button
            type="button"
            className="primary"
            onClick={() => onSaveNewVersion('Manual checkpoint saved from Version History')}
          >
            <History size={15} />
            Create Snapshot
          </button>
        </div>
      </div>

      {/* Side-by-Side Comparison View */}
      {compareMode && leftVersion && rightVersion ? (
        <div className="card ws-compare-panel">
          <div className="ws-compare-selectors">
            <div>
              <label className="mono small mute" htmlFor="ver-left">
                OLDER / BASE VERSION
              </label>
              <select
                id="ver-left"
                value={leftVersion.id}
                onChange={(e) => setLeftVersionId(e.target.value)}
              >
                {sortedVersions.map((v) => (
                  <option key={v.id} value={v.id}>
                    v{v.versionNumber} — {v.summary} ({v.snapshot.readinessScore}%)
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mono small mute" htmlFor="ver-right">
                COMPARED VERSION
              </label>
              <select
                id="ver-right"
                value={rightVersion.id}
                onChange={(e) => setRightVersionId(e.target.value)}
              >
                {sortedVersions.map((v) => (
                  <option key={v.id} value={v.id}>
                    v{v.versionNumber} — {v.summary} ({v.snapshot.readinessScore}%)
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="ws-compare-summary">
            <span className="pillc g" style={{ margin: 0 }}>
              v{leftVersion.versionNumber}: {leftVersion.snapshot.readinessScore}% readiness ·{' '}
              {leftVersion.snapshot.deliverables.length} deliverables
            </span>
            <span className="pillc y" style={{ margin: 0 }}>
              v{rightVersion.versionNumber}: {rightVersion.snapshot.readinessScore}% readiness ·{' '}
              {rightVersion.snapshot.deliverables.length} deliverables
            </span>
          </div>

          <div className="ws-cards-stack" style={{ marginTop: 14 }}>
            {allSectionTitles.map((title) => {
              const a = leftVersion.snapshot.sections.find((s) => s.title === title)?.content || '';
              const b = rightVersion.snapshot.sections.find((s) => s.title === title)?.content || '';
              const changed = a.trim() !== b.trim();

              return (
                <div key={title} className={`ws-diff-section${changed ? ' changed' : ''}`}>
                  <div className="srow" style={{ marginBottom: 8 }}>
                    <b>{title}</b>
                    <span className={`chip ${changed ? 'unclear' : 'confirmed'}`}>
                      {changed ? 'Modified' : 'Unchanged'}
                    </span>
                  </div>
                  <div className="ws-diff-grid">
                    <div>
                      <span className="mono small mute">v{leftVersion.versionNumber}</span>
                      <pre className="ws-pre">{a || '— Section not present —'}</pre>
                    </div>
                    <div>
                      <span className="mono small">v{rightVersion.versionNumber}</span>
                      <pre className={`ws-pre${changed ? ' ws-pre-new' : ''}`}>
                        {b || '— Section removed —'}
                      </pre>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="ws-history-layout">
          {/* Chronological Timeline */}
          <div className="ws-version-list">
            {sortedVersions.map((ver, idx) => {
              const isSelected = selectedVersion?.id === ver.id;
              return (
                <article
                  key={ver.id}
                  className={`card ws-version-card${isSelected ? ' active' : ''}`}
                >
                  <div className="srow" style={{ marginBottom: 6 }}>
                    <div className="row" style={{ gap: 8 }}>
                      <span className="chip confirmed">v{ver.versionNumber}</span>
                      {idx === 0 && <span className="ws-tag">Latest</span>}
                      <span className="mono small ok">{ver.snapshot.readinessScore}% ready</span>
                    </div>
                    <span className="mono small mute">
                      <Clock size={12} style={{ display: 'inline', marginRight: 4 }} />
                      {new Date(ver.timestamp).toLocaleString([], {
                        month: 'short',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>

                  <b style={{ display: 'block', marginBottom: 4 }}>{ver.summary}</b>
                  <p className="small mute" style={{ marginBottom: 8 }}>
                    By {ver.author} · Changed:{' '}
                    {ver.changedSections.slice(0, 4).join(', ')}
                    {ver.changedSections.length > 4
                      ? ` +${ver.changedSections.length - 4} more`
                      : ''}
                  </p>

                  <div className="row">
                    <button
                      type="button"
                      onClick={() => setSelectedId(ver.id)}
                    >
                      <Eye size={14} />
                      Inspect Snapshot
                    </button>
                    {idx > 0 &&
                      (confirmRestoreId === ver.id ? (
                        <>
                          <button
                            type="button"
                            className="warnb"
                            onClick={() => {
                              setConfirmRestoreId(null);
                              onRestoreVersion(ver);
                            }}
                          >
                            Confirm Restore (Creates v{sortedVersions[0].versionNumber + 1})
                          </button>
                          <button type="button" onClick={() => setConfirmRestoreId(null)}>
                            Cancel
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmRestoreId(ver.id)}
                        >
                          <RotateCcw size={14} />
                          Restore Version
                        </button>
                      ))}
                  </div>
                </article>
              );
            })}
          </div>

          {/* Snapshot Inspector */}
          {selectedVersion && (
            <div className="card ws-snapshot-preview">
              <div className="srow" style={{ marginBottom: 10 }}>
                <div>
                  <span className="mono eyebrow">
                    VERSION v{selectedVersion.versionNumber} SNAPSHOT
                  </span>
                  <h4 style={{ marginTop: 2 }}>{selectedVersion.snapshot.projectTitle}</h4>
                </div>
                <span className="pillc g" style={{ margin: 0 }}>
                  {selectedVersion.snapshot.readinessScore}% readiness
                </span>
              </div>

              <div className="ws-meta-chips" style={{ marginBottom: 12 }}>
                <span className="ws-tag">
                  {selectedVersion.snapshot.sections.length} brief sections
                </span>
                <span className="ws-tag">
                  {selectedVersion.snapshot.deliverables.length} deliverables
                </span>
                <span className="ws-tag dep">
                  {selectedVersion.snapshot.questions.length} client questions
                </span>
              </div>

              {selectedVersion.snapshot.sections.map((s) => (
                <section key={s.id} className="ws-doc-section">
                  <h5>{s.title}</h5>
                  <p className="ws-doc-text small">{s.content}</p>
                </section>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
