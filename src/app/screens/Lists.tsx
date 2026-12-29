import { clock, songCount, type Track } from '../../domain/catalog';
import { Cover } from '../../ui/Cover';
import { Icon } from '../../ui/icons';
import { Button, Empty, Header, IconButton, Row, useReorder } from '../../ui/parts';
import { useApp } from '../context';
import { TrackList } from '../TrackList';

export function FavoritesScreen() {
  const { data, byId, playTracks } = useApp();
  const tracks = data.favorites.flatMap((id) => byId.get(id) ?? []);
  return (
    <>
      <Header title="Favorites" />
      {tracks.length === 0 ? (
        <Empty icon="heart" title="No favorites yet"><p>Tap the heart while a song plays.</p></Empty>
      ) : (
        <>
          <div className="flex gap-2 px-3 pb-3">
            <Button icon="play" className="flex-1" onClick={() => playTracks(tracks, 0, false)}>Play</Button>
            <Button icon="shuffle" variant="secondary" className="flex-1" onClick={() => playTracks(tracks, 0, true)}>Shuffle</Button>
          </div>
          <TrackList tracks={tracks} />
        </>
      )}
    </>
  );
}

export function PlaylistsScreen() {
  const { data, byId, go, openSheet, playTracks } = useApp();
  const favorites = data.favorites.flatMap((id) => byId.get(id) ?? []);
  return (
    <>
      <Header title="Playlists" />
      <div className="hero">
        <button type="button" className="min-w-0 flex-1 text-left" onClick={() => go({ name: 'favorites' })}>
          <Icon name="heart" filled size={24} />
          <span className="mt-1 block text-xl font-extrabold">Favorites</span>
          <span className="block text-sm">{songCount(favorites.length)}</span>
        </button>
        <IconButton
          variant="primary" className="size-16! rounded-[22px]!" icon="play" size={28} label="Play favorites"
          disabled={!favorites.length} onClick={() => playTracks(favorites, 0, false)}
        />
      </div>
      <ul className="list">
        {data.playlists.map((playlist) => (
          <Row
            key={playlist.id} title={playlist.name} subtitle={songCount(playlist.entries.length)}
            lead={<span className="tile"><Icon name="list" /></span>}
            onClick={() => go({ name: 'playlist', id: playlist.id })}
          />
        ))}
      </ul>
      <div className="flex justify-end p-3">
        <Button icon="plus" className="rounded-[18px]!" onClick={() => openSheet({ kind: 'name' })}>New playlist</Button>
      </div>
    </>
  );
}

export function PlaylistScreen({ id }: { id: string }) {
  const { data, byId, back, openSheet, playTracks, catalog, run, reload, current } = useApp();
  const playlist = data.playlists.find((item) => item.id === id);
  const rows = (playlist?.entries ?? []).flatMap((entry) => {
    const track = byId.get(entry.trackId);
    return track ? [{ ...entry, track }] : [];
  });
  const tracks: Track[] = rows.map((row) => row.track);
  const { handle, marker } = useReorder((from, to) => run(async () => {
    const moved = rows[from]!;
    const rest = rows.filter((row) => row !== moved);
    await catalog.moveInPlaylist(id, moved.entryId, rest[to]?.entryId ?? null);
    await reload();
  }), rows.length);

  if (!playlist) {
    return (
      <>
        <Header title="Playlist" onBack={back} />
        <Empty icon="list" title="This playlist was deleted" />
      </>
    );
  }

  return (
    <>
      <Header title={playlist.name} onBack={back}>
        <IconButton icon="pen" label="Rename playlist" onClick={() => openSheet({ kind: 'name', playlistId: id })} />
        <IconButton icon="close" label="Delete playlist" onClick={() => openSheet({ kind: 'delete', playlistId: id })} />
      </Header>
      {rows.length === 0 ? (
        <Empty icon="list" title="Nothing here yet"><p>Open a song&rsquo;s options and choose Add to playlist.</p></Empty>
      ) : (
        <>
          <div className="flex gap-2 px-3 pb-3">
            <Button icon="play" className="flex-1" onClick={() => playTracks(tracks, 0, false)}>Play</Button>
            <Button icon="shuffle" variant="secondary" className="flex-1" onClick={() => playTracks(tracks, 0, true)}>Shuffle</Button>
          </div>
          <ul className="list">
            {rows.map((row, index) => (
                <Row
                  key={row.entryId}
                  className={marker(index)}
                  current={row.trackId === current?.trackId}
                  unavailable={!row.track.available}
                  title={row.track.title}
                  subtitle={`${row.track.artist || 'Unknown artist'} · ${clock(row.track.durationMs)}`}
                  lead={<Cover of={row.track} size={128} className="size-12 rounded-[14px]" />}
                  onClick={() => playTracks(tracks, index)}
                  trail={(
                    <>
                      {handle(index, row.track.title)}
                      <IconButton
                        variant="plain" icon="more" size={20} label={`Options for ${row.track.title}`}
                        onClick={() => openSheet({ kind: 'track', trackId: row.trackId, playlist: { id, entryId: row.entryId } })}
                      />
                    </>
                  )}
                />
            ))}
          </ul>
        </>
      )}
    </>
  );
}
