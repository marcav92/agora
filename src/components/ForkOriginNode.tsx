import { memo } from 'react';
import { Handle, Position, type NodeProps } from '@xyflow/react';

function ForkOriginNode({ data }: NodeProps) {
  const nodeData = data as { sessionName: string; [key: string]: unknown };

  return (
    <div className="fork-origin-node">
      <div className="fork-origin-icon">⑂</div>
      <div className="fork-origin-text">
        Forked from <strong>{nodeData.sessionName}</strong>
      </div>
      <Handle type="source" position={Position.Bottom} className="node-handle" />
    </div>
  );
}

export default memo(ForkOriginNode);
