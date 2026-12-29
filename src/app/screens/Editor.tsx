import { useEffect, useState } from 'react';
import type { Track } from '../../domain/catalog';
import { buildPatch, type Draft, type EditorKey } from '../../domain/editor';
import type { ArtworkEdit, MetadataDocument, StagedArtwork } from '../../domain/types';
import { Cover } from '../../ui/Cover';
import { Button, Empty, Header, IconButton } from '../../ui/parts';
import { useApp } from '../context';
import { describeError } from '../describeError';

interface Edits { draft: Draft; staged: StagedArtwork | null; removeCover: boolean }
const blank = (): Edits => ({ draft: {}, staged: null, removeCover: false });

/** Unsaved edits survive Back and are dropped only by Discard or a verified save. */
const unsaved = new Map<string, Edits>();

const layout: Array<Array<[EditorKey, string, number]>> = [
  [['title', 'Title', 1]], [['artist', 'Artist', 1]], [['album', 'Album', 1]], [['albumArtist', 'Album artist', 1]],
  [['genre', 'Genre', 2], ['yearText', 'Year', 1]],
  [['trackNumber', 'Track number', 1], ['discNumber', 'Disc number', 1]],
];

export function Editor({ trackId }: { trackId: string }) {
  const { byId, back } = useApp();
  const track = byId.get(trackId);
  if (!track) {
    return (
      <>
        <Header title="Edit info" onBack={back} />
        <Empty icon="note" title="This song is no longer in the library" />
      </>
    );
  }
  return <Form track={track} />;
}

