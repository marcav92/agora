import { memo, useState, useRef, useEffect } from 'react';
import { Handle, Position, type NodeProps } from '@xyflow/react';
import type { ActivityType, ToolName } from '../types/session';

interface ActivityNodeData {
  label: string;
  activityType: ActivityType;
  detail?: string;
  fullDetail?: string;
  toolName?: ToolName;
  durationMs?: number;
  onFork?: (activityId: string, message: string) => void;
  onSendMessage?: (message: string) => void;
  onShowDetail?: (label: string, content: string) => void;
  activityId: string;
  isLast?: boolean;
  isActive?: boolean;
  [key: string]: unknown;
}

const typeColors: Record<ActivityType, string> = {
  prompt: '#6366f1',
  thinking: '#a855f7',
  tool_call: '#3b82f6',
  tool_result: '#10b981',
  response: '#22c55e',
  error: '#ef4444',
};

const toolIcons: Record<ToolName, string> = {
  Read: '📖',
  Write: '✏️',
  Edit: '🔧',
  Bash: '⚡',
  Grep: '🔍',
  Glob: '📂',
  Agent: '🤖',
  WebSearch: '🌐',
  WebFetch: '🌐',
};

const typeIcons: Record<ActivityType, string> = {
  prompt: '💬',
  thinking: '🧠',
  tool_call: '🔧',
  tool_result: '✅',
  response: '📤',
  error: '❌',
};

function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

function ActivityNode({ data }: NodeProps) {
  const nodeData = data as unknown as ActivityNodeData;
  const color = typeColors[nodeData.activityType];
  const icon = nodeData.toolName
    ? toolIcons[nodeData.toolName]
    : typeIcons[nodeData.activityType];

  const [hovered, setHovered] = useState(false);
  const [forkPrompting, setForkPrompting] = useState(false);
  const [forkMessage, setForkMessage] = useState('');
  const forkInputRef = useRef<HTMLTextAreaElement>(null);

  const [sendMessage, setSendMessage] = useState('');
  const sendInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (forkPrompting && forkInputRef.current) {
      forkInputRef.current.focus();
    }
  }, [forkPrompting]);

  // Fork handlers
  const handleForkClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    setForkPrompting(true);
  };

  const handleForkSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (forkMessage.trim()) {
      nodeData.onFork?.(nodeData.activityId, forkMessage.trim());
      setForkMessage('');
      setForkPrompting(false);
    }
  };

  const handleForkKeyDown = (e: React.KeyboardEvent) => {
    e.stopPropagation();
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleForkSubmit(e);
    }
    if (e.key === 'Escape') {
      setForkPrompting(false);
      setForkMessage('');
    }
  };

  const handleForkCancel = (e: React.MouseEvent) => {
    e.stopPropagation();
    setForkPrompting(false);
    setForkMessage('');
  };

  // Send message handler
  const handleSendSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (sendMessage.trim()) {
      nodeData.onSendMessage?.(sendMessage.trim());
      setSendMessage('');
    }
  };

  const handleSendKeyDown = (e: React.KeyboardEvent) => {
    e.stopPropagation();
    if (e.key === 'Enter') {
      e.preventDefault();
      handleSendSubmit(e);
    }
  };

  return (
    <div
      className={`activity-node ${nodeData.isActive ? 'node-pulsing' : ''}`}
      style={{ borderLeftColor: color }}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      <Handle type="target" position={Position.Top} className="node-handle" />
      <div className="node-header">
        <span className="node-icon">{icon}</span>
        <span className="node-label">{nodeData.label}</span>
        {nodeData.durationMs != null && (
          <span className="node-duration">{formatDuration(nodeData.durationMs)}</span>
        )}
      </div>
      {nodeData.detail && (
        <div
          className={`node-detail ${nodeData.fullDetail ? 'node-detail-expandable' : ''}`}
          onClick={nodeData.fullDetail ? (e) => {
            e.stopPropagation();
            nodeData.onShowDetail?.(nodeData.label, nodeData.fullDetail!);
          } : undefined}
        >
          {nodeData.detail}
          {nodeData.fullDetail && <span className="node-detail-more"> [more]</span>}
        </div>
      )}

      {forkPrompting ? (
        <form className="fork-prompt" onSubmit={handleForkSubmit} onClick={(e) => e.stopPropagation()}>
          <textarea
            ref={forkInputRef}
            className="fork-prompt-input"
            placeholder="What should the fork do?"
            value={forkMessage}
            onChange={(e) => setForkMessage(e.target.value)}
            onKeyDown={handleForkKeyDown}
            rows={2}
          />
          <div className="fork-prompt-actions">
            <button type="button" className="fork-prompt-cancel" onClick={handleForkCancel}>
              Cancel
            </button>
            <button type="submit" className="fork-prompt-submit" disabled={!forkMessage.trim()}>
              Fork
            </button>
          </div>
        </form>
      ) : (
        <button
          className="fork-btn"
          onClick={handleForkClick}
          style={{
            opacity: hovered ? 1 : 0,
            pointerEvents: hovered ? 'auto' : 'none',
          }}
        >
          Fork from here
        </button>
      )}

      {nodeData.isLast && (
        <form className="send-message-form" onSubmit={handleSendSubmit} onClick={(e) => e.stopPropagation()}>
          <input
            ref={sendInputRef}
            className="send-message-input"
            type="text"
            placeholder="Send a message..."
            value={sendMessage}
            onChange={(e) => setSendMessage(e.target.value)}
            onKeyDown={handleSendKeyDown}
          />
          <button type="submit" className="send-message-btn" disabled={!sendMessage.trim()}>
            Send
          </button>
        </form>
      )}

      <Handle type="source" position={Position.Bottom} className="node-handle" />
    </div>
  );
}

export default memo(ActivityNode);
