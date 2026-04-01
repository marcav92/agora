import { useState, useEffect, useCallback } from 'react';

interface DirEntry {
  name: string;
  path: string;
}

interface DirPickerProps {
  value: string;
  onSelect: (path: string) => void;
  onClose: () => void;
}

export default function DirPicker({ value, onSelect, onClose }: DirPickerProps) {
  const [current, setCurrent] = useState(value || '');
  const [dirs, setDirs] = useState<DirEntry[]>([]);
  const [loading, setLoading] = useState(false);

  const fetchDirs = useCallback(async (path?: string) => {
    setLoading(true);
    try {
      const params = path ? `?path=${encodeURIComponent(path)}` : '';
      const res = await fetch(`/api/dirs${params}`);
      const data = await res.json();
      setCurrent(data.current);
      setDirs(data.dirs);
    } catch {
      setDirs([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchDirs(value || undefined);
  }, []);

  const goUp = () => {
    const parent = current.replace(/\/[^/]+\/?$/, '') || '/';
    fetchDirs(parent);
  };

  return (
    <div className="dirpicker-overlay" onClick={onClose}>
      <div className="dirpicker" onClick={(e) => e.stopPropagation()}>
        <div className="dirpicker-header">
          <span className="dirpicker-title">Select Directory</span>
          <button className="dirpicker-close" onClick={onClose}>✕</button>
        </div>

        <div className="dirpicker-current">
          <button className="dirpicker-up" onClick={goUp} disabled={current === '/'}>
            ..
          </button>
          <span className="dirpicker-path">{current}</span>
          <button
            className="dirpicker-select"
            onClick={() => { onSelect(current); onClose(); }}
          >
            Select
          </button>
        </div>

        <div className="dirpicker-list">
          {loading && <div className="dirpicker-loading">Loading...</div>}
          {!loading && dirs.length === 0 && (
            <div className="dirpicker-empty">No subdirectories</div>
          )}
          {dirs.map((d) => (
            <button
              key={d.path}
              className="dirpicker-item"
              onClick={() => fetchDirs(d.path)}
            >
              <span className="dirpicker-icon">📁</span>
              {d.name}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
