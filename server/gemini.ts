import { GoogleGenAI, Type, type Schema } from '@google/genai';

const MODEL = 'gemini-4-hydrogen';

function getClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw Object.assign(
      new Error('Gemini API key is not configured. Please check Settings > Secrets.'),
      { status: 503 }
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function generateStructuredJson<T>(params: {
  systemInstruction: string;
  prompt: string;
  schema: Schema;
}): Promise<T> {
  const ai = getClient();
  let lastError: unknown = null;

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await ai.models.generateContent({
        model: MODEL,
        contents: params.prompt,
        config: {
          systemInstruction: params.systemInstruction,
          responseMimeType: 'application/json',
          responseSchema: params.schema,
        },
      });
      const raw = (response.text ?? '').trim();
      if (!raw) {
        throw new Error('Empty response received from AI model.');
      }
      return JSON.parse(raw) as T;
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isTransient = /503|500|UNAVAILABLE|ECONNRESET|ETIMEDOUT|fetch failed/i.test(msg);
      if (!isTransient || attempt === 1) {
        break;
      }
      await new Promise((r) => setTimeout(r, 700 * (attempt + 1)));
    }
  }

  const msg = lastError instanceof Error ? lastError.message : String(lastError);
  if (/API_KEY_INVALID|PERMISSION_DENIED|403|401/i.test(msg)) {
    throw Object.assign(
      new Error('AI request rejected. Please verify your Gemini API key in Settings > Secrets.'),
      { status: 403 }
    );
  }
  if (/RESOURCE_EXHAUSTED|429/i.test(msg)) {
    throw Object.assign(
      new Error('AI rate limit reached. Please wait a moment and try again.'),
      { status: 429 }
    );
  }
  console.error('Gemini API error:', msg);
  throw Object.assign(
    new Error('AI service could not complete the request right now. Please try again in a moment.'),
    { status: 502 }
  );
}

export async function aiRewriteSection(input: {
  sectionTitle: string;
  sectionContent: string;
  mode: string;
  projectTitle: string;
  originalInput: string;
}) {
  const schema: Schema = {
    type: Type.OBJECT,
    properties: {
      rewrittenContent: { type: Type.STRING, description: 'The rewritten section content only.' },
      summary: { type: Type.STRING, description: 'One concise sentence explaining what improved.' },
    },
    required: ['rewrittenContent', 'summary'],
  };

  return generateStructuredJson<{ rewrittenContent: string; summary: string }>({
    systemInstruction:
      'You are BriefReady, a senior product manager and technical writer. Rewrite ONLY the selected project brief section according to the requested style mode. Strictly preserve factual fidelity to the original client input. NEVER invent client commitments, dates, budgets, or features that were not confirmed. Keep the rewritten text clean, structured, and ready for a professional project brief.',
    prompt: [
      `Project Title: ${input.projectTitle}`,
      `Rewrite Mode: ${input.mode}`,
      `Selected Section Title: ${input.sectionTitle}`,
      `Original Client Request (ground truth): ${input.originalInput}`,
      `Current Section Content to Rewrite:\n${input.sectionContent}`,
      `Rewrite ONLY this section using the "${input.mode}" style. Do not include the section heading in rewrittenContent.`,
    ].join('\n\n'),
    schema,
  });
}

