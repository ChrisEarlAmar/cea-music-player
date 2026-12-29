import { useEffect, useRef } from 'react';
import { createHold, holdTarget } from '../domain/seek';
import { Icon } from '../ui/icons';
import { useApp } from './context';

/** Tap changes track; hold rewinds or fast-forwards inside the current one. */
export function SkipButton({ direction, className, size }: {
  direction: 'previous' | 'next'; className: string; size?: number;
}) {
  const { clock, seek, services, run, notify } = useApp();
  const act = useRef({ seek, notify });
  const entryId = useRef<string | null>(null);
  const hold = useRef<ReturnType<typeof createHold> | null>(null);

  useEffect(() => { act.current = { seek, notify }; });
  useEffect(() => {
    const controller = createHold((heldMs) => {
      // The song ended or changed under the finger: do not carry on into the next one.
      if (clock.entryId !== entryId.current) return false;
      if (!clock.seekable) {
        act.current.notify('This song cannot be rewound or fast-forwarded.');
        return false;
      }
      const position = clock.position(performance.now());
      const target = holdTarget(position, clock.duration!, direction === 'next' ? 1 : -1, heldMs);
      if (Math.abs(target - position) < 250) return true;
      act.current.seek(target);
      return true;
    });
    hold.current = controller;
    const stop = () => controller.stop();
    document.addEventListener('visibilitychange', stop);
    addEventListener('blur', stop);
    addEventListener('popstate', stop);
    return () => {
      controller.stop();
      document.removeEventListener('visibilitychange', stop);
      removeEventListener('blur', stop);
      removeEventListener('popstate', stop);
    };
  }, [clock, direction]);

  return (
    <button
      type="button" className={`${className} select-none touch-none`}
      aria-label={direction === 'next' ? 'Next track' : 'Previous track'}
      title={direction === 'next' ? 'Hold to fast-forward' : 'Hold to rewind'}
      onPointerDown={(event) => {
        if (!event.isPrimary || event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        entryId.current = clock.entryId;
        hold.current?.press();
      }}
      onPointerUp={() => hold.current?.stop()}
      onPointerCancel={() => hold.current?.stop()}
      onLostPointerCapture={() => hold.current?.stop()}
      onContextMenu={(event) => event.preventDefault()}
      onClick={(event) => {
        // detail is 0 for a keyboard or screen reader activation, which is always a tap.
        if (hold.current?.consumeClick() && event.detail !== 0) return;
        run(() => services.playback.skip({ direction }));
      }}
    >
      <Icon name={direction} size={size} />
    </button>
  );
}
