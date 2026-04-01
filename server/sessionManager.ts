import { randomUUID } from 'crypto';
import { query } from '@anthropic-ai/claude-agent-sdk';
import type { SDKMessage } from '@anthropic-ai/claude-agent-sdk';
import type { Activity, AgentSession } from '../src/types/session.js';
import { mapSdkMessage } from './messageMapper.js';
import type { ServerMessage } from './wsProtocol.js';

interface ManagedSession {
  threadId: string;
  sdkSessionId: string | undefined;
  name: string;
  status: AgentSession['status'];
  activities: Activity[];
  forkedFrom?: AgentSession['forkedFrom'];
  startedAt: string;
  cwd: string;
  abortController?: AbortController;
  /** Maps task_id → child threadId for sub-agent tracking */
  childThreads: Map<string, string>;
  /** Maps tool_use_id → task_id for routing messages to child threads */
  toolUseToTask: Map<string, string>;
}

export class SessionManager {
  private sessions = new Map<string, ManagedSession>();
  private nextId = 0;
  private broadcast: (msg: ServerMessage) => void;
  private defaultCwd: string;

  constructor(broadcast: (msg: ServerMessage) => void, defaultCwd: string) {
    this.broadcast = broadcast;
    this.defaultCwd = defaultCwd;
  }

  getAllSessions(): AgentSession[] {
    return Array.from(this.sessions.values()).map(this.toAgentSession);
  }

  async createSession(name: string, prompt: string, cwd?: string): Promise<AgentSession> {
    const threadId = `thread-${++this.nextId}-${Date.now()}`;
    const session: ManagedSession = {
      threadId,
      sdkSessionId: undefined,
      name,
      status: 'active',
      activities: [{
        id: `${threadId}-prompt`,
        type: 'prompt',
        timestamp: new Date().toISOString(),
        label: 'User Prompt',
        detail: prompt,
      }],
      startedAt: new Date().toISOString(),
      cwd: cwd ?? this.defaultCwd,
      childThreads: new Map(),
      toolUseToTask: new Map(),
    };
    this.sessions.set(threadId, session);

    const agentSession = this.toAgentSession(session);
    this.runQuery(session, prompt);
    return agentSession;
  }

  async sendMessage(threadId: string, prompt: string): Promise<void> {
    const session = this.sessions.get(threadId);
    if (!session) throw new Error(`Session ${threadId} not found`);
    if (!session.sdkSessionId) throw new Error(`Session ${threadId} has no SDK session yet`);

    const promptActivity: Activity = {
      id: `${threadId}-prompt-${Date.now()}`,
      type: 'prompt',
      timestamp: new Date().toISOString(),
      label: 'User Prompt',
      detail: prompt,
    };
    session.activities.push(promptActivity);
    this.broadcast({ type: 'activity_added', threadId, activity: promptActivity });

    session.status = 'active';
    this.broadcast({ type: 'session_status', threadId, status: 'active' });

    this.runQuery(session, prompt);
  }

  async forkSessionFrom(
    sourceThreadId: string,
    activityId: string,
    prompt: string,
  ): Promise<AgentSession> {
    const source = this.sessions.get(sourceThreadId);
    if (!source) throw new Error(`Source session ${sourceThreadId} not found`);

    const threadId = `fork-${++this.nextId}-${Date.now()}`;

    const sourceActivity = source.activities.find(a => a.id === activityId);

    // Build context summary from activities up to the fork point
    const contextSummary = this.buildContextSummary(source, activityId);

    // Compose the prompt with context
    const fullPrompt = contextSummary
      ? `Here is context from a prior conversation session ("${source.name}"):\n\n${contextSummary}\n\n---\n\nNew instruction: ${prompt}`
      : prompt;

    const session: ManagedSession = {
      threadId,
      sdkSessionId: undefined,
      name: `Fork: ${source.name}`,
      status: 'active',
      activities: [
        ...(sourceActivity ? [{
          ...sourceActivity,
          id: `${threadId}-origin`,
        }] : []),
        {
          id: `${threadId}-prompt`,
          type: 'prompt' as const,
          timestamp: new Date().toISOString(),
          label: 'User Prompt',
          detail: prompt,
          fullDetail: fullPrompt,
        },
      ],
      forkedFrom: {
        sessionId: sourceThreadId,
        sessionName: source.name,
        activityId,
      },
      startedAt: new Date().toISOString(),
      cwd: source.cwd,
      childThreads: new Map(),
      toolUseToTask: new Map(),
    };
    this.sessions.set(threadId, session);

    console.log(`[agora] Fork context summary:\n${contextSummary.slice(0, 500)}`);
    console.log(`[agora] Fork full prompt:\n${fullPrompt.slice(0, 500)}`);

    // Start a completely fresh session — no resume, no continue
    this.runQuery(session, fullPrompt, true);

    return this.toAgentSession(session);
  }

