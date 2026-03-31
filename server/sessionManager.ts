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

        console.log(`[agora] ${session.threadId} msg: ${msg.type}${('subtype' in msg) ? `.${(msg as any).subtype}` : ''}`);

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
