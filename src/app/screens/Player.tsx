import type { PlaybackSnapshot, RepeatMode } from '../../domain/types';
import { Cover } from '../../ui/Cover';
import { Icon } from '../../ui/icons';
import { Button, Empty, Header, IconButton, Row, useReorder } from '../../ui/parts';
import { useApp } from '../context';
import { SeekBar } from '../SeekBar';
import { SkipButton } from '../SkipButton';

const nextRepeat: Record<RepeatMode, RepeatMode> = { off: 'all', all: 'one', one: 'off' };

export function NowPlaying() {
  const app = useApp();
  if (!app.snapshot?.queue.length) {
    return (
      <>
        <Header title="Now playing" onBack={app.back} />
        <Empty icon="note" title="Nothing is playing"><p>Pick a song in your library.</p></Empty>
      </>
    );
  }
  return <Playing snapshot={app.snapshot} />;
}

function Playing({ snapshot }: { snapshot: PlaybackSnapshot }) {
  const { services, run, back, go, openSheet, toggleFavorite, data, current } = useApp();
  const entry = snapshot.queue.find((item) => item.entryId === snapshot.currentEntryId) ?? snapshot.queue[0]!;
  const favorite = !!current && data.favorites.includes(current.trackId);
  const { playback } = services;

  return (
    <div className="flex min-h-full flex-col">
      <div className="flex items-center justify-between gap-2 px-4 pt-3 pb-3">
        <IconButton icon="down" label="Close player" onClick={back} />
        <div className="min-w-0 text-center">
          <div className="text-xs text-on-variant">Playing from</div>
          <div className="truncate text-[15px] font-bold">{entry.album || 'Your library'}</div>
        </div>
        <IconButton
          icon="more" label="Song options" disabled={!current}
          onClick={() => current && openSheet({ kind: 'track', trackId: current.trackId, queueEntryId: entry.entryId })}
        />
      </div>
      <div className="flex flex-1 items-center justify-center px-6">
        <Cover key={entry.entryId} of={current ?? entry} size={900} className="aspect-square w-full max-w-[clamp(9rem,calc(100dvh-25rem),22rem)] rounded-[32px]" />
      </div>
      <div className="flex items-center gap-2 pt-4 pr-4 pl-6">
        <div className="min-w-0 flex-1">
          <h1 className="line-clamp-2 text-[clamp(1.25rem,3.4dvh,1.625rem)] leading-tight font-extrabold tracking-tight">{entry.title}</h1>
          <p className="truncate text-sm text-on-variant">{entry.artist || 'Unknown artist'}</p>
        </div>
        <IconButton
          variant="plain" size={22} icon="pen" label="Edit tags and artwork"
          disabled={!current} onClick={() => current && go({ name: 'edit', trackId: current.trackId })}
        />
        <IconButton
          variant={favorite ? 'container' : 'tonal'} size={22} icon="heart" filled={favorite}
          pressed={favorite} label="Favorite" disabled={!current} onClick={() => current && toggleFavorite(current.trackId)}
        />
      </div>
      {snapshot.error && <p role="alert" className="px-6 pt-2 text-error">This file could not be played ({snapshot.error.message}).</p>}
      <div className="px-5 pt-2">
        <SeekBar key={entry.entryId} />
      </div>
      <div className="flex items-center justify-center gap-6 px-4 pt-2">
        <SkipButton direction="previous" size={26} className="icon-btn btn-secondary size-14!" />
        <IconButton
          variant="primary" className={`h-[72px]! w-24! ${snapshot.isPlaying ? 'rounded-[24px]!' : 'rounded-full'}`}
          icon={snapshot.isPlaying ? 'pause' : 'play'} size={34} label={snapshot.isPlaying ? 'Pause' : 'Play'}
          onClick={() => run(() => (snapshot.isPlaying ? playback.pause() : playback.play()))}
        />
        <SkipButton direction="next" size={26} className="icon-btn btn-secondary size-14!" />
      </div>
      <div className="flex gap-1 px-6 pt-4 pb-4">
        <button
          type="button" className="mode rounded-l-full" aria-pressed={snapshot.shuffleEnabled} aria-label="Shuffle"
          onClick={() => run(() => playback.setModes({ shuffleEnabled: !snapshot.shuffleEnabled }))}
        >
          <Icon name="shuffle" size={20} />
        </button>
        <button type="button" className="mode flex-[1.6]!" onClick={() => go({ name: 'queue' })}>
          <Icon name="list" size={20} /> Queue
        </button>
        <button
          type="button" className="mode rounded-r-full" aria-pressed={snapshot.repeatMode !== 'off'}
          aria-label={`Repeat ${snapshot.repeatMode}`}
          onClick={() => run(() => playback.setModes({ repeatMode: nextRepeat[snapshot.repeatMode] }))}
        >
          <Icon name="repeat" size={20} />
          {snapshot.repeatMode === 'one' && <span className="text-xs font-extrabold">1</span>}
        </button>
      </div>
    </div>
  );
}