  removeSession(threadId: string): void {
    const session = this.sessions.get(threadId);
    if (!session) return;
    if (session.abortController) {
      session.abortController.abort();
    }
    this.sessions.delete(threadId);
    this.broadcast({ type: 'session_removed', threadId });
  }

  /**
   * Build a concise summary of activities up to (and including) the fork point.
   * This gives the forked agent context about what happened before.
   */
  private buildContextSummary(source: ManagedSession, activityId: string): string {
    const idx = source.activities.findIndex(a => a.id === activityId);
    if (idx === -1) return '';

    const activitiesUpToFork = source.activities.slice(0, idx + 1);
    const lines: string[] = [];

    for (const a of activitiesUpToFork) {
      const detail = a.fullDetail ?? a.detail ?? '';
      switch (a.type) {
        case 'prompt':
          lines.push(`User asked: ${detail}`);
          break;
        case 'thinking':
          lines.push(`Agent was thinking: ${detail}`);
          break;
        case 'tool_call':
          lines.push(`Agent used tool ${a.toolName ?? a.label}: ${detail}`);
          break;
        case 'tool_result':
          lines.push(`Tool result: ${detail}`);
          break;
        case 'response':
          lines.push(`Agent responded: ${detail}`);
          break;
        case 'error':
          lines.push(`Error occurred: ${detail}`);
          break;
      }
    }

    return lines.join('\n');
  }

  private createChildThread(
    parent: ManagedSession,
    taskId: string,
    description: string,
    prompt?: string,
    toolUseId?: string,
  ): ManagedSession {
    const threadId = `agent-${++this.nextId}-${Date.now()}`;

    // Track the mapping
    parent.childThreads.set(taskId, threadId);
    if (toolUseId) {
      parent.toolUseToTask.set(toolUseId, taskId);
    }

    // Add a note to the parent that a sub-agent was launched
    const launchActivity: Activity = {
      id: `${parent.threadId}-launch-${taskId}`,
      type: 'tool_call',
      timestamp: new Date().toISOString(),
      label: 'Agent',
      toolName: 'Agent',
      detail: description,
    };
    parent.activities.push(launchActivity);
    this.broadcast({ type: 'activity_added', threadId: parent.threadId, activity: launchActivity });

    const child: ManagedSession = {
      threadId,
      sdkSessionId: undefined,
      name: description,
      status: 'active',
      activities: [
        {
          id: `${threadId}-prompt`,
          type: 'prompt',
          timestamp: new Date().toISOString(),
          label: 'Agent Task',
          detail: prompt ?? description,
          fullDetail: prompt && prompt.length > 120 ? prompt : undefined,
        },
      ],
      forkedFrom: {
        sessionId: parent.threadId,
        sessionName: parent.name,
        activityId: launchActivity.id,
      },
      startedAt: new Date().toISOString(),
      cwd: parent.cwd,
      childThreads: new Map(),
      toolUseToTask: new Map(),
    };

    this.sessions.set(threadId, child);
    this.broadcast({
      type: 'session_created',
      requestId: `auto-${threadId}`,
      session: this.toAgentSession(child),
    });

    return child;
  }

