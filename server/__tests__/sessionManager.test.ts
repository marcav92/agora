import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { ServerMessage } from '../wsProtocol.js';

// Mock the SDK before importing sessionManager
vi.mock('@anthropic-ai/claude-agent-sdk', () => ({
  query: vi.fn(),
}));

import { SessionManager } from '../sessionManager.js';
import { query } from '@anthropic-ai/claude-agent-sdk';

const mockedQuery = vi.mocked(query);

function makeAsyncGenerator(messages: any[]): any {
  return (async function* () {
    for (const msg of messages) {
      yield msg;
    }
  })();
}

describe('SessionManager', () => {
  let manager: SessionManager;
  let broadcast: ReturnType<typeof vi.fn>;
  let broadcastMessages: ServerMessage[];

  beforeEach(() => {
    vi.clearAllMocks();
    broadcastMessages = [];
    broadcast = vi.fn((msg: ServerMessage) => {
      broadcastMessages.push(msg);
    });
    manager = new SessionManager(broadcast, '/test/cwd');
  });

  describe('getAllSessions', () => {
    it('returns empty array initially', () => {
      expect(manager.getAllSessions()).toEqual([]);
    });
  });

  describe('createSession', () => {
    it('creates a session with initial prompt activity', async () => {
      mockedQuery.mockReturnValue(makeAsyncGenerator([
        { type: 'system', subtype: 'init', session_id: 'sdk-sess-1' },
      ]));

      const session = await manager.createSession('Test Session', 'Hello');

      expect(session.name).toBe('Test Session');
      expect(session.status).toBe('active');
      expect(session.activities).toHaveLength(1);
      expect(session.activities[0].type).toBe('prompt');
      expect(session.activities[0].detail).toBe('Hello');
    });

    it('calls SDK query with correct prompt', async () => {
      mockedQuery.mockReturnValue(makeAsyncGenerator([]));

      await manager.createSession('Test', 'My prompt');

      expect(mockedQuery).toHaveBeenCalledWith({
        prompt: 'My prompt',
        options: expect.objectContaining({
          cwd: '/test/cwd',
          maxTurns: 50,
        }),
      });
    });

    it('uses custom cwd when provided', async () => {
      mockedQuery.mockReturnValue(makeAsyncGenerator([]));

      await manager.createSession('Test', 'prompt', '/custom/path');

      expect(mockedQuery).toHaveBeenCalledWith({
        prompt: 'prompt',
        options: expect.objectContaining({
          cwd: '/custom/path',
        }),
      });
    });

    it('broadcasts activities as they arrive from SDK', async () => {
      mockedQuery.mockReturnValue(makeAsyncGenerator([
        { type: 'system', subtype: 'init', session_id: 'sdk-1' },
        {
          type: 'assistant',
          message: { content: [{ type: 'text', text: 'Hello!' }] },
          parent_tool_use_id: null,
          uuid: 'msg-1',
          session_id: 'sdk-1',
        },
      ]));

      await manager.createSession('Test', 'Hi');

      // Wait for async runQuery to complete
      await vi.waitFor(() => {
        const activityMsgs = broadcastMessages.filter(m => m.type === 'activity_added');
        expect(activityMsgs.length).toBeGreaterThanOrEqual(1);
      });

      const activityMsgs = broadcastMessages.filter(m => m.type === 'activity_added');
      const responseActivity = activityMsgs.find(
        m => m.type === 'activity_added' && m.activity.type === 'response'
      );
      expect(responseActivity).toBeDefined();
    });

    it('adds session to getAllSessions', async () => {
      mockedQuery.mockReturnValue(makeAsyncGenerator([]));

      await manager.createSession('A', 'hello');
      const sessions = manager.getAllSessions();

      expect(sessions).toHaveLength(1);
      expect(sessions[0].name).toBe('A');
    });
  });

  describe('sendMessage', () => {
    it('throws if session not found', async () => {
      await expect(manager.sendMessage('nonexistent', 'hi')).rejects.toThrow('not found');
    });

    it('adds a prompt activity and broadcasts it', async () => {
      // Create a session first
      mockedQuery.mockReturnValue(makeAsyncGenerator([
        { type: 'system', subtype: 'init', session_id: 'sdk-1' },
      ]));
      const session = await manager.createSession('Test', 'first');

      // Wait for SDK session ID to be captured
      await vi.waitFor(() => {
        const sessions = manager.getAllSessions();
        expect(sessions[0].status).not.toBe('active');
      });

      // Now send a message
      mockedQuery.mockReturnValue(makeAsyncGenerator([]));
      await manager.sendMessage(session.id, 'second message');

      const promptMsgs = broadcastMessages.filter(
        m => m.type === 'activity_added' && m.activity.type === 'prompt' && m.activity.detail === 'second message'
      );
      expect(promptMsgs).toHaveLength(1);
    });
  });

  describe('removeSession', () => {
    it('removes session and broadcasts removal', async () => {
      mockedQuery.mockReturnValue(makeAsyncGenerator([]));
      const session = await manager.createSession('Test', 'hello');

      manager.removeSession(session.id);

      expect(manager.getAllSessions()).toHaveLength(0);
      const removeMsgs = broadcastMessages.filter(m => m.type === 'session_removed');
      expect(removeMsgs).toHaveLength(1);
    });

    it('does nothing for nonexistent session', () => {
      manager.removeSession('nonexistent');
      expect(broadcastMessages.filter(m => m.type === 'session_removed')).toHaveLength(0);
    });
  });

  describe('forkSessionFrom', () => {
    it('creates a fork with context summary in prompt', async () => {
      // Create parent session with activities
      mockedQuery.mockReturnValue(makeAsyncGenerator([
        { type: 'system', subtype: 'init', session_id: 'sdk-parent' },
        {
          type: 'assistant',
          message: { content: [{ type: 'text', text: 'Costa Rica is beautiful' }] },
          parent_tool_use_id: null,
          uuid: 'msg-cr',
          session_id: 'sdk-parent',
        },
      ]));
      const parent = await manager.createSession('Countries', 'Tell me about Costa Rica');

      // Wait for completion
      await vi.waitFor(() => {
        const sessions = manager.getAllSessions();
        expect(sessions[0].activities.length).toBeGreaterThan(1);
      });

      // Find the response activity
      const parentNow = manager.getAllSessions()[0];
      const responseActivity = parentNow.activities.find(a => a.type === 'response');
      expect(responseActivity).toBeDefined();

      // Fork from the response
      mockedQuery.mockReturnValue(makeAsyncGenerator([]));
      const fork = await manager.forkSessionFrom(parent.id, responseActivity!.id, 'Tell me about food');

      expect(fork.name).toBe('Fork: Countries');
      expect(fork.forkedFrom).toBeDefined();
      expect(fork.forkedFrom!.sessionId).toBe(parent.id);
      expect(fork.forkedFrom!.sessionName).toBe('Countries');

      // Check that the SDK was called with a context-enriched prompt
      const lastCall = mockedQuery.mock.calls[mockedQuery.mock.calls.length - 1];
      const forkPrompt = lastCall[0].prompt as string;
      expect(forkPrompt).toContain('Costa Rica');
      expect(forkPrompt).toContain('Tell me about food');
    });

    it('throws if source session not found', async () => {
      await expect(
        manager.forkSessionFrom('nonexistent', 'act-1', 'fork prompt')
      ).rejects.toThrow('not found');
    });

    it('creates fork with forkedFrom metadata', async () => {
      mockedQuery.mockReturnValue(makeAsyncGenerator([
        { type: 'system', subtype: 'init', session_id: 'sdk-p' },
      ]));
      const parent = await manager.createSession('Parent', 'hello');

      await vi.waitFor(() => {
        expect(manager.getAllSessions()[0].status).not.toBe('active');
      });

      mockedQuery.mockReturnValue(makeAsyncGenerator([]));
      const fork = await manager.forkSessionFrom(parent.id, parent.activities[0].id, 'fork it');

      expect(fork.forkedFrom).toEqual({
        sessionId: parent.id,
        sessionName: 'Parent',
        activityId: parent.activities[0].id,
      });
    });
  });

  describe('buildContextSummary (via fork)', () => {
    it('includes only activities up to fork point', async () => {
      // Simulate a session with multiple exchanges
      mockedQuery
        .mockReturnValueOnce(makeAsyncGenerator([
          { type: 'system', subtype: 'init', session_id: 'sdk-1' },
          {
            type: 'assistant',
            message: { content: [{ type: 'text', text: 'About Costa Rica' }] },
            parent_tool_use_id: null,
            uuid: 'msg-1',
            session_id: 'sdk-1',
          },
        ]));

      const parent = await manager.createSession('Test', 'Costa Rica');

      await vi.waitFor(() => {
        expect(manager.getAllSessions()[0].activities.length).toBeGreaterThan(1);
      });

      // Get the first response activity (Costa Rica)
      const crActivity = manager.getAllSessions()[0].activities.find(a => a.type === 'response');

      // Fork from it — the fork prompt should NOT include Ecuador
      mockedQuery.mockReturnValue(makeAsyncGenerator([]));
      await manager.forkSessionFrom(parent.id, crActivity!.id, 'food here');

      const forkCall = mockedQuery.mock.calls[mockedQuery.mock.calls.length - 1];
      const prompt = forkCall[0].prompt as string;

      expect(prompt).toContain('Costa Rica');
      expect(prompt).not.toContain('Ecuador');
    });
  });
});
