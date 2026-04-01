import { useState, useCallback, useRef, useEffect } from 'react';
import type { AgentSession } from '../types/session';
import SessionPanel from './SessionPanel';
import DirPicker from './DirPicker';

interface DashboardProps {
  sessions: AgentSession[];
  isConnected: boolean;
  onCreateSession: (name: string, prompt: string, cwd?: string) => void;
  onSendMessage: (threadId: string, prompt: string) => void;
  onFork: (sourceThreadId: string, activityId: string, prompt: string) => void;
  onRemoveSession: (threadId: string) => void;
}

export default function Dashboard({
  sessions,
  isConnected,
  onCreateSession,
  onSendMessage,
  onFork,
  onRemoveSession,
}: DashboardProps) {
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  // Auto-select new sessions as they appear
  useEffect(() => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const s of sessions) {
        next.add(s.id);
      }
      return next;
    });
  }, [sessions]);

  const toggleSession = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const handleFork = useCallback(
    (sessionId: string, activityId: string, message: string) => {
      onFork(sessionId, activityId, message);
    },
    [onFork]
  );

  const handleSendMessage = useCallback(
    (sessionId: string, message: string) => {
      onSendMessage(sessionId, message);
    },
    [onSendMessage]
  );

  const handleRemove = useCallback(
    (sessionId: string) => {
      onRemoveSession(sessionId);
      setSelectedIds((prev) => {
        const next = new Set(prev);
        next.delete(sessionId);
        return next;
      });
    },
    [onRemoveSession]
  );

  const [showNewForm, setShowNewForm] = useState(false);
  const [newName, setNewName] = useState('');
  const [newMessage, setNewMessage] = useState('');
  const [newCwd, setNewCwd] = useState('');
  const [showDirPicker, setShowDirPicker] = useState(false);
  const nameInputRef = useRef<HTMLInputElement>(null);

  const openNewForm = () => {
    setShowNewForm(true);
    setTimeout(() => nameInputRef.current?.focus(), 0);
  };

  const submitNewSession = () => {
    if (newName.trim() && newMessage.trim()) {
      onCreateSession(newName.trim(), newMessage.trim(), newCwd.trim() || undefined);
      setNewName('');
      setNewMessage('');
      setNewCwd('');
      setShowNewForm(false);
    }
  };

  const cancelNewForm = () => {
    setNewName('');
    setNewMessage('');
    setNewCwd('');
    setShowNewForm(false);
  };

  const visibleSessions = sessions.filter((s) => selectedIds.has(s.id));

  return (
    <div className="dashboard">
      <header className="dashboard-header">
        <h1 className="dashboard-title">Agora</h1>
        <span className="dashboard-subtitle">Claude Code Session Tracker</span>
        <span className={`connection-status ${isConnected ? 'connected' : 'disconnected'}`}>
          {isConnected ? 'Connected' : 'Disconnected'}
        </span>
      </header>

      <div className="session-selector">
        {sessions.map((session) => (
          <button
            key={session.id}
            className={`session-tab ${selectedIds.has(session.id) ? 'active' : ''} ${session.forkedFrom ? 'forked' : ''}`}
            onClick={() => toggleSession(session.id)}
          >
            <span
              className="tab-dot"
              style={{
                backgroundColor:
                  session.status === 'active'
                    ? '#22c55e'
                    : session.status === 'completed'
                    ? '#6366f1'
                    : session.status === 'error'
                    ? '#ef4444'
                    : '#eab308',
              }}
            />
            {session.forkedFrom && <span className="tab-fork-icon">⑂</span>}
            {session.name}
            <span
              className="tab-remove"
              onClick={(e) => {
                e.stopPropagation();
                handleRemove(session.id);
              }}
            >
              ✕
            </span>
          </button>
        ))}
        <button className="session-tab add-session-btn" onClick={openNewForm}>
          +
        </button>
      </div>

      {showNewForm && (
        <div className="new-session-form">
          <input
            ref={nameInputRef}
            className="new-session-input"
            type="text"
            placeholder="Session name"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') cancelNewForm();
            }}
          />
          <button
            className="new-session-cwd-btn"
            type="button"
            onClick={() => setShowDirPicker(true)}
            title={newCwd || 'Default working directory'}
          >
            <span className="cwd-btn-icon">📁</span>
            {newCwd ? newCwd.split('/').pop() : 'cwd'}
          </button>
          <input
            className="new-session-input new-session-message"
            type="text"
            placeholder="Initial prompt"
            value={newMessage}
            onChange={(e) => setNewMessage(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') submitNewSession();
              if (e.key === 'Escape') cancelNewForm();
            }}
          />
          <button
            className="new-session-submit"
            onClick={submitNewSession}
            disabled={!newName.trim() || !newMessage.trim()}
          >
            Create
          </button>
          <button className="new-session-cancel" onClick={cancelNewForm}>
            Cancel
          </button>
        </div>
      )}

      {showDirPicker && (
        <DirPicker
          value={newCwd}
          onSelect={setNewCwd}
          onClose={() => setShowDirPicker(false)}
        />
      )}

      <div
        className="sessions-grid"
        style={{
          gridTemplateColumns: visibleSessions.length > 0
            ? `repeat(${Math.min(visibleSessions.length, 3)}, 1fr)`
            : '1fr',
        }}
      >
        {visibleSessions.length === 0 && (
          <div className="empty-state">
            {isConnected
              ? 'No sessions yet. Click + to create one.'
              : 'Connecting to server...'}
          </div>
        )}
        {visibleSessions.map((session) => (
          <SessionPanel
            key={session.id}
            session={session}
            onFork={handleFork}
            onSendMessage={handleSendMessage}
            onRemove={handleRemove}
          />
        ))}
      </div>
    </div>
  );
}
