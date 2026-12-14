import type {
  AnswerSuggestion,
  AssistantMessage,
  DeliverableItem,
  ProjectWorkspace,
  RewriteMode,
  ScopeCategory,
  SmartRecommendation,
} from '../types/workspace';
import { calculateReadiness } from './readiness';

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(
      typeof data?.error === 'string' ? data.error : `Request failed (${res.status})`
    );
  }
  return data as T;
}

export function buildProjectContextPrompt(workspace: ProjectWorkspace): string {
  const readiness = calculateReadiness(workspace);
  const confirmed = workspace.originalAnalysis.res
    .filter((r) => r.state === 'confirmed')
    .map((r) => `- ${r.name}: ${r.quote}`)
    .join('\n');
  const unclear = workspace.originalAnalysis.res
    .filter((r) => r.state === 'unclear')
    .map((r) => `- ${r.name}: ${r.note}`)
    .join('\n');
  const missing = workspace.originalAnalysis.res
    .filter((r) => r.state === 'missing')
    .map((r) => `- ${r.name}`)
    .join('\n');

  return [
    `PROJECT TITLE: ${workspace.projectTitle}`,
    `READINESS: ${readiness.score}% (${readiness.category})`,
    `ORIGINAL CLIENT INPUT:\n${workspace.originalInput}`,
    `CONFIRMED REQUIREMENTS:\n${confirmed || 'None'}`,
    `UNCLEAR REQUIREMENTS:\n${unclear || 'None'}`,
    `MISSING REQUIREMENTS:\n${missing || 'None'}`,
    `CURRENT EDITABLE BRIEF SECTIONS:\n${workspace.sections
      .map((s) => `### ${s.title}\n${s.content}`)
      .join('\n\n')}`,
    `DELIVERABLES (${workspace.deliverables.length}):\n${workspace.deliverables
      .map(
        (d) =>
          `- ${d.name} [${d.priority} | ${d.status}]: ${d.description} | Criteria: ${d.acceptanceCriteria.join('; ')}`
      )
      .join('\n')}`,
    `CLIENT QUESTIONS (${workspace.questions.length}):\n${workspace.questions
      .map(
        (q) =>
          `- [${q.priority} | ${q.status}] ${q.title} (Deliverable: ${q.relatedDeliverableName})${
            q.clientAnswer ? ` | Answer: ${q.clientAnswer}` : ''
          }`
      )
      .join('\n')}`,
  ].join('\n\n');
}

export async function requestSectionRewrite(params: {
  sectionTitle: string;
  sectionContent: string;
  mode: RewriteMode;
  projectTitle: string;
  originalInput: string;
}): Promise<{ rewrittenContent: string; summary: string }> {
  return postJson('/api/ai/rewrite', params);
}

export async function requestWorkspaceExtraction(params: {
  originalInput: string;
  deterministicSummary: string;
  lang: string;
}): Promise<{
  projectTitle: string;
  sections: { title: string; content: string }[];
  deliverables: Omit<DeliverableItem, 'id'>[];
  questions: {
    title: string;
    explanation: string;
    priority: 'Critical' | 'Important' | 'Optional';
    whyRequired: string;
    relatedDeliverableName: string;
  }[];
}> {
  return postJson('/api/ai/extract-workspace', params);
}

export async function requestAnswerAnalysis(params: {
  originalInput: string;
  questionTitle: string;
  questionWhy: string;
  clientAnswer: string;
  relatedDeliverable: DeliverableItem | null;
  sections: { title: string; content: string }[];
}): Promise<AnswerSuggestion> {
  return postJson('/api/ai/analyze-answer', params);
}

export async function requestProjectChat(params: {
  workspace: ProjectWorkspace;
  history: AssistantMessage[];
  userMessage: string;
}): Promise<{
  reply: string;
  hasProposal: boolean;
  proposal?: {
    title: string;
    summary: string;
    impactItems: { label: string; detail: string }[];
    briefUpdates: { sectionTitle: string; mode: 'replace' | 'append' | 'add'; content: string }[];
    newDeliverables: Omit<DeliverableItem, 'id'>[];
    newQuestions: {
      title: string;
      explanation: string;
      priority: 'Critical' | 'Important' | 'Optional';
      whyRequired: string;
      relatedDeliverableName: string;
      status: 'Pending';
    }[];
  };
}> {
  return postJson('/api/ai/chat', {
    projectContext: buildProjectContextPrompt(params.workspace),
    history: params.history.map((m) => ({ role: m.role, content: m.content })),
    userMessage: params.userMessage,
  });
}

export async function requestScopeDetection(params: {
  workspace: ProjectWorkspace;
  newClientMessage: string;
}): Promise<{
  summary: string;
  changes: {
    originalRequirement: string;
    newRequirement: string;
    changeType: string;
    category: ScopeCategory;
    relatedDeliverable: string;
    impact: string;
    recommendedAction: string;
    reasoning: string;
  }[];
}> {
  return postJson('/api/ai/scope-detect', {
    originalInput: params.workspace.originalInput,
    sections: params.workspace.sections.map((s) => ({ title: s.title, content: s.content })),
    deliverables: params.workspace.deliverables.map((d) => ({
      name: d.name,
      description: d.description,
      status: d.status,
    })),
    newClientMessage: params.newClientMessage,
  });
}

export async function requestSmartRecommendations(
  workspace: ProjectWorkspace
): Promise<{ recommendations: Omit<SmartRecommendation, 'id'>[] }> {
  return postJson('/api/ai/recommendations', {
    projectContext: buildProjectContextPrompt(workspace),
  });
}