export async function aiExtractWorkspace(input: {
  originalInput: string;
  deterministicSummary: string;
  lang: string;
}) {
  const schema: Schema = {
    type: Type.OBJECT,
    properties: {
      projectTitle: { type: Type.STRING },
      sections: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING },
            content: { type: Type.STRING },
          },
          required: ['title', 'content'],
        },
      },
      deliverables: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            name: { type: Type.STRING },
            description: { type: Type.STRING },
            priority: { type: Type.STRING, enum: ['Critical', 'Important', 'Optional'] },
            status: {
              type: Type.STRING,
              enum: ['Not Started', 'In Progress', 'Completed', 'Blocked', 'Needs Clarification'],
            },
            relatedRequirements: { type: Type.ARRAY, items: { type: Type.STRING } },
            acceptanceCriteria: { type: Type.ARRAY, items: { type: Type.STRING } },
            dependencies: { type: Type.ARRAY, items: { type: Type.STRING } },
          },
          required: [
            'name',
            'description',
            'priority',
            'status',
            'relatedRequirements',
            'acceptanceCriteria',
            'dependencies',
          ],
        },
      },
      questions: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING },
            explanation: { type: Type.STRING },
            priority: { type: Type.STRING, enum: ['Critical', 'Important', 'Optional'] },
            whyRequired: { type: Type.STRING },
            relatedDeliverableName: { type: Type.STRING },
          },
          required: ['title', 'explanation', 'priority', 'whyRequired', 'relatedDeliverableName'],
        },
      },
    },
    required: ['projectTitle', 'sections', 'deliverables', 'questions'],
  };

  return generateStructuredJson<{
    projectTitle: string;
    sections: { title: string; content: string }[];
    deliverables: {
      name: string;
      description: string;
      priority: 'Critical' | 'Important' | 'Optional';
      status: 'Not Started' | 'In Progress' | 'Completed' | 'Blocked' | 'Needs Clarification';
      relatedRequirements: string[];
      acceptanceCriteria: string[];
      dependencies: string[];
    }[];
    questions: {
      title: string;
      explanation: string;
      priority: 'Critical' | 'Important' | 'Optional';
      whyRequired: string;
      relatedDeliverableName: string;
    }[];
  }>({
    systemInstruction:
      'You are BriefReady, a precision requirements analyst. Transform the raw client request into: (1) 6–7 clean editable project brief sections (Project Overview, Objectives & Audience, Confirmed Requirements, Scope & Deliverables Summary, Technical & Platform Requirements, Timeline & Budget, Open Assumptions & Risks); (2) 3–6 concrete project deliverables with clear, testable acceptance criteria; (3) linked client clarification questions for every incomplete, ambiguous, contradictory, or missing detail. CRITICAL RULES: Never invent confirmed answers, dates, budgets, or features. Every unanswered gap must produce a Pending question linked by exact name to the deliverable it impacts, and that deliverable must have status "Needs Clarification". Write in clear professional English (or target language if requested: en/hi/bn/es/fr).',
    prompt: [
      `Target Language Code: ${input.lang}`,
      `Original Client Request:\n${input.originalInput}`,
      `Deterministic 10-Point Audit:\n${input.deterministicSummary}`,
    ].join('\n\n'),
    schema,
  });
}

export async function aiAnalyzeAnswer(input: {
  originalInput: string;
  questionTitle: string;
  questionWhy: string;
  clientAnswer: string;
  relatedDeliverable: { name: string; status: string; description: string; acceptanceCriteria: string[] } | null;
  sections: { title: string; content: string }[];
}) {
  const schema: Schema = {
    type: Type.OBJECT,
    properties: {
      summary: { type: Type.STRING },
      suggestedBriefUpdates: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            sectionTitle: { type: Type.STRING },
            proposedContent: { type: Type.STRING },
            reason: { type: Type.STRING },
          },
          required: ['sectionTitle', 'proposedContent', 'reason'],
        },
      },
      suggestedDeliverableUpdate: {
        type: Type.OBJECT,
        properties: {
          status: {
            type: Type.STRING,
            enum: ['Not Started', 'In Progress', 'Completed', 'Blocked', 'Needs Clarification'],
          },
          additionalCriteria: { type: Type.ARRAY, items: { type: Type.STRING } },
          reason: { type: Type.STRING },
        },
        required: ['status', 'additionalCriteria', 'reason'],
      },
    },
    required: ['summary', 'suggestedBriefUpdates', 'suggestedDeliverableUpdate'],
  };

  return generateStructuredJson<{
    summary: string;
    suggestedBriefUpdates: { sectionTitle: string; proposedContent: string; reason: string }[];
    suggestedDeliverableUpdate: {
      status: 'Not Started' | 'In Progress' | 'Completed' | 'Blocked' | 'Needs Clarification';
      additionalCriteria: string[];
      reason: string;
    };
  }>({
    systemInstruction:
      'You analyze a client’s answer to a clarification question and suggest precise updates to the relevant project brief section(s) and linked deliverable. Never invent details beyond what the client answered. If the answer still leaves ambiguity, keep deliverable status as "Needs Clarification" and explain why.',
    prompt: [
      `Original Client Request: ${input.originalInput}`,
      `Clarification Question: ${input.questionTitle}`,
      `Why Required: ${input.questionWhy}`,
      `Client's Answer: ${input.clientAnswer}`,
      `Related Deliverable: ${input.relatedDeliverable ? JSON.stringify(input.relatedDeliverable) : 'None'}`,
      `Current Brief Sections:\n${input.sections.map((s) => `[${s.title}]\n${s.content}`).join('\n\n')}`,
    ].join('\n\n'),
    schema,
  });
}

