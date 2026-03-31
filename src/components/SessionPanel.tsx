import { useState, useCallback } from 'react';
import type { AgentSession } from '../types/session';
import SessionGraph from './SessionGraph';
import DetailPanel from './DetailPanel';
import TerminalPanel from './TerminalPanel';

const statusColors: Record<AgentSession['status'], string> = {
  active: '#22c55e',
  idle: '#eab308',
  completed: '#6366f1',
  error: '#ef4444',
};

interface SessionPanelProps {
  session: AgentSession;
  onFork: (sessionId: string, activityId: string, message: string) => void;
  onSendMessage: (sessionId: string, message: string) => void;
  onRemove?: (sessionId: string) => void;
}

export default function SessionPanel({ session, onFork, onSendMessage, onRemove }: SessionPanelProps) {
  const [detail, setDetail] = useState<{ label: string; content: string } | null>(null);
  const [showTerminal, setShowTerminal] = useState(false);

  const elapsed = session.activities.length > 0
    ? Math.round(
        (new Date(session.activities[session.activities.length - 1].timestamp).getTime() -
          new Date(session.activities[0].timestamp).getTime()) /
          1000
      )
    : 0;

  const handleFork = (activityId: string, message: string) => onFork(session.id, activityId, message);
  const handleSendMessage = (message: string) => onSendMessage(session.id, message);
  const handleShowDetail = useCallback((label: string, content: string) => {
    setDetail({ label, content });
  }, []);

  return (
    <div className={`session-panel ${showTerminal ? 'with-terminal' : ''}`}>
      <div className="session-header">
        <div className="session-title-row">
          <span
            className="status-dot"
            style={{ backgroundColor: statusColors[session.status] }}
          />
          <h2 className="session-name">{session.name}</h2>
          <button
            className={`terminal-toggle ${showTerminal ? 'active' : ''}`}
            onClick={() => setShowTerminal((v) => !v)}
            title="Toggle thread history"
          >
            &gt;_
          </button>
          <span className="session-status">{session.status}</span>
          {onRemove && (
            <button
              className="remove-fork-btn"
              onClick={() => onRemove(session.id)}
              title="Remove session"
            >
              ✕
            </button>
          )}
        </div>
        <div className="session-meta">
          <span>{session.activities.length} activities</span>
          <span>{elapsed}s elapsed</span>
          {session.forkedFrom && (
            <span className="fork-badge">
              forked from {session.forkedFrom.sessionName}
            </span>
          )}
        </div>
      </div>
      <div className="session-body">
        <SessionGraph
          session={session}
          onFork={handleFork}
          onSendMessage={handleSendMessage}
          onShowDetail={handleShowDetail}
        />
        {showTerminal && (
          <TerminalPanel
            activities={session.activities}
            onSendMessage={handleSendMessage}
            onClose={() => setShowTerminal(false)}
          />
        )}
      </div>
      {detail && (
        <DetailPanel
          label={detail.label}
          content={detail.content}
          onClose={() => setDetail(null)}
        />
      )}
    </div>
  );
}
