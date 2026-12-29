import { describe, expect, it } from 'vitest';
import { albumKey, displayTitle } from './library';

const source = (mediaId: string) => ({ kind: 'mediaStore' as const, uri: '', volumeName: 'v', mediaId });
const track = { album: 'Hits', albumArtist: null, artist: 'Ana', source: source('1') };

describe('library grouping', () => {
  it('groups by album and effective album artist, ignoring case and composition', () => {
    expect(albumKey(track)).toBe(albumKey({ ...track, album: 'HITS', artist: 'other', albumArtist: 'ana' }));
    expect(albumKey(track)).not.toBe(albumKey({ ...track, artist: 'Ben' }));
    expect(albumKey({ ...track, album: 'Caf\u00e9' })).toBe(albumKey({ ...track, album: 'Cafe\u0301' }));
  });

  it('never merges tracks that have no album', () => {
    expect(albumKey({ ...track, album: null }))
      .not.toBe(albumKey({ ...track, album: null, source: source('2') }));
  });

  it('falls back to the file name for display only', () => {
    expect(displayTitle({ title: null, displayName: 'My.song.mp3' })).toBe('My.song');
  });
});
