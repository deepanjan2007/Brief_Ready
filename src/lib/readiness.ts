import {
  analyzeRequest,
  buildBrief,
  buildQuestions,
  getBriefTitle,
  TRANSLATIONS,
  type AnalysisResult,
} from './briefEngine';
import type {
  BriefSection,
  ClientQuestionItem,
  DeliverableItem,
  PriorityLevel,
  ProjectVersion,
  ProjectWorkspace,
  ReadinessCategory,
  ReadinessFactor,
  ReadinessMetrics,
  SmartRecommendation,
} from '../types/workspace';

export function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

/**
 * Deterministically builds an initial structured ProjectWorkspace from the existing
 * 10-point inspection engine before optional Gemini enrichment runs.
 * Strictly preserves originalInput separately from user-editable sections.
 */
export function createInitialWorkspace(
  rawText: string,
  lang: string,
  authorName = 'Workspace User',
  existingAnalysis?: AnalysisResult
): ProjectWorkspace {
  const analysis = existingAnalysis ?? analyzeRequest(rawText);
  const now = Date.now();
  const title = `${getBriefTitle(analysis)} Brief`;

  const byId = Object.fromEntries(analysis.res.map((r) => [r.id, r]));
  const confirmedList = analysis.res
    .filter((r) => r.state === 'confirmed')
    .map((r) => `- ${r.name}: “${r.quote}”`);
  const unclearList = analysis.res
    .filter((r) => r.state === 'unclear')
    .map((r) => `- ${r.name}: ${r.note}`);
  const missingList = analysis.res
    .filter((r) => r.state === 'missing')
    .map((r) => `- ${r.name}: Not specified in client request.`);

  const sections: BriefSection[] = [
    {
      id: 'sec_overview',
      title: 'Project Overview',
      content:
        byId.deliverable.state === 'confirmed'
          ? `Client requested a ${byId.deliverable.quote}${
              byId.audience.state === 'confirmed' ? ` targeting ${byId.audience.quote}` : ''
            }. Original request summary: "${rawText.slice(0, 260)}${rawText.length > 260 ? '…' : ''}"`
          : `Unstructured client inquiry requiring scope verification. Original request excerpt: "${rawText.slice(0, 260)}${rawText.length > 260 ? '…' : ''}"`,
      updatedAt: now,
    },
    {
      id: 'sec_objectives',
      title: 'Objectives & Target Audience',
      content:
        byId.audience.state === 'confirmed'
          ? `Primary users: ${byId.audience.quote}. Deliver a clearly scoped solution aligned with client sign-off expectations.`
          : 'Target audience is not yet confirmed. Clarify primary user personas and core business outcomes before finalizing design.',
      updatedAt: now,
    },
    {
      id: 'sec_requirements',
      title: 'Confirmed Requirements',
      content: confirmedList.length
        ? confirmedList.join('\n')
        : 'No requirements are fully confirmed yet. Use Client Questions to verify baseline deliverables.',
      updatedAt: now,
    },
    {
      id: 'sec_scope',
      title: 'Scope & Pages / Screens',
      content: [
        byId.pages.state === 'confirmed'
          ? `Pages / Screens: ${byId.pages.note}`
          : `Pages / Screens: Pending confirmation (${byId.pages.note})`,
        byId.features.state === 'confirmed'
          ? `Key Features: ${byId.features.note}`
          : `Key Features: Pending confirmation (${byId.features.note})`,
        byId.done.state === 'confirmed'
          ? `Definition of Done: ${byId.done.note}`
          : 'Definition of Done: Revision limits and final sign-off owner still need confirmation.',
      ].join('\n'),
      updatedAt: now,
    },
    {
      id: 'sec_technologies',
      title: 'Platform, Hosting & Brand Assets',
      content: [
        byId.platform.state === 'confirmed'
          ? `Platform / Stack: ${byId.platform.quote}`
          : `Platform / Stack: Pending confirmation (${byId.platform.note})`,
        byId.content.state === 'confirmed'
          ? `Content & Assets: ${byId.content.quote}`
          : `Content & Assets: Ownership & handover timeline pending (${byId.content.note})`,
        byId.brand.state === 'confirmed'
          ? `Brand References: ${byId.brand.quote}`
          : `Brand References: ${byId.brand.note}`,
      ].join('\n'),
      updatedAt: now,
    },
    {
      id: 'sec_timeline',
      title: 'Timeline & Budget',
      content: [
        byId.deadline.state === 'confirmed'
          ? `Target Deadline: ${byId.deadline.quote}`
          : `Target Deadline: Unconfirmed (${byId.deadline.note})`,
        byId.budget.state === 'confirmed'
          ? `Budget Range: ${byId.budget.quote}`
          : `Budget Range: Unconfirmed (${byId.budget.note})`,
      ].join('\n'),
      updatedAt: now,
    },
    {
      id: 'sec_risks',
      title: 'Open Gaps & Risks',
      content:
        [...unclearList, ...missingList].join('\n') ||
        'All 10 baseline checkpoints have confirmed client inputs.',
      updatedAt: now,
    },
  ];

  // Deterministic seed deliverables linked to checkpoints
  const deliverables: DeliverableItem[] = [];
  const delivCoreId = makeId('del');
  deliverables.push({
    id: delivCoreId,
    name:
      byId.deliverable.state === 'confirmed'
        ? `Core ${byId.deliverable.quote[0].toUpperCase() + byId.deliverable.quote.slice(1)} Architecture`
        : 'Core Deliverable & Architecture Spec',
    description:
      byId.pages.state === 'confirmed'
        ? `Primary deliverable covering ${byId.pages.note}`
        : 'Define exact deliverable format, sitemap, and page/screen breakdown.',
    priority: 'Critical',
    status:
      byId.deliverable.state === 'confirmed' && byId.pages.state === 'confirmed'
        ? 'Not Started'
        : 'Needs Clarification',
    relatedRequirements: ['Deliverable', 'Pages or screens'],
    acceptanceCriteria: [
      'Deliverable type and complete page/screen list approved in writing.',
      'Responsive desktop, tablet, and mobile layouts verified.',
      'No conflicting page counts or ambiguous screen scope remaining.',
    ],
    dependencies: [],
  });

  const delivFeatId = makeId('del');
  deliverables.push({
    id: delivFeatId,
    name:
      byId.features.state === 'confirmed'
        ? `Feature Implementation (${byId.features.quote})`
        : 'Core Functional Features',
    description:
      byId.features.state === 'confirmed'
        ? byId.features.note
        : 'Implement must-have user flows and functional modules once confirmed by client.',
    priority: 'Critical',
    status: byId.features.state === 'confirmed' ? 'Not Started' : 'Needs Clarification',
    relatedRequirements: ['Key features'],
    acceptanceCriteria: [
      'All confirmed V1 features operate end-to-end without console or server errors.',
      'Explicitly excluded features remain out of V1 scope unless formally added.',
      'Edge cases and validation messages are tested.',
    ],
    dependencies: [deliverables[0].name],
  });

  const delivAssetsId = makeId('del');
  deliverables.push({
    id: delivAssetsId,
    name: 'Brand Styling & Content Integration',
    description:
      byId.content.state === 'confirmed'
        ? `Integrate client-provided assets: ${byId.content.quote}`
        : 'Establish brand references, copy ownership, and asset handover schedule.',
    priority: 'Important',
    status:
      byId.content.state === 'confirmed' && byId.brand.state === 'confirmed'
        ? 'Not Started'
        : 'Needs Clarification',
    relatedRequirements: ['Content & responsibilities', 'Brand references'],
    acceptanceCriteria: [
      'Logo, color tokens, typography, and reference direction approved.',
      'Copy and media assets supplied before production freeze.',
    ],
    dependencies: [deliverables[0].name],
  });

  const delivLaunchId = makeId('del');
  deliverables.push({
    id: delivLaunchId,
    name: 'Platform Deployment, Revisions & Final Sign-Off',
    description:
      byId.platform.state === 'confirmed'
        ? `Deploy to ${byId.platform.quote} and complete formal acceptance sign-off.`
        : 'Confirm target platform/hosting, delivery date, budget milestones, and revision cap.',
    priority: 'Important',
    status:
      byId.platform.state === 'confirmed' &&
      byId.deadline.state === 'confirmed' &&
      byId.done.state === 'confirmed'
        ? 'Not Started'
        : 'Needs Clarification',
    relatedRequirements: ['Platform & hosting', 'Exact deadline', 'Budget range', 'Definition of done'],
    acceptanceCriteria: [
      'Staging and production environments verified on agreed hosting stack.',
      'Agreed revision rounds tracked with a designated final sign-off owner.',
    ],
    dependencies: [deliverables[1].name, deliverables[2].name],
  });

  // Map checkpoints to related deliverables
  const cpToDeliverable: Record<string, DeliverableItem> = {
    deliverable: deliverables[0],
    pages: deliverables[0],
    features: deliverables[1],
    content: deliverables[2],
    brand: deliverables[2],
    audience: deliverables[0],
    deadline: deliverables[3],
    budget: deliverables[3],
    platform: deliverables[3],
    done: deliverables[3],
  };

  const questions: ClientQuestionItem[] = analysis.res
    .filter((r) => r.state !== 'confirmed')
    .map((r) => {
      const linked = cpToDeliverable[r.id] || deliverables[0];
      const priority: PriorityLevel =
        r.pri === 'High' || Boolean(r.conflict)
          ? 'Critical'
          : r.pri === 'Medium'
            ? 'Important'
            : 'Optional';
      const titleText = r.conflict
        ? `Resolve conflicting ${r.name.toLowerCase()}: “${r.conflict[0]}” vs “${r.conflict[1]}”`
        : TRANSLATIONS.en.qs[r.i];
      return {
        id: makeId('q'),
        title: titleText,
        explanation: r.note,
        priority,
        whyRequired: `${linked.name} cannot be finalized accurately until ${r.name.toLowerCase()} is confirmed.`,
        relatedDeliverableId: linked.id,
        relatedDeliverableName: linked.name,
        status: 'Pending',
        clientAnswer: '',
        aiSuggestion: null,
      };
    });

  const baseWorkspace: ProjectWorkspace = {
    workspaceId: makeId('ws'),
    cloudBriefId: null,
    projectTitle: title,
    originalInput: rawText,
    originalAnalysis: analysis,
    originalAiSections: sections.map((s) => ({ ...s })),
    sections,
    deliverables,
    questions,
    scopeChecks: [],
    versions: [],
    chatHistory: [],
    aiEnriched: false,
    lang,
    createdAt: now,
    updatedAt: now,
  };

  const initialReadiness = calculateReadiness(baseWorkspace);
  const v1: ProjectVersion = {
    id: makeId('ver'),
    versionNumber: 1,
    timestamp: now,
    author: authorName,
    summary: 'Initial brief generated from client request',
    changedSections: sections.map((s) => s.title),
    snapshot: {
      projectTitle: baseWorkspace.projectTitle,
      sections: baseWorkspace.sections.map((s) => ({ ...s })),
      deliverables: baseWorkspace.deliverables.map((d) => ({
        ...d,
        relatedRequirements: [...d.relatedRequirements],
        acceptanceCriteria: [...d.acceptanceCriteria],
        dependencies: [...d.dependencies],
      })),
      questions: baseWorkspace.questions.map((q) => ({ ...q })),
      readinessScore: initialReadiness.score,
    },
  };
  baseWorkspace.versions = [v1];

  return baseWorkspace;
}

