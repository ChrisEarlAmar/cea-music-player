import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { SortKey } from '../domain/catalog';
import { Cover } from '../ui/Cover';
import { Icon, type IconName } from '../ui/icons';
import { Button } from '../ui/parts';
import { useApp, type Sheet } from './context';
import { sortLabels } from './screens/Library';
import { useViewState } from './viewState';

function Frame({ title, children }: { title: string; children: ReactNode }) {
  const { back } = useApp();
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current!;
    if (!element.open) element.showModal();
  }, []);
  return (
    <dialog
      ref={dialog} className="sheet" aria-label={title}
      onCancel={(event) => { event.preventDefault(); back(); }}
      onClick={(event) => { if (event.target === dialog.current) back(); }}
    >
      <div className="sheet-body">
        <div className="grabber" aria-hidden="true" />
        {children}
      </div>
    </dialog>
  );
}

function Action({ icon, children, onClick }: { icon: IconName; children: ReactNode; onClick: () => void }) {
  return (
    <button type="button" className="action" onClick={onClick}>
      <Icon name={icon} size={22} /> <span>{children}</span>
    </button>
  );
}

export function Sheets({ sheet }: { sheet: Sheet }) {
  switch (sheet.kind) {
    case 'track': return <TrackSheet sheet={sheet} />;
    case 'addToPlaylist': return <AddSheet trackIds={sheet.trackIds} />;
    case 'name': return <NameSheet key={sheet.playlistId ?? 'new'} sheet={sheet} />;
    case 'delete': return <DeleteSheet playlistId={sheet.playlistId} />;
    case 'sort': return <SortSheet />;
  }
}

function TrackSheet({ sheet }: { sheet: Extract<Sheet, { kind: 'track' }> }) {
  const { byId, data, back, go, enqueue, toggleFavorite, replaceSheet, catalog, run, reload } = useApp();
  const track = byId.get(sheet.trackId);
  if (!track) return <Frame title="Song"><p className="hint">This song is no longer in the library.</p></Frame>;
  const favorite = data.favorites.includes(track.trackId);
  const then = (action: () => void) => () => { action(); back(); };
  return (
    <Frame title={track.title}>
      <div className="flex items-center gap-3 px-4 pb-3">
        <Cover of={track} size={128} className="size-14 rounded-2xl" />
        <div className="min-w-0">
          <p className="truncate font-bold">{track.title}</p>
          <p className="truncate text-sm text-on-variant">{track.artist || 'Unknown artist'}</p>
        </div>
      </div>
      <Action icon="next" onClick={then(() => enqueue([track], true))}>Play next</Action>
      <Action icon="list" onClick={then(() => enqueue([track], false))}>Add to queue</Action>
      <Action icon="plus" onClick={() => replaceSheet({ kind: 'addToPlaylist', trackIds: [track.trackId] })}>Add to playlist</Action>
      <Action icon="heart" onClick={then(() => toggleFavorite(track.trackId))}>{favorite ? 'Remove from favorites' : 'Add to favorites'}</Action>
      <Action icon="pen" onClick={() => go({ name: 'edit', trackId: track.trackId })}>Edit information and cover</Action>
      <Action icon="note" onClick={() => go({ name: 'album', key: track.albumKey })}>Go to album</Action>
      {sheet.playlist && (
        <Action icon="close" onClick={then(() => run(async () => {
          await catalog.removeFromPlaylist(sheet.playlist!.id, sheet.playlist!.entryId);
          await reload();
        }))}>Remove from this playlist</Action>
      )}
    </Frame>
  );
}

function AddSheet({ trackIds }: { trackIds: string[] }) {
  const { data, back, replaceSheet, catalog, run, reload, notify } = useApp();
  return (
    <Frame title="Add to playlist">
      <h2 className="sheet-title">Add to playlist</h2>
      <Action icon="plus" onClick={() => replaceSheet({ kind: 'name', trackIds })}>New playlist</Action>
      {data.playlists.map((playlist) => (
        <Action key={playlist.id} icon="list" onClick={() => {
          run(async () => {
            await catalog.addToPlaylist(playlist.id, trackIds);
            await reload();
            notify(`Added to ${playlist.name}`);
          });
          back();
        }}>{playlist.name}</Action>
      ))}
    </Frame>
  );
}

function NameSheet({ sheet }: { sheet: Extract<Sheet, { kind: 'name' }> }) {
  const { data, back, catalog, run, reload, notify } = useApp();
  const existing = data.playlists.find((playlist) => playlist.id === sheet.playlistId);
  const [name, setName] = useState(existing?.name ?? '');
  return (
    <Frame title={existing ? 'Rename playlist' : 'New playlist'}>
      <form
        className="flex flex-col gap-3 px-4 pb-2"
        onSubmit={(event) => {
          event.preventDefault();
          if (!name.trim()) return;
          run(async () => {
            const id = existing?.id ?? await catalog.createPlaylist(name);
            if (existing) await catalog.renamePlaylist(id, name);
            if (sheet.trackIds) await catalog.addToPlaylist(id, sheet.trackIds);
            await reload();
            if (sheet.trackIds) notify(`Saved to ${name.trim()}`);
          });
          back();
        }}
      >
        <label className="field rounded-2xl!">
          <span>Playlist name</span>
          <input value={name} maxLength={200} autoFocus onChange={(event) => setName(event.target.value)} />
        </label>
        <button type="submit" className="btn btn-primary" disabled={!name.trim()}>{existing ? 'Rename' : 'Create'}</button>
      </form>
    </Frame>
  );
}

function DeleteSheet({ playlistId }: { playlistId: string }) {
  const { data, back, catalog, run, reload } = useApp();
  const playlist = data.playlists.find((item) => item.id === playlistId);
  return (
    <Frame title="Delete playlist">
      <h2 className="sheet-title">Delete &ldquo;{playlist?.name}&rdquo;?</h2>
      <p className="hint pb-3">Your music files are not deleted.</p>
      <div className="flex gap-2 px-4 pb-2">
        <Button variant="secondary" className="flex-1" onClick={back}>Cancel</Button>
        <Button variant="danger" className="flex-1" onClick={() => {
          run(async () => {
            await catalog.deletePlaylist(playlistId);
            await reload();
          });
          // Leave both the sheet and the screen of the deleted playlist.
          history.go(-2);
        }}>Delete</Button>
      </div>
    </Frame>
  );
}

function SortSheet() {
  const { back } = useApp();
  const [sort, setSort] = useViewState<SortKey>('sort', 'title');
  return (
    <Frame title="Sort songs">
      <h2 className="sheet-title">Sort songs by</h2>
      {(Object.keys(sortLabels) as SortKey[]).map((key) => (
        <Action key={key} icon={key === sort ? 'check' : 'sort'} onClick={() => { setSort(key); back(); }}>{sortLabels[key]}</Action>
      ))}
    </Frame>
  );
}
