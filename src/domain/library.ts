import type { NativeTrackRecord } from './types';

/** Case- and composition-insensitive key. Accents are kept; display strings are untouched. */
export function normalizeKey(value: string): string {
  return value.normalize('NFC').trim().toLocaleLowerCase('und');
}

export function displayTitle(track: Pick<NativeTrackRecord, 'title' | 'displayName'>): string {
  return track.title ?? track.displayName.replace(/\.[^.]+$/, '');
}

/**
 * Album title plus effective album artist. Tracks without an album never merge
 * into one shared "unknown" album: each stays on its own.
 */
export function albumKey(track: Pick<NativeTrackRecord, 'album' | 'albumArtist' | 'artist' | 'source'>): string {
  if (!track.album) return JSON.stringify(['single', track.source.volumeName, track.source.mediaId]);
  return JSON.stringify([
    'album',
    normalizeKey(track.album),
    normalizeKey(track.albumArtist ?? track.artist ?? ''),
  ]);
}
