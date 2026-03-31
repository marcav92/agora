interface DetailPanelProps {
  label: string;
  content: string;
  onClose: () => void;
}

export default function DetailPanel({ label, content, onClose }: DetailPanelProps) {
  return (
    <div className="detail-panel-overlay" onClick={onClose}>
      <div className="detail-panel" onClick={(e) => e.stopPropagation()}>
        <div className="detail-panel-header">
          <span className="detail-panel-title">{label}</span>
          <button className="detail-panel-close" onClick={onClose}>✕</button>
        </div>
        <pre className="detail-panel-content">{content}</pre>
      </div>
    </div>
  );
}
