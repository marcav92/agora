import { describe, it, expect } from 'vitest';
import { mapSdkMessage } from '../messageMapper.js';

function makeAssistantMsg(content: any[], uuid = 'test-uuid') {
  return {
    type: 'assistant' as const,
    message: { content },
    parent_tool_use_id: null,
    uuid,
    session_id: 'sess-1',
  };
}

describe('mapSdkMessage', () => {
  describe('assistant messages', () => {
    it('maps a text block to a response activity', () => {
      const msg = makeAssistantMsg([{ type: 'text', text: 'Hello world' }]);
      const activities = mapSdkMessage('t1', msg as any);

      expect(activities).toHaveLength(1);
      expect(activities[0].type).toBe('response');
      expect(activities[0].label).toBe('Response');
      expect(activities[0].detail).toBe('Hello world');
      expect(activities[0].sdkMessageId).toBe('test-uuid');
    });

    it('maps a thinking block to a thinking activity', () => {
      const msg = makeAssistantMsg([{ type: 'thinking', thinking: 'Let me think...' }]);
      const activities = mapSdkMessage('t1', msg as any);

      expect(activities).toHaveLength(1);
      expect(activities[0].type).toBe('thinking');
      expect(activities[0].label).toBe('Thinking');
      expect(activities[0].detail).toBe('Let me think...');
    });

    it('maps a tool_use block to a tool_call activity', () => {
      const msg = makeAssistantMsg([{
        type: 'tool_use',
        name: 'Read',
        input: { file_path: '/src/index.ts' },
      }]);
      const activities = mapSdkMessage('t1', msg as any);

      expect(activities).toHaveLength(1);
      expect(activities[0].type).toBe('tool_call');
      expect(activities[0].toolName).toBe('Read');
      expect(activities[0].detail).toBe('/src/index.ts');
    });

    it('maps FileRead to Read tool name', () => {
      const msg = makeAssistantMsg([{
        type: 'tool_use',
        name: 'FileRead',
        input: { file_path: '/test.ts' },
      }]);
      const activities = mapSdkMessage('t1', msg as any);

      expect(activities[0].toolName).toBe('Read');
    });

    it('maps FileEdit to Edit tool name', () => {
      const msg = makeAssistantMsg([{
        type: 'tool_use',
        name: 'FileEdit',
        input: { file_path: '/test.ts' },
      }]);
      const activities = mapSdkMessage('t1', msg as any);

      expect(activities[0].toolName).toBe('Edit');
    });

    it('maps Bash tool_use with command detail', () => {
      const msg = makeAssistantMsg([{
        type: 'tool_use',
        name: 'Bash',
        input: { command: 'npm test' },
      }]);
      const activities = mapSdkMessage('t1', msg as any);

      expect(activities[0].toolName).toBe('Bash');
      expect(activities[0].detail).toBe('npm test');
    });

    it('maps Grep tool_use with pattern detail', () => {
      const msg = makeAssistantMsg([{
        type: 'tool_use',
        name: 'Grep',
        input: { pattern: 'TODO' },
      }]);
      const activities = mapSdkMessage('t1', msg as any);

      expect(activities[0].toolName).toBe('Grep');
      expect(activities[0].detail).toBe('TODO');
    });

    it('maps unknown tool names without toolName', () => {
      const msg = makeAssistantMsg([{
        type: 'tool_use',
        name: 'CustomTool',
        input: { foo: 'bar' },
      }]);
      const activities = mapSdkMessage('t1', msg as any);

      expect(activities[0].toolName).toBeUndefined();
      expect(activities[0].label).toBe('CustomTool');
    });

    it('maps multiple content blocks from one message', () => {
      const msg = makeAssistantMsg([
        { type: 'thinking', thinking: 'Hmm...' },
        { type: 'tool_use', name: 'Read', input: { file_path: '/a.ts' } },
        { type: 'text', text: 'Done!' },
      ]);
      const activities = mapSdkMessage('t1', msg as any);

      expect(activities).toHaveLength(3);
      expect(activities[0].type).toBe('thinking');
      expect(activities[1].type).toBe('tool_call');
      expect(activities[2].type).toBe('response');
      // All share the same sdkMessageId
      expect(activities[0].sdkMessageId).toBe('test-uuid');
      expect(activities[1].sdkMessageId).toBe('test-uuid');
      expect(activities[2].sdkMessageId).toBe('test-uuid');
    });
  });

  describe('truncation and fullDetail', () => {
    it('does not set fullDetail for short text', () => {
      const msg = makeAssistantMsg([{ type: 'text', text: 'Short' }]);
      const activities = mapSdkMessage('t1', msg as any);

      expect(activities[0].detail).toBe('Short');
      expect(activities[0].fullDetail).toBeUndefined();
    });

    it('truncates detail and sets fullDetail for long text', () => {
      const longText = 'A'.repeat(200);
      const msg = makeAssistantMsg([{ type: 'text', text: longText }]);
      const activities = mapSdkMessage('t1', msg as any);

      expect(activities[0].detail!.length).toBeLessThanOrEqual(120);
      expect(activities[0].detail!.endsWith('...')).toBe(true);
      expect(activities[0].fullDetail).toBe(longText);
    });

    it('truncates at exactly 120 chars', () => {
      const exactText = 'B'.repeat(120);
      const msg = makeAssistantMsg([{ type: 'text', text: exactText }]);
      const activities = mapSdkMessage('t1', msg as any);

      expect(activities[0].detail).toBe(exactText);
      expect(activities[0].fullDetail).toBeUndefined();
    });
  });

  describe('result messages', () => {
    it('maps a success result to a response activity', () => {
      const msg = {
        type: 'result' as const,
        subtype: 'success',
        result: 'Task completed successfully',
        uuid: 'result-uuid',
        session_id: 'sess-1',
      };
      const activities = mapSdkMessage('t1', msg as any);

      expect(activities).toHaveLength(1);
      expect(activities[0].type).toBe('response');
      expect(activities[0].label).toBe('Result');
      expect(activities[0].detail).toBe('Task completed successfully');
    });

    it('maps an error result to an error activity', () => {
      const msg = {
        type: 'result' as const,
        subtype: 'error',
        error: 'Something went wrong',
        uuid: 'err-uuid',
        session_id: 'sess-1',
      };
      const activities = mapSdkMessage('t1', msg as any);

      expect(activities).toHaveLength(1);
      expect(activities[0].type).toBe('error');
      expect(activities[0].label).toBe('Error');
      expect(activities[0].detail).toBe('Something went wrong');
    });

    it('maps error result with no message', () => {
      const msg = {
        type: 'result' as const,
        subtype: 'error',
        uuid: 'err-uuid',
        session_id: 'sess-1',
      };
      const activities = mapSdkMessage('t1', msg as any);

      expect(activities[0].detail).toBe('Unknown error');
    });

    it('skips success result with no result text', () => {
      const msg = {
        type: 'result' as const,
        subtype: 'success',
        uuid: 'res-uuid',
        session_id: 'sess-1',
      };
      const activities = mapSdkMessage('t1', msg as any);

      expect(activities).toHaveLength(0);
    });
  });

  describe('ignored message types', () => {
    it('returns empty array for system init messages', () => {
      const msg = { type: 'system', subtype: 'init', session_id: 'sess-1' };
      const activities = mapSdkMessage('t1', msg as any);
      expect(activities).toHaveLength(0);
    });

    it('returns empty array for user messages', () => {
      const msg = { type: 'user', message: {}, parent_tool_use_id: null };
      const activities = mapSdkMessage('t1', msg as any);
      expect(activities).toHaveLength(0);
    });
  });

  describe('activity IDs', () => {
    it('generates unique IDs with thread prefix', () => {
      const msg = makeAssistantMsg([
        { type: 'text', text: 'A' },
        { type: 'text', text: 'B' },
      ]);
      const activities = mapSdkMessage('mythread', msg as any);

      expect(activities[0].id).toMatch(/^mythread-\d+$/);
      expect(activities[1].id).toMatch(/^mythread-\d+$/);
      expect(activities[0].id).not.toBe(activities[1].id);
    });
  });
});
