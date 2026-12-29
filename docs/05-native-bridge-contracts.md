# Application-owned native bridge contracts

## Contract status

These interfaces specify the boundary the application should implement. They are not declarations from any third-party package. Create actual TypeScript types and native serializers during development, adapting vendor APIs behind these ports. If implementation evidence requires a contract change, update the affected documents and tests together.

Use JSON-safe values. Represent durations and positions in milliseconds. Native longs used as identifiers or file sizes travel as decimal strings when JavaScript precision could matter. Use `null` explicitly for missing metadata, not generated labels such as `Unknown artist`.

## Implemented differences (M0)

`src/domain/types.ts` and `src/ports/index.ts` are now authoritative. Differences from the proposal below:

- `importArtwork` is replaced by `pickArtwork()`, which opens the system picker natively and returns a `data:` preview.
- Write phases are `prepared`, `awaitingConsent`, `committing`, `verifying`, `restoring` and the four terminal states.
- `updatedTrack` is always `null`; the UI calls `readMetadata` again after success. `source` carries only `uri`.
- `addWriteListener`, `readTrack`, `getSourceCapabilities` and `getArtwork` are not implemented yet.
- `MusicLibrary.ping()` was added for the bridge smoke check.

## Shared types

```ts
type TrackId = string;
type QueueEntryId = string;
type OperationId = string;
type Revision = string; // opaque token; compare for equality only

interface SourceLocator {
  kind: 'mediaStore'; // SAF locators are a later version of the contract
  uri: string;
  volumeName: string;
  mediaId: string;
}

interface SourceCapabilities {
  readable: boolean;
  editSupport: 'supported' | 'unsupported' | 'unknown';
  writeAccess: 'granted' | 'consentRequired' | 'unavailable' | 'unknown';
  reasonCode?: string;
}

interface MusicError {
  code: string;
  message: string; // developer-safe summary; UI maps codes to user copy
  retryable: boolean;
  operationId?: OperationId;
  details?: Record<string, string | number | boolean | null>;
}
```

URI access is revocable, and a locator is not proof of permanent permission. A revision means the best supported version of this source at a point in time. Native code must use more than modification time alone for write-conflict checks when timestamps are coarse. File size, provider generation, metadata bytes, and a supported source fingerprint can contribute.

Use a serialized error envelope across the bridge. A rejected plugin call must preserve the error code and operation ID through the adapter. Never parse localized exception text to decide whether a permission prompt is needed.

## MusicLibrary port

```ts
interface AudioAccess {
  state: 'granted' | 'prompt' | 'denied' | 'settingsRequired';
}

interface NativeTrackRecord {
  source: SourceLocator;
  sourceRevision: Revision;
  displayName: string;
  mimeType: string | null;
  sizeBytes: string | null;
  title: string | null;
  artist: string | null;
  album: string | null;
  albumArtist: string | null;
  genre: string | null;
  yearText: string | null;
  trackNumber: number | null;
  trackTotal: number | null;
  discNumber: number | null;
  discTotal: number | null;
  durationMs: number | null;
  artworkVersion: string;
}

type TrackRecord = NativeTrackRecord & { trackId: TrackId };

interface EnumerationPage {
  enumerationId: string;
  tracks: NativeTrackRecord[];
  nextCursor: string | null;
  complete: boolean;
  completedVolumes: string[];
  unavailableVolumes: string[];
}

interface MusicLibraryPort {
  getAudioAccess(): Promise<AudioAccess>;
  requestAudioAccess(): Promise<AudioAccess>;
  openAppSettings(): Promise<void>;
  beginEnumeration(options: { pageSize: number }): Promise<EnumerationPage>;
  nextEnumerationPage(options: {
    enumerationId: string;
    cursor: string;
  }): Promise<EnumerationPage>;
  cancelEnumeration(options: { enumerationId: string }): Promise<void>;
  readTrack(options: { source: SourceLocator }): Promise<NativeTrackRecord>;
  getSourceCapabilities(options: {
    source: SourceLocator;
  }): Promise<SourceCapabilities>;
  getArtwork(options: {
    source: SourceLocator;
    artworkVersion: string;
    maxDimensionPx: number;
  }): Promise<{
    nativeUri: string | null;
    mimeType: string | null;
    cacheKey: string;
  }>;
}
```

Start with a proposed page size of 200; clamp it natively and measure payloads. An opaque cursor must belong to its enumeration and access snapshot. An expired cursor returns `SCAN_EXPIRED`, which triggers a safe restart. Do not expose raw SQL or unrestricted filesystem reads over the bridge.

