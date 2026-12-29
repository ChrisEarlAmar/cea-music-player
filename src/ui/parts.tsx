import { useRef, useState, type ReactNode } from 'react';
import { Icon, type IconName } from './icons';

export function IconButton({ icon, label, onClick, variant = 'tonal', className = '', filled, size, disabled, pressed }: {
  icon: IconName; label: string; onClick: () => void; variant?: 'tonal' | 'plain' | 'primary' | 'secondary' | 'container';
  className?: string; filled?: boolean; size?: number; disabled?: boolean; pressed?: boolean;
}) {
  return (
    <button
      type="button" aria-label={label} aria-pressed={pressed} disabled={disabled} onClick={onClick}
      className={`icon-btn btn-${variant} ${className}`}
    >
      <Icon name={icon} filled={filled} size={size} />
    </button>
  );
}

export function Button({ children, onClick, variant = 'primary', icon, className = '', disabled }: {
  children: ReactNode; onClick: () => void; variant?: 'primary' | 'secondary' | 'container' | 'tonal' | 'danger';
  icon?: IconName; className?: string; disabled?: boolean;
}) {
  return (
    <button type="button" disabled={disabled} onClick={onClick} className={`btn btn-${variant} ${className}`}>
      {icon && <Icon name={icon} size={22} />}
      <span>{children}</span>
    </button>
  );
}

/** Connected segment of an expressive list: the ends are rounder, the current row is a pill. */
export function Row({ lead, title, subtitle, trail, onClick, current, unavailable, label, className = '' }: {
  lead?: ReactNode; title: string; subtitle?: string; trail?: ReactNode; onClick?: () => void;
  current?: boolean; unavailable?: boolean; label?: string; className?: string;
}) {
  return (
    <li className={`row ${current ? 'row-current' : ''} ${className}`}>
      <button
        type="button" className="row-main" onClick={onClick} disabled={unavailable} aria-label={label}
        aria-current={current || undefined}
      >
        {lead}
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold">{title}</span>
          {(subtitle || unavailable) && (
            <span className="block truncate text-[13px] opacity-75">
              {unavailable ? 'Unavailable · ' : ''}{subtitle}
            </span>
          )}
        </span>
      </button>
      {trail}
    </li>
  );
}

export function Header({ title, onBack, children }: { title: string; onBack?: () => void; children?: ReactNode }) {
  return (
    <header className="header">
      {onBack && <IconButton icon="back" label="Back" onClick={onBack} />}
      <h1 className={onBack ? 'text-2xl' : 'text-3xl'}>{title}</h1>
      {children}
    </header>
  );
}

export function Empty({ icon, title, children }: { icon: IconName; title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <span className="empty-icon"><Icon name={icon} size={40} /></span>
      <h2 className="text-xl font-bold">{title}</h2>
      {children}
    </div>
  );
}

/**
 * Drag a handle to reorder rows of equal height; arrow keys do the same.
 * `move` receives the old and new index.
 */
export function useReorder(move: (from: number, to: number) => void, count: number) {
  const [drag, setDrag] = useState<{ from: number; to: number } | null>(null);
  const start = useRef({ y: 0, height: 75 });
  const clamp = (index: number) => Math.max(0, Math.min(count - 1, index));
  const handle = (index: number, label: string) => (
    <button
      type="button" className="icon-btn btn-plain touch-none" aria-label={`Reorder ${label}. Use arrow keys.`}
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId);
        start.current = {
          y: event.clientY, height: (event.currentTarget.closest('li')?.offsetHeight ?? 72) + 3,
        };
        setDrag({ from: index, to: index });
      }}
      onPointerMove={(event) => {
        if (drag) setDrag({ from: drag.from, to: clamp(drag.from + Math.round((event.clientY - start.current.y) / start.current.height)) });
      }}
      onPointerUp={() => {
        if (drag && drag.from !== drag.to) move(drag.from, drag.to);
        setDrag(null);
      }}
      onPointerCancel={() => setDrag(null)}
      onKeyDown={(event) => {
        const step = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0;
        if (step && clamp(index + step) !== index) {
          event.preventDefault();
          move(index, index + step);
        }
      }}
    >
      <Icon name="drag" size={22} />
    </button>
  );
  const marker = (index: number) =>
    !drag ? '' : index === drag.from ? 'opacity-50' : index === drag.to ? 'outline-2 outline-primary' : '';
  return { handle, marker };
}
