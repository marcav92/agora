import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import DetailPanel from '../components/DetailPanel';
import TerminalPanel from '../components/TerminalPanel';
import type { Activity } from '../types/session';

describe('DetailPanel', () => {
  it('renders label and content', () => {
    render(
      <DetailPanel label="Response" content="Full response text here" onClose={() => {}} />
    );

    expect(screen.getByText('Response')).toBeInTheDocument();
    expect(screen.getByText('Full response text here')).toBeInTheDocument();
  });

  it('renders close button', () => {
    render(
      <DetailPanel label="Test" content="Content" onClose={() => {}} />
    );

    expect(screen.getByText('✕')).toBeInTheDocument();
  });
});

describe('TerminalPanel', () => {
  const activities: Activity[] = [
    { id: '1', type: 'prompt', timestamp: '2026-01-01T00:00:00Z', label: 'User Prompt', detail: 'Hello world' },
    { id: '2', type: 'thinking', timestamp: '2026-01-01T00:00:01Z', label: 'Thinking', detail: 'Processing...' },
    { id: '3', type: 'tool_call', timestamp: '2026-01-01T00:00:02Z', label: 'Read', toolName: 'Read', detail: '/src/index.ts' },
    { id: '4', type: 'response', timestamp: '2026-01-01T00:00:03Z', label: 'Response', detail: 'Short response', fullDetail: 'This is the full response text that is much longer' },
    { id: '5', type: 'error', timestamp: '2026-01-01T00:00:04Z', label: 'Error', detail: 'Something failed' },
  ];

  it('renders all activities', () => {
    render(<TerminalPanel activities={activities} onSendMessage={() => {}} onClose={() => {}} />);

    expect(screen.getByText('Thread History')).toBeInTheDocument();
    expect(screen.getByText('Hello world')).toBeInTheDocument();
    expect(screen.getByText('Processing...')).toBeInTheDocument();
    expect(screen.getByText('/src/index.ts')).toBeInTheDocument();
    expect(screen.getByText('Something failed')).toBeInTheDocument();
  });

  it('shows fullDetail when available instead of detail', () => {
    render(<TerminalPanel activities={activities} onSendMessage={() => {}} onClose={() => {}} />);

    expect(screen.getByText('This is the full response text that is much longer')).toBeInTheDocument();
  });

  it('renders labels with correct text', () => {
    render(<TerminalPanel activities={activities} onSendMessage={() => {}} onClose={() => {}} />);

    // Labels include type prefixes as sibling text nodes, so use container queries
    const entries = document.querySelectorAll('.terminal-label');
    const labels = Array.from(entries).map(el => el.textContent);
    expect(labels).toContainEqual(expect.stringContaining('User Prompt'));
    expect(labels).toContainEqual(expect.stringContaining('Thinking'));
    expect(labels).toContainEqual(expect.stringContaining('Read'));
    expect(labels).toContainEqual(expect.stringContaining('Response'));
    expect(labels).toContainEqual(expect.stringContaining('Error'));
  });

  it('renders close button', () => {
    render(<TerminalPanel activities={activities} onSendMessage={() => {}} onClose={() => {}} />);

    expect(screen.getByText('✕')).toBeInTheDocument();
  });

  it('renders empty state with no activities', () => {
    render(<TerminalPanel activities={[]} onClose={() => {}} />);

    expect(screen.getByText('Thread History')).toBeInTheDocument();
  });
});
