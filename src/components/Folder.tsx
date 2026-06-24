import { useState, useEffect } from 'react';
import './Folder.css';

const darkenColor = (hex: string, percent: number): string => {
  let color = hex.startsWith('#') ? hex.slice(1) : hex;
  if (color.length === 3) color = color.split('').map(c => c + c).join('');
  const num = parseInt(color, 16);
  let r = Math.max(0, Math.min(255, Math.floor(((num >> 16) & 0xff) * (1 - percent))));
  let g = Math.max(0, Math.min(255, Math.floor(((num >> 8)  & 0xff) * (1 - percent))));
  let b = Math.max(0, Math.min(255, Math.floor(( num        & 0xff) * (1 - percent))));
  return '#' + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1).toUpperCase();
};

interface FolderProps {
  color?:    string;
  size?:     number;
  items?:    React.ReactNode[];
  className?: string;
  onToggle?: (isOpen: boolean) => void;
  isOpen?:   boolean;
}

export default function Folder({
  color = '#5227FF', size = 1, items = [], className = '', onToggle, isOpen: controlledOpen,
}: FolderProps) {
  const maxItems = 3;
  const papers = items.slice(0, maxItems);

  const isControlled = controlledOpen !== undefined;
  const [internalOpen, setInternalOpen] = useState(false);
  const open = isControlled ? controlledOpen : internalOpen;

  const [offsets, setOffsets] = useState(Array.from({ length: maxItems }, () => ({ x: 0, y: 0 })));

  // Reset magnet offsets whenever the folder closes (controlled or not)
  useEffect(() => {
    if (!open) setOffsets(Array.from({ length: maxItems }, () => ({ x: 0, y: 0 })));
  }, [open]);

  const handleClick = () => {
    const next = !open;
    if (!isControlled) setInternalOpen(next);
    onToggle?.(next);
  };

  const onPaperMove = (e: React.MouseEvent<HTMLDivElement>, i: number) => {
    if (!open) return;
    const r = e.currentTarget.getBoundingClientRect();
    setOffsets(prev => {
      const n = [...prev];
      n[i] = { x: (e.clientX - r.left - r.width / 2) * 0.15, y: (e.clientY - r.top - r.height / 2) * 0.15 };
      return n;
    });
  };

  const onPaperLeave = (_e: React.MouseEvent, i: number) => {
    setOffsets(prev => { const n = [...prev]; n[i] = { x: 0, y: 0 }; return n; });
  };

  const folderStyle = {
    '--folder-color':      color,
    '--folder-back-color': darkenColor(color, 0.08),
    '--paper-1':           darkenColor('#ffffff', 0.10),
    '--paper-2':           darkenColor('#ffffff', 0.05),
    '--paper-3':           '#ffffff',
  } as React.CSSProperties;

  return (
    <div style={{ transform: `scale(${size})` }} className={className}>
      <div
        className={`folder${open ? ' open' : ''}`}
        style={folderStyle}
        onClick={handleClick}
        onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); handleClick(); } }}
        tabIndex={0}
        role="button"
        aria-expanded={open}
        aria-label={open ? 'Close folder' : 'Open folder'}
      >
        <div className="folder__back">
          {papers.map((item, i) => (
            <div
              key={i}
              className={`paper paper-${i + 1}`}
              onMouseMove={e => onPaperMove(e, i)}
              onMouseLeave={e => onPaperLeave(e, i)}
              style={open ? { '--magnet-x': `${offsets[i]?.x ?? 0}px`, '--magnet-y': `${offsets[i]?.y ?? 0}px` } as React.CSSProperties : {}}
            >
              {item}
            </div>
          ))}
          <div className="folder__front" />
          <div className="folder__front right" />
        </div>
      </div>
    </div>
  );
}