export function QueueScreen() {
  const { snapshot, byId, services, run, back, openSheet, go } = useApp();
  const entries = new Map(snapshot?.queue.map((entry) => [entry.entryId, entry]));
  const order = (snapshot?.playbackOrder ?? []).flatMap((id) => entries.get(id) ?? []);
  const at = order.findIndex((entry) => entry.entryId === snapshot?.currentEntryId);
  const current = order[at];
  const upcoming = order.slice(at + 1);
  const revision = snapshot?.queueRevision ?? '0';

  const { handle, marker } = useReorder((from, to) => run(() => {
    const moved = upcoming[from]!;
    const rest = upcoming.filter((entry) => entry !== moved);
    return services.playback.moveEntry({
      entryId: moved.entryId, beforeEntryId: rest[to]?.entryId ?? null, expectedQueueRevision: revision,
    });
  }), upcoming.length);

  const saveAsPlaylist = () => openSheet({
    kind: 'name', trackIds: order.map((entry) => entry.trackId).filter((id) => byId.has(id)),
  });

  const clear = () => run(async () => {
    let live = revision;
    for (const entry of upcoming) {
      live = (await services.playback.removeEntry({ entryId: entry.entryId, expectedQueueRevision: live })).queueRevision;
    }
  });

  return (
    <div className="queue">
      <div className="flex items-center gap-2 px-6 pt-4 pb-3">
        <h1 className="flex-1 text-3xl font-extrabold">Queue</h1>
        <IconButton icon="down" label="Close queue" onClick={back} />
      </div>
      {!current ? (
        <Empty icon="list" title="The queue is empty" />
      ) : (
        <>
          <ul className="list">
            <Row
              current title={current.title} subtitle={current.artist}
              lead={<Cover of={byId.get(current.trackId) ?? current} size={128} className="size-12 rounded-full" />}
              onClick={() => go({ name: 'nowPlaying' })}
            />
          </ul>
          <h2 className="px-6 pt-5 pb-2 text-sm font-bold text-primary">Up next · {upcoming.length}</h2>
          {snapshot?.shuffleEnabled && <p className="hint">Turn off shuffle to reorder.</p>}
          <ul className="list">
            {upcoming.map((entry, index) => (
              <Row
                key={entry.entryId} className={marker(index)} title={entry.title} subtitle={entry.artist}
                lead={<Cover of={byId.get(entry.trackId) ?? entry} size={128} className="size-12 rounded-[14px]" />}
                onClick={() => run(async () => {
                  await services.playback.selectEntry({ entryId: entry.entryId });
                  await services.playback.play();
                })}
                trail={(
                  <>
                    {!snapshot?.shuffleEnabled && handle(index, entry.title)}
                    <IconButton
                      variant="plain" icon="close" size={20} label={`Remove ${entry.title} from queue`}
                      onClick={() => run(() => services.playback.removeEntry({ entryId: entry.entryId, expectedQueueRevision: revision }))}
                    />
                  </>
                )}
              />
            ))}
          </ul>
          <div className="mt-auto flex gap-2 p-3">
            <Button className="flex-1" onClick={saveAsPlaylist}>Save as playlist</Button>
            <Button variant="secondary" className="flex-1" disabled={!upcoming.length} onClick={clear}>Clear up next</Button>
          </div>
        </>
      )}
    </div>
  );
}
