import { groupAlbums, groupArtists, songCount } from '../../domain/catalog';
import { Cover } from '../../ui/Cover';
import { Button, Empty, Header, IconButton } from '../../ui/parts';
import { useApp } from '../context';
import { TrackList } from '../TrackList';

export function Detail({ kind, groupKey }: { kind: 'album' | 'artist'; groupKey: string }) {
  const { data, back, playTracks, enqueue, go } = useApp();
  const album = kind === 'album' ? groupAlbums(data.tracks).find((item) => item.key === groupKey) : undefined;
  const artist = kind === 'artist' ? groupArtists(data.tracks).find((item) => item.key === groupKey) : undefined;
  const tracks = album?.tracks ?? artist?.tracks;
  const title = album?.title ?? artist?.name;

  if (!tracks || !title) {
    return (
      <>
        <Header title="Not found" onBack={back} />
        <Empty icon="note" title="This collection changed"><p>Go back and open it again.</p></Empty>
      </>
    );
  }

  return (
    <>
      <Header title="" onBack={back}>
        <IconButton icon="plus" label="Add all to queue" onClick={() => enqueue(tracks, false)} />
      </Header>
      <div className="flex flex-col items-center px-6 pb-4 text-center">
        <Cover of={tracks[0]} size={640} className={`size-44 ${album ? 'rounded-[32px]' : 'rounded-full'}`} />
        <h2 className="mt-3 text-2xl font-extrabold tracking-tight break-words">{title}</h2>
        <p className="text-on-variant">{album ? `${album.artist} · ` : ''}{songCount(tracks.length)}</p>
      </div>
      <div className="flex gap-2 px-3 pb-3">
        <Button icon="play" className="flex-1" onClick={() => playTracks(tracks, 0, false)}>Play</Button>
        <Button icon="shuffle" variant="secondary" className="flex-1" onClick={() => playTracks(tracks, 0, true)}>Shuffle</Button>
      </div>
      {artist && artist.albumCount > 1 && (
        <ul className="flex gap-3 overflow-x-auto px-3 pb-3">
          {groupAlbums(tracks).map((item) => (
            <li key={item.key} className="w-28 shrink-0">
              <button type="button" className="block w-full text-left" onClick={() => go({ name: 'album', key: item.key })}>
                <Cover of={item.tracks[0]} size={256} className="size-28 rounded-3xl" />
                <span className="mt-1 block truncate text-[13px] font-bold">{item.title}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <TrackList tracks={tracks} numbered={!!album} />
    </>
  );
}
