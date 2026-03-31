import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useWebSocket } from '../hooks/useWebSocket';

// Mock WebSocket
class MockWebSocket {
  static OPEN = 1;
  static instances: MockWebSocket[] = [];

  readyState = MockWebSocket.OPEN;
  onopen: (() => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  sentMessages: string[] = [];

  constructor(_url: string) {
    MockWebSocket.instances.push(this);
    // Simulate connection
    setTimeout(() => this.onopen?.(), 0);
  }

  send(data: string) {
    this.sentMessages.push(data);
  }

  close() {
    this.onclose?.();
  }

  // Test helper: simulate receiving a message
  receive(msg: object) {
    this.onmessage?.({ data: JSON.stringify(msg) });
  }
}

describe('useWebSocket', () => {
  beforeEach(() => {
    MockWebSocket.instances = [];
    vi.stubGlobal('WebSocket', MockWebSocket);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('connects and sets isConnected', async () => {
    const { result } = renderHook(() => useWebSocket('ws://localhost:3001/ws'));

    // Wait for the async onopen
    await vi.waitFor(() => {
      expect(result.current.isConnected).toBe(true);
    });
  });

  it('starts with empty sessions', () => {
    const { result } = renderHook(() => useWebSocket('ws://localhost:3001/ws'));
    expect(result.current.sessions).toEqual([]);
  });

  it('populates sessions from session_list message', async () => {
    const { result } = renderHook(() => useWebSocket('ws://localhost:3001/ws'));

    await vi.waitFor(() => expect(MockWebSocket.instances.length).toBe(1));
    const ws = MockWebSocket.instances[0];

    act(() => {
      ws.receive({
        type: 'session_list',
        sessions: [
          { id: 's1', name: 'Test', status: 'active', startedAt: '2026-01-01', activities: [] },
        ],
      });
    });

    expect(result.current.sessions).toHaveLength(1);
    expect(result.current.sessions[0].name).toBe('Test');
  });

  it('adds session from session_created message', async () => {
    const { result } = renderHook(() => useWebSocket('ws://localhost:3001/ws'));

    await vi.waitFor(() => expect(MockWebSocket.instances.length).toBe(1));
    const ws = MockWebSocket.instances[0];

    act(() => {
      ws.receive({
        type: 'session_created',
        requestId: 'r1',
        session: { id: 's1', name: 'New', status: 'active', startedAt: '2026-01-01', activities: [] },
      });
    });

    expect(result.current.sessions).toHaveLength(1);
    expect(result.current.sessions[0].name).toBe('New');
  });

  it('does not duplicate sessions', async () => {
    const { result } = renderHook(() => useWebSocket('ws://localhost:3001/ws'));

    await vi.waitFor(() => expect(MockWebSocket.instances.length).toBe(1));
    const ws = MockWebSocket.instances[0];

    const session = { id: 's1', name: 'New', status: 'active', startedAt: '2026-01-01', activities: [] };

    act(() => {
      ws.receive({ type: 'session_created', requestId: 'r1', session });
      ws.receive({ type: 'session_created', requestId: 'r2', session });
    });

    expect(result.current.sessions).toHaveLength(1);
  });

  it('appends activity from activity_added message', async () => {
    const { result } = renderHook(() => useWebSocket('ws://localhost:3001/ws'));

    await vi.waitFor(() => expect(MockWebSocket.instances.length).toBe(1));
    const ws = MockWebSocket.instances[0];

    act(() => {
      ws.receive({
        type: 'session_list',
        sessions: [{ id: 's1', name: 'Test', status: 'active', startedAt: '2026-01-01', activities: [] }],
      });
    });

    act(() => {
      ws.receive({
        type: 'activity_added',
        threadId: 's1',
        activity: { id: 'a1', type: 'response', timestamp: '2026-01-01', label: 'Response', detail: 'Hello' },
      });
    });

    expect(result.current.sessions[0].activities).toHaveLength(1);
    expect(result.current.sessions[0].activities[0].detail).toBe('Hello');
  });

  it('does not duplicate activities', async () => {
    const { result } = renderHook(() => useWebSocket('ws://localhost:3001/ws'));

    await vi.waitFor(() => expect(MockWebSocket.instances.length).toBe(1));
    const ws = MockWebSocket.instances[0];

    act(() => {
      ws.receive({
        type: 'session_list',
        sessions: [{ id: 's1', name: 'Test', status: 'active', startedAt: '2026-01-01', activities: [] }],
      });
    });

    const activity = { id: 'a1', type: 'response', timestamp: '2026-01-01', label: 'Response', detail: 'Hi' };

    act(() => {
      ws.receive({ type: 'activity_added', threadId: 's1', activity });
      ws.receive({ type: 'activity_added', threadId: 's1', activity });
    });

    expect(result.current.sessions[0].activities).toHaveLength(1);
  });

  it('updates session status', async () => {
    const { result } = renderHook(() => useWebSocket('ws://localhost:3001/ws'));

    await vi.waitFor(() => expect(MockWebSocket.instances.length).toBe(1));
    const ws = MockWebSocket.instances[0];

    act(() => {
      ws.receive({
        type: 'session_list',
        sessions: [{ id: 's1', name: 'Test', status: 'active', startedAt: '2026-01-01', activities: [] }],
      });
    });

    act(() => {
      ws.receive({ type: 'session_status', threadId: 's1', status: 'completed' });
    });

    expect(result.current.sessions[0].status).toBe('completed');
  });

  it('removes session', async () => {
    const { result } = renderHook(() => useWebSocket('ws://localhost:3001/ws'));

    await vi.waitFor(() => expect(MockWebSocket.instances.length).toBe(1));
    const ws = MockWebSocket.instances[0];

    act(() => {
      ws.receive({
        type: 'session_list',
        sessions: [{ id: 's1', name: 'Test', status: 'active', startedAt: '2026-01-01', activities: [] }],
      });
    });

    act(() => {
      ws.receive({ type: 'session_removed', threadId: 's1' });
    });

    expect(result.current.sessions).toHaveLength(0);
  });

  it('sends create_session message', async () => {
    const { result } = renderHook(() => useWebSocket('ws://localhost:3001/ws'));

    await vi.waitFor(() => expect(MockWebSocket.instances.length).toBe(1));
    const ws = MockWebSocket.instances[0];

    act(() => {
      result.current.createSession('My Session', 'Hello world');
    });

    expect(ws.sentMessages).toHaveLength(1);
    const sent = JSON.parse(ws.sentMessages[0]);
    expect(sent.type).toBe('create_session');
    expect(sent.name).toBe('My Session');
    expect(sent.prompt).toBe('Hello world');
    expect(sent.requestId).toBeDefined();
  });

  it('sends send_message message', async () => {
    const { result } = renderHook(() => useWebSocket('ws://localhost:3001/ws'));

    await vi.waitFor(() => expect(MockWebSocket.instances.length).toBe(1));
    const ws = MockWebSocket.instances[0];

    act(() => {
      result.current.sendMessage('s1', 'Follow up');
    });

    const sent = JSON.parse(ws.sentMessages[0]);
    expect(sent.type).toBe('send_message');
    expect(sent.threadId).toBe('s1');
    expect(sent.prompt).toBe('Follow up');
  });

  it('sends fork_session message', async () => {
    const { result } = renderHook(() => useWebSocket('ws://localhost:3001/ws'));

    await vi.waitFor(() => expect(MockWebSocket.instances.length).toBe(1));
    const ws = MockWebSocket.instances[0];

    act(() => {
      result.current.forkSession('s1', 'a1', 'Fork prompt');
    });

    const sent = JSON.parse(ws.sentMessages[0]);
    expect(sent.type).toBe('fork_session');
    expect(sent.sourceThreadId).toBe('s1');
    expect(sent.activityId).toBe('a1');
    expect(sent.prompt).toBe('Fork prompt');
  });

  it('sends remove_session message', async () => {
    const { result } = renderHook(() => useWebSocket('ws://localhost:3001/ws'));

    await vi.waitFor(() => expect(MockWebSocket.instances.length).toBe(1));
    const ws = MockWebSocket.instances[0];

    act(() => {
      result.current.removeSession('s1');
    });

    const sent = JSON.parse(ws.sentMessages[0]);
    expect(sent.type).toBe('remove_session');
    expect(sent.threadId).toBe('s1');
  });
});
