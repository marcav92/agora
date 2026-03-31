import type { Activity, AgentSession } from '../src/types/session.js';

// Client -> Server
export type ClientMessage =
  | { type: 'create_session'; requestId: string; name: string; prompt: string; cwd?: string }
  | { type: 'send_message'; requestId: string; threadId: string; prompt: string }
  | { type: 'fork_session'; requestId: string; sourceThreadId: string; activityId: string; prompt: string }
  | { type: 'remove_session'; requestId: string; threadId: string };

// Server -> Client
export type ServerMessage =
  | { type: 'session_created'; requestId: string; session: AgentSession }
  | { type: 'activity_added'; threadId: string; activity: Activity }
  | { type: 'session_status'; threadId: string; status: AgentSession['status'] }
  | { type: 'session_removed'; threadId: string }
  | { type: 'session_list'; sessions: AgentSession[] }
  | { type: 'error'; requestId?: string; message: string };