`complete` means the enumeration finished for its declared scope, not that every possible storage volume exists or every file can decode. A disconnected volume must never enter `completedVolumes`. If sources change during an enumeration, detect it where supported and schedule reconciliation rather than promising database snapshot isolation that MediaStore did not provide.

Artwork results point to bounded app-owned cache files. The adapter converts an approved native URI to a WebView-displayable URL. A missing cover returns `nativeUri: null` without treating it as a fatal library error.

## Playback port

```ts
interface QueueEntry {
  entryId: QueueEntryId;
  trackId: TrackId;
  source: SourceLocator;
  title: string;
  artist: string;
  album: string;
  artworkUri: string | null;
  artworkVersion: string;
  durationMs: number | null;
}

interface PlaybackSnapshot {
  sessionId: string;
  sequence: number;
  queueRevision: Revision;
  queue: QueueEntry[];
  playbackOrder: QueueEntryId[];
  currentEntryId: QueueEntryId | null;
  state: 'idle' | 'loading' | 'ready' | 'buffering' | 'ended' | 'error';
  isPlaying: boolean;
  positionMs: number;
  durationMs: number | null;
  repeatMode: 'off' | 'all' | 'one';
  shuffleEnabled: boolean;
  sampledAtMonotonicMs: number;
  error: MusicError | null;
}

interface ListenerHandle { remove(): Promise<void> }

interface PlaybackPort {
  getSnapshot(): Promise<PlaybackSnapshot>;
  setQueue(options: {
    entries: QueueEntry[];
    startEntryId: QueueEntryId;
    play: boolean;
  }): Promise<PlaybackSnapshot>;
  play(): Promise<PlaybackSnapshot>;
  pause(): Promise<PlaybackSnapshot>;
  seekTo(options: { positionMs: number }): Promise<PlaybackSnapshot>;
  skip(options: { direction: 'next' | 'previous' }): Promise<PlaybackSnapshot>;
  selectEntry(options: { entryId: QueueEntryId }): Promise<PlaybackSnapshot>;
  insertEntries(options: {
    entries: QueueEntry[];
    afterEntryId: QueueEntryId | null;
    expectedQueueRevision: Revision;
  }): Promise<PlaybackSnapshot>;
  removeEntry(options: {
    entryId: QueueEntryId;
    expectedQueueRevision: Revision;
  }): Promise<PlaybackSnapshot>;
  moveEntry(options: {
    entryId: QueueEntryId;
    beforeEntryId: QueueEntryId | null;
    expectedQueueRevision: Revision;
  }): Promise<PlaybackSnapshot>;
  setModes(options: {
    repeatMode?: 'off' | 'all' | 'one';
    shuffleEnabled?: boolean;
  }): Promise<PlaybackSnapshot>;
  refreshTrackMetadata(options: { track: QueueEntry }): Promise<PlaybackSnapshot>;
  addSnapshotListener(
    listener: (snapshot: PlaybackSnapshot) => void
  ): Promise<ListenerHandle>;
}
```

For insertion, `afterEntryId: null` appends to the queue; for moving, `beforeEntryId: null` moves to the end. Play-next resolves the current entry ID at command execution and inserts after it. A dedicated atomic play-next native operation may be added if resolving through a snapshot introduces a race.

Command responses report accepted observed state, not guaranteed future audio output. Vendor methods returning `void` require a subsequent native snapshot. Queue-changing commands are serialized. Missing entries return `QUEUE_ENTRY_NOT_FOUND`, and stale revisions return `STALE_QUEUE`; do not mutate a different item by reusing its former index.

`sequence` increases within one `sessionId`. A native service restart changes `sessionId`. Events contain full snapshots for the MVP to simplify resynchronization; add bounded queue paging or separate timeline events later if measured payload size warrants it. Set a practical queue limit before sending oversized bridge payloads.

`sampledAtMonotonicMs` belongs to native time. The UI can estimate advancement using JavaScript elapsed time since receipt; it must not subtract a native monotonic timestamp from wall-clock time or assume both runtimes share a time origin.

## Metadata and write contracts