  private async runQuery(session: ManagedSession, prompt: string, forceNew = false): Promise<void> {
    const abortController = new AbortController();
    session.abortController = abortController;

    try {
      const options: Record<string, unknown> = {
        cwd: session.cwd,
        abortController,
        maxTurns: 50,
        continue: false,
        permissionMode: 'acceptEdits',
      };

      if (forceNew) {
        // Force a brand new session with a unique ID so the SDK
        // can't auto-continue any existing conversation
        options.sessionId = randomUUID();
        console.log(`[agora] Fork: starting fresh session ${options.sessionId}`);
      } else if (session.sdkSessionId) {
        // Resume existing session for follow-up messages
        options.resume = session.sdkSessionId;
      }

      console.log(`[agora] Starting query for ${session.threadId} (forceNew=${forceNew}, resume=${options.resume ?? 'none'})`);
      console.log(`[agora] Prompt: ${prompt.slice(0, 200)}...`);

      const stream = query({
        prompt,
        options: options as any,
      });

      for await (const msg of stream) {
        if (abortController.signal.aborted) break;

        // Capture session ID from messages
        if ('session_id' in msg && msg.session_id && !session.sdkSessionId) {
          session.sdkSessionId = msg.session_id as string;
          console.log(`[agora] Session ${session.threadId} got SDK session: ${session.sdkSessionId}`);
        }

        const msgAny = msg as any;
        console.log(`[agora] ${session.threadId} msg: ${msg.type}${('subtype' in msg) ? `.${msgAny.subtype}` : ''}${msgAny.parent_tool_use_id ? ` (child)` : ''}`);

        // --- Sub-agent detection ---

        // task_started → create a child thread
        if (msg.type === 'system' && msgAny.subtype === 'task_started' && msgAny.task_id) {
          const childThread = this.createChildThread(
            session,
            msgAny.task_id,
            msgAny.description ?? 'Sub-agent',
            msgAny.prompt,
            msgAny.tool_use_id,
          );
          console.log(`[agora] Sub-agent started: ${childThread.threadId} (task ${msgAny.task_id})`);
          continue;
        }

        // task_progress → add activity to child thread
        if (msg.type === 'system' && msgAny.subtype === 'task_progress' && msgAny.task_id) {
          const childId = session.childThreads.get(msgAny.task_id);
          if (childId) {
            const child = this.sessions.get(childId);
            if (child && msgAny.summary) {
              const activity: Activity = {
                id: `${childId}-progress-${Date.now()}`,
                type: 'response',
                timestamp: new Date().toISOString(),
                label: `Progress (${msgAny.last_tool_name ?? 'working'})`,
                detail: msgAny.summary.length > 120 ? msgAny.summary.slice(0, 117) + '...' : msgAny.summary,
                fullDetail: msgAny.summary.length > 120 ? msgAny.summary : undefined,
              };
              child.activities.push(activity);
              this.broadcast({ type: 'activity_added', threadId: childId, activity });
            }
          }
          continue;
        }

        // task_notification → complete child thread
        if (msg.type === 'system' && msgAny.subtype === 'task_notification' && msgAny.task_id) {
          const childId = session.childThreads.get(msgAny.task_id);
          if (childId) {
            const child = this.sessions.get(childId);
            if (child) {
              if (msgAny.summary) {
                const activity: Activity = {
                  id: `${childId}-result-${Date.now()}`,
                  type: msgAny.status === 'completed' ? 'response' : 'error',
                  timestamp: new Date().toISOString(),
                  label: msgAny.status === 'completed' ? 'Result' : 'Error',
                  detail: msgAny.summary.length > 120 ? msgAny.summary.slice(0, 117) + '...' : msgAny.summary,
                  fullDetail: msgAny.summary.length > 120 ? msgAny.summary : undefined,
                };
                child.activities.push(activity);
                this.broadcast({ type: 'activity_added', threadId: childId, activity });
              }
              child.status = msgAny.status === 'completed' ? 'completed' : 'error';
              this.broadcast({ type: 'session_status', threadId: childId, status: child.status });
              console.log(`[agora] Sub-agent ${childId} finished: ${msgAny.status}`);
            }
          }
          // Also add a note to the parent
          const parentActivity: Activity = {
            id: `${session.threadId}-taskdone-${Date.now()}`,
            type: msgAny.status === 'completed' ? 'tool_result' : 'error',
            timestamp: new Date().toISOString(),
            label: `Agent ${msgAny.status}`,
            detail: msgAny.summary?.length > 120 ? msgAny.summary.slice(0, 117) + '...' : (msgAny.summary ?? msgAny.status),
            fullDetail: msgAny.summary?.length > 120 ? msgAny.summary : undefined,
          };
          session.activities.push(parentActivity);
          this.broadcast({ type: 'activity_added', threadId: session.threadId, activity: parentActivity });
          continue;
        }

        // Messages from sub-agents (parent_tool_use_id set) → route to child thread
        if (msgAny.parent_tool_use_id && session.toolUseToTask.has(msgAny.parent_tool_use_id)) {
          const taskId = session.toolUseToTask.get(msgAny.parent_tool_use_id)!;
          const childId = session.childThreads.get(taskId);
          if (childId) {
            const child = this.sessions.get(childId);
            if (child) {
              const activities = mapSdkMessage(childId, msg as SDKMessage);
              for (const activity of activities) {
                child.activities.push(activity);
                this.broadcast({ type: 'activity_added', threadId: childId, activity });
              }
              continue;
            }
          }
        }

        // --- Normal message handling for parent thread ---
        const activities = mapSdkMessage(session.threadId, msg as SDKMessage);
        for (const activity of activities) {
          session.activities.push(activity);
          this.broadcast({
            type: 'activity_added',
            threadId: session.threadId,
            activity,
          });
        }
      }

      console.log(`[agora] Query completed for ${session.threadId}`);
      session.status = 'completed';
    } catch (err: any) {
      console.error(`[agora] Query error for ${session.threadId}:`, err?.message ?? err);
      if (abortController.signal.aborted) {
        session.status = 'idle';
      } else {
        session.status = 'error';
        const errorActivity: Activity = {
          id: `${session.threadId}-err-${Date.now()}`,
          type: 'error',
          timestamp: new Date().toISOString(),
          label: 'Error',
          detail: err?.message ?? 'Unknown error',
        };
        session.activities.push(errorActivity);
        this.broadcast({
          type: 'activity_added',
          threadId: session.threadId,
          activity: errorActivity,
        });
      }
    } finally {
      session.abortController = undefined;
      this.broadcast({
        type: 'session_status',
        threadId: session.threadId,
        status: session.status,
      });
    }
  }

  private toAgentSession = (s: ManagedSession): AgentSession => ({
    id: s.threadId,
    name: s.name,
    status: s.status,
    startedAt: s.startedAt,
    activities: [...s.activities],
    forkedFrom: s.forkedFrom,
  });
}
