// Application-owned contracts; see docs/05-native-bridge-contracts.md.
export type TrackId = string;
export type QueueEntryId = string;
export type OperationId = string;
export type Revision = string; // opaque; compare for equality only

export interface SourceLocator {
  kind: 'mediaStore';
  uri: string;
  volumeName: string;
  mediaId: string;
}

export interface MusicError {
  code: string;
  message: string;
  retryable: boolean;
  operationId?: OperationId;
}

export interface AudioAccess {
  state: 'granted' | 'prompt' | 'denied' | 'settingsRequired';
}

export interface NativeTrackRecord {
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

export interface EnumerationPage {
  enumerationId: string;
  tracks: NativeTrackRecord[];
  nextCursor: string | null;
  complete: boolean;
  completedVolumes: string[];
  unavailableVolumes: string[];
}

export interface QueueEntry {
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

export type RepeatMode = 'off' | 'all' | 'one';

export interface PlaybackSnapshot {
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
  /** False when the player cannot seek in the current item. */
  seekable?: boolean;
  repeatMode: RepeatMode;
  shuffleEnabled: boolean;
  sampledAtMonotonicMs: number;
  error: MusicError | null;
}

export type TextEdit = { action: 'set'; value: string } | { action: 'clear' };
export type NumberEdit = { action: 'set'; value: number } | { action: 'clear' };

export interface MetadataPatch {
  title?: TextEdit;
  artist?: TextEdit;
  album?: TextEdit;
  albumArtist?: TextEdit;
  genre?: TextEdit;
  yearText?: TextEdit;
  trackNumber?: NumberEdit;
  discNumber?: NumberEdit;
}

export type ArtworkEdit =
  | { action: 'unchanged' }
  | { action: 'replaceFrontCover'; stagedArtworkId: string }
  | { action: 'removeFrontCover' };

export interface MetadataFields {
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
}

export interface MetadataDocument {
  source: SourceLocator;
  sourceRevision: Revision;
  fields: MetadataFields;
  rawTagVersion: string | null;
  pictureSummary: Array<{ type: string; mimeType: string; byteLength: number }>;
  capabilities: {
    readable: boolean;
    editSupport: 'supported' | 'unsupported' | 'unknown';
    writeAccess: 'granted' | 'consentRequired' | 'unavailable' | 'unknown';
    reasonCode?: string;
  };
  warnings: string[];
}

export type WritePhase =
  | 'prepared' | 'awaitingConsent' | 'committing' | 'verifying' | 'restoring'
  | 'succeeded' | 'cancelled' | 'failed' | 'recoveryRequired';

export interface WriteOperation {
  operationId: OperationId;
  source: Pick<SourceLocator, 'uri'>;
  phase: WritePhase;
  canCancel: boolean;
  sourceIntegrity: 'untouched' | 'candidateWritten' | 'verified' | 'originalRestored' | 'unknown';
  updatedTrack: NativeTrackRecord | null;
  error: MusicError | null;
}

export interface StagedArtwork {
  stagedArtworkId: string;
  previewUri: string;
  width: number;
  height: number;
  mimeType: string;
}