```ts
type TextEdit = { action: 'set'; value: string } | { action: 'clear' };

interface MetadataPatch {
  title?: TextEdit;
  artist?: TextEdit;
  album?: TextEdit;
  albumArtist?: TextEdit;
  genre?: TextEdit;
  yearText?: TextEdit;
  trackNumber?: { action: 'set'; value: number } | { action: 'clear' };
  discNumber?: { action: 'set'; value: number } | { action: 'clear' };
}

type ArtworkEdit =
  | { action: 'unchanged' }
  | { action: 'replaceFrontCover'; stagedArtworkId: string }
  | { action: 'removeFrontCover' };

interface MetadataDocument {
  source: SourceLocator;
  sourceRevision: Revision;
  fields: {
    title: string | null;
    artist: string | null;
    album: string | null;
    albumArtist: string | null;
    genre: string | null;
    yearText: string | null;
    trackNumber: number | null;
    trackTotal: number | null;
    discNumber: number | null;
    discTotal: number | null;
  };
  rawTagVersion: string | null;
  pictureSummary: Array<{ type: string; mimeType: string; byteLength: number }>;
  capabilities: SourceCapabilities;
  warnings: string[];
}

type WritePhase =
  | 'prepared' | 'staging' | 'awaitingConsent' | 'waitingForPlayback'
  | 'validating' | 'committing' | 'verifying' | 'restoring'
  | 'succeeded' | 'cancelled' | 'failed' | 'recoveryRequired';

interface WriteOperation {
  operationId: OperationId;
  source: SourceLocator;
  phase: WritePhase;
  canCancel: boolean;
  sourceIntegrity: 'untouched' | 'candidateWritten' | 'verified'
    | 'originalRestored' | 'unknown';
  updatedTrack: NativeTrackRecord | null;
  error: MusicError | null;
}

interface MusicTagsPort {
  readMetadata(options: { source: SourceLocator }): Promise<MetadataDocument>;
  importArtwork(options: { temporaryImageUri: string }): Promise<{
    stagedArtworkId: string;
    previewUri: string;
    width: number;
    height: number;
    mimeType: string;
  }>;
  prepareWrite(options: {
    requestId: string;
    source: SourceLocator;
    expectedSourceRevision: Revision;
    patch: MetadataPatch;
    artwork: ArtworkEdit;
  }): Promise<WriteOperation>;
  executeWrite(options: { operationId: OperationId }): Promise<WriteOperation>;
  getWriteStatus(options: { operationId: OperationId }): Promise<WriteOperation>;
  cancelWrite(options: { operationId: OperationId }): Promise<{
    accepted: boolean;
    operation: WriteOperation;
  }>;
  listRecoverableWrites(): Promise<{ operations: WriteOperation[] }>;
  releaseStagedArtwork(options: { stagedArtworkId: string }): Promise<void>;
  addWriteListener(
    listener: (operation: WriteOperation) => void
  ): Promise<ListenerHandle>;
}
```

The metadata read model contains values, while the patch model contains edit instructions. Track/disc totals appear in the read model even though the first editor only changes their current numbers; preserve the totals on number-only edits.

Omitted patch keys mean unchanged. An empty patch plus unchanged artwork returns `NO_CHANGES`. Set values must pass validation before preparing a write. `requestId` makes repeated submissions of the same user action idempotent; reuse returns the existing operation rather than performing a second write.

Persist journal transitions before emitting events. `executeWrite` starts or reconnects to an operation and may return a nonterminal phase. Only terminal `succeeded` with `sourceIntegrity: 'verified'` counts as success. Listeners are advisory; reconnect through `getWriteStatus` after an activity recreation or missed event.

Artwork IDs refer to private files that native code owns. Validate ownership and size instead of accepting arbitrary file paths supplied by JavaScript. Import selected image data while its temporary access grant is valid. Release unused assets on cancel, success, or bounded cleanup after recovery review.

## Errors and user behavior

| Code | Meaning | UI behavior |
| --- | --- | --- |
| `READ_PERMISSION_REQUIRED` | Current audio access is absent. | Show permission action without deleting the catalog. |
| `WRITE_CONSENT_DENIED` | User declined the system edit prompt. | Keep draft; explain that no commit occurred. |
| `SOURCE_MISSING` | Locator no longer resolves. | Mark unavailable and offer library refresh. |
| `SOURCE_CHANGED` | File differs from the editor's read version. | Reload and reconcile draft; never force overwrite silently. |
| `UNSUPPORTED_FORMAT` | Writer cannot handle this container. | Keep playback available if supported; editor becomes read-only. |
| `UNSUPPORTED_TAG` | Preservation policy cannot safely handle this tag. | Explain the limitation and avoid a destructive rewrite. |
| `INSUFFICIENT_SPACE` | Staging/recovery space is unavailable. | Fail before truncating source. |
| `PLAYBACK_BUSY` | Source cannot be safely released for writing. | Offer pause/retry; do not race an open player descriptor. |
| `STALE_QUEUE` | Queue revision changed. | Refresh state and let the user retry the intended action. |
| `VERIFY_FAILED` | Readback did not match the plan. | Enter restore/recovery flow and keep recovery material. |
| `RECOVERY_REQUIRED` | Source integrity cannot be established. | Block another write to that source and present recovery options. |

Add narrower codes when they change recovery behavior. Never return success after merely updating MediaStore columns, completing a permission dialog, or writing a staging file.
