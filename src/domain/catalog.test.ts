import { describe, expect, it } from 'vitest';
import { clock, groupAlbums, groupArtists, matches, queueWindow, sortTracks, type Track } from './catalog';

const track = (over: Partial<Track>): Track => ({
  trackId: over.title ?? 'x', source: { kind: 'mediaStore', uri: 'content://x', volumeName: 'v', mediaId: '1' },
  title: 'T', artist: 'A', album: 'Al', albumArtist: '', albumKey: 'k', genre: '', trackNumber: null,
  discNumber: null, durationMs: null, artworkVersion: '1', available: true, ...over,
});

describe('catalog', () => {
  it('orders album tracks by disc then track number', () => {
    const [album] = groupAlbums([
      track({ title: 'c', discNumber: 2, trackNumber: 1 }),
      track({ title: 'b', trackNumber: 10 }),
      track({ title: 'a', trackNumber: 2 }),
    ]);
    expect(album!.tracks.map((t) => t.title)).toEqual(['a', 'b', 'c']);
  });

  it('groups artists without regard to case and counts albums', () => {
    const artists = groupArtists([track({ artist: 'Ivo' }), track({ artist: 'ivo', albumKey: 'other' })]);
    expect(artists).toHaveLength(1);
    expect(artists[0]!.albumCount).toBe(2);
  });

  it('sorts numbers naturally and searches literally', () => {
    const sorted = sortTracks([track({ title: 'Track 10' }), track({ title: 'Track 2' })], 'title');
    expect(sorted.map((t) => t.title)).toEqual(['Track 2', 'Track 10']);
    expect(matches(track({ title: '100% Sun' }), '100%')).toBe(true);
    expect(matches(track({ title: 'Sun' }), '%')).toBe(false);
  });

  it('keeps the chosen track inside a bounded queue', () => {
    const items = Array.from({ length: 30 }, (_, i) => i);
    for (const start of [0, 15, 29]) {
      const window = queueWindow(items, start, 10);
      expect(window.items).toHaveLength(10);
      expect(window.items[window.start]).toBe(start);
    }
  });

  it('formats time', () => {
    expect(clock(247_000)).toBe('4:07');
    expect(clock(null)).toBe('–:––');
  });
});
