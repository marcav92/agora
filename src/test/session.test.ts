import { describe, it, expect } from 'vitest';
import type { Activity, AgentSession } from '../types/session';

describe('Session types', () => {
  it('Activity has all required fields', () => {
    const activity: Activity = {
      id: 'test-1',
      type: 'prompt',
      timestamp: '2026-01-01T00:00:00Z',
      label: 'User Prompt',
    };

    expect(activity.id).toBe('test-1');
    expect(activity.type).toBe('prompt');
    expect(activity.timestamp).toBeDefined();
    expect(activity.label).toBe('User Prompt');
  });

  it('Activity supports optional fields', () => {
    const activity: Activity = {
      id: 'test-2',
      type: 'tool_call',
      timestamp: '2026-01-01T00:00:00Z',
      label: 'Read',
      detail: '/src/index.ts',
      fullDetail: '/src/index.ts with more context',
      toolName: 'Read',
      durationMs: 150,
      sdkMessageId: 'uuid-123',
    };

    expect(activity.detail).toBe('/src/index.ts');
    expect(activity.fullDetail).toContain('more context');
    expect(activity.toolName).toBe('Read');
    expect(activity.durationMs).toBe(150);
    expect(activity.sdkMessageId).toBe('uuid-123');
  });

  it('AgentSession has all required fields', () => {
    const session: AgentSession = {
      id: 'sess-1',
      name: 'My Session',
      status: 'active',
      startedAt: '2026-01-01T00:00:00Z',
      activities: [],
    };

    expect(session.id).toBe('sess-1');
    expect(session.status).toBe('active');
    expect(session.activities).toEqual([]);
  });

  it('AgentSession supports forkedFrom', () => {
    const session: AgentSession = {
      id: 'fork-1',
      name: 'Fork: Parent',
      status: 'active',
      startedAt: '2026-01-01T00:00:00Z',
      activities: [],
      forkedFrom: {
        sessionId: 'parent-1',
        sessionName: 'Parent Session',
        activityId: 'act-5',
      },
    };

    expect(session.forkedFrom).toBeDefined();
    expect(session.forkedFrom!.sessionId).toBe('parent-1');
    expect(session.forkedFrom!.sessionName).toBe('Parent Session');
    expect(session.forkedFrom!.activityId).toBe('act-5');
  });

  it('all ActivityType values are valid', () => {
    const types: Activity['type'][] = [
      'prompt', 'tool_call', 'tool_result', 'response', 'error', 'thinking',
    ];

    for (const type of types) {
      const activity: Activity = { id: '1', type, timestamp: '', label: '' };
      expect(activity.type).toBe(type);
    }
  });

  it('all ToolName values are valid', () => {
    const tools: Activity['toolName'][] = [
      'Read', 'Write', 'Edit', 'Bash', 'Grep', 'Glob', 'Agent', 'WebSearch', 'WebFetch',
    ];

    for (const toolName of tools) {
      const activity: Activity = { id: '1', type: 'tool_call', timestamp: '', label: '', toolName };
      expect(activity.toolName).toBe(toolName);
    }
  });

  it('all session statuses are valid', () => {
    const statuses: AgentSession['status'][] = ['active', 'idle', 'completed', 'error'];

    for (const status of statuses) {
      const session: AgentSession = { id: '1', name: '', status, startedAt: '', activities: [] };
      expect(session.status).toBe(status);
    }
  });
});