export async function aiProjectChat(input: {
  projectContext: string;
  history: { role: 'user' | 'assistant'; content: string }[];
  userMessage: string;
}) {
  const schema: Schema = {
    type: Type.OBJECT,
    properties: {
      reply: {
        type: Type.STRING,
        description: 'Direct, helpful, context-grounded answer referencing the actual project.',
      },
      hasProposal: {
        type: Type.BOOLEAN,
        description:
          'Set true ONLY when the user asks to modify/add/change scope, deliverables, requirements, or brief sections.',
      },
      proposal: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          summary: { type: Type.STRING },
          impactItems: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                label: { type: Type.STRING },
                detail: { type: Type.STRING },
              },
              required: ['label', 'detail'],
            },
          },
          briefUpdates: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                sectionTitle: { type: Type.STRING },
                mode: { type: Type.STRING, enum: ['replace', 'append', 'add'] },
                content: { type: Type.STRING },
              },
              required: ['sectionTitle', 'mode', 'content'],
            },
          },
          newDeliverables: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                name: { type: Type.STRING },
                description: { type: Type.STRING },
                priority: { type: Type.STRING, enum: ['Critical', 'Important', 'Optional'] },
                status: {
                  type: Type.STRING,
                  enum: ['Not Started', 'In Progress', 'Completed', 'Blocked', 'Needs Clarification'],
                },
                relatedRequirements: { type: Type.ARRAY, items: { type: Type.STRING } },
                acceptanceCriteria: { type: Type.ARRAY, items: { type: Type.STRING } },
                dependencies: { type: Type.ARRAY, items: { type: Type.STRING } },
              },
              required: [
                'name',
                'description',
                'priority',
                'status',
                'relatedRequirements',
                'acceptanceCriteria',
                'dependencies',
              ],
            },
          },
          newQuestions: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                explanation: { type: Type.STRING },
                priority: { type: Type.STRING, enum: ['Critical', 'Important', 'Optional'] },
                whyRequired: { type: Type.STRING },
                relatedDeliverableName: { type: Type.STRING },
                status: { type: Type.STRING, enum: ['Pending'] },
              },
              required: [
                'title',
                'explanation',
                'priority',
                'whyRequired',
                'relatedDeliverableName',
                'status',
              ],
            },
          },
        },
        required: ['title', 'summary', 'impactItems', 'briefUpdates', 'newDeliverables', 'newQuestions'],
      },
    },
    required: ['reply', 'hasProposal'],
  };

  const recentHistory = input.history
    .slice(-8)
    .map((m) => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.content}`)
    .join('\n');

  return generateStructuredJson<{
    reply: string;
    hasProposal: boolean;
    proposal?: {
      title: string;
      summary: string;
      impactItems: { label: string; detail: string }[];
      briefUpdates: { sectionTitle: string; mode: 'replace' | 'append' | 'add'; content: string }[];
      newDeliverables: {
        name: string;
        description: string;
        priority: 'Critical' | 'Important' | 'Optional';
        status: 'Not Started' | 'In Progress' | 'Completed' | 'Blocked' | 'Needs Clarification';
        relatedRequirements: string[];
        acceptanceCriteria: string[];
        dependencies: string[];
      }[];
      newQuestions: {
        title: string;
        explanation: string;
        priority: 'Critical' | 'Important' | 'Optional';
        whyRequired: string;
        relatedDeliverableName: string;
        status: 'Pending';
      }[];
    };
  }>({
    systemInstruction:
      'You are the BriefReady AI Project Assistant embedded inside a specific live project. Ground every answer in the ACTUAL project context provided below (original client input, confirmed/unclear/missing requirements, brief sections, deliverables, client questions, and readiness score). Never invent client facts. When the user introduces a new client request, scope change, or asks to update the brief/deliverables/questions, set hasProposal=true and provide a structured impact summary (New requirement, Existing scope, Potential impact, Related deliverables, Clarification needed) plus concrete briefUpdates, newDeliverables, and newQuestions for the user to approve or ignore. When answering analytical questions without requesting edits, set hasProposal=false.',
    prompt: [
      `CURRENT PROJECT CONTEXT:\n${input.projectContext}`,
      recentHistory ? `RECENT CONVERSATION:\n${recentHistory}` : '',
      `USER MESSAGE:\n${input.userMessage}`,
    ]
      .filter(Boolean)
      .join('\n\n'),
    schema,
  });
}

export async function aiDetectScopeCreep(input: {
  originalInput: string;
  sections: { title: string; content: string }[];
  deliverables: { name: string; description: string; status: string }[];
  newClientMessage: string;
}) {
  const schema: Schema = {
    type: Type.OBJECT,
    properties: {
      summary: { type: Type.STRING },
      changes: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            originalRequirement: { type: Type.STRING },
            newRequirement: { type: Type.STRING },
            changeType: { type: Type.STRING },
            category: {
              type: Type.STRING,
              enum: ['Within Existing Scope', 'Requires Clarification', 'Potential Scope Expansion'],
            },
            relatedDeliverable: { type: Type.STRING },
            impact: { type: Type.STRING },
            recommendedAction: { type: Type.STRING },
            reasoning: { type: Type.STRING },
          },
          required: [
            'originalRequirement',
            'newRequirement',
            'changeType',
            'category',
            'relatedDeliverable',
            'impact',
            'recommendedAction',
            'reasoning',
          ],
        },
      },
    },
    required: ['summary', 'changes'],
  };

  return generateStructuredJson<{
    summary: string;
    changes: {
      originalRequirement: string;
      newRequirement: string;
      changeType: string;
      category: 'Within Existing Scope' | 'Requires Clarification' | 'Potential Scope Expansion';
      relatedDeliverable: string;
      impact: string;
      recommendedAction: string;
      reasoning: string;
    }[];
  }>({
    systemInstruction:
      'You are BriefReady’s Scope Risk & Change Detector. Compare the new client message against the original client input, current project brief, and agreed deliverables. Identify each distinct point and classify it objectively as "Within Existing Scope", "Requires Clarification", or "Potential Scope Expansion". IMPORTANT: Do NOT blindly label every new message as scope creep—explain clearly WHY each item is classified that way so the user can decide whether to approve, reject, or discuss with the client.',
    prompt: [
      `ORIGINAL CLIENT INPUT:\n${input.originalInput}`,
      `CURRENT BRIEF SECTIONS:\n${input.sections.map((s) => `[${s.title}]\n${s.content}`).join('\n\n')}`,
      `CURRENT DELIVERABLES:\n${input.deliverables.map((d) => `- ${d.name} (${d.status}): ${d.description}`).join('\n')}`,
      `NEW CLIENT MESSAGE / CHANGE REQUEST:\n${input.newClientMessage}`,
    ].join('\n\n'),
    schema,
  });
}

export async function aiDashboardRecommendations(input: {
  projectContext: string;
}) {
  const schema: Schema = {
    type: Type.OBJECT,
    properties: {
      recommendations: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING },
            detail: { type: Type.STRING },
            severity: { type: Type.STRING, enum: ['high', 'medium', 'low'] },
            targetTab: {
              type: Type.STRING,
              enum: ['brief', 'deliverables', 'questions', 'scope', 'assistant'],
            },
            actionLabel: { type: Type.STRING },
          },
          required: ['title', 'detail', 'severity', 'targetTab', 'actionLabel'],
        },
      },
    },
    required: ['recommendations'],
  };

  return generateStructuredJson<{
    recommendations: {
      title: string;
      detail: string;
      severity: 'high' | 'medium' | 'low';
      targetTab: 'brief' | 'deliverables' | 'questions' | 'scope' | 'assistant';
      actionLabel: string;
    }[];
  }>({
    systemInstruction:
      'Generate 2 to 4 concise, high-impact project readiness recommendations strictly based on the real project data provided. Reference actual unanswered questions, blocked deliverables, missing sections, or scope conflicts.',
    prompt: `CURRENT PROJECT SNAPSHOT:\n${input.projectContext}`,
    schema,
  });
}