/**
 * Transparent, deterministic readiness score calculator driven strictly by real project data.
 */
export function calculateReadiness(workspace: ProjectWorkspace): ReadinessMetrics {
  const { originalAnalysis, sections, deliverables, questions, scopeChecks } = workspace;

  // Factor 1: Confirmed Requirements (30 pts)
  // Answering linked questions lifts the effective clarity without overwriting originalAnalysis
  const answeredCount = questions.filter((q) => q.status === 'Answered' || q.status === 'Not Applicable').length;
  const totalReqPoints = originalAnalysis.res.length || 10;
  const baseConfirmed = originalAnalysis.counts.confirmed;
  const baseUnclear = originalAnalysis.counts.unclear;
  const baseMissing = originalAnalysis.counts.missing;
  const answeredLift = Math.min(baseUnclear + baseMissing, answeredCount);
  const effectiveConfirmed = Math.min(totalReqPoints, baseConfirmed + answeredLift);
  const remainingGap = Math.max(0, totalReqPoints - effectiveConfirmed);
  const effectiveUnclear = Math.min(baseUnclear, remainingGap);
  const effectiveMissing = Math.max(0, remainingGap - effectiveUnclear);

  const reqEarned = Math.round(((effectiveConfirmed + effectiveUnclear * 0.45) / totalReqPoints) * 30);

  // Factor 2: Critical & Pending Client Questions (25 pts)
  const pendingQuestions = questions.filter((q) => q.status === 'Pending');
  const criticalPending = pendingQuestions.filter((q) => q.priority === 'Critical');
  const importantPending = pendingQuestions.filter((q) => q.priority === 'Important');
  const qPenalty = criticalPending.length * 8 + importantPending.length * 3 + (pendingQuestions.length - criticalPending.length - importantPending.length) * 1;
  const questionEarned = questions.length === 0 ? 25 : Math.max(0, 25 - qPenalty);

  // Factor 3: Brief Section Completeness (20 pts)
  const populatedSections = sections.filter(
    (s) => s.content.trim().length >= 30 && !/pending confirmation|not yet confirmed|not specified/i.test(s.content)
  ).length;
  const sectionRatio = sections.length ? Math.min(1, populatedSections / Math.max(5, sections.length)) : 0;
  const sectionEarned = Math.round(sectionRatio * 20);

  // Factor 4: Unresolved Conflicts & Scope Risks (10 pts)
  const pendingExpansions = scopeChecks.filter(
    (c) => c.decision === 'pending' && c.category === 'Potential Scope Expansion'
  ).length;
  const unresolvedConflicts = originalAnalysis.conflicts.length + pendingExpansions;
  const conflictEarned = Math.max(0, 10 - unresolvedConflicts * 5);

  // Factor 5: Deliverable Definitions & Health (15 pts)
  const wellDefinedDeliverables = deliverables.filter(
    (d) =>
      d.description.trim().length >= 15 &&
      d.acceptanceCriteria.length >= 1 &&
      d.status !== 'Blocked' &&
      d.status !== 'Needs Clarification'
  ).length;
  const delivEarned = deliverables.length
    ? Math.round((wellDefinedDeliverables / deliverables.length) * 15)
    : 0;

  const score = Math.max(
    0,
    Math.min(100, reqEarned + questionEarned + sectionEarned + conflictEarned + delivEarned)
  );

  const blockedOrClarifyDeliv = deliverables.filter(
    (d) => d.status === 'Blocked' || d.status === 'Needs Clarification'
  ).length;
  const criticalRisks =
    unresolvedConflicts +
    criticalPending.length +
    deliverables.filter((d) => d.status === 'Blocked').length;

  // Strict Readiness Category rules — critical unanswered questions block "Ready to Start"
  let category: ReadinessCategory;
  if (score >= 82 && criticalPending.length === 0 && unresolvedConflicts === 0 && blockedOrClarifyDeliv === 0) {
    category = 'Ready to Start';
  } else if (score >= 65 && criticalPending.length <= 1 && unresolvedConflicts === 0) {
    category = 'Almost Ready';
  } else if (score < 40 || unresolvedConflicts >= 2 || criticalPending.length >= 3) {
    category = 'High Risk';
  } else {
    category = 'Needs Clarification';
  }

  const factors: ReadinessFactor[] = [
    {
      id: 'f-req',
      label: 'Confirmed Requirements',
      earned: reqEarned,
      max: 30,
      detail: `${effectiveConfirmed}/${totalReqPoints} confirmed (${effectiveUnclear} unclear, ${effectiveMissing} missing)`,
      status: reqEarned >= 24 ? 'good' : reqEarned >= 15 ? 'warn' : 'bad',
    },
    {
      id: 'f-q',
      label: 'Client Questions Resolved',
      earned: questionEarned,
      max: 25,
      detail:
        pendingQuestions.length === 0
          ? 'All clarification questions answered'
          : `${pendingQuestions.length} pending (${criticalPending.length} critical)`,
      status: criticalPending.length === 0 && pendingQuestions.length <= 1 ? 'good' : criticalPending.length <= 1 ? 'warn' : 'bad',
    },
    {
      id: 'f-sec',
      label: 'Brief Section Completeness',
      earned: sectionEarned,
      max: 20,
      detail: `${populatedSections}/${sections.length} sections fully specified`,
      status: sectionEarned >= 16 ? 'good' : sectionEarned >= 10 ? 'warn' : 'bad',
    },
    {
      id: 'f-deliv',
      label: 'Deliverable Readiness',
      earned: delivEarned,
      max: 15,
      detail: `${wellDefinedDeliverables}/${deliverables.length} ready with acceptance criteria`,
      status: delivEarned >= 12 ? 'good' : delivEarned >= 7 ? 'warn' : 'bad',
    },
    {
      id: 'f-conf',
      label: 'Conflict & Scope Integrity',
      earned: conflictEarned,
      max: 10,
      detail:
        unresolvedConflicts === 0
          ? 'No contradictions or unreviewed scope expansions'
          : `${unresolvedConflicts} unresolved conflict${unresolvedConflicts > 1 ? 's' : ''}`,
      status: unresolvedConflicts === 0 ? 'good' : 'bad',
    },
  ];

  // Actionable Recommendations linked directly to tabs
  const recommendations: SmartRecommendation[] = [];

  if (criticalPending.length > 0) {
    const names = criticalPending
      .slice(0, 2)
      .map((q) => q.relatedDeliverableName)
      .join(' and ');
    recommendations.push({
      id: 'rec-crit-q',
      title: `${criticalPending.length} critical client question${criticalPending.length > 1 ? 's' : ''} block Ready-to-Start`,
      detail: `Confirming requirements for ${names} will immediately improve readiness and unblock affected deliverables.`,
      severity: 'high',
      targetTab: 'questions',
      targetFilter: 'Pending',
      actionLabel: 'Answer questions →',
    });
  }

  if (unresolvedConflicts > 0) {
    recommendations.push({
      id: 'rec-conflicts',
      title: `${unresolvedConflicts} scope conflict${unresolvedConflicts > 1 ? 's' : ''} detected`,
      detail:
        'Contradictory client statements or pending scope changes need resolution before issuing a fixed quote.',
      severity: 'high',
      targetTab: originalAnalysis.conflicts.length > 0 ? 'questions' : 'scope',
      actionLabel: originalAnalysis.conflicts.length > 0 ? 'Review conflicts →' : 'Open Scope Risk →',
    });
  }

  if (blockedOrClarifyDeliv > 0) {
    recommendations.push({
      id: 'rec-deliv',
      title: `${blockedOrClarifyDeliv} deliverable${blockedOrClarifyDeliv > 1 ? 's need' : ' needs'} clarification or unblocking`,
      detail:
        'Review linked acceptance criteria and resolve dependencies so engineering estimates stay predictable.',
      severity: 'medium',
      targetTab: 'deliverables',
      targetFilter: 'Needs Clarification',
      actionLabel: 'Inspect deliverables →',
    });
  }

  if (populatedSections < sections.length) {
    recommendations.push({
      id: 'rec-brief',
      title: `${sections.length - populatedSections} brief section${sections.length - populatedSections > 1 ? 's' : ''} contain placeholder gaps`,
      detail:
        'Edit incomplete sections or use AI Rewrite in the Brief Editor to polish client-ready documentation.',
      severity: 'medium',
      targetTab: 'brief',
      actionLabel: 'Edit Project Brief →',
    });
  }

  if (recommendations.length === 0) {
    recommendations.push({
      id: 'rec-ready',
      title: 'Project brief is client-ready',
      detail:
        'All critical questions are resolved and deliverables have clear acceptance criteria. Preview or export your final PDF.',
      severity: 'low',
      targetTab: 'brief',
      actionLabel: 'Preview & Export PDF →',
    });
  }

  return {
    score,
    category,
    factors,
    stats: {
      confirmedRequirements: effectiveConfirmed,
      unclearRequirements: effectiveUnclear,
      missingInformation: effectiveMissing,
      totalDeliverables: deliverables.length,
      completedDeliverables: deliverables.filter((d) => d.status === 'Completed').length,
      pendingQuestions: pendingQuestions.length,
      criticalPendingQuestions: criticalPending.length,
      criticalRisks,
    },
    recommendations,
  };
}

