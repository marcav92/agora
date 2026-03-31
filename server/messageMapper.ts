import type { Activity, ToolName } from '../src/types/session.js';
import type { SDKMessage } from '@anthropic-ai/claude-agent-sdk';

const TOOL_NAME_MAP: Record<string, ToolName> = {
  Read: 'Read',
  FileRead: 'Read',
  Write: 'Write',
  FileWrite: 'Write',
  Edit: 'Edit',
  FileEdit: 'Edit',
  Bash: 'Bash',
  Grep: 'Grep',
  Glob: 'Glob',
  Agent: 'Agent',
  WebSearch: 'WebSearch',
  WebFetch: 'WebFetch',
};

let counter = 0;

function makeActivity(
  threadId: string,
  base: Omit<Activity, 'id'>,
  fullText?: string,
): Activity {
  const activity: Activity = {
    ...base,
    id: `${threadId}-${++counter}`,
  };
  if (fullText && fullText.length > 120) {
    activity.detail = truncate(fullText, 120);
    activity.fullDetail = fullText;
  } else if (fullText) {
    activity.detail = fullText;
  }
  return activity;
}

export function mapSdkMessage(
  threadId: string,
  msg: SDKMessage,
): Activity[] {
  const activities: Activity[] = [];
  const ts = new Date().toISOString();
  const sdkMessageId = ('uuid' in msg && msg.uuid) ? String(msg.uuid) : undefined;

  if (msg.type === 'assistant' && msg.message?.content) {
    for (const block of msg.message.content) {
      if (block.type === 'thinking' && 'thinking' in block) {
        const text = block.thinking as string;
        activities.push(makeActivity(threadId, {
          type: 'thinking',
          timestamp: ts,
          label: 'Thinking',
          sdkMessageId,
        }, text));
      } else if (block.type === 'text') {
        activities.push(makeActivity(threadId, {
          type: 'response',
          timestamp: ts,
          label: 'Response',
          sdkMessageId,
        }, block.text));
      } else if (block.type === 'tool_use') {
        const toolName = TOOL_NAME_MAP[block.name] ?? undefined;
        const fullText = formatToolInput(block.name, block.input as Record<string, unknown>);
        activities.push(makeActivity(threadId, {
          type: 'tool_call',
          timestamp: ts,
          label: toolName ?? block.name,
          toolName,
          sdkMessageId,
        }, fullText));
      }
    }
  }

  if (msg.type === 'result') {
    const subtype = (msg as { subtype?: string }).subtype;
    if (subtype === 'success') {
      const result = (msg as { result?: string }).result;
      if (result) {
        activities.push(makeActivity(threadId, {
          type: 'response',
          timestamp: ts,
          label: 'Result',
          sdkMessageId,
        }, result));
      }
    } else {
      const errorMsg = (msg as { error?: string }).error;
      activities.push(makeActivity(threadId, {
        type: 'error',
        timestamp: ts,
        label: 'Error',
        sdkMessageId,
      }, errorMsg ?? 'Unknown error'));
    }
  }

  return activities;
}

function formatToolInput(toolName: string, input: Record<string, unknown>): string {
  if (!input) return toolName;
  if (input.file_path) return String(input.file_path);
  if (input.command) return String(input.command);
  if (input.pattern) return String(input.pattern);
  if (input.prompt) return String(input.prompt);
  const keys = Object.keys(input);
  if (keys.length > 0) return JSON.stringify(input, null, 2);
  return toolName;
}

function truncate(str: string, max: number): string {
  if (str.length <= max) return str;
  return str.slice(0, max - 3) + '...';
}
