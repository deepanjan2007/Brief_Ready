import React, { useEffect, useMemo, useState } from 'react';
import {
  analyzeRequest,
  type AnalysisResult,
  type FindingResult,
  type FindingState,
} from '../lib/briefEngine';

export interface CurveballOption {
  id: string;
  target: string;
  label: string;
  snippet: string;
  description: string;
}

export const CURVEBALLS: CurveballOption[] = [
  {
    id: 'deadline-asap',
    target: 'Exact deadline',
    label: 'Replace date with “ASAP”',
    snippet: ' Actually, forget the date—we just need it ASAP before the holidays.',
    description: 'Removes timeline certainty and triggers schedule risk across Quote & Launch.',
  },
  {
    id: 'budget-flex',
    target: 'Budget range',
    label: 'Add conflicting budget ($500 vs $4,500)',
    snippet: ' Budget is $500, though management mentioned $4,500 if needed.',
    description: 'Injects a contradictory budget figure that blocks commercial sign-off.',
  },
  {
    id: 'pages-conflict',
    target: 'Pages or screens',
    label: 'Contradict page count (4 vs 12 pages)',
    snippet: ' Let’s keep it to 4 pages, actually make it 12 pages in total.',
    description: 'Creates a scope contradiction that ripples into Baseline & Quote Accuracy.',
  },
  {
    id: 'platform-clash',
    target: 'Platform & hosting',
    label: 'Clash platform (WordPress vs Shopify)',
    snippet: ' Build it on WordPress, although our marketing lead insists on Shopify.',
    description: 'Triggers an architecture conflict affecting Delivery Readiness.',
  },
  {
    id: 'unlimited-revisions',
    target: 'Definition of done',
    label: 'Ask for “unlimited revisions”',
    snippet: ' We also expect unlimited revisions until we are happy with everything.',
    description: 'Breaks acceptance boundaries and destabilizes Dispute-Free Launch.',
  },
  {
    id: 'assets-later',
    target: 'Content & responsibilities',
    label: 'Defer photos & copy to “later”',
    snippet: ' We will send the photos and content later once design starts.',
    description: 'Creates an unscheduled asset dependency blocking Execution & Launch.',
  },
];

interface DynamicAnalyticsProps {
  text: string;
  analysis: AnalysisResult;
  resolvedOverrides: boolean[];
  isSamplePreview: boolean;
  onFocusFinding: (id: string) => void;
  onInjectCurveball: (curveball: CurveballOption) => void;
  onRestoreOriginal?: () => void;
  canRestore: boolean;
}

type NodeStatus = 'healthy' | 'unclear' | 'missing' | 'conflict';

interface GraphNode {
  id: string;
  label: string;
  sub: string;
  x: number;
  y: number;
  layer: 0 | 1 | 2;
  status: NodeStatus;
  findingIds: string[];
  detail: string;
  step: number;
}

interface GraphEdge {
  from: string;
  to: string;
  risk: boolean;
  status: NodeStatus;
  step: number;
}

function effectiveState(r: FindingResult, resolved: boolean): FindingState {
  return resolved ? 'confirmed' : r.state;
}

function worstStatus(states: { state: FindingState; conflict?: [string, string] }[]): NodeStatus {
  if (states.some((s) => Boolean(s.conflict) && s.state !== 'confirmed')) return 'conflict';
  if (states.some((s) => s.state === 'missing')) return 'missing';
  if (states.some((s) => s.state === 'unclear')) return 'unclear';
  return 'healthy';
}

function statusStroke(status: NodeStatus): string {
  if (status === 'healthy') return 'var(--ok)';
  if (status === 'unclear') return 'var(--warn)';
  return 'var(--bad)';
}

function statusBg(status: NodeStatus): string {
  if (status === 'healthy') return 'var(--okbg)';
  if (status === 'unclear') return 'var(--warnbg)';
  return 'var(--badbg)';
}