export function serializeWorkspaceToMarkdown(workspace: ProjectWorkspace): string {
  const readiness = calculateReadiness(workspace);
  const secText = workspace.sections
    .map((s) => `## ${s.title}\n${s.content.trim()}`)
    .join('\n\n');
  const delivText = workspace.deliverables.length
    ? `\n\n## Deliverables\n` +
      workspace.deliverables
        .map(
          (d) =>
            `- **${d.name}** [${d.priority} · ${d.status}]: ${d.description}` +
            (d.acceptanceCriteria.length
              ? `\n  - Acceptance criteria: ${d.acceptanceCriteria.join('; ')}`
              : '')
        )
        .join('\n')
    : '';
  const qText = workspace.questions.filter((q) => q.status === 'Pending').length
    ? `\n\n## Open Client Questions\n` +
      workspace.questions
        .filter((q) => q.status === 'Pending')
        .map((q, i) => `${i + 1}. [${q.priority}] ${q.title} (Affects: ${q.relatedDeliverableName})`)
        .join('\n')
    : '';

  return `# ${workspace.projectTitle}\n\n**Readiness:** ${readiness.score}% (${readiness.category})\n\n${secText}${delivText}${qText}\n`;
}

export function serializeQuestionsToText(workspace: ProjectWorkspace): string {
  const pending = workspace.questions.filter((q) => q.status === 'Pending');
  if (pending.length === 0) {
    return buildQuestions(workspace.originalAnalysis, workspace.lang);
  }
  return (
    `Hi! Before we finalize the brief for ${workspace.projectTitle}, could you please confirm the following:\n\n` +
    pending
      .map(
        (q, i) =>
          `${i + 1}. ${q.title}\n   Why needed: ${q.whyRequired}`
      )
      .join('\n\n') +
    `\n\nThank you!`
  );
}

export function computeChangedSections(
  prevSections: BriefSection[],
  nextSections: BriefSection[]
): string[] {
  const prevMap = new Map(prevSections.map((s) => [s.id, s]));
  const changed: string[] = [];
  nextSections.forEach((s) => {
    const old = prevMap.get(s.id);
    if (!old || old.title !== s.title || old.content !== s.content) {
      changed.push(s.title);
    }
  });
  prevSections.forEach((s) => {
    if (!nextSections.some((n) => n.id === s.id)) {
      changed.push(`Removed: ${s.title}`);
    }
  });
  return changed.length ? changed : ['Project metadata'];
}

export function fallbackMarkdownBrief(workspace: ProjectWorkspace): string {
  return buildBrief(workspace.originalAnalysis, workspace.originalInput, workspace.lang);
}
