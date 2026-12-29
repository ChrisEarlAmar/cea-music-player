import type {
  ArtworkEdit, AudioAccess, EnumerationPage, MetadataDocument, MetadataPatch, OperationId,
  PlaybackSnapshot, QueueEntry, QueueEntryId, RepeatMode, Revision, SourceLocator, StagedArtwork,
  WriteOperation,
} from '../domain/types';

export interface ListenerHandle { remove(): Promise<void> }

export interface MusicLibraryPort {
  ping(): Promise<{ value: string; apiLevel: number }>;
  getAudioAccess(): Promise<AudioAccess>;
  requestAudioAccess(): Promise<AudioAccess>;
  openAppSettings(): Promise<void>;
  beginEnumeration(options: { pageSize: number }): Promise<EnumerationPage>;
  nextEnumerationPage(options: { enumerationId: string; cursor: string }): Promise<EnumerationPage>;
  cancelEnumeration(options: { enumerationId: string }): Promise<void>;
  /** Embedded front cover, downscaled, as a data URL. */
  getArtwork(options: { uri: string; size: number }): Promise<{ dataUrl: string | null }>;
}

export interface PlaybackPort {
  getSnapshot(): Promise<PlaybackSnapshot>;
  setQueue(options: { entries: QueueEntry[]; startEntryId: QueueEntryId; play: boolean }): Promise<PlaybackSnapshot>;
  play(): Promise<PlaybackSnapshot>;
  pause(): Promise<PlaybackSnapshot>;
  seekTo(options: { positionMs: number }): Promise<PlaybackSnapshot>;
  skip(options: { direction: 'next' | 'previous' }): Promise<PlaybackSnapshot>;
  selectEntry(options: { entryId: QueueEntryId }): Promise<PlaybackSnapshot>;
  insertEntries(options: {
    entries: QueueEntry[]; afterEntryId: QueueEntryId | null; expectedQueueRevision: Revision;
  }): Promise<PlaybackSnapshot>;
  removeEntry(options: { entryId: QueueEntryId; expectedQueueRevision: Revision }): Promise<PlaybackSnapshot>;
  moveEntry(options: {
    entryId: QueueEntryId; beforeEntryId: QueueEntryId | null; expectedQueueRevision: Revision;
  }): Promise<PlaybackSnapshot>;
  setModes(options: { repeatMode?: RepeatMode; shuffleEnabled?: boolean }): Promise<PlaybackSnapshot>;
  refreshTrackMetadata(options: { track: QueueEntry }): Promise<PlaybackSnapshot>;
  addSnapshotListener(listener: (snapshot: PlaybackSnapshot) => void): Promise<ListenerHandle>;
}

export interface MusicTagsPort {
  readMetadata(options: { source: SourceLocator }): Promise<MetadataDocument>;
  pickArtwork(): Promise<StagedArtwork>;
  releaseStagedArtwork(options: { stagedArtworkId: string }): Promise<void>;
  prepareWrite(options: {
    requestId: string; source: SourceLocator; expectedSourceRevision: Revision;
    patch: MetadataPatch; artwork: ArtworkEdit;
  }): Promise<WriteOperation>;
  executeWrite(options: { operationId: OperationId }): Promise<WriteOperation>;
  getWriteStatus(options: { operationId: OperationId }): Promise<WriteOperation>;
  cancelWrite(options: { operationId: OperationId }): Promise<{ accepted: boolean; operation: WriteOperation }>;
  listRecoverableWrites(): Promise<{ operations: WriteOperation[] }>;
}
