export type ActivityType =
  | 'prompt'
  | 'tool_call'
  | 'tool_result'
  | 'response'
  | 'error'
  | 'thinking';

export type ToolName =
  | 'Read'
  | 'Write'
  | 'Edit'
  | 'Bash'
  | 'Grep'
  | 'Glob'
  | 'Agent'
  | 'WebSearch'
  | 'WebFetch';

export interface Activity {
  id: string;
  type: ActivityType;
  timestamp: string;
  label: string;
  detail?: string;
  fullDetail?: string;
  toolName?: ToolName;
  durationMs?: number;
  /** SDK message UUID — used for forking from a specific point */
  sdkMessageId?: string;
}

export interface AgentSession {
  id: string;
  name: string;
  status: 'active' | 'idle' | 'completed' | 'error';
  startedAt: string;
  activities: Activity[];
  /** If this session was forked, tracks the origin */
  forkedFrom?: {
    sessionId: string;
    sessionName: string;
    activityId: string;
  };
}
