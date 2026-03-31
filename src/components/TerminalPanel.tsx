import { useEffect, useRef, useState } from 'react';
import type { Activity } from '../types/session';

const typeColors: Record<string, string> = {
  prompt: '#6366f1',
  thinking: '#a855f7',
  tool_call: '#3b82f6',
  tool_result: '#10b981',
  response: '#22c55e',
  error: '#ef4444',
};

const typePrefix: Record<string, string> = {
  prompt: '$ ',
  thinking: '# ',
  tool_call: '> ',
  tool_result: '  ',
  response: '',
  error: '! ',
};

interface TerminalPanelProps {
  activities: Activity[];
  onSendMessage: (message: string) => void;
  onClose: () => void;
}

export default function TerminalPanel({ activities, onSendMessage, onClose }: TerminalPanelProps) {
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [input, setInput] = useState('');

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activities.length]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (input.trim()) {
      onSendMessage(input.trim());
      setInput('');
    }
  };

  return (
    <div className="terminal-panel">
      <div className="terminal-header">
        <span className="terminal-title">Thread History</span>
        <button className="terminal-close" onClick={onClose}>✕</button>
      </div>
      <div className="terminal-body">
        {activities.map((a) => (
          <div key={a.id} className="terminal-entry">
            <span className="terminal-label" style={{ color: typeColors[a.type] ?? '#94a3b8' }}>
              {typePrefix[a.type] ?? ''}{a.label}
              {a.toolName && a.type === 'tool_call' ? ` (${a.toolName})` : ''}
            </span>
            <pre className="terminal-content">
              {a.fullDetail ?? a.detail ?? ''}
            </pre>
          </div>
        ))}
        <div ref={bottomRef} />
      </div>
      <form className="terminal-prompt" onSubmit={handleSubmit}>
        <span className="terminal-prompt-prefix">$</span>
        <input
          ref={inputRef}
          className="terminal-prompt-input"
          type="text"
          placeholder="Send a message..."
          value={input}
          onChange={(e) => setInput(e.target.value)}
        />
      </form>
    </div>
  );
}