function Form({ track }: { track: Track }) {
  const { services, catalog, reload, back, snapshot, notify } = useApp();
  const [doc, setDoc] = useState<MetadataDocument | null>(null);
  const [edits, setEdits] = useState<Edits>(() => unsaved.get(track.trackId) ?? blank());
  const [status, setStatus] = useState('Reading file…');
  const [busy, setBusy] = useState(false);
  const { tags, playback } = services;
  const uri = track.source.uri;

  useEffect(() => {
    let stale = false;
    tags.readMetadata({ source: track.source }).then(
      (result) => { if (!stale) { setDoc(result); setStatus(''); } },
      (error) => { if (!stale) setStatus(describeError(error)); },
    );
    return () => { stale = true; };
  }, [tags, track.source]);

  const change = (next: Partial<Edits>) => setEdits((previous) => {
    const merged = { ...previous, ...next };
    unsaved.set(track.trackId, merged);
    return merged;
  });

  const { draft, staged, removeCover } = edits;
  const result = doc ? buildPatch(doc.fields, draft, doc.rawTagVersion) : null;
  const artwork: ArtworkEdit = staged
    ? { action: 'replaceFrontCover', stagedArtworkId: staged.stagedArtworkId }
    : removeCover ? { action: 'removeFrontCover' } : { action: 'unchanged' };
  const dirty = !!result && (Object.keys(result.patch).length > 0 || artwork.action !== 'unchanged');
  const invalid = Object.keys(result?.errors ?? {}).length > 0;
  const supported = doc?.capabilities.editSupport === 'supported';
  const editingCurrent = snapshot?.queue.some(
    (entry) => entry.entryId === snapshot.currentEntryId && entry.source.uri === uri,
  );

  const drop = async () => {
    unsaved.delete(track.trackId);
    if (staged) await tags.releaseStagedArtwork({ stagedArtworkId: staged.stagedArtworkId }).catch(() => undefined);
  };

  async function save() {
    if (!doc || !result) return;
    setBusy(true);
    setStatus('Preparing a verified copy…');
    try {
      const prepared = await tags.prepareWrite({
        requestId: crypto.randomUUID(), source: track.source,
        expectedSourceRevision: doc.sourceRevision, patch: result.patch, artwork,
      });
      const done = await tags.executeWrite({ operationId: prepared.operationId });
      if (done.phase !== 'succeeded' || done.sourceIntegrity !== 'verified') {
        setStatus(`Not saved: ${done.error?.code ?? done.phase} (file ${done.sourceIntegrity}). Your edits are kept.`);
        return;
      }
      // Read the file again: it, not the form, is what is now stored.
      const fresh = await tags.readMetadata({ source: track.source });
      await drop();
      setDoc(fresh);
      setEdits(blank());
      await catalog.applyMetadata(track, fresh);
      await reload();
      const entry = snapshot?.queue.find((item) => item.source.uri === uri);
      if (entry) {
        await playback.refreshTrackMetadata({
          track: {
            ...entry,
            title: fresh.fields.title ?? track.title,
            artist: fresh.fields.artist ?? '',
            album: fresh.fields.album ?? '',
            artworkVersion: fresh.sourceRevision,
          },
        });
      }
      setStatus('');
      notify('Saved and verified by reading the file again.');
    } catch (error) {
      setStatus(describeError(error));
    } finally {
      setBusy(false);
    }
  }

  const locked = !supported || busy;

  return (
    <div className="flex min-h-full flex-col">
      <header className="header">
        <IconButton icon="close" label="Discard changes and close" disabled={busy} onClick={() => void drop().then(back)} />
        <h1 className="text-2xl">Edit info</h1>
      </header>
      {status && <p role="status" className="hint">{status}</p>}
      {doc && !supported && (
        <p className="banner">This file can be played but not edited: {doc.capabilities.reasonCode}.</p>
      )}
      <div className="flex items-center gap-4 px-5 pt-1 pb-4">
        {staged
          ? <img src={staged.previewUri} alt="New cover" className="size-28 rounded-[28px] object-cover" />
          : removeCover
            ? <span className="cover size-28 rounded-[28px] text-xs">No cover</span>
            : <Cover of={track} size={512} className="size-28 rounded-[28px]" />}
        <div className="flex min-w-0 flex-1 flex-col gap-[3px]">
          <button
            type="button" className="stack btn-primary rounded-t-[20px]" disabled={locked}
            onClick={() => tags.pickArtwork().then(
              (image) => change({ staged: image, removeCover: false }),
              (error) => { if (error?.code !== 'CANCELLED') setStatus(describeError(error)); },
            )}
          >Choose image</button>
          <button type="button" className="stack btn-secondary" disabled={locked} onClick={() => change({ staged: null, removeCover: true })}>Remove cover</button>
          <button type="button" className="stack btn-secondary rounded-b-[20px]" disabled={locked || (!staged && !removeCover)} onClick={() => change({ staged: null, removeCover: false })}>Keep original</button>
        </div>
      </div>
      {doc && (
        <div className="flex flex-col gap-[3px] px-3">
          {layout.map((row) => (
            <div key={row[0]![0]} className="field-row">
              {row.map(([key, label, grow]) => (
                <label key={key} className="field" style={{ flex: grow }}>
                  <span>{label}</span>
                  <input
                    value={draft[key] ?? String(doc.fields[key] ?? '')} disabled={locked}
                    inputMode={key.endsWith('Number') || key === 'yearText' ? 'numeric' : 'text'}
                    aria-invalid={!!result?.errors[key]}
                    onChange={(event) => change({ draft: { ...draft, [key]: event.target.value } })}
                  />
                  {result?.errors[key] && <small className="text-error">{result.errors[key]}</small>}
                </label>
              ))}
            </div>
          ))}
        </div>
      )}
      <div className="mt-auto p-3 pt-4">
        <p className="pb-2 text-center text-xs text-on-variant">
          Changes are written to the MP3 file.{editingCurrent && dirty ? ' Saving pauses this song.' : ''}
        </p>
        <Button className="w-full" disabled={locked || !dirty || invalid} onClick={() => void save()}>
          {busy ? 'Saving…' : 'Save'}
        </Button>
      </div>
    </div>
  );
}
