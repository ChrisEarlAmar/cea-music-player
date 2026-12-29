import { useMemo, useState } from 'react';
import { groupAlbums, groupArtists, matches, songCount, sortTracks, type SortKey } from '../../domain/catalog';
import { Cover } from '../../ui/Cover';
import { Icon } from '../../ui/icons';
import { Button, Empty, Header, IconButton, Row } from '../../ui/parts';
import { useApp, type Segment } from '../context';
import { TrackList } from '../TrackList';
import { useViewState } from '../viewState';

const segments: Array<[Segment, string]> = [['songs', 'Songs'], ['albums', 'Albums'], ['artists', 'Artists']];
export const sortLabels: Record<SortKey, string> = { title: 'Title', artist: 'Artist', album: 'Album', duration: 'Duration' };

export function LibraryScreen() {
  const { data, access, scanning, scan, services, run, go, openSheet, playTracks, recoverable } = useApp();
  const [segment, setSegment] = useViewState<Segment>('segment', 'songs');
  const [sort] = useViewState<SortKey>('sort', 'title');
  const [query, setQuery] = useState('');

  const found = useMemo(
    () => (query.trim() ? data.tracks.filter((track) => matches(track, query)) : data.tracks),
    [data.tracks, query],
  );
  const songs = useMemo(() => sortTracks(found, sort), [found, sort]);
  const albums = useMemo(() => (segment === 'albums' ? groupAlbums(found) : []), [found, segment]);
  const artists = useMemo(() => (segment === 'artists' ? groupArtists(found) : []), [found, segment]);

  const granted = access === 'granted';

  return (
    <>
      <Header title="Library">
        <IconButton icon="sort" label="Sort songs" onClick={() => openSheet({ kind: 'sort' })} />
      </Header>
      {recoverable.length > 0 && (
        <button type="button" className="banner" onClick={() => go({ name: 'settings' })}>
          A file save did not finish. The backup is kept. Tap for details.
        </button>
      )}
      {!granted && access !== 'unknown' && (
        <Empty icon="note" title="Your music stays on this phone">
          <p>Allow audio access so the player can list the music already stored here.</p>
          {access === 'settingsRequired'
            ? <Button onClick={() => run(() => services.library.openAppSettings())}>Open settings</Button>
            : <Button onClick={() => void scan()}>Load my music</Button>}
        </Empty>
      )}
      {(granted || data.tracks.length > 0) && (
        <>
          <label className="search">
            <Icon name="search" size={22} />
            <input
              type="search" aria-label="Search your music" placeholder="Search your music"
              value={query} onChange={(event) => setQuery(event.target.value)}
            />
          </label>
          <div className="segments" role="group" aria-label="Browse by">
            {segments.map(([value, label]) => (
              <button key={value} type="button" aria-pressed={segment === value} onClick={(event) => {
                setSegment(value);
                event.currentTarget.closest('main')?.scrollTo({ top: 0 });
              }}>{label}</button>
            ))}
          </div>
          {scanning !== null && <p className="hint" role="status">Reading your library… {scanning} found</p>}
          {scanning === null && data.tracks.length === 0 && (
            <Empty icon="note" title="No music found">
              <p>Copy MP3 files to this phone, then scan again.</p>
              <Button onClick={() => void scan()}>Scan again</Button>
            </Empty>
          )}
          {data.tracks.length > 0 && found.length === 0 && (
            <Empty icon="search" title="No matches"><p>Try another word.</p></Empty>
          )}
          {segment === 'songs' && songs.length > 0 && (
            <>
              <div className="px-3 pb-3">
                <Button variant="container" icon="shuffle" className="w-full" onClick={() => playTracks(songs, 0, true)}>Shuffle all</Button>
              </div>
              <TrackList tracks={songs} />
            </>
          )}
          {segment === 'albums' && (
            <ul className="grid grid-cols-2 gap-3 px-3 sm:grid-cols-3">
              {albums.map((album) => (
                <li key={album.key} className="min-w-0">
                  <button type="button" className="block w-full text-left" onClick={() => go({ name: 'album', key: album.key })}>
                    <Cover of={album.tracks[0]} size={384} className="aspect-square w-full rounded-[24px]" />
                    <span className="mx-2 mt-2 block truncate text-[15px] font-bold">{album.title}</span>
                    <span className="mx-2 block truncate text-xs text-on-variant">{album.artist}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {segment === 'artists' && (
            <ul className="list">
              {artists.map((artist) => (
                <Row
                  key={artist.key} title={artist.name}
                  subtitle={`${songCount(artist.tracks.length)} · ${artist.albumCount} ${artist.albumCount === 1 ? 'album' : 'albums'}`}
                  lead={<Cover of={artist.tracks[0]} size={128} className="size-12 rounded-full" />}
                  onClick={() => go({ name: 'artist', key: artist.key })}
                />
              ))}
            </ul>
          )}
        </>
      )}
    </>
  );
}
