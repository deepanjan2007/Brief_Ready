import React, { useEffect, useRef, useState } from 'react';
import {
  Bot,
  Check,
  MessageSquarePlus,
  Send,
  Sparkles,
  Trash2,
  User as UserIcon,
  X,
} from 'lucide-react';
import { requestProjectChat } from '../../lib/aiClient';
import { makeId } from '../../lib/readiness';
import type {
  AssistantMessage,
  AssistantProposal,
  ProjectWorkspace,
} from '../../types/workspace';

const QUICK_PROMPTS = [
  'Find Missing Requirements',
  'Generate Client Questions',
  'Review Project Scope',
  'Explain Project Brief',
  'Detect Scope Conflicts',
] as const;

interface ProjectAssistantProps {
  workspace: ProjectWorkspace;
  onUpdateChatHistory: (messages: AssistantMessage[]) => void;
  onApplyProposal: (messageId: string, proposal: AssistantProposal) => void;
  onIgnoreProposal: (messageId: string) => void;
  onShowToast: (msg: string) => void;
}

export function ProjectAssistant({
  workspace,
  onUpdateChatHistory,
  onApplyProposal,
  onIgnoreProposal,
  onShowToast,
}: ProjectAssistantProps) {
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [workspace.chatHistory.length, sending]);

  const sendMessage = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || sending) return;

    setErrorMsg(null);
    const userMsg: AssistantMessage = {
      id: makeId('msg'),
      role: 'user',
      content: trimmed,
      timestamp: Date.now(),
    };
    const nextHistory = [...workspace.chatHistory, userMsg];
    onUpdateChatHistory(nextHistory);
    setDraft('');
    setSending(true);

    try {
      const res = await requestProjectChat({
        workspace,
        history: nextHistory,
        userMessage: trimmed,
      });

      const proposal: AssistantProposal | null =
        res.hasProposal && res.proposal
          ? {
              id: makeId('prop'),
              title: res.proposal.title,
              summary: res.proposal.summary,
              impactItems: res.proposal.impactItems || [],
              briefUpdates: res.proposal.briefUpdates || [],
              newDeliverables: res.proposal.newDeliverables || [],
              newQuestions: res.proposal.newQuestions || [],
              status: 'pending',
            }
          : null;

      const assistantMsg: AssistantMessage = {
        id: makeId('msg'),
        role: 'assistant',
        content: res.reply,
        timestamp: Date.now(),
        proposal,
      };
      onUpdateChatHistory([...nextHistory, assistantMsg]);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Assistant request failed';
      setErrorMsg(msg);
      onShowToast(msg);
    } finally {
      setSending(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void sendMessage(draft);
  };

  const handleClearChat = () => {
    if (!confirmClear && workspace.chatHistory.length > 0) {
      setConfirmClear(true);
      return;
    }
    setConfirmClear(false);
    setErrorMsg(null);
    onUpdateChatHistory([]);
    onShowToast('Started a new assistant conversation');
  };

  return (
    <div className="ws-assistant">
      <div className="srow">
        <div>
          <span className="mono eyebrow">CONTEXT-AWARE PROJECT ASSISTANT</span>
          <h3 style={{ marginTop: 4 }}>Ask AI about “{workspace.projectTitle}”</h3>
          <p className="mute small">
            Grounded in your original client request, editable brief sections, deliverables, and
            open questions. Proposed changes always require your approval.
          </p>
        </div>

        <div className="row">
          {confirmClear ? (
            <>
              <button type="button" className="warnb" onClick={handleClearChat}>
                Confirm Clear
              </button>
              <button type="button" onClick={() => setConfirmClear(false)}>
                Cancel
              </button>
            </>
          ) : (
            <button
              type="button"
              disabled={workspace.chatHistory.length === 0}
              onClick={handleClearChat}
            >
              <MessageSquarePlus size={15} />
              New Conversation
            </button>
          )}
          {workspace.chatHistory.length > 0 && !confirmClear && (
            <button
              type="button"
              className="ws-icon-btn"
              title="Clear chat history"
              aria-label="Clear chat history"
              onClick={handleClearChat}
            >
              <Trash2 size={15} />
            </button>
          )}
        </div>
      </div>

      {/* Quick Prompts */}
      <div className="ws-quick-prompts">
        <span className="mono small mute">QUICK ACTIONS:</span>
        {QUICK_PROMPTS.map((prompt) => (
          <button
            key={prompt}
            type="button"
            className="ws-quick-btn"
            disabled={sending}
            onClick={() => void sendMessage(prompt)}
          >
            <Sparkles size={13} />
            {prompt}
          </button>
        ))}
      </div>

      {/* Chat Thread */}
      <div className="ws-chat-feed" aria-live="polite">
        {workspace.chatHistory.length === 0 ? (
          <div className="ws-chat-empty">
            <Bot size={28} className="mute" />
            <b>Ready to inspect your project workspace</b>
            <p className="mute small" style={{ maxWidth: 520, margin: '4px auto 0' }}>
              Try a quick action above or propose a requirement update like “Add a booking calendar
              and mobile notifications” to preview structured brief, deliverable, and question
              impacts before applying them.
            </p>
          </div>
        ) : (
          workspace.chatHistory.map((msg) => (
            <div
              key={msg.id}
              className={`ws-msg ${msg.role === 'user' ? 'ws-msg-user' : 'ws-msg-ai'}`}
            >
              <div className="ws-msg-avatar" aria-hidden="true">
                {msg.role === 'user' ? <UserIcon size={15} /> : <Bot size={15} />}
              </div>
              <div className="ws-msg-body">
                <div className="ws-msg-meta">
                  <b>{msg.role === 'user' ? 'You' : 'BriefReady AI'}</b>
                  <span className="mono small mute">
                    {new Date(msg.timestamp).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
                <div className="ws-msg-text">{msg.content}</div>

                {/* Structured Scope Impact Proposal (Chat-to-Brief Integration) */}
                {msg.proposal && (
                  <div className="ws-proposal-card">
                    <div className="srow" style={{ marginBottom: 8 }}>
                      <div>
                        <span className="mono eyebrow">PROPOSED WORKSPACE UPDATE</span>
                        <h4 style={{ margin: '2px 0 0' }}>{msg.proposal.title}</h4>
                      </div>
                      {msg.proposal.status === 'applied' ? (
                        <span className="chip confirmed">Applied to Project ✓</span>
                      ) : msg.proposal.status === 'ignored' ? (
                        <span className="chip unclear">Ignored</span>
                      ) : (
                        <span className="chip unclear">Awaiting Your Approval</span>
                      )}
                    </div>

                    <p className="small mute" style={{ marginBottom: 10 }}>
                      {msg.proposal.summary}
                    </p>

                    {msg.proposal.impactItems.length > 0 && (
                      <div className="ws-proposal-impacts">
                        {msg.proposal.impactItems.map((imp, idx) => (
                          <div key={idx} className="ws-impact-row">
                            <b>{imp.label}:</b> <span>{imp.detail}</span>
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="ws-meta-chips" style={{ marginTop: 10 }}>
                      {msg.proposal.briefUpdates.length > 0 && (
                        <span className="ws-tag">
                          {msg.proposal.briefUpdates.length} brief section update
                          {msg.proposal.briefUpdates.length > 1 ? 's' : ''}
                        </span>
                      )}
                      {msg.proposal.newDeliverables.length > 0 && (
                        <span className="ws-tag">
                          +{msg.proposal.newDeliverables.length} deliverable
                          {msg.proposal.newDeliverables.length > 1 ? 's' : ''}
                        </span>
                      )}
                      {msg.proposal.newQuestions.length > 0 && (
                        <span className="ws-tag dep">
                          +{msg.proposal.newQuestions.length} client question
                          {msg.proposal.newQuestions.length > 1 ? 's' : ''}
                        </span>
                      )}
                    </div>

                    {msg.proposal.status === 'pending' && (
                      <div className="row" style={{ marginTop: 12 }}>
                        <button
                          type="button"
                          className="blue"
                          onClick={() => onApplyProposal(msg.id, msg.proposal!)}
                        >
                          <Check size={14} />
                          Apply Changes
                        </button>
                        <button type="button" onClick={() => onIgnoreProposal(msg.id)}>
                          <X size={14} />
                          Ignore Suggestion
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          ))
        )}

        {sending && (
          <div className="ws-msg ws-msg-ai">
            <div className="ws-msg-avatar" aria-hidden="true">
              <Bot size={15} />
            </div>
            <div className="ws-msg-body">
              <div className="ws-msg-meta">
                <b>BriefReady AI</b>
                <span className="mono small mute">Analyzing live project context…</span>
              </div>
              <div className="ws-typing">
                <span />
                <span />
                <span />
              </div>
            </div>
          </div>
        )}
        <div ref={endRef} />
      </div>

      {errorMsg && (
        <div className="ws-alert bad-alert" role="alert">
          <span>{errorMsg}</span>
          <button
            type="button"
            className="ws-icon-btn"
            aria-label="Dismiss error"
            onClick={() => setErrorMsg(null)}
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* Composer */}
      <form className="ws-chat-composer" onSubmit={handleSubmit}>
        <input
          className="ws-input"
          value={draft}
          maxLength={2000}
          disabled={sending}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Ask about missing specs, risks, or propose a new feature (e.g., “Add Stripe subscriptions”)…"
        />
        <button type="submit" className="blue" disabled={sending || !draft.trim()}>
          <Send size={15} />
          {sending ? 'Thinking…' : 'Send'}
        </button>
      </form>
    </div>
  );
}