export function DynamicAnalytics({
  text,
  analysis,
  resolvedOverrides,
  isSamplePreview,
  onFocusFinding,
  onInjectCurveball,
  onRestoreOriginal,
  canRestore,
}: DynamicAnalyticsProps) {
  // Effective findings factoring in checklist toggles
  const effRes = useMemo(
    () =>
      analysis.res.map((r) => {
        const isResolved = Boolean(resolvedOverrides[r.i]);
        return {
          ...r,
          effState: effectiveState(r, isResolved),
          effConflict: isResolved ? undefined : r.conflict,
        };
      }),
    [analysis.res, resolvedOverrides]
  );

  const effCounts = useMemo(() => {
    const c = { confirmed: 0, unclear: 0, missing: 0, conflicts: 0 };
    effRes.forEach((r) => {
      c[r.effState] += 1;
      if (r.effConflict) c.conflicts += 1;
    });
    return c;
  }, [effRes]);

  const effScore = useMemo(
    () => Math.round(((effCounts.confirmed + effCounts.unclear * 0.5) / effRes.length) * 100),
    [effCounts, effRes.length]
  );

  // Pillar scores for dynamic Radar Chart (4 pillars)
  const pillars = useMemo(() => {
    const scoreIds = (ids: string[]) => {
      const items = effRes.filter((r) => ids.includes(r.id));
      const pts = items.reduce(
        (acc, r) => acc + (r.effState === 'confirmed' ? 1 : r.effState === 'unclear' ? 0.5 : 0),
        0
      );
      return Math.round((pts / (items.length || 1)) * 100);
    };
    return [
      { key: 'scope', label: 'Scope Clarity', value: scoreIds(['deliverable', 'pages', 'features']) },
      { key: 'commercial', label: 'Commercials', value: scoreIds(['deadline', 'budget']) },
      { key: 'execution', label: 'Execution', value: scoreIds(['platform', 'content', 'brand']) },
      { key: 'governance', label: 'Sign-Off', value: scoreIds(['audience', 'done']) },
    ];
  }, [effRes]);

  // Build dependency graph (Scope Ripple Map)
  const { nodes, edges, maxStep } = useMemo(() => {
    const byId = Object.fromEntries(effRes.map((r) => [r.id, r]));
    const st = (ids: string[]) =>
      worstStatus(ids.map((id) => ({ state: byId[id].effState, conflict: byId[id].effConflict })));
    const noteOf = (ids: string[]) =>
      ids
        .map((id) => `${byId[id].name}: ${byId[id].effState === 'confirmed' ? 'Confirmed' : byId[id].note}`)
        .join(' • ');

    const nScopeIn = st(['deliverable', 'pages']);
    const nFeatIn = st(['features']);
    const nAssetIn = st(['content', 'brand']);
    const nTimeIn = st(['deadline']);
    const nBudgetIn = st(['budget']);
    const nGovIn = st(['platform', 'done', 'audience']);

    const nBaseline = worstStatus([
      { state: nScopeIn === 'healthy' ? 'confirmed' : nScopeIn === 'unclear' ? 'unclear' : 'missing', conflict: nScopeIn === 'conflict' ? ['a', 'b'] : undefined },
      { state: nFeatIn === 'healthy' ? 'confirmed' : nFeatIn === 'unclear' ? 'unclear' : 'missing', conflict: nFeatIn === 'conflict' ? ['a', 'b'] : undefined },
    ]);
    const nExec = worstStatus([
      { state: nAssetIn === 'healthy' ? 'confirmed' : nAssetIn === 'unclear' ? 'unclear' : 'missing', conflict: nAssetIn === 'conflict' ? ['a', 'b'] : undefined },
      { state: nGovIn === 'healthy' ? 'confirmed' : nGovIn === 'unclear' ? 'unclear' : 'missing', conflict: nGovIn === 'conflict' ? ['a', 'b'] : undefined },
    ]);
    const nComm = worstStatus([
      { state: nTimeIn === 'healthy' ? 'confirmed' : nTimeIn === 'unclear' ? 'unclear' : 'missing', conflict: nTimeIn === 'conflict' ? ['a', 'b'] : undefined },
      { state: nBudgetIn === 'healthy' ? 'confirmed' : nBudgetIn === 'unclear' ? 'unclear' : 'missing', conflict: nBudgetIn === 'conflict' ? ['a', 'b'] : undefined },
    ]);

    const nQuote = worstStatus([
      { state: nBaseline === 'healthy' ? 'confirmed' : nBaseline === 'unclear' ? 'unclear' : 'missing', conflict: nBaseline === 'conflict' ? ['a', 'b'] : undefined },
      { state: nComm === 'healthy' ? 'confirmed' : nComm === 'unclear' ? 'unclear' : 'missing', conflict: nComm === 'conflict' ? ['a', 'b'] : undefined },
    ]);
    const nLaunch = worstStatus([
      { state: nExec === 'healthy' ? 'confirmed' : nExec === 'unclear' ? 'unclear' : 'missing', conflict: nExec === 'conflict' ? ['a', 'b'] : undefined },
      { state: nQuote === 'healthy' ? 'confirmed' : nQuote === 'unclear' ? 'unclear' : 'missing', conflict: nQuote === 'conflict' ? ['a', 'b'] : undefined },
    ]);

    const graphNodes: GraphNode[] = [
      { id: 'in-scope', label: 'Deliverable & Pages', sub: 'Core input', x: 95, y: 48, layer: 0, status: nScopeIn, findingIds: ['deliverable', 'pages'], detail: noteOf(['deliverable', 'pages']), step: 1 },
      { id: 'in-feat', label: 'Key Features', sub: 'Functional', x: 95, y: 122, layer: 0, status: nFeatIn, findingIds: ['features'], detail: noteOf(['features']), step: 1 },
      { id: 'in-time', label: 'Exact Deadline', sub: 'Schedule', x: 95, y: 196, layer: 0, status: nTimeIn, findingIds: ['deadline'], detail: noteOf(['deadline']), step: 2 },
      { id: 'in-budget', label: 'Budget Range', sub: 'Commercial', x: 95, y: 270, layer: 0, status: nBudgetIn, findingIds: ['budget'], detail: noteOf(['budget']), step: 2 },
      { id: 'in-assets', label: 'Content & Brand', sub: 'Handover', x: 95, y: 344, layer: 0, status: nAssetIn, findingIds: ['content', 'brand'], detail: noteOf(['content', 'brand']), step: 3 },
      { id: 'in-gov', label: 'Stack & Sign-Off', sub: 'Governance', x: 95, y: 418, layer: 0, status: nGovIn, findingIds: ['platform', 'done', 'audience'], detail: noteOf(['platform', 'done', 'audience']), step: 3 },

      { id: 'mid-base', label: 'Scope Baseline', sub: 'Spec lock', x: 380, y: 92, layer: 1, status: nBaseline, findingIds: ['deliverable', 'pages', 'features'], detail: nBaseline === 'healthy' ? 'Deliverables, pages, and features are unambiguous.' : 'Ambiguous deliverables or features create scope creep risk.', step: 4 },
      { id: 'mid-comm', label: 'Commercial Lock', sub: 'Price & date', x: 380, y: 233, layer: 1, status: nComm, findingIds: ['deadline', 'budget'], detail: nComm === 'healthy' ? 'Budget and calendar deadline are explicitly grounded.' : 'Missing or vague deadline/budget exposes margin and timeline.', step: 4 },
      { id: 'mid-exec', label: 'Delivery Readiness', sub: 'Assets & rules', x: 380, y: 374, layer: 1, status: nExec, findingIds: ['content', 'platform', 'done'], detail: nExec === 'healthy' ? 'Assets, hosting stack, and revision limits are defined.' : 'Undefined asset handover or revision caps stall build sprints.', step: 5 },

      { id: 'out-quote', label: 'Quote Accuracy', sub: 'Proposal', x: 660, y: 158, layer: 2, status: nQuote, findingIds: ['budget', 'deadline', 'pages'], detail: nQuote === 'healthy' ? 'Ready to send a fixed-price quote with confidence.' : 'Quoting now risks underpricing or unexpected rework.', step: 5 },
      { id: 'out-launch', label: 'Dispute-Free Launch', sub: 'Final sign-off', x: 660, y: 312, layer: 2, status: nLaunch, findingIds: ['done', 'content', 'deadline'], detail: nLaunch === 'healthy' ? 'All critical checkpoints verified for smooth delivery.' : 'Resolve upstream blockers before kicking off production.', step: 6 },
    ];

    const nodeMap = Object.fromEntries(graphNodes.map((n) => [n.id, n]));
    const rawEdges: [string, string, number][] = [
      ['in-scope', 'mid-base', 2],
      ['in-feat', 'mid-base', 2],
      ['in-time', 'mid-comm', 3],
      ['in-budget', 'mid-comm', 3],
      ['in-assets', 'mid-exec', 4],
      ['in-gov', 'mid-exec', 4],
      ['mid-base', 'out-quote', 5],
      ['mid-comm', 'out-quote', 5],
      ['mid-exec', 'out-launch', 6],
      ['out-quote', 'out-launch', 6],
    ];

    const graphEdges: GraphEdge[] = rawEdges.map(([from, to, step]) => {
      const src = nodeMap[from];
      return {
        from,
        to,
        risk: src.status !== 'healthy',
        status: src.status,
        step,
      };
    });

    return { nodes: graphNodes, edges: graphEdges, maxStep: 6 };
  }, [effRes]);

  // Replay spread scrubber state
  const [replayStep, setReplayStep] = useState<number>(maxStep);
  const [isReplaying, setIsReplaying] = useState<boolean>(false);
  const [selectedNodeId, setSelectedNodeId] = useState<string>('out-launch');
  const [anomaliesOnly, setAnomaliesOnly] = useState<boolean>(false);
  const [selectedCurveballId, setSelectedCurveballId] = useState<string>(CURVEBALLS[0].id);

  // Auto-advance replay timer
  useEffect(() => {
    if (!isReplaying) return;
    const id = window.setInterval(() => {
      setReplayStep((prev) => {
        if (prev >= maxStep) {
          setIsReplaying(false);
          return maxStep;
        }
        return prev + 1;
      });
    }, 650);
    return () => window.clearInterval(id);
  }, [isReplaying, maxStep]);

  // Trigger a brief replay when a curveball changes the text
  const handleTriggerCurveball = () => {
    const cb = CURVEBALLS.find((c) => c.id === selectedCurveballId) || CURVEBALLS[0];
    onInjectCurveball(cb);
    setReplayStep(1);
    setIsReplaying(true);
  };

  const handleToggleReplay = () => {
    if (isReplaying) {
      setIsReplaying(false);
    } else {
      setReplayStep(1);
      setIsReplaying(true);
    }
  };

  const nodeMap = useMemo(() => Object.fromEntries(nodes.map((n) => [n.id, n])), [nodes]);
  const selectedNode = nodeMap[selectedNodeId] || nodes[nodes.length - 1];
  const activeRiskEdges = edges.filter((e) => e.risk && e.step <= replayStep).length;
  const riskNodeCount = nodes.filter((n) => n.status !== 'healthy' && n.step <= replayStep).length;

  // Detection timeline (chronological order of spans in text)
  const timelineEvents = useMemo(() => {
    const byId = Object.fromEntries(effRes.map((r) => [r.id, r]));
    const spanItems = analysis.spans.map((sp, idx) => {
      const finding = byId[sp.id];
      return {
        key: `${sp.id}-${idx}`,
        id: sp.id,
        order: idx + 1,
        name: finding.name,
        phrase: text.slice(sp.s, sp.e),
        state: finding.effState,
        conflict: Boolean(finding.effConflict),
        posPct: Math.round((sp.s / Math.max(1, text.length)) * 100),
      };
    });
    const missingItems = effRes
      .filter((r) => r.effState === 'missing')
      .map((r, idx) => ({
        key: `miss-${r.id}`,
        id: r.id,
        order: spanItems.length + idx + 1,
        name: r.name,
        phrase: 'Not mentioned',
        state: 'missing' as FindingState,
        conflict: false,
        posPct: 100,
      }));
    const all = [...spanItems, ...missingItems];
    return anomaliesOnly ? all.filter((e) => e.state !== 'confirmed') : all;
  }, [analysis.spans, anomaliesOnly, effRes, text]);

  // Radar chart SVG geometry
  const radarSize = 230;
  const cx = radarSize / 2;
  const cy = radarSize / 2;
  const maxR = 78;
  const angles = [-Math.PI / 2, 0, Math.PI / 2, Math.PI];
  const radarPoint = (val: number, idx: number) => {
    const r = (Math.max(8, val) / 100) * maxR;
    return [cx + Math.cos(angles[idx]) * r, cy + Math.sin(angles[idx]) * r] as const;
  };
  const radarPolygon = pillars.map((p, i) => radarPoint(p.value, i).join(',')).join(' ');

  const highPriorityOpen = effRes.filter((r) => r.pri === 'High' && r.effState !== 'confirmed').length;
  const quoteConfidence = Math.max(
    5,
    Math.min(100, effScore - effCounts.conflicts * 15 - highPriorityOpen * 5)
  );
  const selectedCurveball = CURVEBALLS.find((c) => c.id === selectedCurveballId) || CURVEBALLS[0];

  return (
    <div className="analytics-stack">
      {/* Header strip */}
      <div className="analytics-head">
        <div>
          <span className="mono eyebrow">LIVE SCOPE INTELLIGENCE</span>
          <h3 style={{ marginTop: 4 }}>Dynamic readiness charts &amp; risk propagation</h3>
        </div>
        <span className="pillc g" style={{ margin: 0 }}>
          {isSamplePreview ? 'Live preview · Bakery request' : 'Synced with your studio review'}
        </span>
      </div>

      {/* Live Dynamic KPI Strip */}
      <div className="kpi-grid">
        <div className={`card kpi-card tint ${effScore >= 75 ? 'tint-g' : effScore >= 45 ? 'tint-y' : 'tint-p'}`}>
          <span className="big kpi-val">{effScore}%</span>
          <b>Clarity Score</b>
          <span className="mute small">Updates live with checklist</span>
        </div>
        <div className={`card kpi-card tint ${activeRiskEdges === 0 ? 'tint-g' : activeRiskEdges <= 4 ? 'tint-y' : 'tint-p'}`}>
          <span className="big kpi-val">{activeRiskEdges}</span>
          <b>Active Risk Arrows</b>
          <span className="mute small">Cascading dependency paths</span>
        </div>
        <div className={`card kpi-card tint ${highPriorityOpen === 0 ? 'tint-g' : 'tint-p'}`}>
          <span className="big kpi-val">{highPriorityOpen}</span>
          <b>High-Priority Blockers</b>
          <span className="mute small">Must confirm before quoting</span>
        </div>
        <div className={`card kpi-card tint ${quoteConfidence >= 70 ? 'tint-g' : quoteConfidence >= 40 ? 'tint-y' : 'tint-p'}`}>
          <span className="big kpi-val">{quoteConfidence}%</span>
          <b>Quote Confidence</b>
          <span className="mute small">Penalizes contradictions</span>
        </div>
      </div>

      {/* Interactive Scope Ripple Map (Animated Dashed Arrows + Replay Scrubber) */}
      <div className="card ripple-card">
        <div className="srow" style={{ marginBottom: 10 }}>
          <div>
            <b style={{ fontSize: '1.1rem' }}>Scope connections &amp; risk propagation</b>
            <p className="mute small">
              Watch how missing or vague client details cascade into quoting and launch risks. Click
              any node to inspect.
            </p>
          </div>
          <div className="graph-legend">
            <span>
              <i className="dot ok-dot" /> Confirmed
            </span>
            <span>
              <i className="dot warn-dot" /> Unclear
            </span>
            <span>
              <i className="dot bad-dot" /> Missing / Conflict
            </span>
            <span className="dash-legend">
              <i /> Risk path
            </span>
          </div>
        </div>

        <div className="graph-canvas graph-bg">
          <svg
            viewBox="0 0 770 468"
            className="ripple-svg"
            role="img"
            aria-label="Scope dependency and risk propagation graph"
          >
            <defs>
              <marker
                id="arr-ok"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 10 5 L 0 9 z" fill="var(--ok)" />
              </marker>
              <marker
                id="arr-warn"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="7"
                markerHeight="7"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 10 5 L 0 9 z" fill="var(--warn)" />
              </marker>
              <marker
                id="arr-bad"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="7"
                markerHeight="7"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 10 5 L 0 9 z" fill="var(--bad)" />
              </marker>
            </defs>

            {/* Curved edges with animated dashed risk arrows */}
            {edges.map((edge) => {
              const a = nodeMap[edge.from];
              const b = nodeMap[edge.to];
              const x1 = a.x + 82;
              const y1 = a.y;
              const x2 = b.x - 86;
              const y2 = b.y;
              const midX = (x1 + x2) / 2;
              const d = `M ${x1} ${y1} C ${midX} ${y1}, ${midX} ${y2}, ${x2} ${y2}`;
              const active = edge.step <= replayStep;
              const isRisk = edge.risk && active;
              const marker = !active
                ? undefined
                : edge.status === 'healthy'
                  ? 'url(#arr-ok)'
                  : edge.status === 'unclear'
                    ? 'url(#arr-warn)'
                    : 'url(#arr-bad)';

              return (
                <g key={`${edge.from}-${edge.to}`} opacity={active ? 1 : 0.22}>
                  <path
                    d={d}
                    fill="none"
                    stroke={active ? statusStroke(edge.status) : 'var(--line)'}
                    strokeWidth={isRisk ? 2.6 : 1.9}
                    className={isRisk ? 'edge-risk-flow' : 'edge-ok-flow'}
                    markerEnd={marker}
                  />
                  {isRisk && (
                    <circle r="3.8" fill={statusStroke(edge.status)} className="edge-pulse-dot">
                      <animateMotion dur="1.7s" repeatCount="indefinite" path={d} />
                    </circle>
                  )}
                </g>
              );
            })}

            {/* Interactive Nodes */}
            {nodes.map((n) => {
              const reached = n.step <= replayStep;
              const isSelected = selectedNode.id === n.id;
              const isRootRisk = n.layer === 0 && n.status !== 'healthy' && reached;
              const stroke = reached ? statusStroke(n.status) : 'var(--line)';
              const fill = reached ? statusBg(n.status) : 'var(--card)';

              return (
                <g
                  key={n.id}
                  transform={`translate(${n.x}, ${n.y})`}
                  className="graph-node"
                  role="button"
                  tabIndex={0}
                  onClick={() => setSelectedNodeId(n.id)}
                  onKeyDown={(ev) => {
                    if (ev.key === 'Enter' || ev.key === ' ') {
                      ev.preventDefault();
                      setSelectedNodeId(n.id);
                    }
                  }}
                >
                  {isRootRisk && (
                    <rect
                      x="-84"
                      y="-27"
                      width="168"
                      height="54"
                      rx="15"
                      fill="none"
                      stroke={stroke}
                      strokeWidth="2"
                      className="node-pulse-ring"
                    />
                  )}
                  <rect
                    x="-82"
                    y="-25"
                    width="164"
                    height="50"
                    rx="13"
                    fill="var(--card)"
                    stroke={isSelected ? 'var(--accent)' : stroke}
                    strokeWidth={isSelected ? 2.8 : 1.8}
                  />
                  <rect
                    x="-82"
                    y="-25"
                    width="164"
                    height="50"
                    rx="13"
                    fill={fill}
                    opacity={reached ? 0.9 : 0.2}
                  />
                  <circle cx="-65" cy="-4" r="5" fill={stroke} />
                  <text x="-53" y="-1" className="node-title">
                    {n.label}
                  </text>
                  <text x="-53" y="14" className="node-sub">
                    {n.sub}
                  </text>
                  {n.status === 'conflict' && reached && (
                    <g transform="translate(40, -34)">
                      <rect x="0" y="0" width="46" height="16" rx="8" fill="var(--bad)" />
                      <text x="23" y="11" textAnchor="middle" className="node-badge-txt">
                        CLASH
                      </text>
                    </g>
                  )}
                </g>
              );
            })}
          </svg>
        </div>

        {/* Replay spread controls + scrubber */}
        <div className="scrubber-bar">
          <button type="button" className="blue" onClick={handleToggleReplay}>
            {isReplaying ? '⏸ Pause' : '▶ Replay spread'}
          </button>
          <input
            type="range"
            min={1}
            max={maxStep}
            value={replayStep}
            aria-label="Risk propagation step"
            onChange={(ev) => {
              setIsReplaying(false);
              setReplayStep(Number(ev.target.value));
            }}
          />
          <span className="mono small mute">
            Step {replayStep}/{maxStep} · {riskNodeCount} of {nodes.length} nodes impacted
          </span>
        </div>

        {/* Selected Node Inspector */}
        <div className={`node-inspector tint ${selectedNode.status === 'healthy' ? 'tint-g' : selectedNode.status === 'unclear' ? 'tint-y' : 'tint-p'}`}>
          <div>
            <b>{selectedNode.label}</b>{' '}
            <span className={`chip ${selectedNode.status === 'healthy' ? 'confirmed' : selectedNode.status === 'unclear' ? 'unclear' : 'missing'}`}>
              {selectedNode.status === 'healthy'
                ? 'confirmed'
                : selectedNode.status === 'conflict'
                  ? 'contradiction'
                  : selectedNode.status}
            </span>
            <p className="mute small" style={{ marginTop: 4 }}>
              {selectedNode.detail}
            </p>
          </div>
          {!isSamplePreview && selectedNode.findingIds[0] && (
            <button
              type="button"
              onClick={() => onFocusFinding(selectedNode.findingIds[0])}
            >
              Inspect finding ↗
            </button>
          )}
        </div>
      </div>

      {/* Dynamic Charts Row: Radar Chart + Checkpoint Breakdown Bars */}
      <div className="charts-2col">
        {/* Pillar Readiness Radar Chart */}
        <div className="card">
          <div className="srow" style={{ marginBottom: 6 }}>
            <b>Pillar readiness radar</b>
            <span className="mono mute">{effScore}% overall</span>
          </div>
          <p className="mute small" style={{ marginBottom: 12 }}>
            Balanced coverage across scope, commercials, execution, and sign-off.
          </p>
          <div className="radar-wrap">
            <svg viewBox={`0 0 ${radarSize} ${radarSize}`} className="radar-svg" role="img" aria-label="Four-pillar readiness radar chart">
              {[25, 50, 75, 100].map((lvl) => {
                const pts = angles
                  .map((ang) => {
                    const r = (lvl / 100) * maxR;
                    return `${cx + Math.cos(ang) * r},${cy + Math.sin(ang) * r}`;
                  })
                  .join(' ');
                return (
                  <polygon
                    key={lvl}
                    points={pts}
                    fill="none"
                    stroke="var(--line)"
                    strokeWidth="1"
                    strokeDasharray={lvl === 100 ? undefined : '3 3'}
                  />
                );
              })}
              {angles.map((ang, i) => (
                <line
                  key={i}
                  x1={cx}
                  y1={cy}
                  x2={cx + Math.cos(ang) * maxR}
                  y2={cy + Math.sin(ang) * maxR}
                  stroke="var(--line)"
                  strokeWidth="1"
                />
              ))}
              <polygon
                points={radarPolygon}
                fill="color-mix(in srgb, var(--accent) 24%, transparent)"
                stroke="var(--accent)"
                strokeWidth="2.5"
                className="radar-poly"
              />
              {pillars.map((p, i) => {
                const [px, py] = radarPoint(p.value, i);
                const lx = cx + Math.cos(angles[i]) * (maxR + 24);
                const ly = cy + Math.sin(angles[i]) * (maxR + 20);
                return (
                  <g key={p.key}>
                    <circle
                      cx={px}
                      cy={py}
                      r="5"
                      fill={p.value >= 75 ? 'var(--ok)' : p.value >= 40 ? 'var(--warn)' : 'var(--bad)'}
                      stroke="var(--card)"
                      strokeWidth="2"
                      className="radar-dot"
                    />
                    <text
                      x={lx}
                      y={ly}
                      textAnchor="middle"
                      dominantBaseline="middle"
                      className="radar-lbl"
                    >
                      {p.label}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
          <div className="pillar-pills">
            {pillars.map((p) => (
              <div key={p.key} className="pillar-mini">
                <span className="small mute">{p.label}</span>
                <b className="mono">{p.value}%</b>
              </div>
            ))}
          </div>
        </div>

        {/* Segmented Checkpoint Breakdown Matrix */}
        <div className="card">
          <div className="srow" style={{ marginBottom: 6 }}>
            <b>10-point readiness breakdown</b>
            <span className="mono mute">
              {effCounts.confirmed}/10 confirmed
            </span>
          </div>
          <p className="mute small" style={{ marginBottom: 12 }}>
            Live signal strength for each checkpoint. Click any bar to inspect.
          </p>
          <div className="bar-matrix">
            {effRes.map((r) => {
              const pct = r.effState === 'confirmed' ? 100 : r.effState === 'unclear' ? 50 : 10;
              const barColor =
                r.effState === 'confirmed'
                  ? 'var(--ok)'
                  : r.effState === 'unclear'
                    ? 'var(--warn)'
                    : 'var(--bad)';
              return (
                <button
                  key={r.id}
                  type="button"
                  className="bar-row"
                  onClick={() => {
                    if (!isSamplePreview) onFocusFinding(r.id);
                  }}
                >
                  <span className="bar-name">
                    <span>{r.name}</span>
                    <span className="pri">{r.pri}</span>
                  </span>
                  <span className="bar-track">
                    <i
                      className="bar-fill"
                      style={{ width: `${pct}%`, background: barColor }}
                    />
                  </span>
                  <span className="mono bar-pct" style={{ color: barColor }}>
                    {r.effConflict ? '⚠' : r.effState === 'confirmed' ? '100%' : r.effState === 'unclear' ? '50%' : '0%'}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Detection Timeline Chain + Scope Stress-Tester */}
      <div className="charts-2col">
        {/* Audit Detection Timeline */}
        <div className="card">
          <div className="srow" style={{ marginBottom: 8 }}>
            <b>Phrase detection timeline</b>
            <label className="small mute row" style={{ gap: 6, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={anomaliesOnly}
                onChange={(ev) => setAnomaliesOnly(ev.target.checked)}
              />
              Risks only
            </label>
          </div>
          <p className="mute small" style={{ marginBottom: 14 }}>
            Trace the sequence of extracted signals and missing gaps across the client message.
          </p>
          <div className="timeline-chain">
            {timelineEvents.length === 0 ? (
              <p className="mute small">All detected signals are confirmed ✓</p>
            ) : (
              timelineEvents.map((ev, idx) => (
                <React.Fragment key={ev.key}>
                  <button
                    type="button"
                    className={`tl-pill ${ev.state}`}
                    onClick={() => {
                      if (!isSamplePreview) onFocusFinding(ev.id);
                    }}
                  >
                    <span className="mono">#{ev.order}</span>
                    <b>{ev.name}</b>
                    <small>“{ev.phrase.slice(0, 24)}{ev.phrase.length > 24 ? '…' : ''}”</small>
                  </button>
                  {idx < timelineEvents.length - 1 && (
                    <span className="tl-arrow" aria-hidden="true">
                      →
                    </span>
                  )}
                </React.Fragment>
              ))
            )}
          </div>
        </div>

        {/* Creative Feature: Scope Stress-Tester ("Inject a Client Curveball") */}
        <div className="card tint tint-y stress-card">
          <div className="srow" style={{ marginBottom: 8 }}>
            <b>⚡ Scope stress-tester</b>
            <span className="chip unclear">What-if simulator</span>
          </div>
          <p className="mute small" style={{ marginBottom: 14 }}>
            Test how resilient this brief is. Inject a realistic client curveball and watch the
            ripple spread across every chart and dependency arrow live.
          </p>
          <label className="small" style={{ display: 'block', fontWeight: 600, marginBottom: 6 }}>
            Choose a client curveball
          </label>
          <select
            aria-label="Client curveball scenario"
            value={selectedCurveballId}
            onChange={(ev) => setSelectedCurveballId(ev.target.value)}
            style={{ width: '100%', marginBottom: 10 }}
          >
            {CURVEBALLS.map((cb) => (
              <option key={cb.id} value={cb.id}>
                {cb.target} — {cb.label}
              </option>
            ))}
          </select>
          <p className="mute small" style={{ marginBottom: 14 }}>
            {selectedCurveball.description}
          </p>
          <div className="row">
            <button type="button" className="blue" onClick={handleTriggerCurveball}>
              ⚡ Inject curveball
            </button>
            {canRestore && onRestoreOriginal && (
              <button type="button" onClick={onRestoreOriginal}>
                ↺ Restore original
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export function getPreviewAnalysis(text: string): AnalysisResult {
  return analyzeRequest(text);
}
