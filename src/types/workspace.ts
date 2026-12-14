import type { AnalysisResult } from '../lib/briefEngine';

export type PriorityLevel = 'Critical' | 'Important' | 'Optional';

export type DeliverableStatus =
  | 'Not Started'
  | 'In Progress'
  | 'Completed'
  | 'Blocked'
  | 'Needs Clarification';

export type QuestionStatus = 'Pending' | 'Answered' | 'Not Applicable';

export type RewriteMode =
  | 'Make Professional'
  | 'Simplify Language'
  | 'Make More Technical'
  | 'Expand Details'
  | 'Make Concise'
  | 'Improve Clarity';

export type ScopeCategory =
  | 'Within Existing Scope'
  | 'Requires Clarification'
  | 'Potential Scope Expansion';

export type ScopeDecision = 'pending' | 'approved' | 'rejected' | 'discuss';

export type ReadinessCategory =
  | 'Ready to Start'
  | 'Almost Ready'
  | 'Needs Clarification'
  | 'High Risk';

export type WorkspaceTab =
  | 'overview'
  | 'brief'
  | 'deliverables'
  | 'questions'
  | 'assistant'
  | 'scope'
  | 'history';

export interface BriefSection {
  id: string;
  title: string;
  content: string;
  isCustom?: boolean;
  updatedAt: number;
}

export interface DeliverableItem {
  id: string;
  name: string;
  description: string;
  priority: PriorityLevel;
  status: DeliverableStatus;
  relatedRequirements: string[];
  acceptanceCriteria: string[];
  dependencies: string[];
}

export interface AnswerSuggestion {
  summary: string;
  suggestedBriefUpdates: {
    sectionTitle: string;
    proposedContent: string;
    reason: string;
  }[];
  suggestedDeliverableUpdate?: {
    status: DeliverableStatus;
    additionalCriteria?: string[];
    reason: string;
  } | null;
  applied?: boolean;
}

export interface ClientQuestionItem {
  id: string;
  title: string;
  explanation: string;
  priority: PriorityLevel;
  whyRequired: string;
  relatedDeliverableId: string | null;
  relatedDeliverableName: string;
  status: QuestionStatus;
  clientAnswer: string;
  aiSuggestion?: AnswerSuggestion | null;
}

export interface ScopeChangeItem {
  id: string;
  sourceMessage: string;
  originalRequirement: string;
  newRequirement: string;
  changeType: string;
  category: ScopeCategory;
  relatedDeliverable: string;
  impact: string;
  recommendedAction: string;
  reasoning: string;
  decision: ScopeDecision;
  createdAt: number;
}

export interface AssistantProposal {
  id: string;
  title: string;
  summary: string;
  impactItems: { label: string; detail: string }[];
  briefUpdates: {
    sectionTitle: string;
    mode: 'replace' | 'append' | 'add';
    content: string;
  }[];
  newDeliverables: Omit<DeliverableItem, 'id'>[];
  newQuestions: Omit<ClientQuestionItem, 'id' | 'clientAnswer' | 'aiSuggestion' | 'relatedDeliverableId'>[];
  status: 'pending' | 'applied' | 'ignored';
}

export interface AssistantMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: number;
  proposal?: AssistantProposal | null;
}

export interface ProjectVersionSnapshot {
  projectTitle: string;
  sections: BriefSection[];
  deliverables: DeliverableItem[];
  questions: ClientQuestionItem[];
  readinessScore: number;
}

export interface ProjectVersion {
  id: string;
  versionNumber: number;
  timestamp: number;
  author: string;
  summary: string;
  changedSections: string[];
  snapshot: ProjectVersionSnapshot;
}

export interface SmartRecommendation {
  id: string;
  title: string;
  detail: string;
  severity: 'high' | 'medium' | 'low';
  targetTab: WorkspaceTab;
  targetFilter?: string;
  actionLabel: string;
}

export interface ReadinessFactor {
  id: string;
  label: string;
  earned: number;
  max: number;
  detail: string;
  status: 'good' | 'warn' | 'bad';
}

export interface ReadinessMetrics {
  score: number;
  category: ReadinessCategory;
  factors: ReadinessFactor[];
  stats: {
    confirmedRequirements: number;
    unclearRequirements: number;
    missingInformation: number;
    totalDeliverables: number;
    completedDeliverables: number;
    pendingQuestions: number;
    criticalPendingQuestions: number;
    criticalRisks: number;
  };
  recommendations: SmartRecommendation[];
}

export interface ProjectWorkspace {
  workspaceId: string;
  cloudBriefId?: string | null;
  projectTitle: string;
  originalInput: string;
  originalAnalysis: AnalysisResult;
  originalAiSections: BriefSection[];
  sections: BriefSection[];
  deliverables: DeliverableItem[];
  questions: ClientQuestionItem[];
  scopeChecks: ScopeChangeItem[];
  versions: ProjectVersion[];
  chatHistory: AssistantMessage[];
  aiEnriched: boolean;
  lang: string;
  createdAt: number;
  updatedAt: number;
}
