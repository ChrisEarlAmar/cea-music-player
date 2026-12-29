import { clock, type Track } from '../domain/catalog';
import { Cover } from '../ui/Cover';
import { IconButton, Row } from '../ui/parts';
import { useApp } from './context';

/** A playable list: tapping a row queues the whole list from that row. */
export function TrackList({ tracks, numbered }: { tracks: Track[]; numbered?: boolean }) {
  const { current, playTracks, openSheet } = useApp();
  return (
    <ul className="list">
      {tracks.map((track, index) => (
        <Row
          key={track.trackId}
          current={track.trackId === current?.trackId}
          unavailable={!track.available}
          title={track.title}
          subtitle={`${track.artist || 'Unknown artist'} · ${clock(track.durationMs)}`}
          lead={numbered
            ? <span className="number">{track.trackNumber ?? index + 1}</span>
            : <Cover of={track} size={128} className="size-12 rounded-[14px]" />}
          onClick={() => playTracks(tracks, index)}
          trail={(
            <IconButton
              variant="plain" icon="more" size={20} label={`Options for ${track.title}`}
              onClick={() => openSheet({ kind: 'track', trackId: track.trackId })}
            />
          )}
        />
      ))}
    </ul>
  );
}
