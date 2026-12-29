import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from 'react';
import { clock as time } from '../domain/catalog';
import { useApp } from './context';

const PAD = 8;
const HEIGHT = 44;
const MID = HEIGHT / 2;

function wave(width: number) {
  let path = `M4 ${MID}`;
  for (let at = 4, up = true; at < width; at += 14, up = !up) path += ` q7 ${up ? -7 : 7} 14 0`;
  return path;
}

/**
 * The bar is painted straight into the DOM from the shared clock, so playback does
 * not re-render the player. Touch is handled here; the hidden range input serves
 * keyboards and screen readers. Mounted per queue entry, so a track change drops a drag.
 */
export function SeekBar() {
  const { clock, seek } = useApp();
  const box = useRef<HTMLDivElement>(null);
  const played = useRef<SVGRectElement>(null);
  const thumb = useRef<SVGRectElement>(null);
  const remaining = useRef<SVGLineElement>(null);
  const elapsed = useRef<HTMLSpanElement>(null);
  const total = useRef<HTMLSpanElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const drag = useRef<{ pointerId: number; value: number } | null>(null);
  const [width, setWidth] = useState(320);
  const paint = useRef(() => {});

  useLayoutEffect(() => {
    paint.current = () => {
      const duration = clock.duration;
      const value = drag.current?.value ?? clock.position(performance.now());
      const x = PAD + (duration ? Math.min(1, value / duration) : 0) * (width - 2 * PAD);
      played.current!.setAttribute('width', String(Math.max(0, x - 7)));
      thumb.current!.style.transform = `translateX(${x}px)`;
      remaining.current!.setAttribute('x1', String(Math.min(width - 4, x + 11)));
      const label = time(value);
      if (elapsed.current!.textContent !== label || total.current!.textContent !== time(duration)) {
        elapsed.current!.textContent = label;
        total.current!.textContent = time(duration);
        input.current!.max = String(duration ?? 0);
        input.current!.value = String(Math.round(value));
        input.current!.setAttribute('aria-valuetext', `${label} of ${time(duration)}`);
      }
      input.current!.disabled = !clock.seekable;
    };
    paint.current();
  });

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(entry!.contentRect.width));
    observer.observe(box.current!);
    let frame = 0;
    const loop = () => {
      paint.current();
      frame = clock.playing ? requestAnimationFrame(loop) : 0;
    };
    const unsubscribe = clock.subscribe(() => {
      paint.current();
      if (clock.playing && !frame) frame = requestAnimationFrame(loop);
    });
    loop();
    return () => {
      cancelAnimationFrame(frame);
      unsubscribe();
      observer.disconnect();
    };
  }, [clock]);

  const at = (event: PointerEvent) => {
    const rect = box.current!.getBoundingClientRect();
    const ratio = (event.clientX - rect.left - PAD) / (rect.width - 2 * PAD);
    return Math.max(0, Math.min(1, ratio)) * (clock.duration ?? 0);
  };
  const end = (commit: boolean) => {
    const current = drag.current;
    drag.current = null;
    box.current!.classList.remove('dragging');
    if (current && commit) seek(current.value);
    else paint.current();
  };

  return (
    <div>
      <div
        ref={box} className="seek-box text-primary"
        onPointerDown={(event) => {
          if (!clock.seekable || !event.isPrimary || event.button !== 0) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          drag.current = { pointerId: event.pointerId, value: at(event) };
          event.currentTarget.classList.add('dragging');
          paint.current();
        }}
        onPointerMove={(event) => {
          if (drag.current?.pointerId !== event.pointerId) return;
          drag.current.value = at(event);
          paint.current();
        }}
        onPointerUp={(event) => {
          if (drag.current?.pointerId !== event.pointerId) return;
          drag.current.value = at(event);
          end(true);
        }}
        onPointerCancel={() => end(false)}
        onLostPointerCapture={() => end(false)}
      >
        <svg width={width} height={HEIGHT} aria-hidden="true" className="block">
          <clipPath id="played"><rect ref={played} x="0" y="0" width="0" height={HEIGHT} /></clipPath>
          <path d={wave(width)} fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" clipPath="url(#played)" />
          <line ref={remaining} x1={PAD} x2={width - 4} y1={MID} y2={MID} stroke="var(--secondary-container)" strokeWidth="4" strokeLinecap="round" />
          <rect ref={thumb} className="seek-thumb" x="-2.5" y={MID - 11} width="5" height="22" rx="2.5" fill="currentColor" />
        </svg>
        <input
          ref={input} type="range" className="seek" aria-label="Seek" min={0} step={1000}
          onChange={(event) => seek(Number(event.target.value))}
          onKeyDown={(event) => {
            const step = { ArrowLeft: -5000, ArrowDown: -5000, ArrowRight: 5000, ArrowUp: 5000, PageDown: -30_000, PageUp: 30_000 }[event.key];
            if (!step) return;
            event.preventDefault();
            seek(clock.position(performance.now()) + step);
          }}
        />
      </div>
      <div className="flex justify-between px-1 text-xs font-semibold text-on-variant tabular-nums">
        <span ref={elapsed} /><span ref={total} />
      </div>
      <div className="sr-actions">
        <button type="button" onClick={() => seek(clock.position(performance.now()) - 10_000)}>Back 10 seconds</button>
        <button type="button" onClick={() => seek(clock.position(performance.now()) + 10_000)}>Forward 10 seconds</button>
      </div>
    </div>
  );
}
