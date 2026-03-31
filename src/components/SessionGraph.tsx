import { useMemo, useCallback, useRef, useEffect } from 'react';
import {
  ReactFlow,
  Background,
  Controls,
  useReactFlow,
  ReactFlowProvider,
  type Node,
  type Edge,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import type { AgentSession } from '../types/session';
import ActivityNode from './ActivityNode';
import ForkOriginNode from './ForkOriginNode';

const nodeTypes = { activity: ActivityNode, forkOrigin: ForkOriginNode };

const NODE_WIDTH = 280;
const NODE_GAP = 40;
const SNAP_BACK_DELAY = 25_000;

function estimateNodeHeight(hasDetail: boolean, isLast = false): number {
  let h = hasDetail ? 72 : 44;
  h += 30; // fork button
  if (isLast) h += 40; // send message form
  return h;
}

interface InnerGraphProps {
  nodes: Node[];
  edges: Edge[];
}

function InnerGraph({ nodes, edges }: InnerGraphProps) {
  const { setViewport } = useReactFlow();
  const snapBackTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const initialized = useRef(false);
  const nodeCount = nodes.length;

  const focusLatest = useCallback((animated = true) => {
    if (nodes.length === 0) return;

    const lastNode = nodes[nodes.length - 1];
    const containerHeight = containerRef.current?.clientHeight ?? 500;
    const containerWidth = containerRef.current?.clientWidth ?? 400;
    const nodeHeight = estimateNodeHeight(!!lastNode.data?.detail, true);

    const zoom = 1;
    const x = (containerWidth / 2) - ((lastNode.position.x + NODE_WIDTH / 2) * zoom);
    const y = (containerHeight / 2) - ((lastNode.position.y + nodeHeight / 2) * zoom);

    setViewport({ x, y, zoom }, { duration: animated ? 600 : 0 });
  }, [nodes, setViewport]);

  // On React Flow init, immediately center on latest node (no animation)
  const onInit = useCallback(() => {
    initialized.current = true;
    setTimeout(() => focusLatest(false), 50);
  }, [focusLatest]);

  // Every time node count changes, recenter on the latest node
  useEffect(() => {
    if (!initialized.current) return;
    const t = setTimeout(() => focusLatest(true), 50);
    return () => clearTimeout(t);
  }, [nodeCount, focusLatest]);

  const scheduleSnapBack = useCallback(() => {
    if (snapBackTimer.current) {
      clearTimeout(snapBackTimer.current);
    }
    snapBackTimer.current = setTimeout(() => {
      focusLatest(true);
      snapBackTimer.current = null;
    }, SNAP_BACK_DELAY);
  }, [focusLatest]);

  useEffect(() => {
    return () => {
      if (snapBackTimer.current) {
        clearTimeout(snapBackTimer.current);
      }
    };
  }, []);

  const onMoveEnd = useCallback(() => {
    scheduleSnapBack();
  }, [scheduleSnapBack]);

  return (
    <div className="session-graph" ref={containerRef}>
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        minZoom={0.3}
        maxZoom={1.5}
        proOptions={{ hideAttribution: true }}
        nodesDraggable={false}
        nodesConnectable={false}
        elementsSelectable={false}
        panOnScroll
        zoomOnScroll={false}
        onInit={onInit}
        onMoveEnd={onMoveEnd}
      >
        <Background color="#334155" gap={20} size={1} />
        <Controls showInteractive={false} />
      </ReactFlow>
      <button
        className="recenter-btn"
        onClick={() => focusLatest(true)}
        title="Recenter on latest"
      >
        ⎯⊙
      </button>
    </div>
  );
}

interface SessionGraphProps {
  session: AgentSession;
  onFork: (activityId: string, message: string) => void;
  onSendMessage: (message: string) => void;
  onShowDetail: (label: string, content: string) => void;
}

export default function SessionGraph({ session, onFork, onSendMessage, onShowDetail }: SessionGraphProps) {
  const { nodes, edges } = useMemo(() => {
    const nodes: Node[] = [];
    const edges: Edge[] = [];
    let y = 40;

    // If forked, add a fork origin indicator as the first node
    const forkOriginId = `${session.id}-fork-origin`;
    if (session.forkedFrom) {
      nodes.push({
        id: forkOriginId,
        type: 'forkOrigin',
        position: { x: 40, y },
        data: { sessionName: session.forkedFrom.sessionName },
        style: { width: NODE_WIDTH },
      });
      y += 52 + NODE_GAP;
    }

    const lastIndex = session.activities.length - 1;

    session.activities.forEach((activity, i) => {
      const isLast = i === lastIndex;
      const height = estimateNodeHeight(!!activity.detail, isLast);

      nodes.push({
        id: activity.id,
        type: 'activity',
        position: { x: 40, y },
        data: {
          label: activity.label,
          activityType: activity.type,
          detail: activity.detail,
          fullDetail: activity.fullDetail,
          toolName: activity.toolName,
          durationMs: activity.durationMs,
          activityId: activity.id,
          isLast,
          onFork,
          onSendMessage: isLast ? onSendMessage : undefined,
          onShowDetail: activity.fullDetail ? onShowDetail : undefined,
        },
        style: { width: NODE_WIDTH },
      });

      if (i === 0 && session.forkedFrom) {
        edges.push({
          id: `e-fork-origin-${activity.id}`,
          source: forkOriginId,
          target: activity.id,
          type: 'smoothstep',
          style: { stroke: '#6366f1', strokeWidth: 2, strokeDasharray: '6 3' },
        });
      } else if (i > 0) {
        edges.push({
          id: `e-${session.activities[i - 1].id}-${activity.id}`,
          source: session.activities[i - 1].id,
          target: activity.id,
          type: 'smoothstep',
          animated: isLast && session.status === 'active',
          style: { stroke: '#475569', strokeWidth: 2 },
        });
      }

      y += height + NODE_GAP;
    });

    return { nodes, edges };
  }, [session, onFork, onSendMessage, onShowDetail]);

  return (
    <ReactFlowProvider>
      <InnerGraph nodes={nodes} edges={edges} />
    </ReactFlowProvider>
  );
}
