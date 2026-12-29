import { useEffect, useState } from 'react';
import { musicTags, playback } from '../adapters/native';
import { buildPatch, editorKeys, type Draft } from '../domain/editor';
import type {
  ArtworkEdit, MetadataDocument, NativeTrackRecord, PlaybackSnapshot, StagedArtwork, WriteOperation,
} from '../domain/types';
import { describeError } from './describeError';

export function EditorPanel({ track, snapshot, onClose }: {
  track: NativeTrackRecord;
  snapshot: PlaybackSnapshot | null;
  onClose: () => void;
}) {
  const [doc, setDoc] = useState<MetadataDocument | null>(null);
  const [draft, setDraft] = useState<Draft>({});
  const [staged, setStaged] = useState<StagedArtwork | null>(null);
  const [removeCover, setRemoveCover] = useState(false);
  const [operation, setOperation] = useState<WriteOperation | null>(null);
  const [message, setMessage] = useState('Reading file…');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let stale = false;
    musicTags.readMetadata({ source: track.source }).then(
      (result) => { if (!stale) { setDoc(result); setMessage(''); } },
      (error) => { if (!stale) setMessage(describeError(error)); },
    );
    return () => { stale = true; };
  }, [track]);

  const result = doc ? buildPatch(doc.fields, draft, doc.rawTagVersion) : null;
  const artwork: ArtworkEdit = staged
    ? { action: 'replaceFrontCover', stagedArtworkId: staged.stagedArtworkId }
    : removeCover ? { action: 'removeFrontCover' } : { action: 'unchanged' };
  const dirty = !!result && (Object.keys(result.patch).length > 0 || artwork.action !== 'unchanged');
  const supported = doc?.capabilities.editSupport === 'supported';
  const editingCurrent = snapshot?.queue.some(
    (entry) => entry.entryId === snapshot.currentEntryId && entry.source.uri === track.source.uri,
  );

  async function save() {
    if (!doc || !result) return;
    setBusy(true);
    setMessage('Preparing a verified copy…');
    try {
      const prepared = await musicTags.prepareWrite({
        requestId: crypto.randomUUID(), source: track.source,
        expectedSourceRevision: doc.sourceRevision, patch: result.patch, artwork,
      });
      setOperation(prepared);
      const done = await musicTags.executeWrite({ operationId: prepared.operationId });
      setOperation(done);
      if (done.phase !== 'succeeded' || done.sourceIntegrity !== 'verified') {
        setMessage(`Not saved: ${done.error?.code ?? done.phase} (source ${done.sourceIntegrity}). Your draft is kept.`);
        return;
      }
      // Read the source again: this, not the draft, is what is now in the file.
      const fresh = await musicTags.readMetadata({ source: track.source });
      setDoc(fresh);
      setDraft({});
      setRemoveCover(false);
      if (staged) await musicTags.releaseStagedArtwork({ stagedArtworkId: staged.stagedArtworkId });
      setStaged(null);
      setMessage('Saved and verified by reading the file again.');
      const entry = snapshot?.queue.find((item) => item.source.uri === track.source.uri);
      if (entry) {
        await playback.refreshTrackMetadata({
          track: {
            ...entry,
            title: fresh.fields.title ?? track.displayName,
            artist: fresh.fields.artist ?? '',
            album: fresh.fields.album ?? '',
            artworkVersion: fresh.sourceRevision,
          },
        });
      }
    } catch (error) {
      setMessage(describeError(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-label="Edit information">
      <h2 className="text-lg font-bold">Edit: {track.displayName}</h2>
      <p role="status">{message}</p>
      {doc && (
        <>
          <p>
            {doc.rawTagVersion ?? 'No ID3v2 tag'} · pictures: {doc.pictureSummary.map((p) => p.type).join(', ') || 'none'}
            {!supported && <span className="text-error"> · read-only: {doc.capabilities.reasonCode}</span>}
          </p>
          {editorKeys.map((key) => (
            <label key={key} className="flex flex-col">
              {key}
              <input
                value={draft[key] ?? String(doc.fields[key] ?? '')}
                disabled={!supported || busy}
                onChange={(event) => setDraft({ ...draft, [key]: event.target.value })}
              />
              {result?.errors[key] && <span className="text-error">{result.errors[key]}</span>}
            </label>
          ))}
          {staged && <img src={staged.previewUri} alt="New cover preview" className="w-40 rounded-2xl" />}
          {removeCover && <p>The front cover will be removed.</p>}
          <div className="flex flex-wrap gap-2">
            <button
              disabled={!supported || busy}
              onClick={() => musicTags.pickArtwork().then(
                (image) => { setStaged(image); setRemoveCover(false); },
                (error) => setMessage(describeError(error)),
              )}
            >Choose cover</button>
            <button disabled={!supported || busy} onClick={() => { setStaged(null); setRemoveCover(true); }}>
              Remove front cover
            </button>
            <button
              disabled={!supported || busy || !dirty || Object.keys(result?.errors ?? {}).length > 0}
              onClick={save}
            >Save to file</button>
            <button disabled={busy} onClick={onClose}>Close</button>
          </div>
          {editingCurrent && dirty && <p>Saving pauses this track. Press Play to resume.</p>}
          {operation && <p className="text-outline">Operation {operation.phase} · source {operation.sourceIntegrity}</p>}
        </>
      )}
      {!doc && <button onClick={onClose}>Close</button>}
    </section>
  );
}
